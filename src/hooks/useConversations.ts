import { useState, useEffect, useCallback, useRef } from 'react'
import { conversationsApi } from '@/services/api'
import { withRetry } from '@/lib/utils'
import { conversationMatchesFilters } from '@/lib/conversationFilterPredicate'
import { donoDoEvento, type EventoDeAtribuicao } from '@/lib/conversationSignals'
import { ehFila } from '@/lib/filtrosDaInbox'
import { connectSocket } from '@/services/socket'
import { useAuth } from '@/contexts/AuthContext'
import type { Conversation, ConversationFilters, ConversationStatusCounts, PendingCounts, SocketAiPauseUpdated, SocketConversationStatusUpdated, SocketMessageNew, Tag, User, DealOutcomeInput, JanelaDaConversa } from '@/types'
import { usarPreBusca } from '@/lib/preBusca'
import { chaveDaLista } from '@/lib/preBuscaConversas'
import { aplicarNaConversa, aplicarNaLista, useMudancaDeEtiqueta } from '@/lib/etiquetasAoVivo'
import { janelaMaisRecente, sincronizarRelogio } from '@/lib/janela'

/**
 * Phase 27 — sentinel timestamp used by the UI to mean "pause indefinitely
 * until the user manually resumes". Year 9999 is far enough that a paused
 * conversation never gets implicitly auto-resumed by the inbound handler.
 */
export const INDEFINITE_PAUSE_ISO = '9999-12-31T23:59:59.000Z'

/** Page size used for the conversation list. Tuned for the join-heavy
 *  query in the backend (batch tag/contact/user fetch); 50 keeps p95 well
 *  under 300ms while filling a typical viewport without immediate load-more. */
const PAGE_SIZE = 50

/** SCRUM-526 — settle window for the server-authoritative counter refresh.
 *  Long enough to collapse the backend's double emit of
 *  `conversation:ai-pause-updated` (emitToConversation + emitToTenant fire the
 *  same event name, so a socket in both rooms sees it twice) and a burst of
 *  handoffs, short enough that the badge feels immediate. */
const COUNTS_DEBOUNCE_MS = 1500
/** Aba escondida por mais que isto: ao voltar, a lista é lida de novo. */
const VOLTA_DA_ABA_MS = 30_000
/**
 * Fila (28/09, decisão do PO): ordem pela MAIOR espera. O backend só ordena
 * pela mensagem mais recente e pagina — ordenar só o que carregou sairia
 * errado entre páginas. A Fila é pequena por natureza: carrega inteira, em
 * páginas de 100 (teto do backend), até este limite. Passou disso, avisa.
 * Ordenação no servidor é o P1 do SCRUM-1161.
 */
const FILA_POR_PAGINA = 100
const FILA_MAX_PAGINAS = 5

/**
 * SCRUM-JANELA — recarga da lista: a resposta pode ter saído do servidor antes
 * de um evento de socket que já atualizou a janela da linha. A `janela` mais
 * nova (pelo `calculadaEm`) fica; o resto vem da recarga.
 */
export function comJanelaMaisRecente(atuais: Conversation[], recarregadas: Conversation[]): Conversation[] {
  if (atuais.length === 0) return recarregadas
  const porId = new Map(atuais.map((c) => [c.id, c.janela]))
  return recarregadas.map((c) => {
    const atual = porId.get(c.id)
    if (!atual || !c.janela) return c
    const escolhida = janelaMaisRecente(atual, c.janela)
    return escolhida === c.janela ? c : { ...c, janela: escolhida }
  })
}

