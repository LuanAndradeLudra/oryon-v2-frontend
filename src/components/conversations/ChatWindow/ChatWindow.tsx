import { useEffect, useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { useReducedMotion } from 'framer-motion'
import { ChatHeader } from './ChatHeader'
import { MessageList } from './MessageList'
import { MessageInput } from './MessageInput'
import { HandoffStripe } from './AiHandoffBanner'
import { useMessages } from '@/hooks/useMessages'
import { getSocket } from '@/services/socket'
import type { Conversation, Message, Tag, User, SocketAiPauseUpdated, SocketMessageNew, DealOutcomeInput, SocketAnomalyReviewed, SocketMediaReady, SocketMessageStatus } from '@/types'
import { msRestantesDaJanela } from '@/lib/whatsappWindow'
import { janelaDaConversa, janelaLegada } from '@/lib/janela'
import { useRelogioDoMinuto } from '@/hooks/useRelogioDoMinuto'
import { JanelaDaConversaContexto } from './janelaContexto'
import { useAuth } from '@/contexts/AuthContext'
import { useEventosDaConversa } from '@/hooks/useEventosDaConversa'
import { useEstadoNaUrl, lerBool, escreverBool } from '@/hooks/useEstadoNaUrl'
import { useRegistrarMensagensDoSuporte } from '@/components/support/suporteDaConversa'
import { RodapeDoChat } from '@/components/support/RodapeDoChat'

interface ChatWindowProps {
  conversation: Conversation | null
  allTags: Tag[]
  allUsers: User[]
  /** F10 (SCRUM-882): `dealOutcome` chega junto com `resolved` quando o atendente registrou o desfecho. */
  onStatusChange: (id: string, status: 'open' | 'pending' | 'resolved', dealOutcome?: DealOutcomeInput) => void | boolean | Promise<void | boolean>
  onToggleInfo: () => void
  infoOpen: boolean
  onAddTag: (convId: string, tag: Tag) => void
  onRemoveTag: (convId: string, tagId: string) => void
  onCreateTag?: (name: string, color: string) => Promise<Tag>
  onDeleteTag?: (tagId: string) => Promise<void>
  onAssign: (convId: string, user: User | null) => void
  onTransfer: (convId: string, user: User) => void
  onArchive: (convId: string) => void
  /** Phase 27 — manually pause/resume the WhatsApp AI for this conversation. */
  onSetAiPause: (convId: string, pauseUntil: string | null) => Promise<void> | void
  /** Phase 34 — "Intervir agora": pause using the agent's configured handoff
   *  window (duration resolved server-side). */
  onInterveneAi?: (convId: string) => Promise<void> | void
  /** 28/09 — "Assumir" único (botão e tecla R), vindo da página. */
  onAssumir?: () => void
  /** Phase 27 — invoked when the backend emits 'conversation:ai-pause-updated'. */
  onAiPauseSocketEvent?: (payload: SocketAiPauseUpdated) => void
  /**
   * Phase 29 — page-level handler for send failures. Receives the error
   * (typically an axios error with `response.data.message` populated by
   * `TenantExceptionFilter`). Used to surface a toast at the page; the
   * MessageInput restores the typed text on its side.
   */
  onSendError?: (err: unknown) => void
  /**
   * Phase 29 — pre-detected blocker shown above the input (no department,
   * no WhatsApp line, etc.). Surfaces preconditions BEFORE the operator
   * types and clicks send.
   */
  sendBlockedReason?: { message: string; ctaHref?: string; ctaLabel?: string } | null
  /** When provided, ChatHeader renders a mobile-only back button. */
  onBack?: () => void
}

export function ChatWindow({
  conversation, allTags, allUsers,
  onStatusChange, onToggleInfo, infoOpen,
  onAddTag, onRemoveTag, onCreateTag, onDeleteTag,
  onAssign, onTransfer, onArchive,
  onSetAiPause, onInterveneAi, onAiPauseSocketEvent, onAssumir,
  onSendError, sendBlockedReason,
  onBack,
}: ChatWindowProps) {
  const { user } = useAuth()
  const { messages, loading, carregadaPara, hasMore, fetchMore, sendMessage, addIncomingMessage, updateMessageStatus, updateMediaThumbnail, markAnomaliesReviewed } =
    useMessages(conversation?.id ?? null, undefined, user?.id)

  // T4 fase 1 — eventos da IA e da equipe entre as mensagens. SCRUM-1253 (PO,
  // 06/10): a rotina aparece SEMPRE por padrão; a URL guarda só a escolha de
  // ocultar (`eventos-ocultos=1`). O antigo `eventos=1` era o padrão invertido.
  const meuNome = user ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || null : null
  const ultimaMensagem = messages.length ? messages[messages.length - 1] : null
  const eventos = useEventosDaConversa(conversation?.id ?? null, { ultima: ultimaMensagem, carregando: loading }, meuNome)
  const [eventosOcultos, setEventosOcultos] = useEstadoNaUrl<boolean>('eventos-ocultos', { padrao: false, ler: lerBool, escrever: escreverBool })
  const mostrarEventos = !eventosOcultos
  const alternarEventos = () => setEventosOcultos((v) => !v)

  // Outbound quoted reply: which message the operator is replying to. Cleared
  // when the conversation changes or after a successful send.
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  useEffect(() => { setReplyTo(null) }, [conversation?.id])

  // A mensagem entra na fila de envio da conversa (lib/filaDeEnvio) e o
  // campo fica livre na hora; uma falha chega depois, pelo `aoFalhar`, e
  // vira o toast da página — a bolha que falhou mostra Tentar de novo.
  const handleSendWithErrorReporting = (dto: Parameters<typeof sendMessage>[0]) => {
    sendMessage(dto, (err) => onSendError?.(err))
  }

  // Listen to socket events for real-time message updates in the active chat
  useEffect(() => {
    if (!conversation) return
    const socket = getSocket()
    const handleNew = (payload: SocketMessageNew) => {
      if (payload.conversationId === conversation.id && payload.message) {
        addIncomingMessage(payload.message)
      }
    }
    const handleStatus = (payload: SocketMessageStatus) => {
      if (payload.conversationId && payload.conversationId !== conversation.id) return
      updateMessageStatus(payload)
    }
    const handleAiPause = (payload: SocketAiPauseUpdated) => {
      if (payload.conversationId === conversation.id) {
        onAiPauseSocketEvent?.(payload)
      }
    }
    // SCRUM-806 — "marcar como verificada" vira o check nas bolhas pendentes.
    const handleAnomalyReviewed = (payload: SocketAnomalyReviewed) => {
      if (payload.conversationId === conversation.id) markAnomaliesReviewed(payload)
    }
    // Preview estilo WhatsApp — miniatura de PDF chega depois, via fila
    // assíncrona (media-thumbnail.processor.ts no backend).
    const handleMediaReady = (payload: SocketMediaReady) => {
      if (payload.conversationId === conversation.id) updateMediaThumbnail(payload)
    }
    socket.on('message:new', handleNew)
    socket.on('conversation:updated', handleNew)
    socket.on('message:status', handleStatus)
    socket.on('conversation:ai-pause-updated', handleAiPause)
    socket.on('conversation:anomaly-reviewed', handleAnomalyReviewed)
    socket.on('message:media-ready', handleMediaReady)
    return () => {
      socket.off('message:new', handleNew)
      socket.off('conversation:updated', handleNew)
      socket.off('message:status', handleStatus)
      socket.off('conversation:ai-pause-updated', handleAiPause)
      socket.off('conversation:anomaly-reviewed', handleAnomalyReviewed)
      socket.off('message:media-ready', handleMediaReady)
    }
  }, [conversation?.id, addIncomingMessage, updateMessageStatus, updateMediaThumbnail, markAnomaliesReviewed, onAiPauseSocketEvent])

  const handleStatusChange = async (status: 'open' | 'pending' | 'resolved', dealOutcome?: DealOutcomeInput) => {
    if (!conversation) return
    if (conversation.status === status) return
    return onStatusChange(conversation.id, status, dealOutcome)
  }

  // Janela de 24h do WhatsApp contada da última mensagem DO CLIENTE (28/09 —
  // antes era de `lastMessageAt`, de qualquer remetente: prazo inflado quando a
  // IA falava depois do cliente, e texto livre liberado logo após um modelo,
  // que a Meta recusa). O relógio anda a cada minuto: a janela fecha sozinha
  // com o chat aberto. SCRUM-JANELA: o MESMO relógio da lista — o cabeçalho e a
  // linha da lista mostravam "fecha em 41 min" e "40 min" ao mesmo tempo.
  const agora = useRelogioDoMinuto()
  // SCRUM-JANELA — a janela vem pronta do servidor; aqui só o tempo anda até
  // `fechaEm`. Sem ela (backend antigo), a regra anterior pelas mensagens.
  const janela = conversation
    ? janelaDaConversa(conversation, agora) ?? janelaLegada(msRestantesDaJanela({
        conversationId: conversation.id,
        mensagens: messages,
        carregando: loading,
        temMais: hasMore,
        lastMessageAt: conversation.lastMessageAt,
        lastMessageSenderKind: conversation.lastMessageSenderKind,
        now: agora,
      }))
    : null
  const windowOpen = janela?.estado === 'aberta' || janela?.estado === 'fechando'

  // Hook antes do retorno da tela vazia (regra dos hooks).
  const semMovimento = useReducedMotion()
  // Épico de suporte (SCRUM-1381): o painel do chamado mostra as mensagens marcadas.
  useRegistrarMensagensDoSuporte(messages)

  if (!conversation) {
    // Estado vazio como CENTRO DE COMANDO — o espaço morto vira onboarding
    // dos atalhos de triagem. Quem aprende J/K/E/R atende sem tirar a mão
    // do teclado; quem já sabe, ignora.
    const shortcuts = [
      { keys: ['J', 'K'], label: 'navegar na fila' },
      { keys: ['E'],      label: 'resolver e pular p/ a próxima' },
      { keys: ['R'],      label: 'assumir (atribui a você e pausa a IA)' },
      { keys: ['/'],      label: 'respostas rápidas ao digitar' },
    ]
    return (
      <div className="chat-shell-bg flex-1 flex flex-col items-center justify-center gap-6 px-8">
        <div className="w-12 h-12 rounded-[10px] bg-accent-soft flex items-center justify-center">
          <MessageSquare className="w-6 h-6 text-accent-dark" />
        </div>
        <div className="text-center">
          <p className="text-surface-100 font-display font-semibold text-base tracking-[-0.01em]">Pronto para atender</p>
          <p className="text-surface-400 text-xs leading-[1.5] mt-1">
            Escolha uma conversa na lista — ou triage direto pelo teclado
          </p>
        </div>
        <div className="hidden md:grid grid-cols-2 gap-x-8 gap-y-2.5">
          {shortcuts.map((s) => (
            <div key={s.label} className="flex items-center gap-2.5 text-xs text-surface-400">
              <span className="flex items-center gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="min-w-[22px] px-1.5 py-1 rounded-[6px] bg-[var(--sf2)] border border-[var(--bd2)] text-surface-300 font-mono text-[11px] text-center leading-none">
                    {k}
                  </kbd>
                ))}
              </span>
              {s.label}
            </div>
          ))}
        </div>
      </div>
    )
  }

  // SCRUM-1253 (PO, 11/10): troca de conversa com transição leve — ao trocar,
  // o corpo some NA HORA (a lista anterior não pisca) e, quando a 1ª página
  // DESTA conversa chega, sobe 6px com fade (240 ms, ease-out). O cabeçalho e
  // o campo de texto ficam firmes. Com "reduzir movimento", só o fade.
  // CSS puro, SEM `key` e sem motion.div: a página vive dentro do
  // AnimatePresence do PageTransition — com `key` os corpos antigos ficavam
  // empilhados (vários scrolls numa conversa só) e o motion.div não voltava
  // do estado escondido. Visível termina em `transform: none` (não cria
  // contêiner para nada `fixed` lá dentro).
  const conversaPronta = carregadaPara === conversation.id
  const estiloDoCorpo: React.CSSProperties = conversaPronta
    ? { opacity: 1, transform: 'none', transition: 'opacity 240ms cubic-bezier(0.22,1,0.36,1), transform 240ms cubic-bezier(0.22,1,0.36,1)' }
    : { opacity: 0, transform: semMovimento ? 'none' : 'translateY(6px)', transition: 'none' }

  return (
    <div className="chat-shell-bg flex-1 flex flex-col min-w-0 min-h-0 relative overflow-hidden">
      {/* Phase 32 — the tenant-wide setup blockers banner moved into the
          topbar (TopBarReadinessIndicator). The user_in_department blocker
          still surfaces inline above the message input via
          MessageInput.blockedReason, since that's a per-flow gate that the
          operator needs to see right next to the send action. */}
      <ChatHeader
        conversation={conversation}
        janela={janela}
        allTags={allTags}
        allUsers={allUsers}
        onStatusChange={handleStatusChange}
        onToggleInfo={onToggleInfo}
        infoOpen={infoOpen}
        onAddTag={(tag) => onAddTag(conversation.id, tag)}
        onRemoveTag={(tagId) => onRemoveTag(conversation.id, tagId)}
        onCreateTag={onCreateTag}
        onDeleteTag={onDeleteTag}
        onAssign={(user) => onAssign(conversation.id, user)}
        onTransfer={(user) => onTransfer(conversation.id, user)}
        onArchive={() => onArchive(conversation.id)}
        onSetAiPause={(until) => onSetAiPause(conversation.id, until)}
        onInterveneAi={onInterveneAi ? () => onInterveneAi(conversation.id) : undefined}
        onAssumir={onAssumir}
        onBack={onBack}
      />
      {/* 2px peripheral status strip — emerald when AI is responding, amber
          when a human took over. Replaces the 52px banner that used to live
          here. The chip in the header carries the actions; the strip is just
          the "where am I?" sticky signal. */}
      <HandoffStripe aiPausedUntil={conversation.aiPausedUntil} />
      <div className="flex-1 min-h-0 flex flex-col" style={estiloDoCorpo}>
      <JanelaDaConversaContexto.Provider value={janela}>
      <MessageList
        messages={messages}
        loading={loading}
        hasMore={hasMore}
        onLoadMore={fetchMore}
        onReply={setReplyTo}
        contact={conversation.contact}
        eventos={eventos}
        mostrarEventos={mostrarEventos}
        onAlternarEventos={alternarEventos}
      />
      </JanelaDaConversaContexto.Provider>
      </div>
      {/* key por conversa (28/09): sem ela o rascunho, os anexos e o
          "modelo enviado" sobreviviam à troca de conversa — digitar em A,
          apertar J e Enviar mandava o texto para B. */}
      <RodapeDoChat>
      <MessageInput
        key={conversation.id}
        onSend={handleSendWithErrorReporting}
        contactId={conversation.contact.id}
        conversationId={conversation.id}
        windowOpen={windowOpen}
        windowHoursLeft={Math.max(1, Math.ceil((janela?.restanteMs ?? 0) / 3_600_000))}
        janela={janela}
        blockedReason={sendBlockedReason}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
      />
      </RodapeDoChat>
    </div>
  )
}

