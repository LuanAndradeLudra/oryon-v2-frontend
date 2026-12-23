// ─── A digitação por voz do Copiloto (23/12) ───────────────────────────────────
//
// Um microfone na caixa de pedido: clicar grava; o ✓ para e o áudio vira texto na caixa,
// SEM enviar (a pessoa confere e manda). O áudio é gravado pelo navegador (Opus em webm; mp4 no
// Safari) e transcrito no gateway (`POST /copiloto/voz`), pela mesma transcrição dos agentes do
// WhatsApp; nada é guardado. O × (ou Esc) descarta. A gravação para sozinha em 2 minutos.
// Sem microfone no navegador (ou sem MediaRecorder), o botão não aparece.

import { useEffect, useRef, useState } from 'react'
import { Check, Mic, X } from 'lucide-react-original'
import { cn } from '@/lib/utils'

export const MAX_GRAVACAO_S = 120
const FORMATOS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
const AVISO_MS = 5_000

/** O navegador sabe gravar áudio? */
export function gravacaoDisponivel(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
}

/** O primeiro formato que o navegador grava (vazio: o padrão dele). */
export function formatoDaGravacao(suporta: (t: string) => boolean = (t) => window.MediaRecorder.isTypeSupported?.(t) ?? false): string {
  return FORMATOS.find((t) => suporta(t)) ?? ''
}

export const tempoDaGravacao = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** O texto falado entra depois do que já está na caixa, com um espaço entre os dois. */
export const juntarAoTexto = (atual: string, falado: string): string => {
  const f = falado.trim()
  if (!f) return atual
  return atual.trim() ? `${atual.replace(/\s+$/, '')} ${f}` : f
}

type Estado = { fase: 'parado' } | { fase: 'gravando'; s: number } | { fase: 'transcrevendo' }

export function Microfone({ aoTranscrever, aoTexto, desligado }: {
  aoTranscrever: (audio: Blob) => Promise<string>
  aoTexto: (texto: string) => void
  desligado?: boolean
}) {
  const [estado, setEstado] = useState<Estado>({ fase: 'parado' })
  const [aviso, setAviso] = useState<string | null>(null)
  const gravador = useRef<MediaRecorder | null>(null)
  const pedacos = useRef<Blob[]>([])
  const descartar = useRef(false)
  const relogio = useRef<number | null>(null)
  const vivo = useRef(true)

  const soltarMicrofone = () => {
    if (relogio.current !== null) window.clearInterval(relogio.current)
    relogio.current = null
    gravador.current?.stream.getTracks().forEach((t) => t.stop())
  }
  useEffect(() => () => {
    vivo.current = false
    descartar.current = true
    if (gravador.current?.state === 'recording') gravador.current.stop()
    soltarMicrofone()
  }, [])
  useEffect(() => {
    if (!aviso) return
    const t = window.setTimeout(() => setAviso(null), AVISO_MS)
    return () => window.clearTimeout(t)
  }, [aviso])

  const parar = (jogarFora = false) => {
    descartar.current = jogarFora
    if (gravador.current?.state === 'recording') gravador.current.stop()
  }

  // Esc descarta a gravação (e não fecha mais nada na tela).
  useEffect(() => {
    if (estado.fase !== 'gravando') return
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      parar(true)
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [estado.fase])

  useEffect(() => {
    if (estado.fase === 'gravando' && estado.s >= MAX_GRAVACAO_S) parar()
  }, [estado])

  const comecar = async () => {
    setAviso(null)
    let fluxo: MediaStream
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      const negado = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      setAviso(negado ? 'Libere o microfone no navegador para falar o pedido.' : 'Não achei um microfone neste aparelho.')
      return
    }
    if (!vivo.current) { fluxo.getTracks().forEach((t) => t.stop()); return }
    const tipo = formatoDaGravacao()
    const r = tipo ? new MediaRecorder(fluxo, { mimeType: tipo }) : new MediaRecorder(fluxo)
    gravador.current = r
    pedacos.current = []
    descartar.current = false
    r.ondataavailable = (ev) => { if (ev.data.size) pedacos.current.push(ev.data) }
    r.onstop = () => {
      soltarMicrofone()
      const audio = new Blob(pedacos.current, { type: (r.mimeType || tipo || 'audio/webm').split(';')[0] })
      pedacos.current = []
      if (!vivo.current) return
      if (descartar.current || !audio.size) { setEstado({ fase: 'parado' }); return }
      setEstado({ fase: 'transcrevendo' })
      aoTranscrever(audio)
        .then((texto) => { if (vivo.current) aoTexto(texto) })
        .catch((err: unknown) => { if (vivo.current) setAviso(err instanceof Error && err.message ? err.message : 'Não consegui entender o áudio agora. Tente de novo.') })
        .finally(() => { if (vivo.current) setEstado({ fase: 'parado' }) })
    }
    r.start()
    setEstado({ fase: 'gravando', s: 0 })
    relogio.current = window.setInterval(() => setEstado((e) => (e.fase === 'gravando' ? { fase: 'gravando', s: e.s + 1 } : e)), 1_000)
  }

  const gravando = estado.fase === 'gravando'
  const transcrevendo = estado.fase === 'transcrevendo'
  return (
    <span className="c5-mic-area">
      {aviso && <span className="c5-mic-aviso" role="status">{aviso}</span>}
      {gravando ? (
        <span className="c5-mic-gravando" role="group" aria-label="Gravando o pedido">
          <span className="c5-mic-tempo" aria-hidden>
            <i className="c5-mic-ponto" />
            {tempoDaGravacao(estado.s)}
          </span>
          <button type="button" className="c5-enviar c5-mic" onClick={() => parar(true)} aria-label="Descartar a gravação" title="Descartar (Esc)">
            <X size={15} strokeWidth={1.9} aria-hidden />
          </button>
          <button type="button" className="c5-enviar c5-mic c5-mic-ok" onClick={() => parar()} aria-label="Transcrever a gravação" title="Pronto: o texto aparece na caixa">
            <Check size={16} strokeWidth={2.2} aria-hidden />
          </button>
        </span>
      ) : (
        <button
          type="button"
          className={cn('c5-enviar c5-mic', transcrevendo && 'c5-transcrevendo')}
          onClick={() => void comecar()}
          disabled={desligado || transcrevendo}
          aria-label={transcrevendo ? 'Transcrevendo o áudio' : 'Falar o pedido'}
          title={transcrevendo ? 'Transcrevendo…' : 'Falar o pedido: o texto aparece aqui para você conferir'}
        >
          {transcrevendo ? <span className="c5-mic-roda" aria-hidden /> : <Mic size={16} strokeWidth={1.8} aria-hidden />}
        </button>
      )}
    </span>
  )
}
