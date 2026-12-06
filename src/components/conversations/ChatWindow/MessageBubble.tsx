import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check, CheckCheck, Clock, AlertCircle, AlertTriangle, MapPin, Mic, Download, Play, Pause,
  Copy, ExternalLink, Link as LinkIcon, Sparkles, Bot, Megaphone, CornerUpLeft, MoreHorizontal, Workflow, RefreshCw,
  Flag, LifeBuoy,
} from 'lucide-react'
import { cn, formatFullTime } from '@/lib/utils'
import { filaDeEnvio, podeTentarDeNovo, useEstadoNaFila } from '@/lib/filaDeEnvio'
import { useContextMenu } from '@/hooks/useContextMenu'
import { Avatar } from '@/components/ui/Avatar'
import type { ContextMenuEntry } from '@/components/ui/ContextMenu'
import type { Message } from '@/types'
import { WhatsAppText } from '@/lib/whatsappFormatter'
import { feAudioLog } from '@/lib/audioMediaDebug'
import { getAuthenticatedMediaUrl, useAuthenticatedMediaSrc } from '@/lib/mediaUrls'
import { downloadMedia } from '@/lib/downloadMedia'
import { renderExtendedContent, STRUCTURED_TYPES, ReferralBanner } from './messageRenderers/registry'
import { ReplyQuoteBar } from './messageRenderers/ReplyQuoteBar'
import { DocumentCard } from './messageRenderers/DocumentCard'
import { useMediaViewer } from '@/components/ui/MediaViewer'
import { AnomalyDetailModal } from './AnomalyDetailModal'
import { FalhaDaMensagem } from './FalhaDaMensagem'
import { guardReasonLabel } from '@/lib/guardReason'
import { Checkbox } from '@/components/ui/Checkbox'
import { useSuporte } from '@/components/support/suporteDaConversa'
import { useMarcacao } from '@/components/support/marcacaoDoChamado'
import { ORIGENS_DA_MENSAGEM, classificarMensagem } from '@/components/support/origemDaMensagem'
import '@/components/support/suporte.css'

/** SCRUM-806 — tooltip do check verde: quem verificou e quando. */
function reviewedLabel(at: string | null, by?: string | null): string {
  const d = at ? new Date(at) : null
  const when = d && !Number.isNaN(d.getTime())
    ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null
  return `Verificada${by ? ` por ${by}` : ''}${when ? ` em ${when}` : ''}`
}

// downloadMedia mora em @/lib/downloadMedia.ts — MediaViewer também precisa
// dele, e importar direto daqui criaria um ciclo (MediaViewer → MessageBubble
// → MediaViewer, por causa do useMediaViewer usado logo abaixo).

interface MessageBubbleProps {
  message: Message
  /** When true, render the sender avatar above this bubble (start of a
   *  same-sender run). Computed by MessageList. */
  showAvatar?: boolean
  prevMessage?: Message
  /** The message this one replies to, resolved by MessageList from the loaded window. */
  quotedMessage?: Message | null
  /** Start a quoted reply to this message (desktop hover button + mobile swipe). */
  onReply?: (message: Message) => void
  /** CONV-CHAT-16/21 (spec/1d-conversas.GAPS.md): dados do contato — avatar
   *  inbound na 1ª bolha do grupo. */
  contact: { displayName: string; profilePicUrl?: string | null }
  /** SCRUM-1158 — jump to (scroll + flash) another message already in the
   *  loaded window, by id. Wired to the reply quote bar, WhatsApp-style. */
  onJumpToMessage?: (messageId: string) => void
  /** True for ~1.2s right after `onJumpToMessage` lands here — brief bubble
   *  flash so the user's eye finds the target message. */
  highlighted?: boolean
}

/** Avatar/tile de 24px na 1ª bolha de cada grupo (CONV-CHAT-16/21). Inbound =
 *  avatar do contato; outbound = SEMPRE o círculo teal da casa (operador,
 *  IA, campanha, regra — a cor diz "nosso lado", o ícone diz quem; PO 07/10) — mesma classificação de `senderKey` (MessageList) e
 *  `SenderInlineIcon`/`senderLabelOf` abaixo, pra nunca discordarem sobre
 *  QUEM é o remetente. */
function SenderAvatar({ message, contact }: { message: Message; contact: { displayName: string; profilePicUrl?: string | null } }) {
  if (message.direction === 'inbound') {
    return <Avatar name={contact.displayName} imageUrl={contact.profilePicUrl ?? undefined} size="xs" />
  }
  if (message.senderKind === 'campaign' || message.senderKind === 'rule') {
    const Icon = message.senderKind === 'campaign' ? Megaphone : Workflow
    return (
      <div className="w-6 h-6 rounded-full avatar-operador flex items-center justify-center flex-shrink-0">
        <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
      </div>
    )
  }
  if (message.sentByUser) {
    return <Avatar name={`${message.sentByUser.firstName} ${message.sentByUser.lastName ?? ''}`} size="xs" kind="operator" />
  }
  // IA (senderKind === 'ai', ou ausência de senderKind/sentByUserId).
  return (
    // Mesmo gradiente teal do operador (`.avatar-operador`): IA e gente da
    // casa compartilham a identidade; o contato fica monocromático.
    <div className="w-6 h-6 rounded-full avatar-operador flex items-center justify-center flex-shrink-0">
      <Bot className="w-3.5 h-3.5" strokeWidth={1.75} />
    </div>
  )
}

/** Sender label for the bubble's hover tooltip (outbound only). Operator → full
 *  name; AI → the registered agent name when known, else a generic label;
 *  campaign / rule → their kind. */
function senderLabelOf(message: Message, agentName?: string | null): string | null {
  if (message.direction !== 'outbound') return null
  if (message.senderKind === 'campaign') return 'Campanha'
  if (message.senderKind === 'rule') return 'Resposta automática'
  if (message.sentByUser) {
    return `${message.sentByUser.firstName} ${message.sentByUser.lastName ?? ''}`.trim()
  }
  const isAi =
    message.senderKind === 'ai' ||
    (message.senderKind == null && !message.sentByUserId)
  if (isAi) return agentName?.trim() || 'Agente de IA'
  return 'Operador'
}