export function useConversations(filters: ConversationFilters = {}) {
  const { user } = useAuth()
  const [conversations, setConversations] = useState<Conversation[]>([])
  // SCRUM-1253: etiqueta excluída/alterada some/muda na lista sem F5.
  useMudancaDeEtiqueta((m) => setConversations((l) => aplicarNaLista(l, m, aplicarNaConversa)))
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [statusCounts, setStatusCounts] = useState<ConversationStatusCounts>({
    all: 0, open: 0, pending: 0, resolved: 0,
  })
  const [needsReviewCount, setNeedsReviewCount] = useState<number>(0)
  // SCRUM-1161 C5: "na fila"/"aguardando você" vêm em toda leitura da lista (null = backend antigo).
  const [pendingCounts, setPendingCounts] = useState<PendingCounts | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Filter scoping is owned by the page — admins pick via a local
  // LineFilterChip and pass whatsappNumberId through `filters`.
  // Agents/supervisors are already gated by the backend
  // (`resolveAllowedWhatsappIds`) so they never see lines outside their
  // department regardless of what the client sends.
  const filtersRef = useRef(filters)
  filtersRef.current = filters

  const userRef = useRef(user)
  userRef.current = user

  const initialLoadDone = useRef(false)

  // Pagination cursor — kept in a ref so the socket handlers and loadMore
  // see the up-to-date value without having to be recreated on every page bump.
  const pageRef = useRef(1)

  // Lock that prevents duplicate `loadMore` calls during the React render gap
  // between scroll events firing rapidly. setState is async, so checking
  // `loadingMore` (state) inside loadMore can read a stale `false` and let
  // multiple scroll events all start a fetch before the first re-render.
  const loadingMoreLockRef = useRef(false)

  // Tracks IDs of conversations currently in the list so we can detect
  // new conversations that arrive via WebSocket and aren't loaded yet.
  const loadedConvIds = useRef<Set<string>>(new Set())

  // Prevents duplicate in-flight fetches for the same conversation ID.
  const pendingFetches = useRef<Set<string>>(new Set())

  // Bumped on every call; a response only gets applied if it's still the
  // most recent one in flight when it resolves. Guards against a fast
  // filter/screen switch letting a slower, superseded request's response
  // land after (and overwrite) a newer one (R41). A request-id token
  // instead of AbortController because aborting would just make `withRetry`
  // retry the (still-aborted) call up to 3 times before giving up.
  const fetchTokenRef = useRef(0)
  /** A Fila passou do limite de carga — a ordem vale para as mais recentes. */
  const [filaIncompleta, setFilaIncompleta] = useState(false)

  const fetchConversations = useCallback(async () => {
    const token = ++fetchTokenRef.current
    try {
      if (!initialLoadDone.current) setLoading(true)
      pageRef.current = 1
      if (ehFila(filtersRef.current)) {
        // Fila: tudo de uma vez (ver FILA_MAX_PAGINAS) para ordenar pela espera.
        let pagina = 1
        const preFila = !initialLoadDone.current ? usarPreBusca<Awaited<ReturnType<typeof conversationsApi.list>>>(chaveDaLista(filtersRef.current, 1, FILA_POR_PAGINA)) : null
        const buscarFila = () => withRetry(() => conversationsApi.list(filtersRef.current, 1, FILA_POR_PAGINA))
        let resp = (await (preFila ? preFila.catch(buscarFila) : buscarFila())).data
        const todas = [...resp.data]
        while (resp.hasMore && pagina < FILA_MAX_PAGINAS) {
          pagina += 1
          const p = pagina
          resp = (await withRetry(() => conversationsApi.list(filtersRef.current, p, FILA_POR_PAGINA))).data
          if (fetchTokenRef.current !== token) return
          for (const c of resp.data) if (!todas.some((x) => x.id === c.id)) todas.push(c)
        }
        if (fetchTokenRef.current !== token) return
        setConversations((prev) => comJanelaMaisRecente(prev, todas))
        sincronizarRelogio(todas[0]?.janela) // SCRUM-JANELA — relógio do servidor
        loadedConvIds.current = new Set(todas.map((c) => c.id))
        setHasMore(false)
        setFilaIncompleta(resp.hasMore)
        setStatusCounts(resp.statusCounts)
        setNeedsReviewCount(resp.needsReviewCount ?? 0)
        setPendingCounts(resp.pendingCounts ?? null)
        setError(null)
        initialLoadDone.current = true
        return
      }
      setFilaIncompleta(false)
      // 1ª carga: a página pode já ter saído no boot (lib/preBuscaConversas).
      const pre = !initialLoadDone.current ? usarPreBusca<Awaited<ReturnType<typeof conversationsApi.list>>>(chaveDaLista(filtersRef.current, 1, PAGE_SIZE)) : null
      // Pré-busca que falhou cai na busca normal (não deixa a lista vazia).
      const buscarLista = () => withRetry(() => conversationsApi.list(filtersRef.current, 1, PAGE_SIZE))
      const { data } = await (pre ? pre.catch(buscarLista) : buscarLista())
      if (fetchTokenRef.current !== token) return
      setConversations((prev) => comJanelaMaisRecente(prev, data.data))
      sincronizarRelogio(data.data[0]?.janela) // SCRUM-JANELA — relógio do servidor
      loadedConvIds.current = new Set(data.data.map((c) => c.id))
      setHasMore(data.hasMore)
      setStatusCounts(data.statusCounts)
      setNeedsReviewCount(data.needsReviewCount ?? 0)
      setPendingCounts(data.pendingCounts ?? null)
      setError(null)
      initialLoadDone.current = true
    } catch {
      if (fetchTokenRef.current !== token) return
      setError('Erro ao carregar conversas')
    } finally {
      if (fetchTokenRef.current === token) setLoading(false)
    }
  }, []) // filtersRef is always current — no serialization needed

  /** Append the next page to the list. Dedups by id so race conditions with
   *  socket-prepended conversations don't produce duplicate rows. The lock
   *  ref is required because rapid scroll events can fire faster than React
   *  flushes the `loadingMore` state, which would otherwise allow several
   *  /conversations?page=N+1 calls to race. */
  const loadMore = useCallback(async () => {
    if (loadingMoreLockRef.current || !hasMore) return
    loadingMoreLockRef.current = true
    const next = pageRef.current + 1
    // Revisão 03/10: a página seguinte do filtro ANTERIOR (chip trocado durante
    // a carga) era anexada à lista do filtro novo.
    const daCarga = fetchTokenRef.current
    setLoadingMore(true)
    try {
      const { data } = await withRetry(() => conversationsApi.list(filtersRef.current, next, PAGE_SIZE))
      if (fetchTokenRef.current !== daCarga) return
      setConversations((prev) => {
        const seen = new Set(prev.map((c) => c.id))
        const incoming = data.data.filter((c) => !seen.has(c.id))
        incoming.forEach((c) => loadedConvIds.current.add(c.id))
        return [...prev, ...incoming]
      })
      setHasMore(data.hasMore)
      setStatusCounts(data.statusCounts)
      setNeedsReviewCount(data.needsReviewCount ?? 0)
      setPendingCounts(data.pendingCounts ?? null)
      pageRef.current = next
    } catch {
      // Keep the existing list; user can retry by scrolling again. No toast
      // here — the list is still usable, just stuck at the current page.
    } finally {
      setLoadingMore(false)
      loadingMoreLockRef.current = false
    }
  }, [hasMore])

  // Re-fetch whenever filters change (stable callback, so we track filters explicitly)
  useEffect(() => {
    fetchConversations()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filters.status, filters.assignedTo, filters.aiHandling,
    filters.tagId, filters.search, filters.contactId, filters.whatsappNumberId,
    filters.unreadOnly, filters.awaitingReply, filters.untagged, filters.needsReview,
    filters.startDate, filters.endDate,
  ])

  // ── Server-authoritative counters ──────────────────────────────────────────

  /**
   * SCRUM-526 — refresh `statusCounts` + `needsReviewCount` from the server.
   *
   * Both are computed backend-side under the same non-status filters as the
   * list — including the period filter, which ConversationsPage defaults to
   * "today". That rules out optimistic ±1 arithmetic: a conversation that
   * flips status may well sit outside the active period/line/assignment scope,
   * and a blind increment would drift from the truth with no way back.
   *
   * So we just re-ask the server, with `limit: 1` (the counters don't depend on
   * page size) and keep ONLY the counters — never the list. Debounced, which
   * also makes it idempotent under the backend's double emit.
   *
   * Fixes the shipped defect where `handleAiPauseUpdated` set `hasRecentAnomaly`
   * on the row but never moved `needsReviewCount`: since the header badge is
   * gated on `needsReviewCount > 0`, a session that started at 0 never showed
   * the indicator or the filter toggle, no matter how many handoffs fired.
   */
  const countsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refetchCounts = useCallback(() => {
    if (countsDebounceRef.current) clearTimeout(countsDebounceRef.current)
    countsDebounceRef.current = setTimeout(async () => {
      countsDebounceRef.current = null
      try {
        const { data } = await conversationsApi.list(filtersRef.current, 1, 1)
        setStatusCounts(data.statusCounts)
        setNeedsReviewCount(data.needsReviewCount ?? 0)
        setPendingCounts(data.pendingCounts ?? null)
      } catch {
        // Counters are advisory. On failure keep the previous values — the next
        // event or filter change refreshes them. Deliberately no error surface:
        // the list itself is unaffected and still usable.
      }
    }, COUNTS_DEBOUNCE_MS)
  }, [])

  // Drop a pending refresh on unmount so it can't setState on a dead component.
  useEffect(() => () => {
    if (countsDebounceRef.current) clearTimeout(countsDebounceRef.current)
  }, [])

  // ── Helpers ────────────────────────────────────────────────────────────────

  const patchConv = useCallback((id: string, patch: Partial<Conversation>) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
    )
  }, [])

  /** SCRUM-JANELA — a `janela` do socket na linha, só se não for mais velha que a atual. */
  const aplicarJanela = useCallback((id: string, janela: JanelaDaConversa) => {
    setConversations((prev) => {
      let mudou = false
      const prox = prev.map((c) => {
        if (c.id !== id) return c
        const escolhida = janelaMaisRecente(c.janela, janela)
        if (escolhida === c.janela) return c
        mudou = true
        return { ...c, janela: escolhida }
      })
      return mudou ? prox : prev
    })
  }, [])

  /**
   * SCRUM-561 — patch a row and then EVICT it if it no longer belongs.
   *
   * `patchConv` alone leaves a contradiction on screen: a conversation that
   * flips to `pending` while the operator is on the "Abertas" tab keeps its
   * place in the list and renders a "Pendente" badge. Nothing in this hook ever
   * removed a row on predicate violation before.
   *
   * `loadedConvIds` is cleared alongside, so if the conversation flips back it
   * goes through the membership branch and gets re-fetched instead of silently
   * no-op'ing.
   */
  const patchAndReconcile = useCallback((id: string, patch: Partial<Conversation>) => {
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === id)
      if (idx === -1) return prev
      const updated = { ...prev[idx], ...patch }
      if (!conversationMatchesFilters(updated, filtersRef.current, userRef.current)) {
        loadedConvIds.current.delete(id)
        return prev.filter((c) => c.id !== id)
      }
      const next = [...prev]
      next[idx] = updated
      return next
    })
  }, [])

  // ── Socket handlers ────────────────────────────────────────────────────────

  /**
   * Fetches a single conversation by ID and prepends it to the list if it
   * passes the currently active filters. Called when a WebSocket event
   * references a conversation that isn't loaded yet (e.g. a first message
   * from a brand-new contact).
   */
  const fetchAndPrependConversation = useCallback(async (conversationId: string) => {
    if (pendingFetches.current.has(conversationId)) return
    pendingFetches.current.add(conversationId)
    try {
      const { data: conv } = await conversationsApi.get(conversationId)

      // SCRUM-561 — the 13-filter chain that used to be inlined here now lives
      // in conversationFilterPredicate, shared with the eviction path so the
      // two can't drift.
      if (!conversationMatchesFilters(conv, filtersRef.current, userRef.current, { entrada: true })) return

      setConversations((prev) => {
        if (prev.some((c) => c.id === conversationId)) return prev
        return [conv, ...prev]
      })
      loadedConvIds.current.add(conversationId)
      // 12/11 (auditoria do Dashboard): conversa nova (ou que voltou a caber no filtro) muda as
      // contagens das abas; antes elas só andavam ao recarregar.
      refetchCounts()
    } catch {
      // Silent fail — the conversation will appear on next manual refetch.
    } finally {
      pendingFetches.current.delete(conversationId)
    }
  }, [refetchCounts])

  const handleNewMessage = useCallback((payload: SocketMessageNew) => {
    sincronizarRelogio(payload?.janela)
    // Defensive — `conversation:updated` fan-out can carry a message-less
    // shape (e.g. when only metadata fields like aiPausedUntil change).
    // Without this guard, accessing payload.message.sentAt below crashes
    // the whole conversations page.
    if (!payload?.message) return

    // If the conversation isn't in the loaded list yet (new contact / first
    // message / outside current page), fetch it and prepend it.
    if (!loadedConvIds.current.has(payload.conversationId)) {
      fetchAndPrependConversation(payload.conversationId)
      return
    }

    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === payload.conversationId)
      if (idx === -1) return prev
      const updated = [...prev]
      // 28/09: sem remetente e sem `lastAgentReplyAt` no patch, a linha
      // voltava a "sem resposta" logo depois de a PESSOA responder (a regra
      // comparava com a resposta humana antiga), e o indicador de remetente e
      // a janela de 24h ficavam errados até recarregar.
      const m = payload.message
      const remetente = m.senderKind
        ?? (m.direction === 'inbound' ? 'client' : m.sentByUserId ? 'operator' : undefined)
      updated[idx] = {
        ...updated[idx],
        lastMessageAt: payload.message.sentAt,
        ...(remetente ? { lastMessageSenderKind: remetente } : {}),
        ...(remetente === 'operator' ? { lastAgentReplyAt: m.sentAt } : {}),
        lastMessagePreview: payload.message.body || payload.message.mediaCaption || `[${payload.message.type ?? 'text'}]`,
        unreadCount: payload.unreadCount,
        // Phase 27 — outbound human messages carry aiPausedUntil so the
        // banner countdown updates without a separate fetch. We accept
        // explicit null (resume) and undefined (untouched).
        ...(payload.aiPausedUntil !== undefined ? { aiPausedUntil: payload.aiPausedUntil } : {}),
        // Phase 32 — the same outbound also auto-assigns the conversation
        // to the sender. Mirror that locally so the assignedUser pill
        // re-renders without waiting for a refetch.
        ...(payload.assignedUser !== undefined ? { assignedUser: payload.assignedUser ?? undefined } : {}),
        // SCRUM-JANELA — a janela vem pronta do servidor em toda mensagem;
        // evento atrasado (mais velho que a da linha) não volta o estado.
        ...(payload.janela ? { janela: janelaMaisRecente(updated[idx].janela, payload.janela) } : {}),
      }
      const [item] = updated.splice(idx, 1)
      return [item, ...updated]
    })
  }, [fetchAndPrependConversation])

  /**
   * 28/09 — `conversation:assigned` e `conversation:resolved` só atualizavam a
   * conversa ABERTA; a lista ficava com o dono/status antigo. Uma atribuição
   * feita por um colega não tirava a linha de "Fila" (sem dono), e uma
   * resolução não tirava a linha de "Abertas". Agora a linha é corrigida e,
   * se não couber mais no filtro, sai (mesmo caminho do status).
   */
  const handleAssigned = useCallback((payload: EventoDeAtribuicao) => {
    const dono = donoDoEvento(payload)
    if (!payload?.conversationId || dono === undefined) return
    patchAndReconcile(payload.conversationId, { assignedUser: dono ?? undefined })
  }, [patchAndReconcile])

  const handleResolved = useCallback((payload: { conversationId: string }) => {
    if (!payload?.conversationId) return
    patchAndReconcile(payload.conversationId, { status: 'resolved' })
    refetchCounts()
  }, [patchAndReconcile, refetchCounts])

  /** Phase 27 — handler for the dedicated 'conversation:ai-pause-updated' socket
   *  event emitted by the backend's manual pause/resume endpoint.
   *  Phase 32 — also syncs assignedUser because pause/resume now manages it. */
  const handleAiPauseUpdated = useCallback((payload: SocketAiPauseUpdated) => {
    const patch: Partial<Conversation> = { aiPausedUntil: payload.aiPausedUntil }
    if (payload.assignedUser !== undefined) {
      patch.assignedUser = payload.assignedUser ?? undefined
    }
    // Phase 33c — a phantom-confirmation handoff rides this same event and sets
    // hasRecentAnomaly so the "Verificar" badge appears without a refetch.
    if (payload.hasRecentAnomaly !== undefined) {
      patch.hasRecentAnomaly = payload.hasRecentAnomaly
    }

    // SCRUM-561 — membership branch, mirroring handleNewMessage.
    //
    // `patchConv` is `prev.map(...)`: a NO-OP when the conversation isn't in
    // the loaded list. Under the "Pendentes" filter — the very tab this feature
    // drives the operator to — a conversation that is still `open` is not in
    // the list, so patching it rendered nothing at all. The fix has to FETCH.
    if (!loadedConvIds.current.has(payload.conversationId)) {
      fetchAndPrependConversation(payload.conversationId)
    } else {
      patchAndReconcile(payload.conversationId, patch)
    }

    // SCRUM-526 — the row badge above was already handled; the HEADER indicator
    // and its filter toggle read `needsReviewCount`, which nothing was updating.
    // Only a handoff moves that number: a manual pause/resume carries no
    // `hasRecentAnomaly` and leaves both counters untouched, so don't spend a
    // request on it.
    if (payload.hasRecentAnomaly !== undefined) {
      refetchCounts()
    }
  }, [patchAndReconcile, fetchAndPrependConversation, refetchCounts])

  /**
   * SCRUM-562 — dedicated status event from `applyStatusTransition`.
   *
   * Status changes emitted NO socket at all before: resolving a conversation
   * was invisible to other operators and to the same user's other tabs.
   */
  const handleStatusUpdated = useCallback((payload: SocketConversationStatusUpdated) => {
    if (!loadedConvIds.current.has(payload.conversationId)) {
      // Not loaded — it may now BELONG in the active filter (open → pending
      // while sitting on the "Pendentes" tab). Fetch and let the predicate decide.
      fetchAndPrependConversation(payload.conversationId)
    } else {
      patchAndReconcile(payload.conversationId, { status: payload.status })
    }
    // Tab badges are server-authoritative; a status flip moves them.
    refetchCounts()
  }, [patchAndReconcile, fetchAndPrependConversation, refetchCounts])

  const markAsRead = useCallback((conversationId: string) => {
    patchConv(conversationId, { unreadCount: 0 })
    conversationsApi.markAsRead(conversationId).catch(() => { /* best-effort */ })
  }, [patchConv])

  // ── API actions ────────────────────────────────────────────────────────────

  // ── Ações locais: reconciliar, não só patchar ──────────────────────────────
  //
  // Toda ação abaixo muda um campo que o filtro ativo usa, então precisa passar
  // por `patchAndReconcile` — `patchConv` é `prev.map`, que atualiza a linha e
  // a deixa visível num filtro que ela deixou de satisfazer.
  //
  // Achado no UAT: operador em "Abertas" muda o status para Pendente e a linha
  // FICA, exibindo o badge "Pendente" dentro da aba "Abertas". Só sumia depois
  // de um refetch. A evicção existia, mas só no caminho do SOCKET — e depender
  // do socket dar a volta para corrigir a própria aba que agiu é frágil: em
  // qualquer hipótese de perda ou atraso do evento, o operador fica olhando um
  // estado plausível e errado.
  //
  // Fora daqui de propósito: `markAsRead` (evictar a conversa que a pessoa
  // acabou de abrir, sob o filtro "não lidas", seria hostil) e as tags, cujo
  // caminho de patch é próprio.

  // F10 (SCRUM-882): `dealOutcome` opcional só com `resolved` — fecha o registro-alvo
  // da conversa antes de resolver; omitido = "sem decisão" (registro segue aberto).
  const updateStatus = useCallback(async (id: string, status: 'resolved' | 'open' | 'pending', dealOutcome?: DealOutcomeInput) => {
    const { data } = await conversationsApi.updateStatus(id, status, dealOutcome)
    patchAndReconcile(id, { status: data.status })
    return data
  }, [patchAndReconcile])

  const assignUser = useCallback(async (id: string, user: User | null) => {
    await conversationsApi.assign(id, user?.id ?? null)
    patchAndReconcile(id, { assignedUser: user ?? undefined })
  }, [patchAndReconcile])

  const transferUser = useCallback(async (id: string, user: User) => {
    await conversationsApi.transfer(id, user.id)
    patchAndReconcile(id, { assignedUser: user })
  }, [patchAndReconcile])

  const addTag = useCallback(async (id: string, tag: Tag) => {
    await conversationsApi.addTag(id, tag.id)
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c
        const existing = c.tags ?? []
        if (existing.find((t) => t.id === tag.id)) return c
        return { ...c, tags: [...existing, tag] }
      })
    )
  }, [])

  const removeTag = useCallback(async (id: string, tagId: string) => {
    await conversationsApi.removeTag(id, tagId)
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, tags: (c.tags ?? []).filter((t) => t.id !== tagId) } : c
      )
    )
  }, [])

  const archiveConversation = useCallback(async (id: string) => {
    await conversationsApi.archive(id)
    patchAndReconcile(id, { status: 'abandoned' })
  }, [patchAndReconcile])

  /**
   * Phase 27 — manually pause/resume the WhatsApp AI for one conversation.
   * Pass `null` to resume immediately, `INDEFINITE_PAUSE_ISO` for pause
   * indefinitely, or any future ISO timestamp.
   *
   * Optimistically patches the local state, then syncs with the backend.
   * Failures roll back to the previous value so the UI never shows a
   * state that doesn't exist server-side.
   */
  const setAiPause = useCallback(async (id: string, pauseUntil: string | null) => {
    let previous: string | null | undefined
    setConversations((prev) => {
      const target = prev.find((c) => c.id === id)
      previous = target?.aiPausedUntil ?? null
      return prev.map((c) => (c.id === id ? { ...c, aiPausedUntil: pauseUntil } : c))
    })
    try {
      await conversationsApi.setAiPause(id, pauseUntil)
      // Reconciliar só DEPOIS da confirmação, não no patch otimista. Se a
      // evicção acontecesse antes e a requisição falhasse, o rollback via
      // `prev.map` seria no-op numa linha que já saiu da lista — o operador
      // veria a conversa desaparecer para sempre por causa de um 500.
      patchAndReconcile(id, { aiPausedUntil: pauseUntil })
    } catch (err) {
      // Rollback on failure
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, aiPausedUntil: previous ?? null } : c))
      )
      throw err
    }
  }, [patchAndReconcile])

  /**
   * Phase 34 — "Intervir agora": server-authoritative pause. The backend
   * computes the window from the agent's configured ai_handoff_pause_minutes
   * (with org/default fallback) instead of the frontend hardcoding it. We
   * apply the resolved aiPausedUntil from the response; the dedicated
   * 'conversation:ai-pause-updated' socket event also lands and keeps the
   * active conversation in lockstep.
   */
  const interveneAi = useCallback(async (id: string) => {
    const r = await conversationsApi.interveneAiDefault(id)
    const until = (r.data as { aiPausedUntil?: string | null }).aiPausedUntil ?? null
    patchAndReconcile(id, { aiPausedUntil: until })
    return until
  }, [patchAndReconcile])

  // 28/09 — eventos perdidos deixavam a lista errada até recarregar a página:
  // ao reconectar o socket (queda de rede, sono do notebook) e ao voltar para
  // a aba depois de um tempo, a lista é lida de novo. A primeira conexão não
  // conta — a carga inicial já cuida dela.
  // 12/11 (auditoria do Dashboard): `conversation:read` (alguém leu, nesta ou em outra aba) zera o
  // chip da linha; `conversation:reopened` (o cliente voltou) muda o status e as contagens das abas.
  useEffect(() => {
    const socket = connectSocket()
    const lida = (p: { conversationId?: string }) => { if (p?.conversationId) patchConv(p.conversationId, { unreadCount: 0 }) }
    const reaberta = (p: { conversationId?: string }) => {
      if (!p?.conversationId) return
      if (loadedConvIds.current.has(p.conversationId)) patchAndReconcile(p.conversationId, { status: 'open' })
      else fetchAndPrependConversation(p.conversationId)
      refetchCounts()
    }
    socket.on('conversation:read', lida)
    socket.on('conversation:reopened', reaberta)
    return () => {
      socket.off('conversation:read', lida)
      socket.off('conversation:reopened', reaberta)
    }
  }, [patchConv, patchAndReconcile, fetchAndPrependConversation, refetchCounts])

  useEffect(() => {
    const socket = connectSocket()
    const aoReconectar = () => { if (initialLoadDone.current) void fetchConversations() }
    socket.on('connect', aoReconectar)
    let escondidaDesde: number | null = null
    const aoMudarVisibilidade = () => {
      if (document.hidden) { escondidaDesde = Date.now(); return }
      if (escondidaDesde !== null && Date.now() - escondidaDesde > VOLTA_DA_ABA_MS && initialLoadDone.current) {
        void fetchConversations()
      }
      escondidaDesde = null
    }
    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    return () => {
      socket.off('connect', aoReconectar)
      document.removeEventListener('visibilitychange', aoMudarVisibilidade)
    }
  }, [fetchConversations])

  return {
    conversations,
    filaIncompleta,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    statusCounts,
    needsReviewCount,
    pendingCounts,
    error,
    refetch: fetchConversations,
    refetchCounts,
    handleNewMessage,
    handleAssigned,
    handleResolved,
    handleAiPauseUpdated,
    handleStatusUpdated,
    markAsRead,
    updateStatus,
    assignUser,
    transferUser,
    addTag,
    removeTag,
    archiveConversation,
    setAiPause,
    interveneAi,
    patchConv,
    aplicarJanela,
  }
}
