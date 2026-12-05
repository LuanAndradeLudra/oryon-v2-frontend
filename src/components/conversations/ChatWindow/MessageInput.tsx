import { useCallback, useState, useRef, useEffect, type KeyboardEvent } from 'react'
import {
  Send, Paperclip, AlertTriangle, Zap, Image, FileText, Video, ChevronDown,
  Scissors, Copy, Clipboard, CopyCheck, CornerUpLeft, X, Loader2, Settings2, Clock,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { CannedResponse, Message, SendMessageDto, WhatsAppTemplate } from '@/types'
import { EmojiPickerButton } from '@/components/ui/EmojiPickerButton'
import { Banner } from '@/components/ui/Banner'
import { Button } from '@/components/ui/Button'
import { TemplateSendModal } from '@/components/templates/TemplateSendModal'
import { templateListError } from '@/components/templates/templateListError'
import { cannedResponsesApi, templatesApi } from '@/services/api'
import { useContextMenu } from '@/hooks/useContextMenu'
import type { ContextMenuEntry } from '@/components/ui/ContextMenu'
import { useToast } from '@/hooks/useToast'
import { inferMessageType } from '@/lib/inferMessageType'
import { renderPdfThumbnail } from '@/lib/renderPdfThumbnail'
import { useAuth } from '@/contexts/AuthContext'
import { Link } from 'react-router-dom'
import { useComVolta } from '@/hooks/useComVolta'
import { isAdminTier } from '@/lib/roleHelpers'
import { PEDIR_TEMPLATE_EVENT } from '@/lib/pedidoDeTemplate'
import { agoraNoServidor, avisoDoComposer, janelaLegada, rodapeDoComposer, type JanelaNaTela } from '@/lib/janela'
import { PainelDeConfiguracao } from '@/components/settings/PainelDeConfiguracao'
import { QuickReplies } from '@/components/settings/sections/QuickReplies'

const MAX_FILE_SIZE = 16 * 1024 * 1024 // 16MB — mesmo limite do backend

/** Um anexo "em espera" no input: fica no preview até o operador clicar em
 *  Enviar (UX estilo Claude/ChatGPT). `id` serve de key de render/remoção;
 *  `previewUrl` é uma objectURL só para imagens, revogada ao remover/desmontar. */
type StagedAttachment = {
  id: string
  file: File
  previewUrl?: string
  /** Miniatura da 1ª página, renderizada no navegador — só pra PDF, resolve
   *  de forma assíncrona logo após o anexo entrar em espera (ver stageFiles).
   *  Pedido do usuário 2026-09-23: bolha otimista não fica sem preview
   *  enquanto a mensagem está "pendente". */
  thumbnailUrl?: string
}

/** Tamanho legível para o preview do anexo (B / KB / MB). */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Ícone por tipo de arquivo (fallback documento) para o card de preview. */
function fileIcon(file: File) {
  if (file.type.startsWith('video/')) return Video
  if (file.type.startsWith('image/')) return Image
  return FileText
}

/** Limite de texto do WhatsApp Cloud API (mensagem de texto). */
const WA_TEXT_LIMIT = 4096
/** Legenda de imagem/vídeo/documento na Meta (SCRUM-1161). O backend manda
 *  "Nome:
<texto>", então o teto do texto desconta o prefixo. */
const WA_CAPTION_LIMIT = 1024

/**
 * SCRUM-1253 (PO, 07/10): janela de 24h fechada (aviso) e aberta (campo) ocupam
 * EXATAMENTE o mesmo espaço — mesmo invólucro, mesma altura mínima da caixa e a
 * mesma faixa de atalhos embaixo (vazia no aviso). Antes, ao reabrir a janela,
 * o campo subia 60 px: o aviso era mais baixo e não reservava a fileira de
 * respostas rápidas.
 */
const COMPOSER_INVOLUCRO = 'px-4 pt-0 pb-[max(0.875rem,env(safe-area-inset-bottom))] flex-shrink-0 min-w-0 bg-transparent'
const COMPOSER_ALTURA = 'min-h-[88px]'
const FAIXA_ATALHOS = 'mt-2 h-6'

interface MessageInputProps {
  /**
   * Põe a mensagem na fila de envio da conversa (lib/filaDeEnvio) e volta na
   * hora — o campo não espera o envio. Uma falha aparece na própria bolha
   * (Tentar de novo / Descartar), nunca devolve texto ou anexo ao campo.
   */
  onSend: (dto: SendMessageDto) => Promise<unknown> | void
  /** Used only by the "Escolher template" flow (24h window closed) to call
   *  contactsApi.sendTemplate — a real WhatsApp template, not a text message. */
  contactId: string
  /** SCRUM-JANELA FJ2 — para a bolha com falha abrir a escolha de template desta conversa. */
  conversationId?: string
  windowOpen: boolean
  /** Horas restantes da janela de 24h (só pra o aviso do rodapé do composer). */
  windowHoursLeft?: number
  /** SCRUM-JANELA FJ3 — o estado da janela (do servidor) para os textos do composer. */
  janela?: JanelaNaTela | null
  disabled?: boolean
  /**
   * When set, the input is locked with a clear explanation instead of
   * showing the chat input area. Use to surface "you can't send messages
   * right now" preconditions (no WhatsApp number, no department, etc.)
   * BEFORE the operator types and clicks send.
   */
  blockedReason?: { message: string; ctaHref?: string; ctaLabel?: string } | null
  /** When set, shows a "replying to" bar and the next send quotes this message. */
  replyTo?: Message | null
  onCancelReply?: () => void
}

/** One-line preview of the message being replied to (for the compose bar). */
function replyPreview(m: Message): string {
  if (m.body && m.body.trim()) return m.body.trim()
  switch (m.type) {
    case 'image': return '📷 Imagem'
    case 'video': return '🎥 Vídeo'
    case 'audio': return '🎤 Áudio'
    case 'document': return '📄 Documento'
    case 'sticker': return 'Figurinha'
    case 'location': return '📍 Localização'
    case 'contacts': return '👤 Contato'
    default: return 'Mensagem'
  }
}

// ── Quick Reply Picker ─────────────────────────────────────────────────────────

function QuickReplyPicker({
  query,
  responses,
  activeIndex,
  onSelect,
}: {
  query: string
  responses: CannedResponse[]
  activeIndex: number
  onSelect: (r: CannedResponse) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  if (responses.length === 0) return null
  return (
    <div
      ref={listRef}
      className="absolute bottom-full left-0 right-0 mb-2 z-50 overlay-surface overlay-vidro border rounded-[10px] overflow-hidden max-h-56 overflow-y-auto"
    >
      <div className="px-3 py-2 border-b border-surface-700 flex items-center gap-1.5 sticky top-0 overlay-vidro z-10">
        <Zap className="w-3 h-3 text-accent-dark" />
        <span className="text-2xs font-semibold text-surface-400">
          Respostas rápidas {query ? `— /${query}` : ''}
        </span>
      </div>
      {responses.map((r, i) => (
        <button
          key={r.id}
          ref={i === activeIndex ? activeRef : null}
          onClick={() => onSelect(r)}
          className={cn(
            'w-full text-left px-3 py-2.5 transition-colors border-b border-surface-700 last:border-0',
            i === activeIndex ? 'bg-accent-soft' : 'hover:bg-[var(--rowhover)]'
          )}
        >
          <div className="flex items-baseline gap-2">
            <code className="text-[11px] font-mono text-accent-dark bg-accent-soft px-1.5 py-0.5 rounded flex-shrink-0">
              /{r.shortcut}
            </code>
            <span className="text-xs font-medium text-surface-200 truncate">{r.title}</span>
          </div>
          <p className="text-[11px] text-surface-500 truncate mt-0.5 pl-0.5">{r.body}</p>
        </button>
      ))}
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────────────

export function MessageInput({ onSend, contactId, conversationId, windowOpen, windowHoursLeft, janela, disabled, blockedReason, replyTo, onCancelReply }: MessageInputProps) {
  const { toast } = useToast()
  // Respostas rápidas se gerenciam aqui mesmo, num painel ao lado (mesma
  // seção de Configurações): a necessidade nasce escrevendo a mensagem.
  // Criar/editar é só admin+ (o mesmo gate da seção).
  const { user: autor } = useAuth()
  const podeGerenciarRespostas = isAdminTier(autor?.role)
  const [gerenciandoRespostas, setGerenciandoRespostas] = useState(false)
  const irCom = useComVolta()
  const [text, setText] = useState('')
  // SCRUM-JANELA FJ3 — "aguardando o contato" vem do servidor (sobrevive a
  // recarregar). Isto é só a ponte entre o envio do template daqui e o evento
  // do servidor que confirma o estado: vale só enquanto a `janela` da tela for
  // anterior ao envio (ver `telaDaJanela`). Guarda a conversa junto — nunca
  // passa para outra conversa.
  const [templateEnviadoAqui, setTemplateEnviadoAqui] = useState<{ conversa: string | undefined; em: Date } | null>(null)
  const [allResponses, setAllResponses] = useState<CannedResponse[]>([])
  const [pickerResponses, setPickerResponses] = useState<CannedResponse[]>([])
  const [pickerActive, setPickerActive] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [showAttachMenu, setShowAttachMenu] = useState(false)
  const [attachments, setAttachments] = useState<StagedAttachment[]>([])
  // Com anexo, o texto vira legenda do 1º arquivo: o teto é o da legenda.
  const limiteDoTexto = attachments.length > 0
    ? WA_CAPTION_LIMIT - ((autor?.firstName ?? '').length + 2)
    : WA_TEXT_LIMIT
  const textoPassaDoLimite = text.trim().length > limiteDoTexto
  const [dragOver, setDragOver] = useState(false)
  // id do anexo cujo POST está em voo (envio sequencial) — dirige o spinner.
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  // Refs used by the outside-click handler below so a mousedown on the
  // menu itself (or on the clip toggle) doesn't pre-emptively close it.
  // Without these, mousedown on "Imagem"/"Documento"/"Vídeo" unmounts the
  // button before mouseup fires — and the browser then never dispatches
  // the click event, so the hidden file input is never .click()ed.
  const attachMenuRef = useRef<HTMLDivElement>(null)
  const attachButtonRef = useRef<HTMLButtonElement>(null)

  // SCRUM-1069: capacitor-init.ts já dispara `cap:keyboardShow`/`cap:keyboardHide`
  // (app nativo — no-op em navegador, o evento nunca é despachado lá), mas até
  // aqui nada os escutava, então o teclado on-screen podia cobrir o composer
  // sem nenhum ajuste. `scrollIntoView` é seguro mesmo quando o WebView já
  // redimensiona sozinho (efeito colateral no máximo redundante, nunca ruim).
  useEffect(() => {
    const handleKeyboardShow = () => {
      textareaRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
    }
    window.addEventListener('cap:keyboardShow', handleKeyboardShow)
    return () => window.removeEventListener('cap:keyboardShow', handleKeyboardShow)
  }, [])

  const buildInputContextMenu = useCallback((): ContextMenuEntry[] => {
    const el = textareaRef.current
    const hasSelection = !!el && el.selectionStart !== el.selectionEnd
    return [
      {
        label: 'Cortar',
        icon: Scissors,
        shortcut: 'Ctrl+X',
        disabled: !hasSelection,
        onClick: () => {
          if (!el) return
          const selected = el.value.slice(el.selectionStart, el.selectionEnd)
          navigator.clipboard.writeText(selected).catch(() => {})
          const before = el.value.slice(0, el.selectionStart)
          const after = el.value.slice(el.selectionEnd)
          setText(before + after)
          requestAnimationFrame(() => {
            el.focus()
            el.setSelectionRange(before.length, before.length)
          })
        },
      },
      {
        label: 'Copiar',
        icon: Copy,
        shortcut: 'Ctrl+C',
        disabled: !hasSelection,
        onClick: () => {
          if (!el) return
          const selected = el.value.slice(el.selectionStart, el.selectionEnd)
          navigator.clipboard.writeText(selected).catch(() => {})
        },
      },
      {
        label: 'Colar',
        icon: Clipboard,
        shortcut: 'Ctrl+V',
        onClick: async () => {
          if (!el) return
          try {
            const clip = await navigator.clipboard.readText()
            const before = el.value.slice(0, el.selectionStart)
            const after = el.value.slice(el.selectionEnd)
            const next = before + clip + after
            setText(next)
            requestAnimationFrame(() => {
              el.focus()
              const pos = before.length + clip.length
              el.setSelectionRange(pos, pos)
            })
          } catch { /* clipboard denied */ }
        },
      },
      { separator: true },
      {
        label: 'Selecionar tudo',
        icon: CopyCheck,
        shortcut: 'Ctrl+A',
        onClick: () => {
          if (!el) return
          el.focus()
          el.setSelectionRange(0, el.value.length)
        },
      },
      { separator: true },
      {
        label: 'Respostas rápidas',
        icon: Zap,
        onClick: () => {
          setText('/')
          requestAnimationFrame(() => textareaRef.current?.focus())
        },
      },
      ...(podeGerenciarRespostas
        ? [{ label: 'Gerenciar respostas rápidas', icon: Settings2, onClick: () => setGerenciandoRespostas(true) }]
        : []),
    ]
  }, [podeGerenciarRespostas])

  const { onContextMenu: onInputContextMenu } = useContextMenu(buildInputContextMenu)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const documentInputRef = useRef<HTMLInputElement>(null)

  // Carrega as respostas rápidas — e de novo ao fechar o painel de gerenciar,
  // para a resposta recém-criada já aparecer nos atalhos e no "/".
  const carregarRespostas = useCallback(() => {
    cannedResponsesApi.fetchAll().then(setAllResponses).catch(() => {})
  }, [])
  useEffect(() => { carregarRespostas() }, [carregarRespostas])
  const fecharGerenciarRespostas = useCallback(() => {
    setGerenciandoRespostas(false)
    carregarRespostas()
  }, [carregarRespostas])

  // Close attach menu when clicking outside. We MUST check that the click
  // wasn't on the menu (or its toggle), otherwise a mousedown on one of the
  // type buttons closes the menu before mouseup fires — the browser then
  // doesn't dispatch a click event, so the hidden <input type="file">
  // .click() never runs and the file picker never opens.
  useEffect(() => {
    if (!showAttachMenu) return
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        attachMenuRef.current?.contains(target) ||
        attachButtonRef.current?.contains(target)
      ) {
        return
      }
      setShowAttachMenu(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showAttachMenu])

  // Filter quick replies as user types /
  useEffect(() => {
    const slashMatch = text.match(/^\/(\S*)$/)
    if (slashMatch) {
      const query = slashMatch[1].toLowerCase()
      const filtered = allResponses.filter(
        (r) =>
          r.shortcut.toLowerCase().startsWith(query) ||
          r.title.toLowerCase().includes(query)
      )
      // Código anterior à extração do modal de template: o React Compiler passou a analisar este componente
      // (o IIFE do modal saiu) e aponta o padrão; filtrar+abrir o picker ao digitar '/' é intencional.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPickerResponses(filtered)
      setPickerActive(filtered.length > 0)
      setActiveIndex(0)
    } else {
      setPickerActive(false)
      setPickerResponses([])
    }
  }, [text, allResponses])

  const handleSelectResponse = (r: CannedResponse) => {
    setText(r.body)
    setPickerActive(false)
    setTimeout(() => textareaRef.current?.focus(), 0)
  }

  const handleSend = () => {
    const trimmed = text.trim()
    // Envia com texto E/OU anexos. Só bloqueia quando não há nada dos dois.
    if ((!trimmed && attachments.length === 0) || disabled) return
    // O backend recusaria (400) — avisa aqui, sem limpar o campo.
    if (textoPassaDoLimite) return

    const staged = attachments
    const replyWamid = replyTo?.wamid ?? undefined

    // SCRUM-1161 (PO 15/10, opção A): texto E anexos saem do campo na hora —
    // o andamento fica só na bolha (fila de envio da conversa, ver
    // lib/filaDeEnvio). Antes o anexo ficava girando aqui até a Meta
    // responder, e um novo Enter o reenviava. Falha = a bolha mostra
    // Tentar de novo / Descartar; nada volta para o campo.
    setText('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    setAttachments([])
    onCancelReply?.()

    if (staged.length === 0) {
      void onSend({ body: trimmed, replyToWamid: replyWamid })
      return
    }

    // 1 mensagem por arquivo, na ordem; o texto vira legenda só do 1º
    // (decisão SCRUM-269), idem o reply.
    staged.forEach((item, i) => {
      // Achado 2026-09-23: mediaCaption só para DOCUMENTO (título do card);
      // para imagem/vídeo o nome do arquivo não pode virar legenda.
      void onSend({
        file: item.file,
        mediaCaption: inferMessageType(item.file.type) === 'document' ? item.file.name : undefined,
        body: i === 0 ? trimmed || undefined : undefined,
        replyToWamid: i === 0 ? replyWamid : undefined,
        clientThumbnailUrl: item.thumbnailUrl,
      })
      // A bolha usa o próprio blob do arquivo; o da prévia do campo já não serve.
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    })
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (pickerActive) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIndex((i) => Math.min(i + 1, pickerResponses.length - 1))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIndex((i) => Math.max(i - 1, 0))
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        if (pickerResponses[activeIndex]) handleSelectResponse(pickerResponses[activeIndex])
        return
      }
      if (e.key === 'Escape') {
        setPickerActive(false)
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleInput = () => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 120) + 'px'
  }

  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([])
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false)
  const [loadingTemplates, setLoadingTemplates] = useState(false)
  // Falha ao listar NÃO é "nenhum template aprovado": o atendente recebia 403
  // e via a lista vazia, sem saber por quê. Fica o texto do backend; reabrir
  // o seletor tenta de novo (a lista continua vazia).
  const [templatesError, setTemplatesError] = useState<string | null>(null)
  // Selecting a template opens a review modal (below) instead of sending
  // immediately, so the operator can inspect the full structure first.
  const [previewTemplate, setPreviewTemplate] = useState<WhatsAppTemplate | null>(null)
  const carregarTemplates = () => {
    if (templates.length > 0 || loadingTemplates) return
    setLoadingTemplates(true)
    setTemplatesError(null)
    templatesApi.list('APPROVED')
      .then((r) => setTemplates(Array.isArray(r.data) ? r.data : []))
      .catch((e) => setTemplatesError(templateListError(e)))
      .finally(() => setLoadingTemplates(false))
  }
  const toggleTemplatePicker = () => {
    if (!templatePickerOpen) carregarTemplates()
    setTemplatePickerOpen((v) => !v)
  }

  // SCRUM-JANELA FJ2 — "Enviar template" na bolha com a falha de janela fechada
  // abre a escolha de template aqui (o cartão da janela fechada já está na tela).
  const carregarTemplatesRef = useRef(carregarTemplates)
  carregarTemplatesRef.current = carregarTemplates
  // O seletor só existe no cartão da janela fechada (e com botão de template):
  // com a janela aberta, bloqueado ou trocou de número, o pedido é ignorado —
  // senão ficava "aberto" escondido e aparecia sozinho mais tarde.
  const seletorPodeAbrirRef = useRef(false)
  seletorPodeAbrirRef.current = !windowOpen && !blockedReason && janela?.motivo !== 'trocou_numero'
  useEffect(() => {
    if (!conversationId) return
    const abrir = (e: Event) => {
      if ((e as CustomEvent<{ conversationId?: string }>).detail?.conversationId !== conversationId) return
      if (!seletorPodeAbrirRef.current) return
      carregarTemplatesRef.current()
      setTemplatePickerOpen(true)
    }
    window.addEventListener(PEDIR_TEMPLATE_EVENT, abrir)
    return () => window.removeEventListener(PEDIR_TEMPLATE_EVENT, abrir)
  }, [conversationId])

  // Step 1 — pick a template: open the review modal (no send yet). O passo 2
  // (variáveis + prévia + envio real) vive em <TemplateSendModal>.
  const handleSelectTemplate = (tpl: WhatsAppTemplate) => {
    setTemplatePickerOpen(false)
    setPreviewTemplate(tpl)
  }

  // Mantém uma referência viva dos anexos para revogar as objectURLs no
  // unmount sem re-registrar o efeito a cada mudança da lista.
  const attachmentsRef = useRef(attachments)
  useEffect(() => { attachmentsRef.current = attachments }, [attachments])
  useEffect(() => () => {
    attachmentsRef.current.forEach((a) => a.previewUrl && URL.revokeObjectURL(a.previewUrl))
  }, [])

  // Filtra arquivos acima de 16MB (o backend rejeitaria de qualquer forma) e
  // empilha os válidos no preview. Reaproveitado por seleção, drag-and-drop e
  // colar (SCRUM-275), então concentra aqui a regra de validação/oversize.
  const stageFiles = useCallback((files: File[]) => {
    if (files.length === 0) return
    const oversize = files.filter((f) => f.size > MAX_FILE_SIZE)
    const valid = files.filter((f) => f.size <= MAX_FILE_SIZE)
    if (oversize.length > 0) {
      // P6: alert() nativo travava a aba até o operador clicar OK — vira
      // toast (mesmo singleton do resto do app, sem risco de duplicar).
      const names = oversize.slice(0, 2).map((f) => f.name).join(', ')
      const rest = oversize.length > 2 ? ` e mais ${oversize.length - 2}` : ''
      toast(
        oversize.length > 1
          ? `${names}${rest} passam de 16MB — reduza o tamanho ou envie em partes.`
          : `"${names}" passa de 16MB (limite do WhatsApp) — reduza o tamanho ou envie em partes.`,
        'error',
      )
    }
    if (valid.length === 0) return
    const staged = valid.map((file) => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
    }))
    setAttachments((prev) => [...prev, ...staged])

    // PDF: renderiza a miniatura da 1ª página no navegador, em paralelo,
    // sem bloquear o anexo aparecendo na hora. Resolve depois — atualiza só
    // o anexo certo por id (o operador pode anexar mais arquivos enquanto
    // isso roda).
    for (const { id, file } of staged) {
      if (file.type !== 'application/pdf') continue
      void renderPdfThumbnail(file).then((thumbnailUrl) => {
        if (!thumbnailUrl) return
        setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, thumbnailUrl } : a)))
      })
    }
  }, [toast])

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const found = prev.find((a) => a.id === id)
      if (found?.previewUrl) URL.revokeObjectURL(found.previewUrl)
      return prev.filter((a) => a.id !== id)
    })
  }, [])

  // Drag-and-drop de arquivos sobre a caixa do input (SCRUM-275).
  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    setDragOver(true)
  }
  const handleDragLeave = (e: React.DragEvent) => {
    // Ignora a saída para elementos-filhos (evita flicker do highlight).
    if (e.currentTarget.contains(e.relatedTarget as Node)) return
    setDragOver(false)
  }
  const handleDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    setDragOver(false)
    stageFiles(Array.from(e.dataTransfer.files))
  }

  // Colar imagem do clipboard (ex.: print de tela) direto no input (SCRUM-275).
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const images = Array.from(e.clipboardData.files ?? []).filter((f) => f.type.startsWith('image/'))
    if (images.length === 0) return
    e.preventDefault() // não colar o binário como texto
    stageFiles(images)
  }

  // Selecionar arquivo(s) NÃO envia mais na hora — só empilha no preview
  // (staging). O envio de fato acontece no handleSend, ao clicar em Enviar.
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    stageFiles(Array.from(e.target.files ?? []))
    e.target.value = '' // permite re-selecionar o mesmo arquivo
    setShowAttachMenu(false)
  }

  // Phase 29 — pre-detected blocker (no department, no WA line, etc.).
  // Shown before the operator types so the silent failure path is gone.
  if (blockedReason) {
    return (
      <div className="px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex-shrink-0 bg-transparent">
        {/* Sem sombra: banner inline (nunca overlay), mesma regra do composer.
            Eixo 10: currentColor herda o --chip do Banner (suave, 12%) —
            border-white/bg-white/text-white ficava sem contraste no claro
            (mesma família do achado em Departments.tsx). */}
        <Banner
          variant="warning"
          action={blockedReason.ctaHref && blockedReason.ctaLabel && (
            // Link da SPA (o <a href> recarregava o app e perdia a inbox) e com
            // o caminho de volta para esta conversa.
            <Link
              to={irCom(blockedReason.ctaHref, 'Voltar para a conversa')}
              className="text-xs font-semibold border border-current/25 bg-current/10 hover:bg-current/20 text-current px-3 py-1.5 rounded-[6px] transition-colors"
            >
              {blockedReason.ctaLabel}
            </Link>
          )}
        >
          <p className="text-xs font-semibold">Não é possível enviar mensagens agora</p>
          <p className="text-[11px] opacity-90 mt-0.5">{blockedReason.message}</p>
        </Banner>
      </div>
    )
  }

  // SCRUM-JANELA FJ3 — os textos saem do estado da janela (PLANO §3.1). Sem
  // `janela` (backend antigo), a regra antiga pelo que falta.
  const baseDaJanela = janela ?? janelaLegada(windowOpen ? (windowHoursLeft ?? 24) * 3_600_000 : 0)
  // A ponte só vale enquanto a janela da tela é de ANTES do envio: a primeira
  // janela recalculada depois dele manda (ex.: a Meta recusou o template e o
  // servidor devolve "fechada" sem template aguardando).
  const envioDaqui = templateEnviadoAqui && templateEnviadoAqui.conversa === conversationId ? templateEnviadoAqui.em : null
  const janelaAnteriorAoEnvio = !!envioDaqui && (!baseDaJanela.calculadaEm || baseDaJanela.calculadaEm.getTime() < envioDaqui.getTime())
  const telaDaJanela: JanelaNaTela = envioDaqui && janelaAnteriorAoEnvio && baseDaJanela.estado === 'fechada'
    ? { ...baseDaJanela, estado: 'aguardando', templateEnviadoEm: envioDaqui }
    : baseDaJanela

  if (!windowOpen) {
    const aviso = avisoDoComposer(telaDaJanela)
    return (
      <div className={COMPOSER_INVOLUCRO}>
        <div className={cn('card-24h rounded-[10px] px-4 py-3 flex flex-col justify-center', COMPOSER_ALTURA)} data-testid="janela-fechada">
          <div className="flex items-center gap-2">
            <AlertTriangle className="card-24h-accent w-4 h-4 text-brand-400 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="card-24h-accent text-xs text-brand-300 font-semibold">{aviso.titulo}</p>
              <p className="card-24h-accent text-[11px] text-brand-400/90 mt-0.5">{aviso.texto}</p>
            </div>
            {/* Mesmo padrão dos controles do cabeçalho do contato — o
                "Adicionar ao funil ▾" e o seletor de status. Os dois são
                superfície neutra com borda (`bg-surface-800` +
                `border-surface-700`), que é o que o DS chama de `secondary`.
                Antes era um color-chip teal sobre um card que JÁ é teal, e o
                botão se dissolvia dentro do próprio aviso. Com template já
                aguardando resposta, o botão fica discreto (sem o primário). */}
            {aviso.botao && (
              <Button
                variant="secondary"
                size="sm"
                onClick={toggleTemplatePicker}
                className={cn('flex-shrink-0', !aviso.botaoSecundario && 'card-24h-cta')} // SCRUM-1253: no claro vira o primário (index.css)
                rightIcon={<ChevronDown className={cn('w-3 h-3', templatePickerOpen && 'rotate-180')} />}
              >
                {aviso.botao}
              </Button>
            )}
          </div>

          {/* Template picker */}
          {templatePickerOpen && (
            <div className="mt-3 border-t border-brand-600/20 pt-3">
              {loadingTemplates ? (
                <p className="text-[11px] text-surface-500 text-center py-2">Carregando templates…</p>
              ) : templatesError ? (
                <p role="alert" className="text-[11px] text-danger text-center py-2">{templatesError}</p>
              ) : templates.length === 0 ? (
                <p className="text-[11px] text-surface-500 text-center py-2">
                  {isAdminTier(autor?.role)
                    ? 'Nenhum template aprovado. Crie em Disparos → Templates.'
                    : 'Nenhum template aprovado para a linha do seu setor. Fale com o administrador.'}
                </p>
              ) : (
                <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => handleSelectTemplate(tpl)}
                      className="w-full text-left p-2.5 rounded-[6px] border border-surface-700 bg-[var(--sf2)] hover:bg-[var(--rowhover)] hover:border-surface-600 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-semibold text-surface-200 truncate">{tpl.name}</span>
                        <span className="text-[11px] font-medium text-surface-500 bg-[var(--sf2)]/70 px-1.5 py-0.5 rounded flex-shrink-0">
                          {tpl.language}
                        </span>
                      </div>
                      <p className="text-[11px] text-surface-400 line-clamp-2 leading-relaxed">{tpl.body}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Template review modal — opened by handleSelectTemplate. Estrutura
            completa + variáveis + prévia antes de enviar (componente
            compartilhado com o "Iniciar conversa" dos Leads). */}
        <TemplateSendModal
          template={previewTemplate}
          contactId={contactId}
          onClose={() => setPreviewTemplate(null)}
          onSent={() => {
            onCancelReply?.()
            // No relógio do servidor, para comparar com o `calculadaEm` da janela.
            setTemplateEnviadoAqui({ conversa: conversationId, em: new Date(agoraNoServidor()) })
            setPreviewTemplate(null)
          }}
        />
        {/* Mesma faixa de atalhos do campo aberto, vazia — o campo não "pula" ao reabrir. */}
        <div className={FAIXA_ATALHOS} aria-hidden />
      </div>
    )
  }

  const slashQuery = text.match(/^\/(\S*)$/)?.[1] ?? ''
  // SCRUM-JANELA FJ3 — rodapé (aberta) e faixa âmbar (fechando, em toda tela).
  const rodapeDaJanela = janela || windowHoursLeft !== undefined ? rodapeDoComposer(telaDaJanela) : null

  return (
    // min-w-0: item de um flex column (ChatWindow) — sem isto o `min-width:
    // auto` padrão deixa este bloco crescer até caber a fileira de respostas
    // rápidas inteira (ela tem overflow-x-auto própria, mas só rola dentro de
    // uma largura já contida) e a fileira vazava a coluna do chat inteira.
    <div className={COMPOSER_INVOLUCRO}>
      <div className="relative">
        {rodapeDaJanela?.faixa && (
          <Banner variant="warning" icon={<Clock className="w-3.5 h-3.5" />} className="mb-2 py-1.5 text-[11px]">
            <span data-testid="janela-fechando">{rodapeDaJanela.faixa}</span>
          </Banner>
        )}
        {pickerActive && (
          <QuickReplyPicker
            query={slashQuery}
            responses={pickerResponses}
            activeIndex={activeIndex}
            onSelect={handleSelectResponse}
          />
        )}

        {replyTo && (
          <div className="mb-2 flex items-center gap-2 rounded-[10px] bg-[var(--sf2)] border-l-2 border-brand-500 px-3 py-2">
            <CornerUpLeft className="w-3.5 h-3.5 text-accent-dark flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-medium text-accent-dark">
                Respondendo {replyTo.direction === 'outbound' ? '· sua mensagem' : '· cliente'}
              </p>
              <p className="text-xs text-surface-400 truncate">{replyPreview(replyTo)}</p>
            </div>
            <button
              type="button"
              onClick={onCancelReply}
              title="Cancelar resposta"
              aria-label="Cancelar resposta"
              className="w-6 h-6 [@media(pointer:coarse)]:w-9 [@media(pointer:coarse)]:h-9 flex items-center justify-center rounded-[6px] text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-colors flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            // msg-composer traz bg/border via tokens que acompanham o tema
            // (ver index.css — --color-composer-border já é --bd2, CONV-CHAT-32).
            // `relative` é necessário pro overlay absolute do dropzone
            // (abaixo) se posicionar contra este container.
            // CONV-CHAT-32/41 (spec/1d-conversas.GAPS.md): sem sombra — o mock
            // é explícito ("Composer não tem sombra").
            'relative msg-composer rounded-[10px] px-3 pt-2.5 pb-2 transition-all flex flex-col justify-end',
            COMPOSER_ALTURA,
            'border focus-within:border-brand-500/50',
            dragOver && 'border-brand-500 ring-1 ring-brand-500/40'
          )}
        >
          {/* Dropzone: feedback "solte aqui" durante o arraste (SCRUM-275) */}
          {dragOver && (
            <div className="absolute inset-0 z-10 rounded-[10px] bg-accent-soft border-2 border-dashed border-brand-500 flex items-center justify-center pointer-events-none">
              <span className="text-xs font-semibold text-accent-dark">Solte para anexar</span>
            </div>
          )}

          {/* Preview dos anexos em espera (staging). Fica dentro da caixa, acima
              da textarea — o operador confere/remove antes de enviar. */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2.5 pb-2.5 border-b border-surface-700">
              {attachments.map((att) => {
                const Icon = fileIcon(att.file)
                return (
                  <div
                    key={att.id}
                    className="flex items-center gap-2 bg-[var(--sf2)]/80 border border-surface-600 rounded-[10px] pl-2 pr-1.5 py-1.5 max-w-[220px]"
                  >
                    <div className="relative w-8 h-8 flex-shrink-0">
                      {att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.file.name}
                          className="w-8 h-8 rounded object-cover"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-surface-800 flex items-center justify-center">
                          <Icon className="w-4 h-4 text-surface-300" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-surface-200 truncate">{att.file.name}</p>
                      <p className="text-[11px] text-surface-500">{formatFileSize(att.file.size)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeAttachment(att.id)}
                      title="Remover anexo"
                      aria-label={`Remover ${att.file.name}`}
                      className="w-5 h-5 [@media(pointer:coarse)]:w-9 [@media(pointer:coarse)]:h-9 flex items-center justify-center rounded text-surface-400 hover:text-surface-100 hover:bg-surface-600 transition-colors flex-shrink-0 disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {/* Hidden file inputs — `multiple` lets the operator pick a whole
              batch in one go; handleFileSelect stages them (preview) and
              handleSend dispatches one POST per file, so each gets its own
              message bubble and the Meta API isn't hit by a burst. */}
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleFileSelect}
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            multiple
            className="hidden"
            onChange={handleFileSelect}
          />
          <input
            ref={documentInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv"
            multiple
            className="hidden"
            onChange={handleFileSelect}
          />

          {/* CONV-CHAT-35/36 (spec/1d-conversas.GAPS.md): composer em 2
              partes — texto numa linha própria, barra de ações (anexar ·
              contador · emoji · enviar) embaixo, em vez de tudo espremido
              numa linha só. */}
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            onInput={handleInput}
            onContextMenu={onInputContextMenu}
            onPaste={handlePaste}
            placeholder="Escreva uma mensagem… / para respostas rápidas"
            aria-label="Mensagem"
            rows={1}
            maxLength={WA_TEXT_LIMIT}
            disabled={disabled}
            className={cn(
              'w-full bg-transparent text-sm text-surface-100 placeholder:text-surface-500',
              'resize-none outline-none leading-relaxed',
              'min-h-[24px] max-h-[120px]'
            )}
          />

          <div className="flex items-center gap-1 mt-2.5 -mx-1">
            {/* Attachments menu */}
            <div className="relative">
              <button
                ref={attachButtonRef}
                onClick={() => setShowAttachMenu(!showAttachMenu)}
                className="w-7 h-7 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 rounded-[6px] flex items-center justify-center text-surface-400 hover:text-surface-200 hover:bg-[var(--rowhover)] transition-colors flex-shrink-0"
                title="Anexar arquivo"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              {showAttachMenu && (
                <div
                  ref={attachMenuRef}
                  className="absolute bottom-full left-0 mb-2 overlay-surface overlay-vidro border rounded-[10px] p-1 z-50 w-40"
                >
                  <button
                    onClick={() => {
                      imageInputRef.current?.click()
                      setShowAttachMenu(false)
                    }}
                    className="flex items-center gap-2.5 h-8 px-2 rounded-[6px] hover:bg-[var(--rowhover)] transition-colors w-full text-left"
                  >
                    <Image className="w-4 h-4 text-surface-400" />
                    <span className="text-[13px] text-surface-100">Imagem</span>
                  </button>
                  <button
                    onClick={() => {
                      documentInputRef.current?.click()
                      setShowAttachMenu(false)
                    }}
                    className="flex items-center gap-2.5 h-8 px-2 rounded-[6px] hover:bg-[var(--rowhover)] transition-colors w-full text-left"
                  >
                    <FileText className="w-4 h-4 text-surface-400" />
                    <span className="text-[13px] text-surface-100">Documento</span>
                  </button>
                  <button
                    onClick={() => {
                      videoInputRef.current?.click()
                      setShowAttachMenu(false)
                    }}
                    className="flex items-center gap-2.5 h-8 px-2 rounded-[6px] hover:bg-[var(--rowhover)] transition-colors w-full text-left"
                  >
                    <Video className="w-4 h-4 text-surface-400" />
                    <span className="text-[13px] text-surface-100">Vídeo</span>
                  </button>
                </div>
              )}
            </div>

            {/* Contador de caracteres — só aparece perto do limite do WhatsApp
                (4096); antes disso é ruído. Âmbar ao se aproximar, vermelho no teto. */}
            {text.length >= limiteDoTexto - (attachments.length > 0 ? 100 : 300) && (
              <span
                aria-live="polite"
                data-testid="contador-de-caracteres"
                title={attachments.length > 0 ? 'Com anexo, o texto vai como legenda do arquivo, que tem limite menor no WhatsApp' : undefined}
                className={cn(
                  'text-[11px] tabular-nums flex-shrink-0 whitespace-nowrap',
                  text.length >= limiteDoTexto ? 'text-danger font-semibold' : 'text-warning',
                )}
              >
                {textoPassaDoLimite ? `Legenda até ${limiteDoTexto} caracteres · ` : ''}{text.length}/{limiteDoTexto}
              </span>
            )}

            <div className="ml-auto flex items-center gap-2">
              {rodapeDaJanela && (
                <span
                  className={cn(
                    'hidden lg:inline text-[11px] whitespace-nowrap',
                    telaDaJanela.estado === 'fechando' ? 'text-status-pending font-semibold' : 'text-surface-500',
                  )}
                  title={rodapeDaJanela.dica}
                  data-testid="window-notice"
                >
                  {rodapeDaJanela.rodape}
                </span>
              )}
              {/* Emoji — raio/hover (CONV-CHAT-36) já vêm do primitivo. */}
              <EmojiPickerButton
                textareaRef={textareaRef}
                onEmojiInsert={(newValue) => setText(newValue)}
                className="w-7 h-7 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11"
              />

              {/* Send — aparece com texto E/OU anexos em espera. O envio é
                  otimista (developer, 23/09): o botão não espera o anterior. */}
              {(text.trim() || attachments.length > 0) && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={handleSend}
                  disabled={disabled || textoPassaDoLimite}
                  aria-label="Enviar mensagem"
                  leftIcon={<Send className="w-3.5 h-3.5" />}
                  className="[@media(pointer:coarse)]:h-11"
                >
                  Enviar
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* Quick reply shortcut chips — com o atalho de gerenciar no fim (admin+).
          Sem nenhuma resposta, o admin vê só o convite para criar a primeira. */}
      {/* A faixa existe sempre (altura fixa), com ou sem atalhos — ver FAIXA_ATALHOS. */}
      <div className={cn('flex items-center gap-1.5 overflow-x-auto', FAIXA_ATALHOS)} style={{ scrollbarWidth: 'none' }}>
      {(allResponses.length > 0 || podeGerenciarRespostas) && !pickerActive && (
        <>
          {allResponses.slice(0, 8).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => handleSelectResponse(r)}
              title={r.title}
              className="flex-shrink-0 text-[11px] font-medium text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] px-2 py-0.5 rounded-[6px] transition-colors whitespace-nowrap"
            >
              /{r.shortcut}
            </button>
          ))}
          {podeGerenciarRespostas && (
            <button
              type="button"
              onClick={() => setGerenciandoRespostas(true)}
              className="flex-shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-surface-500 hover:text-surface-100 hover:bg-[var(--rowhover)] px-2 py-0.5 rounded-[6px] transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-3 h-3" />
              {allResponses.length > 0 ? 'Gerenciar' : 'Criar resposta rápida'}
            </button>
          )}
        </>
      )}
      </div>

      {podeGerenciarRespostas && (
        <PainelDeConfiguracao
          open={gerenciandoRespostas}
          onClose={fecharGerenciarRespostas}
          titulo="Respostas rápidas"
          secao="quick-replies"
          rotuloDeVolta="Voltar para a conversa"
        >
          <QuickReplies buscaNaUrl={false} />
        </PainelDeConfiguracao>
      )}
    </div>
  )
}
