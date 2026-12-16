// ─── Painel de notificações (o sino) ─────────────────────────────────────────
//
// Saiu da barra superior (removida em 06/12/2026): o mesmo painel abre ao lado da
// lateral (`aoLado`) e, no shell da equipe de suporte, embaixo do sino dela.

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { comVolta } from '@/lib/voltarPara'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Bell, UserPlus, X, ArrowRight, ChevronRight, CheckCheck, Archive, Settings2, ChevronDown,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { NotificationItem, Kbd } from '@/components/notifications/NotificationItem'
import { CATEGORY_CHIPS, iconFor } from '@/components/notifications/notificationsMeta'
import { EmptyState } from '@/components/ui/EmptyState'
import { useNotifications, type AppNotification, type NotificationMetaKnown, type NotificationSourceKind } from '@/hooks/useNotifications'
import { cn } from '@/lib/utils'
import { notificationLinkAllowed } from '@/lib/billingLinks'
import { categoryOf, CATEGORY_STYLE, emptyStateFor, normalizeNotificationLink } from '@/lib/notificationsUx'

// ── Notifications panel ────────────────────────────────────────────────────────

/**
 * Phase 20: notification row with full visual treatment:
 *   - 3px left accent strip by category
 *   - Priority ring + pulse for urgent
 *   - Unread: background tint + bold title + 8px dot
 *   - Contact avatar with category icon overlay (when notification is
 *     about a contact) OR plain category icon otherwise
 *   - Contextual timestamp (hoje/ontem/terça)
 *   - Inline primary action on hover (Abrir / Responder / Ver relatório)
 *   - Hover actions: mark-unread, archive
 *   - Keyboard focus ring when active via J/K navigation
 */
const HANDLED_META_KEYS = new Set([
  'contacts',
  'affectedCount',
  'source',
  'sourceLabel',
  'sourceActor',
  'userNote',
  'trigger',
  'context',
])
// Phase 18: noisy technical fields that don't help a regular user — stripped
// from the collapsed "Detalhes técnicos" too. Keep UUIDs out of the UI.
const TECH_NOISE_KEYS = new Set([
  'automationId',
  'automationType',
  'campaignId',
  'contactId',
  'conversationId',
  'actionsExecuted',
])

const SOURCE_STYLES: Record<NotificationSourceKind, { label: string; className: string }> = {
  manual:     { label: 'Manual',        className: 'bg-brand-600/15 text-brand-300 border-brand-600/30' },
  bulk:       { label: 'Lote',          className: 'bg-brand-600/15 text-brand-300 border-brand-600/30' },
  webhook:    { label: 'WhatsApp',      className: 'bg-success/15 text-success border-success/30' },
  automation: { label: 'Automação',     className: 'bg-warning/15 text-warning border-warning/30' },
  api:        { label: 'API',           className: 'bg-info/15 text-info border-info/30' },
  system:     { label: 'Sistema',       className: 'bg-surface-700/40 text-surface-300 border-surface-600' },
  unknown:    { label: 'Origem n/d',    className: 'bg-surface-700/30 text-surface-400 border-surface-700' },
}

/** Format a Brazilian mobile phone number ("5522992934557") into a readable
 *  string ("+55 22 99293-4557"). Falls back to the raw input if the shape
 *  doesn't match any known pattern. */
function formatPhone(raw?: string | null): string {
  if (!raw) return ''
  const digits = raw.replace(/\D/g, '')
  // +55 (DDD 2) 9XXXX-XXXX — 13 digits total: 55 + 2-digit DDD + 9-digit mobile
  if (digits.length === 13 && digits.startsWith('55')) {
    return `+55 ${digits.slice(2, 4)} ${digits.slice(4, 9)}-${digits.slice(9)}`
  }
  // (DDD 2) 9XXXX-XXXX — 11 digits (local mobile without country code)
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  }
  // Fallback: return as-is so we never hide the info on unexpected formats.
  return raw
}

/** Relative time ("há 2 min", "agora") up to ~24h, then falls back to a
 *  compact absolute format. Locale is pt-BR. */
