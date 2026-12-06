import { useRef, useEffect, useCallback, useState, useLayoutEffect, type MutableRefObject, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Loader2, MessageSquareOff, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ConversationItem } from './ConversationItem'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { ConversationSearch } from './ConversationSearch'
import { ConversationFiltersBar } from './ConversationFilters'
import { QuickFiltersMenu } from './QuickFiltersMenu'
import { cn } from '@/lib/utils'
import { semFiltros } from '@/lib/filtrosDaInbox'
import type { Conversation, ConversationFilters, ConversationStatusCounts, Tag, User } from '@/types'

interface ConversationListProps {
  conversations: Conversation[]
  loading: boolean
  loadingMore?: boolean
  hasMore?: boolean
  /** Database-wide totals per status, computed by the backend so the tab
   *  badges stay accurate even with pagination (otherwise they'd show only
   *  what fits in the loaded array). */
  statusCounts?: ConversationStatusCounts
  /** Phase 33c — tenant-wide count of conversations needing review (the
   *  "Verificar" counter). Forwarded to QuickFiltersMenu, which shows it next
   *  to the "Precisam de verificação" toggle; 0 hides the counter. */
  needsReviewCount?: number
  activeId: string | null
  /** Id of the open conversation that is being kept in the list even though it
   *  no longer matches the active status filter (sticky). Rendered dimmed. */
  offFilterId?: string | null
  filters: ConversationFilters
  allTags: Tag[]
  /** Team roster — drives the "Equipe" filter dropdown. Optional so
   *  callers that don't surface the assignment filter (e.g. embedded
   *  previews) can omit it; the dropdown then only shows "Sem atribuição". */
  allUsers?: User[]
  onSelectConversation: (conv: Conversation) => void
  onFiltersChange: (filters: ConversationFilters) => void
  onLoadMore?: () => void
  /** External hold for the list's scrollTop. Lets callers (mobile chat ↔ list
   *  switch) preserve the user's position across remounts. Without this, the
   *  list goes back to the top whenever the wrapper unmounts. */
  scrollPositionRef?: MutableRefObject<number>
  /** Desktop-only: arredonda o canto inferior direito do painel (onde ele
   *  encontra a barrinha de atalhos de teclado abaixo). Precisa ir no root
   *  do próprio componente (não num wrapper externo) porque a barra de
   *  rolagem nativa do navegador só respeita o arredondamento do elemento
   *  que de fato rola — um wrapper por fora não a recorta. */
  roundedBottomRight?: boolean
  /** Aviso no topo da lista (ex.: a Fila passou do limite de carga). */
  aviso?: string | null
  /** A leitura da lista falhou (backend fora, rede). Sem conversas carregadas,
   *  vira o estado de erro no lugar de "Nenhuma conversa" — antes, com o
   *  backend fora do ar, a tela dizia que não havia conversas. */
  erro?: string | null
  onTentarDeNovo?: () => void
  /** PO 01/10: "Nova conversa" mora ao lado da busca (desktop; no celular segue o
   *  botão flutuante). Sem a prop, o botão não aparece. */
  onNewConversation?: () => void
  /** Computador: título e contagens da fila no topo da lista (CabecalhoDaFila). */
  cabecalho?: ReactNode
}

