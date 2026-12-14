import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { MessageSquarePlus } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'

import { ConversationList } from '@/components/conversations/ConversationList/ConversationList'
import { ChatWindow } from '@/components/conversations/ChatWindow/ChatWindow'
import { ContactPanel } from '@/components/conversations/ContactPanel/ContactPanel'
import { PainelLateralComContexto } from '@/components/genui/superficies/PainelDeContexto'
import { MobilePageHeader } from '@/components/layout/MobilePageHeader'
import { CabecalhoDaFila } from '@/components/conversations/ConversationList/CabecalhoDaFila'
import { ordenarMinhas } from '@/components/conversations/ConversationList/ordenarMinhas'
import { NewConversationModal } from '@/components/conversations/NewConversationModal'
import { Fab } from '@/components/common/Fab'
import { donoDoEvento, estadoDaIA, type EventoDeAtribuicao } from '@/lib/conversationSignals'
import { useLinhasDaIA } from '@/hooks/useLinhasComIA'
import { chaveDosFiltros, ehFila, escreverFiltros, lerFiltros } from '@/lib/filtrosDaInbox'
import { conversationMatchesFilters } from '@/lib/conversationFilterPredicate'
import { pedirResolver } from '@/lib/conversationActions'
import { useConversations } from '@/hooks/useConversations'
import { useConversationFromUrl } from '@/hooks/useConversationFromUrl'
import { useSocket } from '@/hooks/useSocket'
import { connectSocket, joinConversation, leaveConversation } from '@/services/socket'
import { contactsApi, conversationsApi } from '@/services/api'
import { useToast } from '@/hooks/useToast'
import { useTagsAndUsers } from '@/hooks/useTagsAndUsers'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useListScrollMemory } from '@/hooks/useListScrollMemory'
import { useAuth } from '@/contexts/AuthContext'
import { getApiErrorMessage } from '@/lib/utils'
import { useDealPanel } from '@/contexts/DealPanelContext'
import { isAdminTier } from '@/lib/roleHelpers'
import { haSobreposicaoAberta } from '@/lib/sobreposicaoAberta'
import { aplicarNaConversa, useMudancaDeEtiqueta } from '@/lib/etiquetasAoVivo'
import { janelaMaisRecente, sincronizarRelogio } from '@/lib/janela'
import type {
  Conversation, ConversationFilters,
  SocketAiPauseUpdated, SocketConversationStatusUpdated, SocketMessageNew, SocketMessageStatus,
  Tag, User, DealOutcomeInput, JanelaDaConversa } from '@/types'
import { useEstadoNaUrl, lerBool, escreverBool } from '@/hooks/useEstadoNaUrl'
import { SupportReportProvider } from '@/components/support/SupportReportContext'
import { FolhaDoChamadoNoCelular, PainelDoContatoOuChamado } from '@/components/support/ReportTicketPanel'
import { ColunaQueCedeAoChamado } from '@/components/support/ColunaQueCedeAoChamado'

// SCRUM-1253 (PO, 06/10): abaixo de 1280 px o painel do contato nasce
// recolhido (abre pelo botão de informações) — com lista e painel fixos o chat
// ficava com ~370 px em 1100. Intercom e Front fazem igual.
const LARGURA_PAINEL_ABERTO = 1280
const painelCabe = () => window.innerWidth >= LARGURA_PAINEL_ABERTO