function formatRelativeTime(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  const diff = Math.floor((Date.now() - d.getTime()) / 1000) // seconds
  if (diff < 30) return 'agora mesmo'
  if (diff < 60) return `há ${diff}s`
  const min = Math.floor(diff / 60)
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h} h`
  const days = Math.floor(h / 24)
  if (days < 7) return `há ${days} ${days === 1 ? 'dia' : 'dias'}`
  return d.toLocaleDateString('pt-BR')
}

function pluralize(n: number, singular: string, plural: string): string {
  return n === 1 ? singular : plural
}

/** One row of the event "fact sheet" — a labeled topic. The value can be a
 *  plain string or a React node (used when we want to embed a colored badge
 *  like the Origem row). */
interface FlowStep {
  label: string
  value: React.ReactNode
}

/** Phase 18: turn the notification's raw metadata into a short, ordered list
 *  of discrete facts. One row = one fact. No prose, no narrative — the UI
 *  renders it as labeled key/value rows so the user scans the event like
 *  they scan a Linear/Stripe event: "origem, gatilho, automação, impacto". */
function buildFlow(
  n: AppNotification,
  meta: NotificationMetaKnown | null,
  sourceStyle: { label: string; className: string },
): FlowStep[] | null {
  if (!meta) return null

  const actor = meta.sourceActor
  const count = meta.affectedCount ?? meta.contacts?.length ?? 0

  // Origem cell — same shape across all types that carry a source.
  const origemCell = (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className={cn('inline-flex items-center px-1.5 py-0.5 rounded border text-2xs font-medium', sourceStyle.className)}>
        {sourceStyle.label}
      </span>
      {actor && <span className="text-surface-300">· por {actor}</span>}
    </div>
  )

  if (n.type === 'automation_executed' || meta.context === 'automation_execution') {
    const steps: FlowStep[] = []
    if (meta.source) steps.push({ label: 'Origem', value: origemCell })
    if (meta.trigger?.label) steps.push({ label: 'Gatilho', value: meta.trigger.label })
    if (meta.automationName) steps.push({ label: 'Automação', value: `"${meta.automationName}"` })
    if (count > 0) {
      steps.push({
        label: 'Impacto',
        value: `${count} ${pluralize(count, 'contato', 'contatos')} ${pluralize(count, 'afetado', 'afetados')}`,
      })
    }
    return steps.length > 0 ? steps : null
  }

  if (n.type === 'automation_note' || meta.context === 'automation_trigger') {
    const steps: FlowStep[] = []
    if (meta.source) steps.push({ label: 'Origem', value: origemCell })
    if (meta.trigger?.label) steps.push({ label: 'Gatilho', value: meta.trigger.label })
    if (meta.automationName) steps.push({ label: 'Automação', value: `"${meta.automationName}"` })
    if (count > 0) {
      steps.push({
        label: 'Impacto',
        value: `${count} ${pluralize(count, 'contato', 'contatos')}`,
      })
    }
    return steps.length > 0 ? steps : null
  }

  if (n.type === 'campaign_complete' || meta.context === 'campaign_completion') {
    const steps: FlowStep[] = []
    if (meta.campaignName) steps.push({ label: 'Campanha', value: `"${meta.campaignName}"` })
    if (meta.templateName) steps.push({ label: 'Template', value: meta.templateName })
    const sent = meta.sent ?? 0
    const failed = meta.failed ?? 0
    const total = meta.totalContacts ?? count
    if (sent > 0 || failed > 0) {
      const parts: string[] = [`${sent} ${pluralize(sent, 'enviada', 'enviadas')}`]
      if (failed > 0) parts.push(`${failed} ${pluralize(failed, 'falha', 'falhas')}`)
      steps.push({ label: 'Envio', value: parts.join(' · ') })
    }
    if (total > 0) {
      steps.push({ label: 'Total', value: `${total} ${pluralize(total, 'contato', 'contatos')}` })
    }
    return steps.length > 0 ? steps : null
  }

  return null
}

// Human-readable labels for the "Detalhes técnicos" fallback section.
const TECH_FIELD_LABELS: Record<string, string> = {
  automationName: 'Automação',
  campaignName: 'Campanha',
  templateName: 'Template',
  note: 'Nota',
  sent: 'Enviadas',
  failed: 'Falhas',
  totalContacts: 'Total de contatos',
}

/** Modal that shows the full notification + metadata when available. */
function NotificationDetailModal({ n, onClose }: { n: AppNotification; onClose: () => void }) {
  const navigate = useNavigate()
  const [showTech, setShowTech] = useState(false)
  const modalRef = useRef<HTMLDivElement>(null)
  const prefersReducedMotion = useReducedMotion()
  const category = categoryOf(n.type)
  const catStyle = CATEGORY_STYLE[category]
  const Icon = iconFor(n.type)
  const meta = (n.metadata ?? null) as NotificationMetaKnown | null
  const groupedContacts = meta?.contacts
  const affectedTotal = meta?.affectedCount ?? (groupedContacts?.length ?? 0)
  const sourceKind: NotificationSourceKind = (meta?.source?.kind ?? 'unknown') as NotificationSourceKind
  const sourceStyle = SOURCE_STYLES[sourceKind] ?? SOURCE_STYLES.unknown
  const userNote = meta?.userNote
  const flow = buildFlow(n, meta, sourceStyle)

  // Absolute timestamp, shown next to the relative one.
  const abs = new Date(n.createdAt).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })

  // Tech details: trimmed to human-meaningful keys only (no UUIDs, no internal
  // type strings). We render them only when the user asks for it.
  const techEntries = n.metadata
    ? Object.entries(n.metadata)
        .filter(([k]) => !HANDLED_META_KEYS.has(k) && !TECH_NOISE_KEYS.has(k))
    : []

  // Phase 20 X5: focus trap + ESC to close + return focus to opener.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const container = modalRef.current
    if (!container) return

    // Focus the close button initially — gives keyboard users an
    // obvious way out.
    const focusables = container.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    )
    focusables[0]?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
      if (e.key !== 'Tab') return
      // Trap: cycle focus within the modal.
      const list = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (list.length === 0) return
      const first = list[0]
      const last = list[list.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // Return focus to the item that opened us, if it still exists in DOM.
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [onClose])

  const motionProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, scale: 0.96, y: 8 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.96, y: 8 },
        transition: { duration: 0.15, ease: 'easeOut' as const },
      }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--color-scrim-soft)] backdrop-blur-sm px-3 sm:px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-modal-title"
    >
      <motion.div
        ref={modalRef}
        {...motionProps}
        className="w-full max-w-md max-h-[90vh] overflow-hidden flex flex-col rounded-[10px] overlay-frame border bg-surface-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-3 border-b border-surface-700">
          <div
            className="w-10 h-10 rounded-[10px] color-chip border flex items-center justify-center flex-shrink-0"
            style={{ ['--chip']: catStyle.chip } as React.CSSProperties}
            aria-hidden
          >
            <Icon className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 id="notif-modal-title" className="text-sm font-semibold text-surface-100 leading-snug">{n.title}</h3>
            <p className="text-2xs text-surface-500 mt-0.5" title={abs}>
              {formatRelativeTime(n.createdAt)} <span className="text-surface-700">·</span> {abs}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-surface-500 hover:text-surface-200 transition-colors p-1.5 rounded [@media(pointer:coarse)]:p-2"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-5 py-4 space-y-3 overflow-y-auto">
          {/* Fact-sheet flow — one row per discrete fact. Replaces the raw
              description line so we don't duplicate info. Keys on the left,
              values on the right. Scannable in < 1 second. */}
          {flow && flow.length > 0 ? (
            <dl className="rounded-[10px] border border-surface-700 bg-surface-950/40 overflow-hidden">
              {flow.map((step, i) => (
                <div
                  key={step.label}
                  className={cn(
                    'flex items-baseline gap-3 px-3.5 py-2.5',
                    i !== flow.length - 1 && 'border-b border-surface-700',
                  )}
                >
                  <dt className="text-2xs font-semibold uppercase tracking-wider text-surface-500 w-20 shrink-0">
                    {step.label}
                  </dt>
                  <dd className="flex-1 min-w-0 text-sm text-surface-100 break-words">
                    {step.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : n.description ? (
            <p className="text-sm text-surface-200 leading-relaxed">{n.description}</p>
          ) : null}

          {/* Grouped contacts list — name first, phone formatted and smaller. */}
          {groupedContacts && groupedContacts.length > 0 && (
            <div className="rounded-[10px] border border-surface-700 bg-surface-950/40 p-3">
              <p className="text-2xs font-semibold uppercase tracking-wide text-surface-500 mb-2">
                {pluralize(affectedTotal, 'Contato afetado', 'Contatos afetados')} ({affectedTotal})
              </p>
              <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                {groupedContacts.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center gap-2.5 p-2 rounded-[10px] bg-[var(--sf2)]"
                  >
                    <div className="w-7 h-7 rounded-full bg-success/15 flex items-center justify-center shrink-0">
                      <UserPlus className="w-3.5 h-3.5 text-success" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-surface-100 font-medium truncate">
                        {c.name ?? 'Sem nome'}
                      </p>
                      {c.phone && (
                        <p className="text-2xs text-surface-500 truncate">{formatPhone(c.phone)}</p>
                      )}
                    </div>
                  </div>
                ))}
                {affectedTotal > groupedContacts.length && (
                  <p className="text-2xs text-surface-500 text-center py-1.5">
                    e mais {affectedTotal - groupedContacts.length} {pluralize(affectedTotal - groupedContacts.length, 'contato', 'contatos')}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* User's supplemental note (from send_note action). Clearly labeled
              so it's never mistaken for the system-generated narrative above. */}
          {userNote && (
            <div className="rounded-[10px] border border-brand-600/20 bg-brand-600/5 p-3">
              <p className="text-2xs font-semibold uppercase tracking-wide text-brand-300 mb-1">
                Observação da automação
              </p>
              <p className="text-xs text-surface-200 leading-relaxed whitespace-pre-line break-words">
                {userNote}
              </p>
            </div>
          )}

          {/* Advanced details — collapsed by default, stripped of UUIDs. */}
          {techEntries.length > 0 && (
            <div className="rounded-[10px] border border-surface-700 bg-surface-950/30">
              <button
                type="button"
                onClick={() => setShowTech((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 text-2xs text-surface-400 hover:text-surface-200 transition-colors"
              >
                <span>{showTech ? 'Ocultar detalhes técnicos' : 'Ver detalhes técnicos'}</span>
                <ChevronRight className={cn('w-3.5 h-3.5 transition-transform', showTech && 'rotate-90')} />
              </button>
              {showTech && (
                <dl className="px-3 pb-3 space-y-1.5 text-xs">
                  {techEntries.slice(0, 8).map(([k, v]) => (
                    <div key={k} className="flex gap-2">
                      <dt className="text-surface-500 min-w-28 flex-shrink-0 capitalize">
                        {TECH_FIELD_LABELS[k] ?? k}
                      </dt>
                      <dd className="text-surface-200 min-w-0 break-words">{formatMetaValue(v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          )}

          {isValidLink(n.link) && (
            <button
              onClick={() => { navigate(normalizeNotificationLink(n.link!)); onClose() }}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-[6px] bg-brand-600 hover:bg-brand-500 text-surface-950 text-sm font-semibold transition-colors [@media(pointer:coarse)]:py-3"
            >
              Abrir <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </motion.div>
    </div>
  )
}

function formatMetaValue(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'object') {
    // Give nested structures a readable shape instead of a minified JSON blob.
    // For arrays just show count. For objects show summary or the first 120
    // chars of a pretty JSON — whichever is shorter. Keeps the modal tidy
    // even when the backend attaches rich context.
    if (Array.isArray(v)) return `${v.length} item(s)`
    try {
      const pretty = JSON.stringify(v)
      if (pretty.length <= 120) return pretty
      return pretty.slice(0, 117) + '…'
    } catch {
      return '[objeto não serializável]'
    }
  }
  return String(v)
}

/** Accepts only in-app paths that start with '/' and look like a route —
 *  prevents navigating to '/campaigns/undefined' or external URLs that
 *  slipped in via buggy metadata. */
function isValidLink(link: string | null | undefined): boolean {
  if (!link || typeof link !== 'string') return false
  const trimmed = link.trim()
  if (!trimmed.startsWith('/')) return false
  if (trimmed.includes('/undefined') || trimmed.includes('/null')) return false
  // CL5 — aviso de cobrança com a tela de cobrança desligada cairia em "Minha conta".
  return notificationLinkAllowed(trimmed)
}

type NotifFilter = 'all' | 'unread'

// Phase 19: category chips — maps UI label to the set of notification
// types the backend filters on.

/** Painel do sino. Exportado para o shell da equipe de suporte (SCRUM-1386),
 *  que não tem a tela de preferências (`semPreferencias`). */
/**
 * `aoLado`: a distância da esquerda da janela (px). Com ela, o painel abre como gaveta de altura inteira
 * ao lado da lateral; sem ela, flutua embaixo do gatilho (o sino da equipe de suporte).
 */
export function NotificationsPanel({ semPreferencias = false, aoLado }: { semPreferencias?: boolean; aoLado?: number }) {
  // Localização do roteador: as preferências voltam para a tela de onde o sino foi aberto.
  const location = useLocation()
  const {
    notifications,
    markAsRead,
    markAllAsRead,
    archive,
    markAsUnread,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    showArchived,
    setShowArchived,
  } = useNotifications()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<NotifFilter>('unread')
  const [detail, setDetail] = useState<AppNotification | null>(null)
  const [focusedIndex, setFocusedIndex] = useState<number>(-1)
  const [ariaAnnouncement, setAriaAnnouncement] = useState<string>('')
  const panelRef = useRef<HTMLDivElement>(null)
  const prefersReducedMotion = useReducedMotion()

  // Read tab (unread/all) is a client-side filter over the already-fetched
  // list; category chip drives the backend `type` filter (so we don't
  // re-fetch on every unread toggle).
  const visible = useMemo(() => (
    filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications
  ), [filter, notifications])

  // Phase 20 V2: urgent priority items bubble to the top, preserving order
  // within each priority band. Stable sort via index.
  const sortedVisible = useMemo(() => {
    const weight = (p?: string) => (p === 'urgent' ? 0 : p === 'low' ? 2 : 1)
    return [...visible]
      .map((n, idx) => ({ n, idx }))
      .sort((a, b) => {
        const d = weight(a.n.priority) - weight(b.n.priority)
        return d !== 0 ? d : a.idx - b.idx
      })
      .map((x) => x.n)
  }, [visible])

  // Direção A (23/09): seções por CATEGORIA (Conversas, Equipe, Campanhas,
  // Automações, Segurança), recolhíveis, com contagem de não lidas — o ritmo
  // visual vem das seções; dentro de cada uma, urgentes primeiro e depois
  // ordem de chegada. O estado de recolhimento persiste em localStorage.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('oryon:notif:collapsed') || '{}') } catch { return {} }
  })
  const toggleSection = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      try { localStorage.setItem('oryon:notif:collapsed', JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }, [])
  const groups = useMemo(() => {
    const ordem = CATEGORY_CHIPS.filter((c) => c.key !== 'all')
    return ordem
      .map((c) => ({ key: c.key, label: c.label, items: sortedVisible.filter((x) => c.types.includes(x.type)) }))
      .concat([{ key: 'outros', label: 'Outras', items: sortedVisible.filter((x) => !ordem.some((c) => c.types.includes(x.type))) }])
      .filter((g) => g.items.length > 0)
  }, [sortedVisible])
  const flatItems = useMemo(() => groups.flatMap((g) => (collapsed[g.key] ? [] : g.items)), [groups, collapsed])
  const unreadCount = notifications.filter((n) => !n.isRead).length


  const handleItemClick = useCallback((n: AppNotification) => {
    if (!n.isRead) markAsRead(n.id)
    if ((n.type.startsWith('follow_up_') || n.type.startsWith('copiloto_')) && isValidLink(n.link)) {
      navigate(normalizeNotificationLink(n.link!))
    } else if (n.metadata && Object.keys(n.metadata).length > 0) {
      setDetail(n)
    } else if (isValidLink(n.link)) {
      navigate(normalizeNotificationLink(n.link!))
    }
  }, [markAsRead, navigate])

  // Phase 20 X1: keyboard navigation. Captured only while the panel is
  // mounted — binds to window so arrow keys work regardless of which child
  // has focus. Items are selected by index into flatItems.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ignore when typing in an input or when the detail modal is open
      // (the modal has its own key handling).
      if (detail) return
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return

      if (flatItems.length === 0) return

      const len = flatItems.length
      const moveDown = () => setFocusedIndex((i) => Math.min(len - 1, (i < 0 ? 0 : i + 1)))
      const moveUp = () => setFocusedIndex((i) => Math.max(0, (i < 0 ? 0 : i - 1)))

      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 'j') { e.preventDefault(); moveDown(); return }
      if (e.key === 'ArrowUp'   || e.key.toLowerCase() === 'k') { e.preventDefault(); moveUp(); return }
      if (e.key === 'Enter' && focusedIndex >= 0) { e.preventDefault(); handleItemClick(flatItems[focusedIndex]); return }
      const active = focusedIndex >= 0 ? flatItems[focusedIndex] : null
      if (!active) return
      if (e.key.toLowerCase() === 'e' && !showArchived) { e.preventDefault(); archive(active.id); return }
      if (e.key.toLowerCase() === 'u') {
        e.preventDefault()
        if (active.isRead) markAsUnread(active.id)
        else markAsRead(active.id)
        return
      }
      if (e.key.toLowerCase() === 'a' && unreadCount > 0) { e.preventDefault(); markAllAsRead(); return }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [flatItems, focusedIndex, detail, showArchived, archive, markAsUnread, markAsRead, markAllAsRead, unreadCount, handleItemClick])

  // Phase 20 X5: announce the newest notification to screen readers when
  // the list grows. Only announces the TITLE of the top item so the user
  // isn't flooded.
  useEffect(() => {
    if (notifications.length === 0) return
    const top = notifications[0]
    if (!top || top.isRead) return
    setAriaAnnouncement(`Nova notificação: ${top.title}`)
    const t = setTimeout(() => setAriaAnnouncement(''), 1500)
    return () => clearTimeout(t)
  }, [notifications])

  // Direção A: sem filtro de categoria (as seções categorizam) — só 'all'.
  const empty = emptyStateFor('all', filter, showArchived)

  // Scroll focused item into view when keyboard nav moves past viewport.
  useEffect(() => {
    if (focusedIndex < 0 || !panelRef.current) return
    const el = panelRef.current.querySelector<HTMLElement>(`[data-notif-index="${focusedIndex}"]`)
    el?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion ? 'auto' : 'smooth' })
  }, [focusedIndex, prefersReducedMotion])

  return (
    <>
      {/* Phase 20 X5: aria-live for screen readers. Polite so it doesn't
          interrupt the user's flow but still gets announced. */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {ariaAnnouncement}
      </div>

      {/* Painel — SCRUM-1097 (23/09), direção C. Referências: Linear Inbox
          (prioridade separada, uma linha de filtros), Smashing/Courier
          ("quem, o quê, por quê em 2 s"; ações em massa; preferências por
          tipo). Antes: cabeçalho de 111px com três alturas de controle
          (16/24/21) e chips de 10px; itens de 101px. Agora: cabeçalho de
          44px com ações como botões de ícone 28×28, uma linha de filtros com
          SegmentedControl sm + categoria em Dropdown, item de ~64px. */}
      <div
        role="dialog"
        aria-label="Notificações"
        className={cn(
          'w-[400px] max-w-[calc(100vw-1rem)] overlay-surface overlay-vidro border rounded-[10px] z-50 overflow-hidden',
          aoLado === undefined ? 'absolute top-full right-0 mt-2 animate-slide-in-right' : 'fixed top-2 bottom-2 flex flex-col animate-gaveta-lateral',
        )}
        style={aoLado === undefined ? undefined : { left: aoLado }}
      >
        <div className="h-11 px-3 flex items-center gap-2 border-b border-surface-700">
          <span className="text-sm font-semibold text-surface-50 tracking-[-0.01em]">Notificações</span>
          {!showArchived && (
            <span className="text-2xs text-surface-500 tabular-nums">
              {unreadCount > 0 ? `${unreadCount} não lida${unreadCount === 1 ? '' : 's'}` : 'em dia'}
            </span>
          )}
          {showArchived && <span className="text-2xs text-surface-500">arquivadas</span>}
          <div className="ml-auto flex items-center gap-0.5">
            {!showArchived && (
              <button
                type="button"
                onClick={() => setFilter(filter === 'unread' ? 'all' : 'unread')}
                title={filter === 'unread' ? 'Mostrando só não lidas — clique para ver todas' : 'Mostrar só não lidas'}
                aria-label="Só não lidas"
                aria-pressed={filter === 'unread'}
                className={cn(
                  'w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors hover:bg-[var(--rowhover)]',
                  filter === 'unread' ? 'text-surface-100 bg-[var(--sf2)]' : 'text-surface-500 hover:text-surface-100',
                )}
              >
                <span className={cn('w-2.5 h-2.5 rounded-full border-2 border-current', filter === 'unread' && 'bg-current')} />
              </button>
            )}
            {unreadCount > 0 && !showArchived && (
              <button
                type="button"
                onClick={() => markAllAsRead()}
                title="Marcar todas como lidas (A)"
                aria-label="Marcar todas como lidas"
                className="w-7 h-7 rounded-[6px] flex items-center justify-center text-surface-500 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowArchived(!showArchived)}
              title={showArchived ? 'Voltar às ativas' : 'Ver arquivadas'}
              aria-label={showArchived ? 'Voltar às ativas' : 'Ver arquivadas'}
              aria-pressed={showArchived}
              className={cn(
                'w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors hover:bg-[var(--rowhover)]',
                showArchived ? 'text-surface-100 bg-[var(--sf2)]' : 'text-surface-500 hover:text-surface-100',
              )}
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
            {!semPreferencias && (
              <button
                type="button"
                onClick={() => navigate(comVolta('/settings/notifications', `${location.pathname}${location.search}`))}
                title="Preferências de notificação"
                aria-label="Preferências de notificação"
                className="w-7 h-7 rounded-[6px] flex items-center justify-center text-surface-500 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        <div ref={panelRef} className={cn('overflow-y-auto py-1', aoLado === undefined ? 'max-h-[28rem]' : 'flex-1 min-h-0')} role="list">
          {loading ? (
            <div className="flex justify-center py-8">
              <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : sortedVisible.length === 0 ? (
            <EmptyState icon={Bell} title={empty.title} hint={empty.hint} className="py-12 border-none bg-transparent" />
          ) : (
            <>
              {/* Phase 20 X2: animated list. AnimatePresence handles enter/exit
                  for new and archived items. Reduced-motion disables transitions. */}
              {groups.map((g) => (
                <div key={g.key}>
                  <button
                    type="button"
                    onClick={() => toggleSection(g.key)}
                    aria-expanded={!collapsed[g.key]}
                    className="w-full h-8 px-4 flex items-center gap-1.5 text-2xs font-semibold text-surface-400 hover:text-surface-200 bg-[var(--color-overlay)] sticky top-0 z-10 transition-colors"
                  >
                    <span>{g.label}</span>
                    <span className="font-medium text-surface-500 tabular-nums">· {g.items.filter((x) => !x.isRead).length || g.items.length}</span>
                    <ChevronDown className={cn('ml-auto w-3 h-3 text-surface-500 transition-transform', collapsed[g.key] && '-rotate-90')} />
                  </button>
                  <AnimatePresence initial={false}>
                    {!collapsed[g.key] && g.items.map((n) => {
                      const flatIdx = flatItems.findIndex((it) => it.id === n.id)
                      return (
                        <motion.div
                          key={n.id}
                          data-notif-index={flatIdx}
                          layout={!prefersReducedMotion}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 20, transition: { duration: 0.15 } }}
                          transition={{ duration: 0.18, ease: 'easeOut' }}
                        >
                          <NotificationItem
                            n={n}
                            onClick={() => handleItemClick(n)}
                            onArchive={!showArchived ? () => archive(n.id) : undefined}
                            onMarkUnread={!showArchived && n.isRead ? () => markAsUnread(n.id) : undefined}
                            isFocused={focusedIndex === flatIdx}
                          />
                        </motion.div>
                      )
                    })}
                  </AnimatePresence>
                </div>
              ))}
              {hasMore && (
                <div className="py-2 flex justify-center border-t border-surface-700">
                  <Button size="sm" variant="ghost" onClick={() => loadMore()} disabled={loadingMore}>
                    {loadingMore ? 'Carregando…' : 'Carregar mais'}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Phase 20 X1: keyboard shortcuts hint bar. Discoverable without
            being in the way. */}
        {sortedVisible.length > 0 && (
          <div className="hidden sm:flex items-center justify-center gap-3 h-8 px-3 border-t border-surface-700 bg-[var(--sf2)] text-2xs text-surface-500">
            <span className="inline-flex items-center gap-1"><Kbd>J</Kbd><Kbd>K</Kbd> navegar</span>
            <span className="inline-flex items-center gap-1"><Kbd>↵</Kbd> abrir</span>
            <span className="inline-flex items-center gap-1"><Kbd>E</Kbd> arquivar</span>
            <span className="inline-flex items-center gap-1"><Kbd>U</Kbd> lida</span>
            <span className="inline-flex items-center gap-1"><Kbd>A</Kbd> todas</span>
          </div>
        )}
      </div>
      <AnimatePresence>
        {detail && <NotificationDetailModal n={detail} onClose={() => setDetail(null)} />}
      </AnimatePresence>
    </>
  )
}