export function ConversationList({
  conversations, loading, loadingMore = false, hasMore = false,
  statusCounts, needsReviewCount = 0,
  activeId, offFilterId = null, filters, allTags, allUsers,
  onSelectConversation, onFiltersChange, onLoadMore,
  scrollPositionRef, roundedBottomRight = false, aviso = null, erro = null, onTentarDeNovo,
  onNewConversation, cabecalho,
}: ConversationListProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const prevIdsRef = useRef<Set<string>>(new Set())
  const [newConvIds, setNewConvIds] = useState<Set<string>>(new Set())

  // Restore scroll position BEFORE the browser paints in two scenarios:
  //
  //   1. Component mount — covers mobile back-from-chat where the list
  //      remounts (initial use case).
  //   2. activeId changes — covers desktop, where the list never unmounts
  //      but the parent re-renders on selection. Without this, picking a
  //      conversation deep in the list visually jumps the scrollbar (the
  //      browser's automatic scroll-anchoring sometimes shifts position
  //      when the active item's styles change — bg, border, badge).
  //
  // The handleScroll callback below keeps the ref up to date as the user
  // scrolls, so the value we restore here is always the user's last manual
  // position — not stale from a previous session.
  useLayoutEffect(() => {
    if (!listRef.current || !scrollPositionRef) return
    if (listRef.current.scrollTop !== scrollPositionRef.current) {
      listRef.current.scrollTop = scrollPositionRef.current
    }
  }, [activeId, scrollPositionRef])

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0
    if (scrollPositionRef) scrollPositionRef.current = 0
  // 28/09: todos os filtros — antes Não lidas, IA, verificação, sem etiqueta e
  // período mantinham a rolagem da lista anterior na lista nova.
  }, [filters.status, filters.search, filters.assignedTo, filters.tagId, filters.contactId,
    filters.unreadOnly, filters.aiHandling, filters.needsReview, filters.untagged, filters.awaitingReply,
    filters.startDate, filters.endDate, filters.whatsappNumberId, scrollPositionRef])

  // Infinite scroll — trigger `onLoadMore` when the user scrolls within 200px
  // of the bottom. Replaced an IntersectionObserver-based sentinel that wasn't
  // firing reliably in production (likely interaction with the `contain` /
  // `willChange: transform` styles on this scroll container, or a quirk of
  // explicit `root` in some browser engines). Plain scroll math is more
  // deterministic and the load-more lock in useConversations handles the
  // duplicate-fire risk that scroll handlers normally have.
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (scrollPositionRef) scrollPositionRef.current = el.scrollTop
    if (!hasMore || loadingMore || !onLoadMore) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    if (distanceFromBottom < 200) onLoadMore()
  }, [scrollPositionRef, hasMore, loadingMore, onLoadMore])

  // Track newly appearing conversations to flash a subtle fade-in. Only
  // animates when a small number of items appear at once — a real-time
  // socket prepend (typically 1–2 per event) — and skips bulk additions
  // from `loadMore` pagination (50 at a time), where the animation looked
  // like the list was flickering when the user later clicked a row.
  const ANIMATE_NEW_THRESHOLD = 5
  useEffect(() => {
    const currentIds = new Set(conversations.map((c) => c.id))
    const previous = prevIdsRef.current
    prevIdsRef.current = currentIds
    if (previous.size === 0) return
    const added = new Set<string>()
    currentIds.forEach((id) => {
      if (!previous.has(id)) added.add(id)
    })
    if (added.size === 0 || added.size > ANIMATE_NEW_THRESHOLD) return
    setNewConvIds(added)
    const timer = setTimeout(() => setNewConvIds(new Set()), 400)
    return () => clearTimeout(timer)
  }, [conversations])

  const handleSelect = useCallback((conv: Conversation) => onSelectConversation(conv), [onSelectConversation])

  // PL-1-2: rótulos dos filtros ativos, para o estado vazio dizer o que filtra.
  const activeFilterLabels = [
    filters.search ? `busca "${filters.search}"` : null,
    filters.status && filters.status !== 'all' ? ({ open: 'abertas', pending: 'pendentes', resolved: 'resolvidas' } as Record<string, string>)[filters.status] ?? null : null,
    filters.assignedTo === 'me' ? 'minhas' : filters.assignedTo === 'unassigned' ? 'fila' : null,
    filters.unreadOnly ? 'não lidas' : null,
    filters.aiHandling === 'active' ? 'com IA' : filters.aiHandling === 'paused' ? 'IA pausada' : null,
    filters.awaitingReply ? 'aguardando resposta' : null,
    filters.untagged ? 'sem etiqueta' : null,
    filters.needsReview ? 'precisam de verificação' : null,
    filters.tagId?.length ? 'etiqueta' : null,
    filters.startDate ? 'período' : null,
  ].filter(Boolean) as string[]


  // Tab badges read straight from the backend-provided counts. The previous
  // implementation derived them from `conversations.length` filtered by status,
  // which broke with pagination — once only 50 of N rows were loaded, the
  // badges shrank with the page instead of showing the database total.
  // Spread into a plain map so the loosely-typed FiltersBar prop accepts it.
  const counts: Record<string, number> = statusCounts
    ? { ...statusCounts }
    : { all: 0, open: 0, pending: 0, resolved: 0 }

  // Painel da lista (desktop): 360px fixo em toda largura (RODADA-2 —
  // decisão do usuário; era 420/480px por breakpoint, a comentário desatualizado
  // descrevia o esquema antigo). A lane interna fica em max-w-[440px] + mx-auto,
  // então segue centralizada mesmo com 360px de painel.
  return (
    <div className={cn(
      'conv-surface flex flex-col h-full w-full sm:w-[360px] bg-surface-800 border-r border-surface-700 flex-shrink-0',
      roundedBottomRight && 'overflow-hidden rounded-br-lg',
    )}>
      {cabecalho}
      {/* Search header */}
      <div className="px-3 pt-2.5 pb-0">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <ConversationSearch
              value={filters.search ?? ''}
              onChange={(search) => onFiltersChange({ ...filters, search })}
            />
          </div>
          {loading && <Loader2 className="w-4 h-4 text-surface-400 animate-spin flex-shrink-0" />}
          {/* PO, 23/09: o menu de filtros mora ao lado da busca, na mesma linha. */}
          <QuickFiltersMenu
            filters={filters}
            onFiltersChange={onFiltersChange}
            allUsers={allUsers}
            needsReviewCount={needsReviewCount}
            counts={counts}
          />
          {onNewConversation && (
            <Button size="sm" iconOnly aria-label="Nova conversa" title="Nova conversa" onClick={onNewConversation}>
              <Plus className="w-4 h-4" strokeWidth={2.2} />
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="border-b border-surface-700">
        <ConversationFiltersBar
          filters={filters}
          onFiltersChange={onFiltersChange}
          counts={counts}
          allTags={allTags}
          allUsers={allUsers}
          needsReviewCount={needsReviewCount}
        />
      </div>

      {/* List */}
      <div
        ref={listRef}
        onScroll={handleScroll}
        // pb no celular: o botão flutuante "Nova conversa" cobria a última linha.
        className="flex-1 overflow-y-auto overscroll-y-contain pb-24 md:pb-0"
        style={{ contain: 'layout style', willChange: 'transform' }}
      >
        {aviso && (
          <p role="status" className="mx-3 mt-2 mb-1 px-2.5 py-1.5 rounded-[6px] border border-status-pending-border bg-status-pending-bg text-xs text-status-pending">
            {aviso}
          </p>
        )}
        {/* Falha ao atualizar com a lista já na tela: avisa sem apagar o que existe. */}
        {erro && conversations.length > 0 && (
          <p role="alert" className="mx-3 mt-2 mb-1 px-2.5 py-1.5 rounded-[6px] border border-danger/40 bg-danger/10 text-xs text-danger flex items-center justify-between gap-2">
            <span>Não foi possível atualizar a lista.</span>
            {onTentarDeNovo && (
              <button type="button" onClick={onTentarDeNovo} className="font-semibold underline underline-offset-2 hover:opacity-80">Tentar de novo</button>
            )}
          </p>
        )}
        {loading && conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 gap-2">
            <Loader2 className="w-5 h-5 text-surface-400 animate-spin" />
            <span className="text-xs text-surface-500">Carregando...</span>
          </div>
        ) : erro && conversations.length === 0 ? (
          <div className="px-3">
            <ErrorState
              compact
              title="Não foi possível carregar as conversas"
              hint="O servidor não respondeu. As conversas continuam salvas."
              onRetry={onTentarDeNovo}
            />
          </div>
        ) : conversations.length === 0 ? (
          /* PL-1-2 (P6): "sem resultados" agora DIZ qual filtro está ativo e traz
             a ação de limpar — era um bloco local, centrado, sem ação. */
          <div className="px-3">
            <EmptyState
              icon={MessageSquareOff}
              title={activeFilterLabels.length > 0 ? 'Nenhuma conversa com esses filtros' : 'Nenhuma conversa'}
              hint={
                activeFilterLabels.length > 0
                  ? `Filtros ativos: ${activeFilterLabels.join(' · ')}.`
                  : 'Quando alguém escrever pelo WhatsApp, a conversa aparece aqui.'
              }
              action={activeFilterLabels.length > 0
                ? { label: 'Limpar filtros', onClick: () => onFiltersChange(semFiltros(filters)) }
                : undefined}
            />
          </div>
        ) : (
          <>
            <div className="max-w-[440px] mx-auto pt-2">
            <AnimatePresence initial={false}>
            {conversations.map((conv) => (
              <motion.div
                key={conv.id}
                layout
                initial={false}
                exit={{ opacity: 0, height: 0 }}
                transition={{
                  opacity: { duration: 0.18, ease: 'easeOut' },
                  height: { duration: 0.24, ease: 'easeInOut' },
                  layout: { duration: 0.28, ease: [0.4, 0, 0.2, 1] },
                }}
                className="overflow-hidden"
              >
                {/* README 3.3: linha cheia — hairline entre itens em vez do
                    gap (que, junto com a borda por item, produzia o
                    vocabulário de "card" que o resto do reestilo tirou). */}
                <div className={cn('border-b border-surface-700', newConvIds.has(conv.id) && 'animate-conv-in')}>
                  <ConversationItem
                    conversation={conv}
                    isActive={conv.id === activeId}
                    offFilter={conv.id === offFilterId}
                    onSelect={handleSelect}
                  />
                </div>
              </motion.div>
            ))}
            </AnimatePresence>
            </div>
            {hasMore && (
              <div className="flex items-center justify-center py-4" aria-hidden="true">
                {loadingMore && (
                  <Loader2 className="w-4 h-4 text-surface-400 animate-spin" />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
