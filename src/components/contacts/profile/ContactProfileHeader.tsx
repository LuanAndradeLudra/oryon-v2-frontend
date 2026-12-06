import { useState } from 'react'
import {
  ArrowLeft, Copy, Check, MessageSquare, StickyNote, CalendarClock,
  MoreHorizontal, Send, Trash2, UserCheck, MessageCircle, Handshake,
} from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/ui/Modal'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { StageBadge } from '@/components/contacts/StageBadge'
import { MoveStageModal } from '@/components/contacts/MoveStageModal'
import { LeadScorePill } from '@/components/contacts/LeadScorePill'
import { useCRMConfig } from '@/contexts/CRMConfigContext'
import { useAuth } from '@/contexts/AuthContext'
import { useTenantVocab } from '@/contexts/TenantVocabContext'
import { defaultSalesPipeline } from '@/lib/pipelineKinds'
import { isAdminTier } from '@/lib/roleHelpers'
import { relativeDate, cn } from '@/lib/utils'
import { computeWhatsAppWindow, type WhatsAppWindowState } from '@/lib/whatsappWindow'
import { janelaDaConversa, linhaDoPerfil } from '@/lib/janela'
import { useRelogioDoMinuto } from '@/hooks/useRelogioDoMinuto'
import { SeloDaJanela } from '@/components/conversations/SeloDaJanela'
import { AddToPipelineMenu } from '@/components/deals/AddToPipelineMenu'
import { useAddToPipeline } from '@/hooks/useAddToPipeline'
import type { Contact, JanelaDaConversa } from '@/types'

interface ContactProfileHeaderProps {
  contact: Contact
  /** Última atividade (timestamp da última mensagem da conversa mais recente). */
  lastActivityAt?: string | null
  /** Preview da última mensagem, para a linha de contexto. */
  lastMessagePreview?: string | null
  /** Remetente da última mensagem — precisa da janela de 24h. */
  lastMessageSenderKind?: 'client' | 'operator' | 'ai' | 'campaign' | 'rule' | null
  /** SCRUM-JANELA FJ4 — a janela de 24h pronta do servidor (conversa mais recente). */
  janela?: JanelaDaConversa | null
  /** Nome do último atendente atribuído (de getStats). */
  assignedTo?: string | null
  onBack: () => void
  /** Para onde o voltar leva, em palavras — a ficha tem mais de uma origem. */
  backLabel?: string
  onOpenChat: () => void
  onSendTemplate: () => void
  onAddNote: () => void
  /** Criar tarefa — opcional (só quando o módulo de tarefas está ativo). */
  onAddTask?: () => void
  onDelete: () => Promise<void> | void
  /** Compacto (mobile): esconde ações secundárias e tags. */
  compact?: boolean
  /** PROPOSTA do Auditor (protótipo reversível — ver PR): o badge de situação
   *  do contato vira clicável aqui no cabeçalho (N1) em vez de morar num card
   *  de largura inteira no corpo da ficha, que competia visualmente com os
   *  Funis reais e usava "funil" pra nomear o ciclo de vida do contato (achado
   *  de colisão de vocabulário). Opcional: sem isto, o badge fica só leitura
   *  (comportamento anterior). */
  onStageChanged?: (next: string) => void
}

const MAX_TAGS = 3

// Cor do chip da janela por estado (token semântico, theme-aware).
const WINDOW_CHIP: Record<WhatsAppWindowState, string> = {
  open:    'var(--color-status-active)',
  closing: 'var(--color-warning)',
  active:  'var(--color-status-info)',
  closed:  'var(--color-status-muted)',
}

/**
 * Header/hero persistente do perfil (padrão Salesforce "highlights panel"):
 * identidade + qualificação + estado operacional (janela de 24h, última
 * atividade, responsável) + ações primárias sobrevivem ao scroll.
 */