function StatusIcon({ status }: { status: Message['status'] }) {
  // Sempre renderizado sobre o bubble outbound (teal em ambos os temas), então a
  // cor acompanha o foreground do bubble (bubble-out-time) — antes usava
  // surface-*, que sumia no teal sólido do tema claro. Read fica em brand-300
  // (mint claro) para destacar sobre o teal nos dois temas.
  if (status === 'sent') return <Check className="w-3 h-3 text-bubble-out-time" />
  if (status === 'delivered') return <CheckCheck className="w-3 h-3 text-bubble-out-time" />
  if (status === 'read') return <CheckCheck className="w-3 h-3 text-brand-300" />
  if (status === 'failed') return <AlertCircle className="w-3 h-3 text-danger" />
  return <Clock className="w-3 h-3 text-bubble-out-time" />
}

/** Formata segundos -> "m:ss" (ex: 73.4 -> "1:13"). Retorna "0:00" para NaN / negativos. */
function formatAudioTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

// ── Waveform helpers (deterministic fake) ──────────────────────────────────
// We don't decode the audio to get real amplitudes; instead we hash the
// message id and deterministically derive ~40 bar heights. The result is
// stable (re-renders produce the same waveform) and instantaneous (no
// decode step). Picks heights in [20%, 95%] so bars never disappear and
// rarely touch the ceiling — visually closer to WhatsApp.

const WAVEFORM_BARS = 40
const WAVEFORM_MIN_HEIGHT = 0.20
const WAVEFORM_MAX_HEIGHT = 0.95