export function ConversationsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null)
  // SCRUM-1253: o chat aberto também perde/atualiza a etiqueta na hora.
  useMudancaDeEtiqueta((m) => setActiveConversation((c) => (c ? aplicarNaConversa(c, m) : c)))
  const [infoOpen, setInfoOpen]     = useState(false)
  // SCRUM-1253 (PO, 11/10): o painel do contato abre por padrão, mas se a
  // pessoa o fecha ele continua fechado ao trocar de conversa. A escolha mora
  // no endereço (`contato-fechado=1`, regra do PO) — vale ao trocar de
  // conversa, recarregar e voltar; sair de Conversas e voltar reabre.
  // Só no computador: no celular o painel é uma folha por cima do chat.
  const [contatoFechado, setContatoFechado] = useEstadoNaUrl<boolean>('contato-fechado', { padrao: false, ler: lerBool, escrever: escreverBool })
  const [newConversationOpen, setNewConversationOpen] = useState(false)
  const openNewConversation = useCallback(() => setNewConversationOpen(true), [])
  // PL-1-1 (P12/P14): a caixa de entrada abria com o período "Hoje" ligado por
  // padrão — um filtro que o operador não escolheu e que esconde tudo que
  // chegou ontem. Num tenant sem mensagem hoje, a inbox nasce vazia. Intercom,
  // Front e Zendesk abrem a caixa com as conversas em aberto, sem recorte de
  // data; o chip de período continua disponível para quem quiser recortar.
  // 28/09 — aba e filtros vivem na URL (regra do PO): recarregar ou voltar
  // devolve a mesma lista. A chave só muda com os filtros, não com o `?id=`
  // da conversa aberta — abrir uma conversa não relê a lista.
  const chaveFiltros = chaveDosFiltros(searchParams)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filters = useMemo(() => lerFiltros(searchParams), [chaveFiltros])
  const setFilters = useCallback((up: ConversationFilters | ((f: ConversationFilters) => ConversationFilters)) => {
    setSearchParams((prev) => {
      const atual = lerFiltros(prev)
      return escreverFiltros(prev, typeof up === 'function' ? up(atual) : up)
    }, { replace: true })
  }, [setSearchParams])

  const { tags: allTags, users: allUsers, createTag, deleteTag } = useTagsAndUsers()
  const { toast } = useToast()
  const isMobile = useIsMobile()
  const { user } = useAuth()

  // Persists the conversation list's scrollTop across the mobile mount/unmount
  // cycle (list ↔ chat). Without this, tapping an old conversation and then
  // hitting back used to drop the user at the top of the list — which they
  // reported on 2026-05-09 as "barra volta para o início". SCRUM-1068:
  // upgraded from a plain useRef to useListScrollMemory, which survives
  // even a full unmount of this page (not just the list↔chat toggle).
  const listScrollPosRef = useListScrollMemory('conversations-list')

  // True once handleSelectConversation itself pushed the history entry for
  // the open conversation (mobile only). False when the conversation came
  // from a deep link (?id= already in the URL on mount) — in that case
  // there's no "list" entry underneath to pop back to, so the back button
  // must navigate there explicitly instead of history.back()-ing out of the
  // app entirely.
  const openedViaPushRef = useRef(false)

  const {
    conversations, filaIncompleta, loading, loadingMore, hasMore, loadMore, statusCounts, needsReviewCount, pendingCounts,
    error: erroDaLista, refetch: recarregarLista,
    handleNewMessage, handleAssigned, handleResolved, handleAiPauseUpdated, handleStatusUpdated, markAsRead,
    updateStatus, assignUser, transferUser,
    addTag, removeTag, archiveConversation, setAiPause, interveneAi, aplicarJanela,
  } = useConversations(filters)
  // SCRUM-JANELA — a `janela` que chega (socket) só entra na conversa aberta se
  // não for mais velha que a da tela: um evento atrasado travava o composer.
  const aplicarJanelaNaAberta = useCallback((id: string, janela: JanelaDaConversa) => {
    setActiveConversation((prev) => {
      if (prev?.id !== id) return prev
      const escolhida = janelaMaisRecente(prev.janela, janela)
      return escolhida === prev.janela ? prev : { ...prev, janela: escolhida }
    })
  }, [])
  const linhasDaIA = useLinhasDaIA()

  // Ações que os atalhos globais chamam: a referência é trocada a cada render
  // (o ouvinte do teclado é registrado uma vez e leria versões velhas).
  const assumirRef = useRef<((conv: Conversation) => void) | null>(null)
  const activeIdParaPular = activeConversation?.id
  useEffect(() => {
    if (pularAposResolverRef.current && pularAposResolverRef.current.id !== activeIdParaPular) pularAposResolverRef.current = null
  }, [activeIdParaPular])
  // Tecla E: resolve PELO MESMO fluxo do botão (pede o desfecho) e, quando a
  // resolução acontecer, vai para a conversa que era a próxima ao apertar.
  const pularAposResolverRef = useRef<{ id: string; proximaId: string | null } | null>(null)

  // Sticky active conversation — keep the OPEN conversation in the list even
  // after its status stops matching the active tab (e.g. moved to "Pendente"
  // while viewing "Abertas"), until the operator opens another one. Prevents
  // the list and the open chat from silently disagreeing (orphaned selection).
  // The server list is already status-filtered, so the only rows that fall out
  // of the active tab are ones changed locally — we drop those and re-add just
  // the active one, flagged off-filter (dimmed + status pill).
  // Revisão 11/10 — "pendentes primeiro" em Minhas só reordena a 1ª carga (ver
  // ordenarMinhas). Guardamos os ids dela no fim de cada carregamento (padrão
  // "ajustar estado no render", sem efeito e sem quadro com a ordem errada).
  const [idsDaPrimeiraCarga, setIdsDaPrimeiraCarga] = useState<ReadonlySet<string>>(() => new Set())
  const [carregavaAntes, setCarregavaAntes] = useState(loading)
  if (carregavaAntes !== loading) {
    setCarregavaAntes(loading)
    if (!loading) setIdsDaPrimeiraCarga(new Set(conversations.map((c) => c.id)))
  }

  const { visibleConversations, offFilterId } = useMemo(() => {
    const statusFilter = filters.status
    const matches = (c: Conversation) =>
      !statusFilter || statusFilter === 'all' || c.status === statusFilter
    const list = conversations.filter(matches)
    let offFilterId: string | null = null
    const active = activeConversation
    // Sticky: if the OPEN conversation isn't in the filtered list because its
    // status no longer matches the active tab, keep it visible (flagged
    // off-filter). Use the freshest copy from the list if still loaded, else
    // the activeConversation state itself — so it persists even if the list
    // was refetched without it.
    // 28/09: vale para QUALQUER filtro, não só status — em "Fila", assumir
    // (R) tirava a conversa aberta da lista e o J/K perdia a posição. Só não
    // entra a conversa que cabe no filtro e apenas não foi carregada ainda.
    if (active && !list.some((c) => c.id === active.id)) {
      const row = conversations.find((c) => c.id === active.id) ?? active
      if (!matches(row) || !conversationMatchesFilters(row, filters, (user ?? null) as User | null)) {
        offFilterId = active.id
        const origIdx = conversations.findIndex((c) => c.id === active.id)
        if (origIdx >= 0) {
          const insertAt = conversations.slice(0, origIdx).filter(matches).length
          list.splice(insertAt, 0, row)
        } else {
          list.unshift(row)
        }
      }
    }
    // Fila (decisão do PO, 28/09): quem espera há mais tempo primeiro. A espera
    // conta da última mensagem (o "esperando desde" exato é o P1 do SCRUM-1161).
    if (ehFila(filters)) {
      list.sort((a, b) => new Date(a.lastMessageAt).getTime() - new Date(b.lastMessageAt).getTime())
    }
    // SCRUM-1253 (PO, 06/10 — D11): em "Minhas", as pendentes (aguardando você) primeiro, a
    // que espera há mais tempo no topo; o resto segue a ordem do servidor.
    if (filters.assignedTo === 'me') list.splice(0, list.length, ...ordenarMinhas(list, idsDaPrimeiraCarga))
    return { visibleConversations: list, offFilterId }
  }, [conversations, filters, activeConversation, user, idsDaPrimeiraCarga])

  // 12/11 (auditoria do Dashboard): mensagem do cliente que chega na conversa ABERTA (aba visível)
  // já foi vista — marca como lida. Antes ela contava como não lida no menu até sair e voltar.
  // Uma vez por rajada: `message:new` e `conversation:updated` chegam juntos.
  const leituraAutomatica = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lerSeAberta = useCallback((payload: SocketMessageNew) => {
    if (payload?.message?.direction !== 'inbound' || activeConversation?.id !== payload.conversationId) return
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    if (leituraAutomatica.current) clearTimeout(leituraAutomatica.current)
    leituraAutomatica.current = setTimeout(() => { leituraAutomatica.current = null; markAsRead(payload.conversationId) }, 800)
  }, [activeConversation?.id, markAsRead])
  useEffect(() => () => { if (leituraAutomatica.current) clearTimeout(leituraAutomatica.current) }, [])

  // ── Socket.IO real-time ────────────────────────────────────────────────────
  useSocket({
    // SCRUM-JANELA — uma falha pode mudar a janela (131047, template que falhou):
    // o evento traz o estado novo para a lista e para a conversa aberta.
    onMessageStatus: useCallback((payload: SocketMessageStatus) => {
      if (!payload.janela || !payload.conversationId) return
      sincronizarRelogio(payload.janela)
      const { conversationId, janela } = payload
      // Evento atrasado não volta o estado (só aplica se não for mais velho).
      aplicarJanela(conversationId, janela)
      aplicarJanelaNaAberta(conversationId, janela)
    }, [aplicarJanela, aplicarJanelaNaAberta]),

    onMessageNew: useCallback((payload: SocketMessageNew) => {
      handleNewMessage(payload)
      lerSeAberta(payload)
      // Phase 32 — outbound human messages now carry aiPausedUntil +
      // assignedUser via the same event. Mirror onto activeConversation so
      // the header pill flips state without a refetch.
      if (activeConversation?.id === payload.conversationId) {
        const patch: Partial<Conversation> = {}
        if (payload.aiPausedUntil !== undefined) patch.aiPausedUntil = payload.aiPausedUntil
        if (payload.assignedUser !== undefined) patch.assignedUser = payload.assignedUser ?? undefined
        // SCRUM-JANELA — a janela vem pronta do servidor; o composer não deduz mais pelo autor.
        // Só se não for mais velha que a da tela (evento fora de ordem).
        if (payload.janela) aplicarJanelaNaAberta(payload.conversationId, payload.janela)
        if (Object.keys(patch).length > 0) syncActive(payload.conversationId, patch)
        // Also mirror lastMessageAt, otherwise the 24h-window calc in
        // ChatWindow compares against a stale timestamp while the chat
        // stays open (bug: window shows closed right after a fresh
        // message). Compared against `prev` inside the updater — not the
        // closured `activeConversation`, which can itself be stale here —
        // and only applied if strictly newer, so an out-of-order socket
        // delivery (reconnect replay, racing emits) can't regress it.
        if (payload.message) {
          const sentAt = payload.message.sentAt
          setActiveConversation((prev) =>
            prev?.id === payload.conversationId && new Date(sentAt).getTime() > new Date(prev.lastMessageAt).getTime()
              ? { ...prev, lastMessageAt: sentAt }
              : prev
          )
        }
      }
    }, [handleNewMessage, activeConversation?.id, lerSeAberta, aplicarJanelaNaAberta]),


    onConversationResolved: useCallback((payload: { conversationId: string }) => {
      handleResolved(payload)
      if (activeConversation?.id === payload.conversationId) {
        setActiveConversation((prev) => prev ? { ...prev, status: 'resolved' } : null)
      }
    }, [handleResolved, activeConversation?.id]),

    onConversationAssigned: useCallback((payload: EventoDeAtribuicao) => {
      handleAssigned(payload)
      const dono = donoDoEvento(payload)
      if (dono !== undefined && activeConversation?.id === payload.conversationId) {
        setActiveConversation((prev) =>
          prev ? { ...prev, assignedUser: dono ?? undefined } : null
        )
      }
    }, [handleAssigned, activeConversation?.id]),

    // Sidebar updates (conversation:updated replaces tenant-wide message:new for list)
    onConversationUpdated: useCallback((payload: SocketMessageNew) => {
      handleNewMessage(payload)
      lerSeAberta(payload)
      // Phase 32 — same as onMessageNew: keep activeConversation in lockstep
      // with the latest pause + assignment so the header pill is correct.
      if (activeConversation?.id === payload.conversationId) {
        const patch: Partial<Conversation> = {}
        if (payload.aiPausedUntil !== undefined) patch.aiPausedUntil = payload.aiPausedUntil
        if (payload.assignedUser !== undefined) patch.assignedUser = payload.assignedUser ?? undefined
        // SCRUM-JANELA — a janela vem pronta do servidor; o composer não deduz mais pelo autor.
        // Só se não for mais velha que a da tela (evento fora de ordem).
        if (payload.janela) aplicarJanelaNaAberta(payload.conversationId, payload.janela)
        if (Object.keys(patch).length > 0) syncActive(payload.conversationId, patch)
        // Also mirror lastMessageAt — see onMessageNew above for why and
        // for the out-of-order-delivery guard.
        if (payload.message) {
          const sentAt = payload.message.sentAt
          setActiveConversation((prev) =>
            prev?.id === payload.conversationId && new Date(sentAt).getTime() > new Date(prev.lastMessageAt).getTime()
              ? { ...prev, lastMessageAt: sentAt }
              : prev
          )
        }
      }
    }, [handleNewMessage, activeConversation?.id, lerSeAberta, aplicarJanelaNaAberta]),

    // Phase 27 — AI handoff pause/resume from another tab or operator. Keeps
    // the in-memory list in sync so opening that conversation later shows the
    // correct banner state without a fetch.
    // SCRUM-562 — status changed server-side (manual endpoint or the AI guard's
    // move to `pending`). The list half is handled inside the hook; here we only
    // keep the open conversation's header in lockstep.
    onConversationStatusUpdated: useCallback((payload: SocketConversationStatusUpdated) => {
      handleStatusUpdated(payload)
      if (activeConversation?.id === payload.conversationId) {
        syncActive(payload.conversationId, { status: payload.status })
      }
    }, [handleStatusUpdated, activeConversation?.id]),

    onConversationAiPauseUpdated: useCallback((payload: SocketAiPauseUpdated) => {
      handleAiPauseUpdated(payload)
      if (activeConversation?.id === payload.conversationId) {
        // Phase 32 — pause/resume now also moves the assignment, so propagate
        // both fields onto the active row to keep the header pill consistent.
        const patch: Partial<Conversation> = { aiPausedUntil: payload.aiPausedUntil }
        if (payload.assignedUser !== undefined) {
          patch.assignedUser = payload.assignedUser ?? undefined
        }
        // Phase 33c — mirror the anomaly flag onto the open conversation too.
        if (payload.hasRecentAnomaly !== undefined) {
          patch.hasRecentAnomaly = payload.hasRecentAnomaly
        }
        syncActive(payload.conversationId, patch)
      }
    }, [handleAiPauseUpdated, activeConversation?.id]),
  })

  // ── Helpers to sync activeConversation with list state ────────────────────
  const syncActive = useCallback((id: string, patch: Partial<Conversation>) => {
    setActiveConversation((prev) => prev?.id === id ? { ...prev, ...patch } : prev)
  }, [])

  // O backend avisa `contact:updated` quando a situação ou as etiquetas do
  // contato mudam (inclusive pelo Agente IA). Sem ouvir o evento, a ficha da
  // conversa aberta seguia com a situação antiga até recarregar a página.
  const activeContactId = activeConversation?.contact?.id
  useEffect(() => {
    if (!activeContactId) return
    const socket = connectSocket()
    const onContactUpdated = (p: { contactId?: string }) => {
      if (p?.contactId !== activeContactId) return
      contactsApi.get(activeContactId).then((res) => {
        setActiveConversation((prev) => prev?.contact?.id === activeContactId
          ? { ...prev, contact: { ...prev.contact, ...res.data } }
          : prev)
      }).catch(() => { /* a ficha segue com o último dado conhecido */ })
    }
    socket.on('contact:updated', onContactUpdated)
    return () => { socket.off('contact:updated', onContactUpdated) }
  }, [activeContactId])

  // ── Actions ────────────────────────────────────────────────────────────────

  // Join/leave WebSocket rooms when active conversation changes
  const prevActiveIdRef = useRef<string | null>(null)
  useEffect(() => {
    const prevId = prevActiveIdRef.current
    const newId = activeConversation?.id ?? null
    if (prevId === newId) return
    if (prevId) leaveConversation(prevId)
    if (newId) joinConversation(newId)
    prevActiveIdRef.current = newId
    return () => { if (newId) leaveConversation(newId) }
  }, [activeConversation?.id])

  const handleSelectConversation = (conv: Conversation) => {
    setActiveConversation(conv)
    // Em desktop o ContactPanel e' uma coluna lateral persistente — abrir
    // junto com a conversa e' o comportamento esperado. Em mobile o painel
    // sobrepoe o chat; deve aparecer so quando o usuario aciona via menu.
    if (!isMobile && painelCabe() && !contatoFechado) setInfoOpen(true)
    markAsRead(conv.id)
    // No mobile, lista e chat são telas alternadas — abrir uma conversa
    // precisa empilhar uma entrada de histórico própria (replace: false),
    // senão o gesto/botão de voltar do navegador pula direto pra tela
    // anterior à lista (ex. Home) em vez de fechar o chat primeiro. No
    // desktop lista+chat convivem na mesma tela, então mantém replace
    // (comportamento inalterado).
    // 28/09: troca só o `id` — antes `setSearchParams({ id })` apagava os
    // outros parâmetros (filtros, e o `?deal=` da ficha de negócio aberta).
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('id', conv.id)
      return next
    }, { replace: !isMobile })
    openedViaPushRef.current = isMobile
  }

  // B2 (SCRUM-928) — a aba "Conversas" da ficha do negócio (aberta como
  // painel, por cima desta página) precisa trocar a conversa ativa SEM
  // navegar (`navigate('/conversations?id=')` não funcionaria: o `?id=` só é
  // lido uma vez, no mount — mesma classe de bug do `?pipeline=` da
  // ContactsPage). Registra um abridor direto no DealPanelContext enquanto
  // esta página está montada; a ficha chama `openConversationBeside(id)`.
  const { registerConversationOpener } = useDealPanel()
  useEffect(() => {
    registerConversationOpener((conversationId) => {
      const match = conversations.find((c) => c.id === conversationId)
      if (match) { handleSelectConversation(match); return }
      conversationsApi.get(conversationId)
        .then((res) => handleSelectConversation(res.data))
        .catch(() => toast('Não foi possível abrir essa conversa.', 'error'))
    })
    return () => registerConversationOpener(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations])

  // Conversa aberta ↔ `?id=` (hook): link externo, reload e navegação interna
  // (ex.: "Nova conversa" → `/conversations?id=<id>` estando nesta página). Se a
  // conversa não está na lista (fora do filtro de período, ou recém-criada),
  // busca por id e limpa o filtro de período para ela aparecer na lista também.
  useConversationFromUrl({
    urlId: searchParams.get('id'),
    conversations,
    loading,
    activeId: activeConversation?.id ?? null,
    onFoundInList: (match) => {
      setActiveConversation(match)
      if (!isMobile && painelCabe() && !contatoFechado) setInfoOpen(true)
    },
    onFetched: (conv) => {
      setActiveConversation(conv)
      if (!isMobile && painelCabe() && !contatoFechado) setInfoOpen(true)
      setFilters((f) => ({ ...f, startDate: undefined, endDate: undefined }))
    },
    fetchById: (id) => conversationsApi.get(id).then((r) => r.data),
  })

  // Symmetric to the URL sync above: whenever `?id` is gone from the
  // URL — via the mobile back gesture/browser-back button (popstate) or the
  // header's back button (navigate(-1), see handleMobileBack) — close the
  // open conversation to match. This is what makes "voltar" a single code
  // path instead of two (URL state vs. imperative setActiveConversation).
  useEffect(() => {
    if (searchParams.get('id')) return
    if (!activeConversation) return
    setActiveConversation(null)
    setInfoOpen(false)
  }, [searchParams, activeConversation])

  // Tells the ConversationActivitySection to refetch its timeline. We dispatch
  // a CustomEvent rather than threading a ref through several layers because
  // the panel may be unmounted (mobile drawer closed) when the action runs;
  // the listener attaches/detaches on its own mount and a missed event is
  // harmless (the panel does a fresh fetch on next mount). Backend doesn't
  // emit socket events for tag/status/assign writes, so without this the
  // operator's own actions wouldn't show up live.
  const invalidateActivity = useCallback((convId: string) => {
    window.dispatchEvent(
      new CustomEvent('oryon:activity-invalidate', { detail: { conversationId: convId } }),
    )
  }, [])

  /** Devolve `false` quando falha (o popover de desfecho fica aberto). */
  const handleStatusChange = async (id: string, status: 'open' | 'pending' | 'resolved', dealOutcome?: DealOutcomeInput): Promise<boolean> => {
    const rawBefore = conversations.find((c) => c.id === id)?.status
    // 'abandoned' não é um destino do seletor: só desfazemos entre os 3 do fluxo.
    const statusBefore = rawBefore === 'open' || rawBefore === 'pending' || rawBefore === 'resolved' ? rawBefore : undefined
    // 28/09: falha avisa (antes a tecla E virava rejeição sem tratamento).
    try {
      await updateStatus(id, status, dealOutcome)
    } catch (err) {
      if (pularAposResolverRef.current?.id === id) pularAposResolverRef.current = null
      toast(getApiErrorMessage(err, 'Não foi possível mudar o status da conversa.'), 'error')
      return false
    }
    syncActive(id, { status })
    invalidateActivity(id)
    const pular = pularAposResolverRef.current
    if (status === 'resolved' && pular?.id === id) {
      pularAposResolverRef.current = null
      const proxima = pular.proximaId ? shortcutsRef.current.conversations.find((c) => c.id === pular.proximaId) : null
      if (proxima) handleSelectConversation(proxima)
    }
    const msg =
      status === 'resolved' ? (dealOutcome ? 'Conversa resolvida · desfecho registrado ✓' : 'Conversa resolvida ✓')
        : status === 'pending' ? 'Conversa marcada como pendente'
          : 'Conversa marcada como aberta'
    // PL-3-2 (P7): mudar status é reversível e de 1 clique (ou 1 tecla, "E"),
    // então não confirma — mas precisa de saída. O board de Funis já usa este
    // padrão em `PipelineBoardTab`; aqui o toast só informava. Sem "Desfazer"
    // quando houve desfecho de negócio: aí a reversão não é só de status.
    const previous = statusBefore
    if (!dealOutcome && previous && previous !== status) {
      toast(msg, 'success', {
        label: 'Desfazer',
        onClick: () => {
          void updateStatus(id, previous)
            .then(() => { syncActive(id, { status: previous }); invalidateActivity(id) })
            .catch(() => toast('Não foi possível desfazer.', 'error'))
        },
      }, 8000)
      return true
    }
    toast(msg, 'success')
    return true
  }

  const handleAssign = async (convId: string, user: User | null) => {
    try {
      await assignUser(convId, user)
      syncActive(convId, { assignedUser: user ?? undefined })
      invalidateActivity(convId)
      toast(
        user ? `Atribuído para ${user.firstName} ${user.lastName}` : 'Atribuição removida',
        'success'
      )
    } catch (err) {
      // Surface the backend reason (TenantExceptionFilter writes a human-readable
      // message) instead of failing silently. The "sem acesso" case usually means
      // the TARGET user isn't allowed on this conversation's WhatsApp line.
      const raw = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
      const msg = Array.isArray(raw) ? raw[0] : raw
      toast(msg || 'Não foi possível atribuir a conversa', 'error')
    }
  }

  // ── Atalhos de teclado (triagem estilo Front/Gmail) ────────────────────────
  // J/K navegam na lista, E resolve e pula p/ a próxima, R atribui a mim.
  // Só em desktop e nunca enquanto o foco está num campo de texto — a regra
  // é: digitar mensagem SEMPRE vence atalho.
  // J/K navigate the VISIBLE list (incl. the sticky off-filter active one) so
  // keyboard nav matches exactly what's on screen.
  const shortcutsRef = useRef({ conversations: visibleConversations, activeConversation })
  shortcutsRef.current = { conversations: visibleConversations, activeConversation }

  useEffect(() => {
    if (isMobile) return
    const isTyping = (el: EventTarget | null) => {
      const t = el as HTMLElement | null
      if (!t) return false
      const tag = t.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable
    }

    // Mantém o item selecionado visível enquanto o usuário navega por J/K —
    // sem isso o cursor "desce" mas a lista não acompanha e o operador se
    // perde. block:'nearest' rola o mínimo necessário (sem salto de âncora).
    const scrollToConv = (id: string) => {
      requestAnimationFrame(() => {
        document
          .querySelector(`[data-conv-id="${CSS.escape(id)}"]`)
          ?.scrollIntoView({ block: 'nearest' })
      })
    }

    const handler = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      const key = e.key.toLowerCase()
      if (!['j', 'k', 'e', 'r'].includes(key)) return
      if (haSobreposicaoAberta()) return

      const { conversations: list, activeConversation: active } = shortcutsRef.current
      if (list.length === 0) return
      const idx = active ? list.findIndex((c) => c.id === active.id) : -1

      if (key === 'j' || key === 'k') {
        e.preventDefault()
        const next = key === 'j'
          ? list[Math.min(list.length - 1, idx + 1)]
          : list[Math.max(0, idx <= 0 ? 0 : idx - 1)]
        if (next && next.id !== active?.id) {
          handleSelectConversation(next)
          scrollToConv(next.id)
        }
        return
      }

      if (!active) return

      if (key === 'e') {
        e.preventDefault()
        const next = list[idx + 1] ?? list[idx - 1]
        const proximaId = next && next.id !== active.id ? next.id : null
        if (active.status === 'resolved') {
          // Já resolvida: só segue para a próxima.
          if (next && proximaId) { handleSelectConversation(next); scrollToConv(next.id) }
          return
        }
        // 28/09 (decisão do PO): E pede o desfecho do negócio como o botão
        // Resolver — antes resolvia direto e pulava o desfecho.
        pularAposResolverRef.current = { id: active.id, proximaId }
        pedirResolver(active.id)
        return
      }

      if (key === 'r') {
        e.preventDefault()
        // 28/09 (decisão do PO): R = Assumir (atribui a mim e pausa a IA),
        // a mesma ação do botão — antes R só atribuía.
        assumirRef.current?.(active)
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile, allUsers, user?.id])

  const handleTransfer = async (convId: string, user: User) => {
    try {
      await transferUser(convId, user)
      syncActive(convId, { assignedUser: user })
      invalidateActivity(convId)
      toast(`Transferido para ${user.firstName} ${user.lastName}`, 'success')
    } catch (err) {
      const raw = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
      const msg = Array.isArray(raw) ? raw[0] : raw
      toast(msg || 'Não foi possível transferir a conversa', 'error')
    }
  }

  const handleAddTag = async (convId: string, tag: Tag) => {
    try {
      await addTag(convId, tag)
    } catch (err) {
      toast(getApiErrorMessage(err, 'Não foi possível adicionar a etiqueta.'), 'error')
      return
    }
    setActiveConversation((prev) => {
      if (!prev || prev.id !== convId) return prev
      const existing = prev.tags ?? []
      if (existing.find((t) => t.id === tag.id)) return prev
      return { ...prev, tags: [...existing, tag] }
    })
    invalidateActivity(convId)
    toast(`Etiqueta "${tag.name}" adicionada`, 'success')
  }

  const handleRemoveTag = async (convId: string, tagId: string) => {
    try {
      await removeTag(convId, tagId)
    } catch (err) {
      toast(getApiErrorMessage(err, 'Não foi possível remover a etiqueta.'), 'error')
      return
    }
    setActiveConversation((prev) => {
      if (!prev || prev.id !== convId) return prev
      return { ...prev, tags: (prev.tags ?? []).filter((t) => t.id !== tagId) }
    })
    invalidateActivity(convId)
    toast('Etiqueta removida', 'info')
  }

  const handleArchive = async (convId: string) => {
    await archiveConversation(convId)
    syncActive(convId, { status: 'abandoned' })
    invalidateActivity(convId)
    toast('Conversa arquivada', 'warning')
  }

  // Phase 27 — manual pause/resume of the WhatsApp AI for one conversation.
  // The hook patches the list optimistically; we mirror onto the active
  // conversation so the banner re-renders without waiting on the WS round-trip.
  const handleSetAiPause = async (convId: string, pauseUntil: string | null) => {
    try {
      await setAiPause(convId, pauseUntil)
      syncActive(convId, { aiPausedUntil: pauseUntil })
      invalidateActivity(convId)
      toast(pauseUntil ? 'IA pausada para esta conversa' : 'IA reativada', 'info')
    } catch {
      toast('Não foi possível atualizar a IA — tente de novo', 'error')
    }
  }

  // Phase 34 — "Intervir agora": the backend resolves the pause window from the
  // agent's configured handoff duration, so we don't pass a timestamp. We sync
  // the active conversation from the resolved value the hook returns.
  const handleInterveneAi = async (convId: string) => {
    try {
      const until = await interveneAi(convId)
      // O backend atribui a quem pausou (Phase 32): mostra já, sem esperar o socket.
      const me = allUsers.find((u) => u.id === user?.id)
      syncActive(convId, me ? { aiPausedUntil: until, assignedUser: me } : { aiPausedUntil: until })
      invalidateActivity(convId)
      toast('Conversa assumida · IA pausada', 'info')
    } catch {
      toast('Não foi possível assumir a conversa — tente de novo', 'error')
    }
  }

  /**
   * "Assumir" (28/09, decisão do PO): atribui a conversa a quem clicou e pausa
   * a IA, num clique — o mesmo para o botão do cabeçalho e para a tecla R.
   * Pausar já atribui no backend; em linha sem IA não há o que pausar, então
   * só atribui. Com a IA já pausada, quem assume é pelo "Transferir".
   */
  const handleAssumir = (conv: Conversation) => {
    const estado = estadoDaIA(conv, linhasDaIA)
    if (estado === 'pausada') return
    if (estado === 'sem-ia') {
      const me = allUsers.find((u) => u.id === user?.id)
      if (me && conv.assignedUser?.id !== me.id) void handleAssign(conv.id, me)
      return
    }
    void handleInterveneAi(conv.id)
  }
  assumirRef.current = handleAssumir

  // Phase 29 — page-level handler for send-message failures bubbling up
  // from MessageInput. Reads the human-readable `message` that the backend's
  // TenantExceptionFilter writes into the response body and toasts it.
  // Without this the operator typed → text disappeared → no feedback.
  const handleSendError = useCallback((err: unknown) => {
    const ax = err as { response?: { data?: { message?: string | string[] } } }
    const raw = ax?.response?.data?.message
    const msg = Array.isArray(raw) ? raw[0] : raw
    toast(msg || 'Não foi possível enviar a mensagem. Tente de novo.', 'error')
  }, [toast])

  // Phase 29 — pre-detect "no department" before the operator types. Admin
  // tier bypasses (the backend allows admin users without a department).
  const sendBlockedReason = (() => {
    if (!user) return null
    if (isAdminTier(user.role)) return null
    if (user.departmentId) return null
    return {
      message: 'Você precisa estar vinculado a um setor para enviar mensagens. Peça a um administrador para te adicionar a um setor.',
      ctaHref: '/settings/departments',
      ctaLabel: 'Ver setores',
    }
  })()

  // Mobile back: when we pushed the history entry ourselves (see
  // handleSelectConversation), going back through the router is enough —
  // the effect above clears activeConversation once `?id` drops out of the
  // URL, so this behaves exactly like the native gesture/browser-back
  // button. A conversation opened via deep link has no such entry to pop
  // (nothing was pushed on mount), so instead it navigates to the list
  // explicitly — history.back() there would leave the app.
  const handleMobileBack = useCallback(() => {
    if (openedViaPushRef.current) {
      navigate(-1)
    } else {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete('id')
        return next
      }, { replace: true })
    }
  }, [navigate, setSearchParams])

  // In mobile, list and chat are alternative full-screen views — never both at
  // once. Desktop keeps the original side-by-side layout.
  const showList = !isMobile || !activeConversation
  const showChat = !isMobile || !!activeConversation

  return (
    // Épico de suporte (SCRUM-1381): chat, cabeçalho e painel do contato
    // compartilham o estado do chamado. Sempre montado: sem a flag do tenant
    // (ou sem conversa aberta) ele só desliga o recurso — a árvore não muda.
    <SupportReportProvider conversationId={activeConversation?.id ?? null} contatoNome={activeConversation?.contact.displayName || null}>
      {/* 1 — Conversation list. Mobile and desktop render the SAME list with
          the same props — only the outer wrapper differs (mobile adds the
          page header + flex column). Props are extracted into `listProps` so
          new fields can never be passed to one variant and forgotten on the
          other (a real bug we hit when adding the verification badge). */}
      {showList && (() => {
        const listProps = {
          conversations: visibleConversations,
          loading,
          loadingMore,
          hasMore,
          onLoadMore: loadMore,
          // Desktop: "+" ao lado da busca; no celular segue o botão flutuante.
          onNewConversation: isMobile ? undefined : openNewConversation,
          // CONV-HDR (spec 1d): no computador, título, contagens da fila e chip da linha no topo da lista.
          cabecalho: isMobile ? undefined : <CabecalhoDaFila statusCounts={statusCounts} pendingCounts={pendingCounts} whatsappNumberId={filters.whatsappNumberId} />,
          statusCounts,
          needsReviewCount,
          activeId: activeConversation?.id ?? null,
          offFilterId,
          filters,
          allTags,
          allUsers,
          onSelectConversation: handleSelectConversation,
          onFiltersChange: setFilters,
          scrollPositionRef: listScrollPosRef,
          aviso: filaIncompleta ? 'A Fila tem mais de 500 conversas: a ordem por espera vale para as 500 mais recentes.' : null,
          erro: erroDaLista,
          onTentarDeNovo: () => { void recarregarLista() },
        }
        return isMobile ? (
          <div className="flex flex-col flex-1 min-h-0 w-full">
            <MobilePageHeader title="Conversas" />
            <div className="flex-1 min-h-0 flex">
              <ConversationList {...listProps} />
            </div>
          </div>
        ) : (
          <ColunaQueCedeAoChamado className="flex flex-col min-h-0">
            <div className="chat-shell-bg flex-1 min-h-0 flex">
              <ConversationList {...listProps} roundedBottomRight />
            </div>
            {/* Descoberta dos atalhos de triagem — discreto, só desktop */}
            <div className="chat-shell-bg flex items-center justify-center gap-3 px-3 py-1.5 text-[11px] text-surface-600 select-none flex-shrink-0">
              <span><kbd className="px-1 py-0.5 rounded bg-surface-800 text-surface-400 font-mono">J</kbd>/<kbd className="px-1 py-0.5 rounded bg-surface-800 text-surface-400 font-mono">K</kbd> navegar</span>
              <span><kbd className="px-1 py-0.5 rounded bg-surface-800 text-surface-400 font-mono">E</kbd> resolver</span>
              <span><kbd className="px-1 py-0.5 rounded bg-surface-800 text-surface-400 font-mono">R</kbd> assumir</span>
            </div>
          </ColunaQueCedeAoChamado>
        )
      })()}

      {/* 3 — Chat window */}
      {showChat && (
        <ChatWindow
          conversation={activeConversation}
          allTags={allTags}
          allUsers={allUsers}
          onStatusChange={handleStatusChange}
          onToggleInfo={() => {
            const abrir = !infoOpen
            setInfoOpen(abrir)
            if (!isMobile) setContatoFechado(!abrir)
          }}
          infoOpen={infoOpen}
          onAddTag={handleAddTag}
          onRemoveTag={handleRemoveTag}
          onCreateTag={createTag}
          onDeleteTag={deleteTag}
          onAssign={handleAssign}
          onTransfer={handleTransfer}
          onArchive={handleArchive}
          onSetAiPause={handleSetAiPause}
          onInterveneAi={handleInterveneAi}
          onAssumir={() => { if (activeConversation) handleAssumir(activeConversation) }}
          onAiPauseSocketEvent={(p) => {
            handleAiPauseUpdated(p)
            // Mirror onto the currently-open conversation in case another
            // tab triggered the change.
            if (activeConversation?.id === p.conversationId) {
              syncActive(p.conversationId, { aiPausedUntil: p.aiPausedUntil })
            }
          }}
          onSendError={handleSendError}
          sendBlockedReason={sendBlockedReason}
          onBack={isMobile ? handleMobileBack : undefined}
        />
      )}

      {/* 4 — Contact info panel
          Mobile: drawer renderizado via createPortal(document.body) para
          escapar de ancestrais com transform (que tornariam 'fixed' relativo
          ao ancestral, jogando o painel pra esquerda). Mesmo padrao do
          CRMConfigDrawer. Desktop: coluna lateral estatica.

          IMPORTANTE: w-full em mobile (cobre toda a tela) — sem 88vw nem
          calc(), que estavam sendo afetados por algum container intermediario
          deixando o painel mais estreito que esperado. */}
      {isMobile
        ? createPortal(
            <AnimatePresence>
              {infoOpen && activeConversation && (
                <>
                  <motion.div
                    key="info-bd"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    onClick={() => setInfoOpen(false)}
                    className="fixed inset-0 bg-[var(--color-scrim-soft)] z-[60]"
                  />
                  <motion.aside
                    key="info-pn"
                    initial={{ x: '100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '100%' }}
                    transition={{ type: 'spring', stiffness: 320, damping: 32, mass: 0.9 }}
                    className="fixed top-0 right-0 bottom-0 w-full sm:w-[440px] z-[61] bg-surface-900 border-l overlay-frame flex flex-col overflow-hidden"
                  >
                    {/* Prévia da UI generativa: aba "Contexto" (gerada) ao lado do painel do contato. */}
                    <PainelLateralComContexto
                      conversa={activeConversation}
                      onFechar={() => setInfoOpen(false)}
                      contato={
                        <ContactPanel
                          conversation={activeConversation}
                          allTags={allTags}
                          allUsers={allUsers}
                          onClose={() => setInfoOpen(false)}
                          onAddTag={(tag) => handleAddTag(activeConversation.id, tag)}
                          onRemoveTag={(tagId) => handleRemoveTag(activeConversation.id, tagId)}
                          onCreateTag={createTag}
                          onDeleteTag={deleteTag}
                          onAssign={(user) => handleAssign(activeConversation.id, user)}
                          onTransfer={(user) => handleTransfer(activeConversation.id, user)}
                          onArchive={() => handleArchive(activeConversation.id)}
                        />
                      }
                    />
                  </motion.aside>
                </>
              )}
            </AnimatePresence>,
            document.body,
          )
        : activeConversation && (
            // Épico de suporte: o chamado aberto em painel ocupa o lugar do
            // painel do contato; criado o chamado, o painel do contato volta
            // aberto, com o chamado novo na seção Chamados.
            <PainelDoContatoOuChamado
              aoCriar={() => { setInfoOpen(true); setContatoFechado(false) }}
              contato={infoOpen && (
                // Prévia da UI generativa: aba "Contexto" (gerada) ao lado do painel do contato.
                <PainelLateralComContexto
                  conversa={activeConversation}
                  onFechar={() => { setInfoOpen(false); setContatoFechado(true) }}
                  contato={
                    <ContactPanel
                      conversation={activeConversation}
                      allTags={allTags}
                      allUsers={allUsers}
                      onClose={() => { setInfoOpen(false); setContatoFechado(true) }}
                      onAddTag={(tag) => handleAddTag(activeConversation.id, tag)}
                      onRemoveTag={(tagId) => handleRemoveTag(activeConversation.id, tagId)}
                      onCreateTag={createTag}
                      onDeleteTag={deleteTag}
                      onAssign={(user) => handleAssign(activeConversation.id, user)}
                      onTransfer={(user) => handleTransfer(activeConversation.id, user)}
                      onArchive={() => handleArchive(activeConversation.id)}
                    />
                  }
                />
              )}
            />
          )}

      {/* Toast notifications */}
      {/* Mobile FAB: nova conversa — abre o NewConversationModal (tela cheia no
          mobile). So mostra quando a lista esta visivel; durante chat ativo,
          FAB seria ruido. */}
      {showList && !activeConversation && (
        <Fab
          icon={<MessageSquarePlus className="w-6 h-6" />}
          label="Nova conversa"
          onClick={openNewConversation}
        />
      )}

      {/* Épico de suporte: no celular o painel do chamado abre em tela cheia. */}
      {isMobile && <FolhaDoChamadoNoCelular />}

      <NewConversationModal open={newConversationOpen} onClose={() => setNewConversationOpen(false)} />
    </SupportReportProvider>
  )
}