export function ContactProfileHeader({
  contact, lastActivityAt, lastMessagePreview, lastMessageSenderKind, janela, assignedTo,
  onBack, backLabel = 'Voltar para contatos', onOpenChat, onSendTemplate, onAddNote, onAddTask, onDelete, onStageChanged, compact = false,
}: ContactProfileHeaderProps) {
  const addToPipeline = useAddToPipeline()
  const { stages, pipelines } = useCRMConfig()
  const { vocab } = useTenantVocab()
  const salesPipeline = defaultSalesPipeline(pipelines)
  const { user } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [copied, setCopied] = useState(false)
  const [stageModalOpen, setStageModalOpen] = useState(false)
  const canDelete = isAdminTier(user?.role)

  const handleCopyWa = () => {
    navigator.clipboard.writeText(contact.waId).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const tags = contact.tags ?? []
  const shownTags = tags.slice(0, MAX_TAGS)
  // SCRUM-JANELA FJ4 — com a janela do servidor, o selo e a linha do PLANO §3.4;
  // sem ela (backend antigo), o cálculo de antes pelo autor da última mensagem.
  const agora = useRelogioDoMinuto()
  const janelaNaTela = janelaDaConversa({ janela }, agora)
  const window24h = janelaNaTela ? null : computeWhatsAppWindow({ lastMessageAt: lastActivityAt, lastMessageSenderKind })

  return (
    <div className={cn(compact ? 'px-3 pt-4 pb-3' : 'px-4 pt-5 pb-3.5')}>
      <div className="flex items-start gap-3">
        <button
          onClick={onBack}
          title={backLabel}
          aria-label={backLabel}
          className="mt-0.5 p-2 rounded-[6px] text-surface-500 hover:text-surface-200 hover:bg-[var(--rowhover)] transition-all flex-shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <Avatar name={contact.displayName} imageUrl={contact.profilePicUrl} size={compact ? 'sm' : 'lg'} online={!!contact.lastSeenAt} />

        <div className="flex-1 min-w-0 flex flex-col gap-1">
          {/* Linha 1 — identidade */}
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h1 className="font-display text-base font-semibold tracking-[-0.01em] text-surface-50 truncate">
              {contact.displayName || contact.waId}
            </h1>
            {onStageChanged ? (
              <button
                type="button"
                onClick={() => setStageModalOpen(true)}
                title="Mudar situação do contato"
                className="rounded-full transition-opacity hover:opacity-80 cursor-pointer"
              >
                {contact.stage
                  ? <StageBadge stage={contact.stage} stages={stages} size={compact ? 'sm' : 'md'} />
                  : (
                    <span className={cn(
                      'inline-flex items-center font-medium border rounded-full border-dashed border-surface-600 text-surface-500',
                      compact ? 'text-[11px] px-2 py-0.5' : 'text-xs px-2.5 py-1',
                    )}>
                      Definir situação
                    </span>
                  )}
              </button>
            ) : (
              contact.stage && <StageBadge stage={contact.stage} stages={stages} size={compact ? 'sm' : 'md'} />
            )}
            {typeof contact.leadScore === 'number' && contact.leadScore > 0 && (
              <LeadScorePill score={contact.leadScore} />
            )}
            {!compact && shownTags.length > 0 && (
              <span className="hidden 2xl:flex items-center gap-1 min-w-0">
                {shownTags.map((tag) => (
                  <span
                    key={tag.id}
                    className="color-chip inline-flex items-center rounded-[6px] border px-1.5 py-px text-[11px] font-medium truncate max-w-[110px]"
                    style={{ ['--chip']: tag.color } as React.CSSProperties}
                  >
                    {tag.name}
                  </span>
                ))}
                {tags.length > MAX_TAGS && (
                  <span className="text-[11px] text-surface-400">+{tags.length - MAX_TAGS}</span>
                )}
              </span>
            )}
          </div>

          {/* Linha 2 — contexto operacional: número, empresa, última atividade, responsável */}
          <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap text-xs text-surface-400 min-w-0">
            <button
              onClick={handleCopyWa}
              title="Copiar número"
              className="inline-flex items-center gap-1 hover:text-surface-200 transition-colors cursor-pointer"
            >
              {contact.waId}
              {copied ? <Check className="w-3 h-3 text-brand-400" /> : <Copy className="w-3 h-3 opacity-60" />}
            </button>

            {!compact && contact.company && (
              <span className="text-surface-400 truncate max-w-[220px]">
                <span className="text-surface-600">·</span> {contact.jobTitle ? `${contact.jobTitle}, ` : ''}{contact.company}
              </span>
            )}

            {!compact && lastActivityAt && (
              <span className="inline-flex items-center gap-1 text-surface-400 min-w-0">
                <span className="text-surface-600">·</span>
                <MessageCircle className="w-3 h-3 text-surface-500 flex-shrink-0" />
                <span className="whitespace-nowrap">Última {relativeDate(lastActivityAt)}</span>
                {lastMessagePreview && (
                  <span className="text-surface-500 truncate max-w-[200px]">— {lastMessagePreview}</span>
                )}
              </span>
            )}

            {!compact && assignedTo && (
              <span className="inline-flex items-center gap-1 text-surface-400">
                <span className="text-surface-600">·</span>
                <UserCheck className="w-3 h-3 text-surface-500" />
                <span className="whitespace-nowrap">{assignedTo}</span>
              </span>
            )}
          </div>
        </div>

        {/* Ações */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {janelaNaTela && (
            <SeloDaJanela janela={janelaNaTela} agora={agora} dica={linhaDoPerfil(janelaNaTela, agora)} className="hidden sm:inline-flex" />
          )}
          {window24h && (
            <span
              title={window24h.detail}
              className="color-chip-soft hidden sm:inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold"
              style={{ ['--chip']: WINDOW_CHIP[window24h.state] } as React.CSSProperties}
            >
              <MessageCircle className="w-3 h-3" />
              {window24h.label}
            </span>
          )}
          {/* SCRUM-965 tinha deixado "Novo negócio" como único primary da ficha.
              O acento de marca com sombra colorida pesava demais para uma ação
              que convive com "Conversar" e com o menu de funis: as três agora
              são sóbrias, e a hierarquia fica na ordem, não na cor. */}
          <Button size="sm" variant="primary" leftIcon={<MessageSquare className="w-3.5 h-3.5" />} onClick={onOpenChat}>
            Conversar
          </Button>
          {/* A3 (SCRUM-925): ação primária da ficha — criar negócio deixa de
              depender de abrir o menu de funis (P2). O menu continua ao lado,
              para funil de processo e como atalho. */}
          {salesPipeline && (
            <Button
              size="sm"
              variant="neutral"
              leftIcon={<Handshake className="w-3.5 h-3.5" />}
              onClick={() => addToPipeline.requestAdd({
                contactId: contact.id,
                contactName: contact.displayName || contact.waId,
                pipeline: salesPipeline,
              })}
            >
              Novo {vocab.deal.toLowerCase()}
            </Button>
          )}
          {/* F9 (SCRUM-875): mesma ação da conversa, aqui sem conversa de origem. */}
          <AddToPipelineMenu
            contactId={contact.id}
            contactName={contact.displayName || contact.waId}
            size="sm"
            onPick={(pipeline) => addToPipeline.requestAdd({ contactId: contact.id, contactName: contact.displayName || contact.waId, pipeline })}
            onOpenDetailed={() => addToPipeline.requestAddDetailed({ contactId: contact.id, contactName: contact.displayName || contact.waId })}
          />
          {addToPipeline.dialogs}
          {!compact && (
            <>
              <Button size="sm" variant="neutral" leftIcon={<StickyNote className="w-3.5 h-3.5" />} onClick={onAddNote}>
                Nota
              </Button>
              {onAddTask && (
                <Button size="sm" variant="neutral" leftIcon={<CalendarClock className="w-3.5 h-3.5" />} onClick={onAddTask}>
                  Tarefa
                </Button>
              )}
            </>
          )}
          <Dropdown
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            align="right"
            anchor={
              <button
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Mais ações"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="w-7 h-7 rounded-[6px] border border-[var(--bd2)] flex items-center justify-center text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-all cursor-pointer"
              >
                <MoreHorizontal className="w-[15px] h-[15px]" />
              </button>
            }
          >
            <DropdownItem icon={Send} onClick={() => { setMenuOpen(false); onSendTemplate() }}>
              Enviar template
            </DropdownItem>
            {compact && (
              <DropdownItem icon={StickyNote} onClick={() => { setMenuOpen(false); onAddNote() }}>
                Adicionar nota
              </DropdownItem>
            )}
            {canDelete && (
              <>
                <DropdownSeparator />
                <DropdownItem danger icon={Trash2} onClick={() => { setMenuOpen(false); setConfirmDelete(true) }}>
                  Excluir contato
                </DropdownItem>
              </>
            )}
          </Dropdown>
        </div>
      </div>

      <ConfirmModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => { setConfirmDelete(false); void onDelete() }}
        title="Excluir contato"
        impact={{ label: `O contato "${contact.displayName || contact.waId}" e todo o seu histórico serão excluídos permanentemente`, tone: 'danger' }}
        description="Esta ação é irreversível."
        confirmLabel="Excluir contato"
        danger
      />

      {onStageChanged && (
        <MoveStageModal
          open={stageModalOpen}
          onClose={() => setStageModalOpen(false)}
          contactId={contact.id}
          contactName={contact.displayName}
          currentStage={contact.stage}
          onStageChanged={(next) => { setStageModalOpen(false); onStageChanged(next) }}
        />
      )}
    </div>
  )
}