/** Mulberry32 — tiny deterministic PRNG. Same seed → same sequence. */
function mulberry32(seed: number) {
  let t = seed | 0
  return function next(): number {
    t = (t + 0x6D2B79F5) | 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/** Hash string → 32-bit int for the PRNG seed. */
function hashStringToInt(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Deterministic array of normalized (0..1) bar heights for a given id. */
function buildWaveform(seedKey: string): number[] {
  const rng = mulberry32(hashStringToInt(seedKey))
  const heights: number[] = []
  for (let i = 0; i < WAVEFORM_BARS; i++) {
    // Bias towards the middle of the range so we don't get too many edge
    // values; averaging two draws yields a roughly triangular distribution.
    const raw = (rng() + rng()) / 2
    heights.push(WAVEFORM_MIN_HEIGHT + raw * (WAVEFORM_MAX_HEIGHT - WAVEFORM_MIN_HEIGHT))
  }
  return heights
}

/** Returns the trimmed Whisper transcription, or null if absent. Shared with
 *  MessageBubble so the "Ver transcrição" control can live in the footer
 *  while the transcription text renders inside the media content area. */
function getAudioTranscription(message: Message): string | null {
  if (message.type !== 'audio') return null
  return message.transcription?.trim() || null
}

function MediaContent({
  message,
  showTranscription,
}: {
  message: Message
  showTranscription: boolean
}) {
  const [imageError, setImageError] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  // Visualizador in-app (imagem/documento/PDF) — SCRUM sem card, pedido do
  // usuário 2026-09-22. Substitui os `window.open` em nova guia.
  const { open: openViewer } = useMediaViewer()
  // Audio playback: one HTMLAudioElement per bubble, driven by rAF so the
  // progress bar moves 60fps-smooth instead of jumping every 250ms (the
  // `timeupdate` cadence). The bar width and time readout are updated by
  // writing directly to the DOM refs — this keeps React re-renders rare
  // (once per whole second for the readout) without sacrificing smoothness.
  const audioRef = useRef<HTMLAudioElement | null>(null)
  // Individual <span> refs — one per waveform bar — so the rAF loop can
  // toggle opacity/scale per bar without triggering React re-renders.
  const waveformBarsRef = useRef<Array<HTMLSpanElement | null>>([])
  const rafRef = useRef<number | null>(null)
  const [audioDuration, setAudioDuration] = useState<number | null>(null)
  // Integer-second snapshot drives the readout; the sub-second component is
  // read inside the rAF loop so it never hits React state.
  const [audioCurrentTime, setAudioCurrentTime] = useState(0)
  // Transcription visibility is controlled by the parent (MessageBubble)
  // because the "Ver transcrição" toggle lives in the footer next to the
  // timestamp, while the revealed text renders inside this component.
  const audioTranscription = getAudioTranscription(message)

  // Split the transcription into [whitespace-preserving] words so CSS
  // per-word delays produce a fade-in cascade without re-rendering every
  // tick like a JS typewriter would.
  const authMediaSrc = useAuthenticatedMediaSrc(message.mediaUrl)

  useEffect(() => {
    if (message.type !== 'audio') return
    feAudioLog('bubble_audio_render', {
      message_id: message.id,
      wamid: message.wamid,
      direction: message.direction,
      media_path: message.mediaUrl?.slice(0, 160),
      transcription_chars: audioTranscription?.length ?? 0,
      has_transcription: Boolean(audioTranscription),
      show_transcription_ui: showTranscription,
    })
  }, [
    message.id,
    message.type,
    message.direction,
    message.wamid,
    message.mediaUrl,
    audioTranscription,
    showTranscription,
  ])

  const transcriptionWords = useMemo(() => {
    if (!audioTranscription) return []
    // Split keeps spaces attached to the following word so the final
    // rendering preserves original whitespace without extra gaps.
    return audioTranscription.split(/(\s+)/).filter(Boolean)
  }, [audioTranscription])

  // Cap the animation at ~2s total regardless of length: distribute delay
  // across however many tokens we have. Minimum 30ms / token so very short
  // messages still have a pleasant cascade instead of appearing instantly.
  const wordDelayStep = useMemo(() => {
    const total = transcriptionWords.length
    if (total === 0) return 0
    return Math.max(30, Math.min(90, Math.round(2000 / total)))
  }, [transcriptionWords.length])

  // Deterministic waveform heights keyed by the message id. Same message
  // always renders the same bars; different audios look distinct.
  const waveformHeights = useMemo(
    () => buildWaveform(message.id ?? message.wamid ?? message.mediaUrl ?? 'default'),
    [message.id, message.wamid, message.mediaUrl],
  )

  // Paint the progress across the waveform bars. Each bar becomes "played"
  // (fully opaque) when the playhead passes over it; we also keep a small
  // sub-pixel highlight on the *active* bar so the motion reads smoothly
  // between bar boundaries. All writes go directly to DOM refs.
  const paintProgress = useCallback((currentTime: number, duration: number | null) => {
    const bars = waveformBarsRef.current
    if (bars.length > 0) {
      const ratio = duration && duration > 0 ? currentTime / duration : 0
      const playheadIndex = ratio * bars.length // fractional position
      for (let i = 0; i < bars.length; i++) {
        const el = bars[i]
        if (!el) continue
        // Fractional fill for the active bar (so the boundary doesn't
        // pop); full for bars already passed; dim for bars ahead.
        let fill: number
        if (i + 1 <= playheadIndex) fill = 1
        else if (i >= playheadIndex)  fill = 0
        else                          fill = playheadIndex - i
        // Opacity between 0.30 (unplayed) and 1.0 (played).
        el.style.opacity = (0.30 + 0.70 * fill).toFixed(3)
      }
    }
    // Only bump React state when the *integer* second changed, so the
    // "0:07" readout re-renders ~1 Hz while bars still animate at 60fps.
    const rounded = Math.floor(currentTime)
    setAudioCurrentTime(prev => (prev === rounded ? prev : rounded))
  }, [])

  // rAF loop — reads audio.currentTime every frame while the element is
  // playing. Cancels itself on pause / end / unmount.
  const startRafLoop = useCallback(() => {
    const tick = () => {
      const el = audioRef.current
      if (!el || el.paused) {
        rafRef.current = null
        return
      }
      paintProgress(el.currentTime, Number.isFinite(el.duration) ? el.duration : null)
      rafRef.current = requestAnimationFrame(tick)
    }
    if (rafRef.current === null) rafRef.current = requestAnimationFrame(tick)
  }, [paintProgress])

  const stopRafLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  // Lazily create the audio element on first play.
  const ensureAudio = useCallback((src: string) => {
    if (audioRef.current) return audioRef.current
    const el = new Audio(src)
    el.preload = 'metadata'
    el.addEventListener('loadedmetadata', () => {
      const d = Number.isFinite(el.duration) ? el.duration : null
      setAudioDuration(d)
      // Paint initial state so the bar is 0% (width: 0) even before play.
      paintProgress(0, d)
    })
    el.addEventListener('ended', () => {
      stopRafLoop()
      setIsPlaying(false)
      el.currentTime = 0
      paintProgress(0, Number.isFinite(el.duration) ? el.duration : null)
    })
    el.addEventListener('pause', () => {
      stopRafLoop()
      setIsPlaying(false)
      // Paint one last time so the bar snaps to exact paused position.
      paintProgress(el.currentTime, Number.isFinite(el.duration) ? el.duration : null)
    })
    el.addEventListener('play', () => {
      setIsPlaying(true)
      startRafLoop()
    })
    el.addEventListener('error', () => {
      feAudioLog('bubble_audio_element_error', {
        message_id: message.id,
        src_preview: (el.src || '').slice(0, 160),
        networkState: el.networkState,
        error_code: el.error?.code,
      })
    })
    audioRef.current = el
    return el
  }, [paintProgress, startRafLoop, stopRafLoop, message.id])

  const toggleAudio = useCallback((src: string) => {
    const el = ensureAudio(src)
    if (el.paused) {
      // Some browsers reject play() without a user gesture; swallow so
      // we don't raise unhandled rejections in React.
      el.play().catch(() => setIsPlaying(false))
    } else {
      el.pause()
    }
  }, [ensureAudio])

  // Click-to-seek on the progress bar. The rAF loop picks up the change
  // on the next frame if playing; if paused we paint once immediately.
  const seekAudio = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current
    if (!el || !el.duration || !Number.isFinite(el.duration)) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    el.currentTime = ratio * el.duration
    paintProgress(el.currentTime, el.duration)
  }, [paintProgress])

  // Cleanup on unmount — pause the audio and cancel any in-flight rAF so
  // we don't leak frames or keep audio playing after the bubble scrolls
  // out of view and gets virtualised away.
  useEffect(() => {
    return () => {
      stopRafLoop()
      const el = audioRef.current
      if (el) {
        el.pause()
        el.src = ''
        // load() aborta qualquer download em andamento; soltar o ref permite o
        // GC coletar o elemento junto com os 5 listeners anexados a ele —
        // sem isso, sessões longas de inbox acumulam Audio elements órfãos.
        el.load()
        audioRef.current = null
      }
    }
  }, [stopRafLoop])

  useEffect(() => {
    if (message.type !== 'audio' || !authMediaSrc) return
    feAudioLog('bubble_audio_auth_src_tick', {
      message_id: message.id,
      src_len: authMediaSrc.length,
      has_token_query: authMediaSrc.includes('token='),
    })
    const el = audioRef.current
    if (!el) return
    try {
      const abs = new URL(authMediaSrc, window.location.href).href
      if (el.src === abs) return
      const playing = !el.paused
      el.src = authMediaSrc
      el.load()
      feAudioLog('bubble_audio_src_hydrated', { message_id: message.id })
      if (playing) void el.play().catch(() => setIsPlaying(false))
    } catch {
      el.src = authMediaSrc
      el.load()
    }
  }, [authMediaSrc, message.type, message.id])

  if (message.type === 'image' && message.mediaUrl && !imageError) {
    return (
      <div className="mb-1">
        <img
          src={authMediaSrc}
          alt={message.mediaCaption || 'Imagem'}
          loading="lazy"
          decoding="async"
          className="rounded-[10px] max-w-[280px] max-h-[320px] object-cover cursor-pointer hover:opacity-90 transition-opacity"
          onError={() => setImageError(true)}
          onClick={() => openViewer(message)}
        />
        {legendaDaMidia(message) && (
          <p className="text-xs mt-1 text-current opacity-80 whitespace-pre-wrap break-words">{legendaDaMidia(message)}</p>
        )}
      </div>
    )
  }

  if (message.type === 'audio' && message.mediaUrl) {
    const hasTranscription = !!audioTranscription

    return (
      // Wider than before (was min-w-[200px]) so the transcription has room
      // to breathe on 2-3 lines instead of wrapping aggressively.
      <div className="py-2 px-1 min-w-[280px] max-w-[340px]">
        {/* Audio player with live progress + click-to-seek */}
        <div className="flex items-center gap-3">
          <button
            className="w-10 h-10 rounded-full bg-current/20 hover:bg-current/30 flex items-center justify-center transition-colors flex-shrink-0"
            onClick={() => toggleAudio(authMediaSrc)}
            aria-label={isPlaying ? 'Pausar áudio' : 'Reproduzir áudio'}
          >
            {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <Mic className="w-4 h-4 opacity-70" />
              <span className="text-xs font-medium">Áudio</span>
              <span className="text-[11px] opacity-60 tabular-nums ml-auto">
                {formatAudioTime(isPlaying || audioCurrentTime > 0 ? audioCurrentTime : audioDuration)}
                {audioDuration !== null && (
                  <>
                    <span className="opacity-40"> / </span>
                    {formatAudioTime(audioDuration)}
                  </>
                )}
              </span>
            </div>
            {/* Waveform — deterministic fake bars. Each bar is a span with
                a fixed height (seeded by message id) and variable opacity
                written per-frame by the rAF loop. Clicking anywhere on the
                track seeks to that position, using the same geometry as
                the progress calculation. */}
            <div
              className="relative h-7 flex items-end gap-[2px] cursor-pointer group"
              onClick={seekAudio}
              role="slider"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={audioDuration ? Math.round((audioCurrentTime / audioDuration) * 100) : 0}
              aria-label="Progresso do áudio"
            >
              {waveformHeights.map((h, i) => (
                <span
                  key={i}
                  ref={(el) => { waveformBarsRef.current[i] = el }}
                  className="flex-1 bg-current rounded-[1px] transition-opacity duration-75 ease-linear"
                  style={{
                    height: `${Math.round(h * 100)}%`,
                    opacity: 0.30, // painted by paintProgress once audio starts
                    willChange: 'opacity',
                  }}
                />
              ))}
            </div>
          </div>
          <a
            href={authMediaSrc}
            download
            className="w-8 h-8 rounded-full bg-current/20 hover:bg-current/30 flex items-center justify-center transition-colors flex-shrink-0"
          >
            <Download className="w-4 h-4" />
          </a>
        </div>

        {/* The transcription toggle lives in the MessageBubble footer — see footer. */}

        {/* Revealed transcription — each word fades in sequentially. Using
            CSS `animation-delay` keyed by index avoids a JS timer and means
            the browser paints the whole thing in a single reflow. */}
        {hasTranscription && showTranscription && (
          <div className="mt-2 pt-2 border-t border-current/15">
            <p className="text-2xs opacity-50 mb-1 font-medium">
              Transcrição automática
            </p>
            <p className="text-sm opacity-90 leading-relaxed italic">
              “
              {transcriptionWords.map((token, i) => {
                // Whitespace tokens render plainly — no fade needed, keeps
                // natural word wrapping intact.
                if (/^\s+$/.test(token)) return <span key={i}>{token}</span>
                return (
                  <span
                    key={i}
                    className="transcription-word"
                    style={{ animationDelay: `${i * wordDelayStep}ms` }}
                  >
                    {token}
                  </span>
                )
              })}
              ”
            </p>
          </div>
        )}
      </div>
    )
  }

  if (message.type === 'document' && message.mediaUrl) {
    const texto = textoDoDocumento(message)
    return (
      <>
        <DocumentCard message={message} onOpen={() => openViewer(message)} />
        {texto && (
          <p className="text-xs mt-1 text-current opacity-80 whitespace-pre-wrap break-words">{texto}</p>
        )}
      </>
    )
  }

  if (message.type === 'video' && message.mediaUrl) {
    return (
      <div className="mb-1">
        <video
          src={authMediaSrc}
          controls
          className="rounded-[10px] max-w-[280px] max-h-[320px]"
          preload="metadata"
        >
          Seu navegador não suporta o elemento de vídeo.
        </video>
        {legendaDaMidia(message) && (
          <p className="text-xs mt-1 text-current opacity-80 whitespace-pre-wrap break-words">{legendaDaMidia(message)}</p>
        )}
      </div>
    )
  }

  if (message.type === 'sticker' && message.mediaUrl) {
    return (
      <div className="mb-1">
        <img
          src={authMediaSrc}
          alt="Figurinha"
          loading="lazy"
          decoding="async"
          className="rounded-[10px] max-w-[150px] max-h-[150px] object-contain cursor-pointer hover:opacity-90 transition-opacity"
          onError={() => setImageError(true)}
          onClick={() => openViewer(message)}
        />
      </div>
    )
  }

  if (message.type === 'location') {
    return (
      <div className="flex items-center gap-2 py-1">
        <MapPin className="w-5 h-5 opacity-70" />
        <span className="text-xs">Localização compartilhada</span>
      </div>
    )
  }

  if (message.type === 'reaction') {
    const emoji = message.reactionEmoji ?? message.body ?? '👍'
    return (
      <div className="flex items-center gap-1.5 py-0.5">
        <span className="text-2xl leading-none">{emoji}</span>
      </div>
    )
  }

  // Fallback for unsupported media or error
  if (message.mediaUrl && imageError) {
    return (
      <div className="flex items-center gap-2 py-2 px-1 text-current/70">
        <AlertCircle className="w-4 h-4" />
        <span className="text-xs">Erro ao carregar mídia</span>
      </div>
    )
  }

  // Structured/extended types (contacts, interactive, button, order, system,
  // unsupported) render via the extensible registry — a type the backend
  // captured never falls through to a blank bubble.
  const extended = renderExtendedContent(message)
  if (extended) return extended

  return null
}

/** Legenda de imagem/vídeo (SCRUM-1161, produção 15/10). No recebimento,
 *  `body` e `mediaCaption` são a mesma legenda; no envio pelo operador, o
 *  texto digitado ia só em `body` e a linha ficava com `mediaCaption` NULL.
 *  O backend agora grava os dois; o `|| body` cobre as linhas antigas. Sem
 *  risco de duplicar: `TextContent` não desenha `body` desses tipos. */
export function legendaDaMidia(message: Message): string | null {
  return message.mediaCaption || message.body || null
}

/** Texto enviado junto com um documento: `mediaCaption` é o título do card
 *  (nome do arquivo) e o texto digitado fica em `body`. No recebimento os
 *  dois são a mesma legenda — aí o card já mostra e não repete. */
export function textoDoDocumento(message: Message): string | null {
  if (!message.body || message.body === message.mediaCaption) return null
  return message.body
}

/** O texto da leitura sem o marcador inicial entre colchetes ("[Imagem … — leitura automática]"). */
function readingText(texto: string): string {
  return texto.replace(/^\[[^\]]*\]\s*/, '').trim()
}

// Leitura automática de imagem/PDF/DOCX recebidos (23/10/2026): o operador vê
// o que a IA "viu" do arquivo. Fechada por padrão, como a transcrição do áudio.
// Exportado só pra teste.
export function MediaReadingNote({ message }: { message: Message }) {
  const [open, setOpen] = useState(false)
  const reading = message.mediaReading
  if (!reading || (message.type !== 'image' && message.type !== 'document')) return null
  // 01/12: `lendo` é só a reserva do backend enquanto lê — vale como "sem leitura".
  if ((reading.status as string) === 'lendo') return null
  // Leitura apagada (LGPD): sem leitura — nem o link, nem o aviso de falha.
  if (reading.status === 'apagado') return null
  const texto = reading.texto ? readingText(reading.texto) : ''
  const lida = (reading.status === 'ok' || reading.status === 'ilegivel') && texto
  // 01/12: falha temporária — honesto e curto; o backend tenta de novo sozinho.
  const aviso = reading.status === 'indisponivel'
    ? 'Leitura indisponível no momento; a IA tenta de novo na próxima mensagem.'
    : 'Não foi possível ler este arquivo; a IA não viu o conteúdo.'
  return (
    <div className="mt-1">
      {!open ? (
        <button
          type="button"
          className="text-2xs opacity-60 hover:opacity-90 underline-offset-2 hover:underline"
          onClick={() => setOpen(true)}
        >
          Ver leitura automática
        </button>
      ) : (
        <div className="pt-1 border-t border-current/15">
          <p className="text-2xs opacity-50 mb-0.5 font-medium">Leitura automática (pode ter erro)</p>
          <p className="text-xs opacity-90 leading-relaxed">
            {lida ? texto : aviso}
          </p>
        </div>
      )}
    </div>
  )
}

// Exportado só pra teste (src/.../MessageBubble.test.tsx) — sem hooks, dá pra
// renderizar isolado sem mockar mídia autenticada/áudio do componente principal.
export function TextContent({ message }: { message: Message }) {
  // Structured types own their full display via the registry; don't also
  // render the synthetic "[…]" body underneath the rich renderer.
  // SCRUM-1158: inclui image/video/document — body é sempre a mesma legenda
  // que MediaContent já desenha embaixo da mídia.
  if (STRUCTURED_TYPES.has(message.type)) return null
  return message.body ? (
    <p className="text-sm leading-[1.45] whitespace-pre-wrap break-words">
      <WhatsAppText text={message.body} />
    </p>
  ) : null
}

export const MessageBubble = memo(function MessageBubble({ message, showAvatar, prevMessage, quotedMessage, onReply, contact, onJumpToMessage, highlighted }: MessageBubbleProps) {
  const isOutbound = message.direction === 'outbound'
  // SCRUM-1161: bolha ainda na fila de envio desta aba (lib/filaDeEnvio).
  const estadoNaFila = useEstadoNaFila(message.id)
  const isSameDirection = prevMessage?.direction === message.direction
  // Extra top spacing when a new sender run starts (the avatar sits above).
  const gap = showAvatar ? 'mt-3' : isSameDirection ? 'mt-1' : 'mt-3'
  // "Abrir imagem/vídeo/documento" no menu de contexto — mesmo visualizador
  // in-app usado pelo clique direto na mídia (MediaContent).
  const { open: openViewer } = useMediaViewer()

  // Transcription toggle lives here so the "Ver transcrição" control can sit
  // next to the timestamp in the footer; the MediaContent component
  // consumes this as a prop and renders the revealed text.
  const audioTranscription = getAudioTranscription(message)
  const [showTranscription, setShowTranscription] = useState(false)
  const [anomalyOpen, setAnomalyOpen] = useState(false)
  // SCRUM-806 — feedback imediato ao "marcar como verificada": o check aparece
  // já no clique; o socket (conversation:anomaly-reviewed) confirma em seguida
  // com o dado do servidor, que prevalece quando chega.
  const [reviewedLocally, setReviewedLocally] = useState<string | null>(null)
  const anomalyReviewedAt = message.anomaly?.reviewedAt ?? reviewedLocally
  const anomalyReviewed = message.anomaly?.kind === 'handoff' && !!anomalyReviewedAt

  // Stable — sentAt never changes after message creation
  const timeStr = useMemo(
    () => new Date(message.sentAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    [message.sentAt],
  )

  // Hover tooltip for the whole bubble: sender name (operator / AI agent) +
  // full date & time. The sender name is no longer shown inline in the bubble.
  const bubbleTitle = useMemo(() => {
    const name = senderLabelOf(message)
    const when = formatFullTime(message.sentAt)
    return name ? `${name} · ${when}` : when
  }, [message])

  // Épico de suporte (SCRUM-1381): marcar a mensagem para o chamado, reportar
  // pelo menu e a bandeira de "reportada". Sem a flag do tenant (ou fora da
  // página de Conversas) `suporte.ligado` é false e a bolha fica como sempre.
  // Cada bolha assina só o próprio pedaço do store: marcar uma mensagem
  // re-renderiza uma bolha, não a conversa inteira.
  const suporte = useSuporte()
  const marcando = useMarcacao(suporte.store, (e) => suporte.ligado && e.marcando)
  const marcada = useMarcacao(suporte.store, (e) => suporte.ligado && e.marcando && e.marcadas.has(message.id))
  const chamado = useMarcacao(suporte.store, (e) => (suporte.ligado ? e.chamadoPorMensagem.get(message.id) ?? null : null))
  // Pulso das caixas só com o painel aberto ao lado (mostra onde clicar); no celular a barra do rodapé já explica.
  const pulso = useMarcacao(suporte.store, (e) => e.painelAberto && suporte.emPainel)
  const origemDaMensagem = ORIGENS_DA_MENSAGEM[classificarMensagem(message).origem]

  const buildContextMenu = useCallback((): ContextMenuEntry[] => {
    const items: ContextMenuEntry[] = []
    // Responder é a ação nº 1 do chat: primeira do menu (clique direito, "⋯"
    // e toque longo caem aqui). Mantém a regra do botão: nunca em falha.
    if (onReply && message.status !== 'failed') {
      items.push({ label: 'Responder', icon: CornerUpLeft, onClick: () => onReply(message) })
    }
    if (message.body) {
      items.push({
        label: 'Copiar mensagem',
        icon: Copy,
        onClick: () => navigator.clipboard.writeText(message.body ?? '').catch(() => {}),
      })
    }
    if (message.mediaUrl) {
      const resolveUrl = () => getAuthenticatedMediaUrl(message.mediaUrl!)
      const copyLink = () =>
        resolveUrl().then((u) => navigator.clipboard.writeText(u)).catch(() => {})
      if (message.type === 'image') {
        items.push({ label: 'Abrir imagem', icon: ExternalLink, onClick: () => openViewer(message) })
        items.push({ label: 'Copiar link da imagem', icon: LinkIcon, onClick: () => void copyLink() })
        items.push({ label: 'Baixar imagem', icon: Download, onClick: () => void resolveUrl().then(downloadMedia) })
      } else if (message.type === 'audio') {
        items.push({ label: 'Baixar áudio', icon: Download, onClick: () => void resolveUrl().then(downloadMedia) })
        items.push({ label: 'Copiar link do áudio', icon: LinkIcon, onClick: () => void copyLink() })
      } else if (message.type === 'video') {
        items.push({ label: 'Abrir vídeo', icon: ExternalLink, onClick: () => openViewer(message) })
        items.push({ label: 'Baixar vídeo', icon: Download, onClick: () => void resolveUrl().then(downloadMedia) })
      } else if (message.type === 'document') {
        items.push({ label: 'Abrir documento', icon: ExternalLink, onClick: () => openViewer(message) })
        items.push({
          label: 'Baixar documento',
          icon: Download,
          onClick: () => void resolveUrl().then((u) => downloadMedia(u, message.mediaCaption ?? undefined)),
        })
      }
    }
    if (suporte.ligado && !marcando) {
      items.push({ separator: true })
      // O rótulo segue a ORIGEM da mensagem (IA, automação, regra, equipe, contato).
      items.push({ label: origemDaMensagem.reportar, icon: Flag, onClick: () => suporte.reportar([message.id]) })
      // No painel lateral a marcação continua com o formulário aberto: o item acima já basta.
      if (!suporte.emPainel) items.push({ label: 'Abrir chamado com esta e outras', icon: LifeBuoy, onClick: () => suporte.iniciarMarcacao(message.id) })
    }
    return items
  }, [message, onReply, openViewer, suporte, marcando, origemDaMensagem])

  const { onContextMenu } = useContextMenu(buildContextMenu)

  // Mobile swipe-to-reply: horizontal drag past a threshold triggers a reply.
  // We only translate when the gesture is mostly horizontal so vertical
  // scrolling is never hijacked. No preventDefault → native scroll preserved.
  const [dragX, setDragX] = useState(0)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  // `sending` (eco otimista local) e `queued` (linha gravada antes da Meta) ainda
  // não têm wamid real pra uma resposta citar, então não oferecem o atalho até
  // virarem a mensagem definitiva.
  const canReply =
    !!onReply && message.status !== 'failed' && message.status !== 'sending' && message.status !== 'queued'

  // Mensagens recebidas ficam coladas à borda esquerda — exatamente onde o
  // gesto nativo de "voltar" do iOS/Android intercepta o toque. Um gesto que
  // começa nessa faixa não inicia o rastreio de swipe-to-reply, então o
  // sistema operacional recebe o toque sem disputa.
  const EDGE_GUARD_PX = 24

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!canReply) return
    const t = e.touches[0]
    if (t.clientX < EDGE_GUARD_PX) return
    touchStart.current = { x: t.clientX, y: t.clientY }
  }
  const handleTouchMove = (e: React.TouchEvent) => {
    if (!canReply || !touchStart.current) return
    const t = e.touches[0]
    const dx = t.clientX - touchStart.current.x
    const dy = t.clientY - touchStart.current.y
    if (Math.abs(dx) > Math.abs(dy)) setDragX(Math.max(-80, Math.min(80, dx)))
  }
  const handleTouchEnd = () => {
    if (canReply && Math.abs(dragX) > 56) onReply!(message)
    setDragX(0)
    touchStart.current = null
  }

  // Marcando: a linha inteira marca (clique ou toque); a caixa de seleção é o
  // controle de verdade (teclado: Tab + Espaço) e não deixa o clique contar duas vezes.
  // A bolha que ainda não saiu (ou falhou) não tem id no servidor: não entra no chamado.
  const marcavel = !message.id.startsWith('pending-')
  const alternarMarcacao = () => { if (marcavel) suporte.alternar(message.id) }

  return (
    <div
      onContextMenu={marcando ? undefined : onContextMenu}
      onTouchStart={marcando ? undefined : handleTouchStart}
      onTouchMove={marcando ? undefined : handleTouchMove}
      onTouchEnd={marcando ? undefined : handleTouchEnd}
      onClick={marcando ? alternarMarcacao : undefined}
      className={cn(
        'group flex items-end gap-2',
        isOutbound ? 'flex-row-reverse' : 'flex-row',
        gap,
        marcando && 'cursor-pointer rounded-[10px] px-1 py-1 transition-colors hover:bg-[var(--rowhover)]',
        marcada && 'bg-[var(--sel)] hover:bg-[var(--sel)]',
      )}
      style={{
        transform: dragX ? `translateX(${dragX}px)` : undefined,
        transition: dragX ? 'none' : 'transform 0.15s ease-out',
      }}
      title={bubbleTitle}
    >
      {marcando && marcavel && (
        <Checkbox
          checked={marcada}
          onChange={alternarMarcacao}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Incluir no chamado: ${origemDaMensagem.nome}, ${timeStr}`}
          className={cn('sup-caixa self-center', pulso && 'sup-caixa-pulso', isOutbound ? 'ml-1' : 'mr-1')}
        />
      )}
      {/* CONV-CHAT-16/21: avatar/tile de 24px só na 1ª bolha do grupo; nas
          continuações fica um espaçador do mesmo tamanho, pra bolha não
          "andar" quando o avatar some. */}
      {showAvatar ? <SenderAvatar message={message} contact={contact} /> : <div className="w-6 h-6 flex-shrink-0" aria-hidden />}

      {/* Column wrapper — keeps the bubble at max 65% width (WhatsApp Web),
          aligned to the sender's side. As ações da mensagem NÃO ficam mais no
          fluxo da linha: o antigo botão Responder (28px + gap, opacity 0) fazia
          toda bolha começar a 68px da borda mesmo invisível — PO, 23/09. */}
      <div inert={marcando || undefined} className={cn('flex flex-col max-w-[65%] min-w-0', isOutbound ? 'items-end' : 'items-start', marcando && 'pointer-events-none select-none')}>
        {/* Bubble — soft drop shadow only in light theme (invisible token in
            dark). The sender (AI / operator / campaign / rule) is conveyed by a
            discreet inline icon in the meta row below, outbound only. */}
        <div
          className={cn(
            // CONV-CHAT-18/23 (spec/1d-conversas.GAPS.md): raio 10px, com o
            // canto "de cauda" em 3px só na PRIMEIRA bolha do grupo
            // (showAvatar) — geometria corrigida: o canto de cauda é o
            // INFERIOR (perto do avatar), não o superior; continuações ficam
            // uniformes, sem nenhum canto cortado. Nenhum --radius-* token
            // cobre 3px, então fica em valor arbitrário aqui mesmo (não é
            // mudança de token, é uso local).
            'relative px-3 py-2 rounded-[10px]',
            isOutbound
              ? 'bubble-out-surface bg-bubble-out text-bubble-out-fg'
              : 'bubble-in-elevate bg-bubble-in text-[color:var(--color-bubble-in-fg,#f1f5f9)]',
            showAvatar && isOutbound && 'rounded-br-[3px]',
            showAvatar && !isOutbound && 'rounded-bl-[3px]',
            highlighted && 'animate-msg-highlight',
            estadoNaFila === 'retida' && 'opacity-60',
          )}
          style={isOutbound ? { boxShadow: 'var(--bubble-shadow-soft)' } : undefined}
        >
        {/* Ações flutuantes (Slack/Front): sobrepostas ao lado EXTERNO da
            bolha, só no hover/foco, sem reservar largura. Responder a um
            clique; "⋯" abre o mesmo menu do clique direito. Desktop only —
            no toque, arrastar responde e o toque longo abre o menu. */}
          <div
            className={cn(
              marcando ? 'hidden' : 'hidden md:flex absolute top-1/2 -translate-y-1/2 items-center gap-0.5',
              isOutbound ? 'right-full mr-1.5' : 'left-full ml-1.5',
              'opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity',
            )}
          >
            {canReply && (
              <button
                type="button"
                onClick={() => onReply!(message)}
                title="Responder"
                aria-label="Responder"
                className="w-7 h-7 rounded-full flex items-center justify-center text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-colors"
              >
                <CornerUpLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            )}
            {/* Suporte (revisão de UX de 27/10): reportar a um clique, sem abrir o "⋯". */}
            {suporte.ligado && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); suporte.reportar([message.id]) }}
                title={origemDaMensagem.reportar}
                aria-label={origemDaMensagem.reportar}
                className="w-7 h-7 rounded-full flex items-center justify-center text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-colors"
              >
                <Flag className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onContextMenu(e) }}
              title="Mais ações"
              aria-label="Mais ações"
              className="w-7 h-7 rounded-full flex items-center justify-center text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-colors"
            >
              <MoreHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        {message.contextWamid && (
          <ReplyQuoteBar
            message={message}
            quoted={quotedMessage}
            onClick={quotedMessage && onJumpToMessage ? () => onJumpToMessage(quotedMessage.id) : undefined}
          />
        )}
        <ReferralBanner message={message} />
        <MediaContent message={message} showTranscription={showTranscription} />
        <MediaReadingNote message={message} />
        <TextContent message={message} />

        {/* Footer: [Ver transcrição (audio com texto Whisper)] … [hora] [status]
            Control only shows when Whisper text exists
            and is still collapsed; expanding is one-way until remount. */}
        <div className="flex items-center gap-2 mt-[3px]">
          {audioTranscription && !showTranscription && (
            <button
              type="button"
              onClick={() => {
                feAudioLog('bubble_transcription_expand_click', {
                  message_id: message.id,
                  transcription_chars: audioTranscription?.length ?? 0,
                })
                setShowTranscription(true)
              }}
              className={cn(
                'inline-flex items-center gap-1 text-[11px] font-medium transition-opacity',
                isOutbound ? 'text-bubble-out-time hover:opacity-100 opacity-80' : 'text-surface-400 hover:text-surface-200',
              )}
            >
              <Sparkles className="w-2.5 h-2.5" />
              Ver transcrição
            </button>
          )}

          {/* Sender attribution pinned to the LEFT of the meta row; the
              timestamp + delivery status sit on the RIGHT (ml-auto). Two
              semantic groups at opposite ends read cleaner than one cluster. */}
          {/* O glifo do remetente (IA / operador / campanha / regra) saiu do
              rodapé da bolha (PO, 23/09): o avatar em gradiente na 1ª bolha
              da sequência já diz quem enviou; dentro da bolha era ruído. */}
          <div className="flex items-center gap-1 ml-auto">
            {/* Épico de suporte: bandeira discreta na linha da hora (não no
                texto) — numa conversa longa com vários reportes, um selo
                dentro da bolha viraria ruído na leitura. Leva ao chamado. */}
            {chamado && (
              <button
                type="button"
                // Marcando, a bolha é inerte: um Enter aqui levaria para a página Suporte e perderia o relato.
                disabled={marcando}
                onClick={(e) => { e.stopPropagation(); suporte.irParaChamado(chamado.id) }}
                title={`Reportada no chamado ${chamado.numero} · ver andamento`}
                aria-label={`Reportada no chamado ${chamado.numero}. Ver andamento`}
                className={cn('sup-bandeira inline-flex items-center rounded-[4px] p-0.5', isOutbound && 'sup-bandeira-saida')}
              >
                <Flag className="w-3 h-3" fill="currentColor" aria-hidden />
              </button>
            )}
            <span className={cn('text-[11px]', isOutbound ? 'text-bubble-out-time' : 'text-surface-500')}>
              {timeStr}
            </span>
            {isOutbound && <StatusIcon status={message.status} />}
          </div>
        </div>

        {/* Failed indicator — SCRUM-JANELA FJ2: motivo em pt-BR, o que fazer e o botão. */}
        {message.status === 'failed' && <FalhaDaMensagem message={message} />}
        {estadoNaFila === 'falhou' && (
          <div className="flex items-center gap-1.5 mt-1.5">
            {/* ORY-28: "transport" = a Meta não confirmou, a mensagem pode ter saído — reenviar duplicaria. */}
            {podeTentarDeNovo(message) && (
              <button
                type="button"
                onClick={() => filaDeEnvio.tentarDeNovo(message.id)}
                className="relative after:absolute after:-inset-1.5 after:content-[''] inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] border border-white/20 bg-white/10 hover:bg-white/15 text-[12px] font-semibold text-bubble-out-fg whitespace-nowrap transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Tentar de novo
              </button>
            )}
            <button
              type="button"
              onClick={() => filaDeEnvio.descartar(message.id)}
              className="relative after:absolute after:-inset-1.5 after:content-[''] inline-flex items-center h-7 px-2.5 rounded-[6px] text-[12px] font-semibold text-bubble-out-time hover:text-bubble-out-fg whitespace-nowrap transition-colors"
            >
              Descartar
            </button>
          </div>
        )}

        {/* Phase 33c — phantom-confirmation flag: the anti-claim guard caught
            the AI claiming an action it never executed on this turn. Shown as a
            small circular alert pinned just OUTSIDE the bubble's left edge (not
            a full-width banner) — click opens the detail modal. Neutral circle +
            amber alert glyph = handoff (needs verification); muted glyph = the
            AI self-corrected before sending. The full text lives in the tooltip
            + modal, so it stays discreet and never bloats the bubble. */}
        {message.anomaly && (
          <>
            <div className="absolute top-1/2 -translate-y-1/2 -left-2 -translate-x-full group/anom">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setAnomalyOpen(true) }}
                aria-label={
                  anomalyReviewed ? 'Verificação concluída — ver detalhes'
                    : message.anomaly.kind === 'handoff' ? 'Verificação necessária — ver detalhes'
                    : 'IA autocorrigida — ver detalhes'
                }
                className={cn(
                  'w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-white shadow-sm transition-transform duration-150 hover:scale-110',
                  anomalyReviewed ? 'bg-success' : message.anomaly.kind === 'handoff' ? 'bg-warning' : 'bg-surface-500',
                )}
              >
                {/* SCRUM-806 — verificada: check verde no lugar do alerta. O
                    -translate-y-px optically centers the up-pointing triangle,
                    whose visual mass sits ~1px below the viewBox center. */}
                {anomalyReviewed
                  ? <Check className="w-3 h-3" strokeWidth={3} />
                  : <AlertTriangle className="w-2.5 h-2.5 -translate-y-px" />}
              </button>
              {/* Own hover tooltip (the shared <Tooltip> measures its wrapper,
                  which would collapse around this absolutely-positioned button). */}
              <span
                role="tooltip"
                className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-20 w-max max-w-[220px] px-2.5 py-1.5 rounded-[10px] bg-surface-800 text-surface-100 text-[11px] leading-snug text-center shadow-lg ring-1 ring-surface-700 opacity-0 translate-y-1 transition-all duration-150 group-hover/anom:opacity-100 group-hover/anom:translate-y-0"
              >
                {anomalyReviewed ? reviewedLabel(anomalyReviewedAt, message.anomaly.reviewedBy) : guardReasonLabel(message.anomaly)}
              </span>
            </div>
            <AnomalyDetailModal
              open={anomalyOpen}
              onClose={() => setAnomalyOpen(false)}
              anomaly={anomalyReviewed ? { ...message.anomaly, reviewedAt: anomalyReviewedAt } : message.anomaly}
              conversationId={message.conversationId}
              onResolved={() => setReviewedLocally(new Date().toISOString())}
            />
          </>
        )}
        </div>
        {estadoNaFila === 'retida' && (
          <p className="flex items-center gap-1.5 text-[11px] text-surface-500 mt-1 whitespace-nowrap">
            Aguardando a mensagem anterior
            <span aria-hidden>·</span>
            {/* Sem isto, o único jeito de não mandar a retida era descartar a
                que falhou — e aí ela saía sozinha. */}
            <button
              type="button"
              onClick={() => filaDeEnvio.descartar(message.id)}
              className="relative after:absolute after:-inset-1.5 after:content-[''] font-medium text-surface-400 hover:text-surface-100 underline-offset-2 hover:underline transition-colors"
            >
              Cancelar
            </button>
          </p>
        )}
      </div>
    </div>
  )
})
