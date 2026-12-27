// ─── A digitação por voz do Copiloto (23/12) ───────────────────────────────────
//
// Um microfone na caixa de pedido. Clicar grava: as ONDAS mostram a voz (pontinhos no silêncio, barras na
// fala) e as PALAVRAS aparecem na caixa enquanto a pessoa fala (transcrição ao vivo da OpenAI, com a senha
// de uso único do gateway; o áudio vai direto do navegador). A PAUSA fecha o texto e o deixa na caixa, SEM
// enviar (o microfone de novo continua dali, acrescentando); um toque curto marca o começo e a pausa (como no Claude Code); o × (ou Esc) descarta e devolve a caixa como estava. Para sozinho em 2 minutos.
//
// Passada final: o navegador grava o áudio junto. Na pausa, ele vai inteiro para `POST /copiloto/voz`, que ouve a
// fala completa e devolve o texto com a pontuação certa; esse texto substitui o do ao vivo (cinza → normal).
// Se a passada final falhar, fica o texto do ao vivo. Sem microfone no navegador (ou sem MediaRecorder), o botão não aparece.

import { useEffect, useRef, useState } from 'react'
import { Mic, X } from 'lucide-react-original'
import { cn } from '@/lib/utils'
import { abrirAoVivo, type SessaoAoVivo } from './vozAoVivo'
import { tocarSomDaVoz } from './somDaVoz'

export const MAX_GRAVACAO_S = 120
const FORMATOS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
const AVISO_MS = 5_000
const BARRAS = 56
const QUADRO_MS = 70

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

/** O volume de um quadro (0 a 1): abaixo do ruído de fundo é silêncio (vira pontinho). */
export function nivelDaVoz(quadro: Uint8Array): number {
  let soma = 0
  for (const v of quadro) {
    const x = (v - 128) / 128
    soma += x * x
  }
  const rms = Math.sqrt(soma / Math.max(1, quadro.length))
  return Math.min(1, Math.max(0, (rms - 0.012) * 6))
}

/** As ondas: a mais nova entra pela direita. Escreve direto nas barras (sem redesenhar o React a cada quadro). */
function Ondas({ analisador }: { analisador: AnalyserNode | null }) {
  const caixa = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = caixa.current
    if (!el || !analisador) return
    const barras = Array.from(el.children) as HTMLElement[]
    const niveis: number[] = new Array(barras.length).fill(0)
    const quadro = new Uint8Array(analisador.fftSize)
    let ultimo = 0
    let pedido = 0
    const passo = (t: number) => {
      pedido = requestAnimationFrame(passo)
      if (t - ultimo < QUADRO_MS) return
      ultimo = t
      analisador.getByteTimeDomainData(quadro)
      niveis.shift()
      niveis.push(nivelDaVoz(quadro))
      for (let i = 0; i < barras.length; i++) {
        const v = niveis[i]
        barras[i].style.transform = `scaleY(${Math.max(0.12, v)})`
        barras[i].dataset.voz = v > 0.04 ? '1' : ''
      }
    }
    pedido = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(pedido)
  }, [analisador])
  return (
    <span ref={caixa} className="c5-ondas" aria-hidden>
      {Array.from({ length: BARRAS }, (_, i) => <i key={i} />)}
    </span>
  )
}

type Estado = { fase: 'parado' } | { fase: 'gravando'; s: number } | { fase: 'transcrevendo' }

export function Microfone({ aoTranscrever, aoAbrirAoVivo, aoComecar, aoParcial, aoTexto, aoDescartar, aoGravando, desligado }: {
  /** A passada final: o áudio gravado inteiro vira o texto definitivo, com a pontuação (`aoVivo`: houve a transcrição ao vivo). */
  aoTranscrever: (audio: Blob, opcoes?: { aoVivo?: boolean }) => Promise<string>
  /** A senha de uso único da transcrição ao vivo. Sem ela, só a reserva. */
  aoAbrirAoVivo?: () => Promise<{ segredo: string }>
  aoComecar?: () => void
  /** O texto falado até agora (substitui o anterior). */
  aoParcial?: (texto: string) => void
  /** O texto final. */
  aoTexto: (texto: string) => void
  /** Descartado ou sem texto: a caixa volta a como estava. */
  aoDescartar?: () => void
  aoGravando?: (gravando: boolean) => void
  desligado?: boolean
}) {
  const [estado, setEstado] = useState<Estado>({ fase: 'parado' })
  const [aviso, setAviso] = useState<string | null>(null)
  const [analisador, setAnalisador] = useState<AnalyserNode | null>(null)
  const gravador = useRef<MediaRecorder | null>(null)
  const pedacos = useRef<Blob[]>([])
  const contexto = useRef<AudioContext | null>(null)
  const sessao = useRef<SessaoAoVivo | null>(null)
  const parcial = useRef('')
  const relogio = useRef<number | null>(null)
  const vivo = useRef(true)
  const ativa = useRef(false)

  const soltarTudo = () => {
    if (relogio.current !== null) window.clearInterval(relogio.current)
    relogio.current = null
    gravador.current?.stream.getTracks().forEach((t) => t.stop())
    void contexto.current?.close().catch(() => undefined)
    contexto.current = null
    setAnalisador(null)
  }
  useEffect(() => () => {
    vivo.current = false
    sessao.current?.cancelar()
    if (gravador.current?.state === 'recording') {
      gravador.current.onstop = null
      gravador.current.stop()
    }
    soltarTudo()
  }, [])
  useEffect(() => {
    if (!aviso) return
    const t = window.setTimeout(() => setAviso(null), AVISO_MS)
    return () => window.clearTimeout(t)
  }, [aviso])

  /** Para o gravador e entrega o áudio de reserva. */
  const pararGravador = (): Promise<Blob> => new Promise((resolver) => {
    const r = gravador.current
    if (!r || r.state !== 'recording') { resolver(new Blob()); return }
    r.onstop = () => {
      const tipo = (r.mimeType || 'audio/webm').split(';')[0]
      resolver(new Blob(pedacos.current, { type: tipo }))
      pedacos.current = []
    }
    r.stop()
  })

  const encerrar = () => {
    ativa.current = false
    soltarTudo()
    if (vivo.current) {
      setEstado({ fase: 'parado' })
      aoGravando?.(false)
    }
  }

  const parar = async (jogarFora = false) => {
    if (!ativa.current) return
    ativa.current = false
    tocarSomDaVoz('parar')
    if (jogarFora) {
      sessao.current?.cancelar()
      sessao.current = null
      await pararGravador()
      aoDescartar?.()
      encerrar()
      return
    }
    setEstado({ fase: 'transcrevendo' })
    // A passada final (como no Claude Code): o áudio inteiro, com a fala completa, dá a pontuação certa; o texto
    // dela substitui o provisório. O ao vivo fecha junto e só vale se a final não vier.
    const usouAoVivo = Boolean(sessao.current)
    const fimAoVivo = sessao.current ? sessao.current.terminar() : Promise.resolve('')
    sessao.current = null
    const audio = await pararGravador()
    let final = ''
    let erro: unknown = null
    if (audio.size) {
      try { final = (await aoTranscrever(audio, { aoVivo: usouAoVivo })).trim() } catch (e) { erro = e }
    }
    const falado = (await fimAoVivo).trim() || parcial.current.trim()
    soltarTudo()
    if (!vivo.current) return
    const texto = final || falado
    if (texto) aoTexto(texto)
    else {
      aoDescartar?.()
      setAviso(erro instanceof Error && erro.message ? erro.message : 'Não ouvi nada na gravação. Tente de novo, mais perto do microfone.')
    }
    encerrar()
  }

  // Esc descarta a gravação (e não fecha mais nada na tela).
  useEffect(() => {
    if (estado.fase !== 'gravando') return
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      void parar(true)
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  })

  useEffect(() => {
    if (estado.fase === 'gravando' && estado.s >= MAX_GRAVACAO_S) void parar()
  })

  const comecar = async () => {
    setAviso(null)
    let fluxo: MediaStream
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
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
    parcial.current = ''
    r.ondataavailable = (ev) => { if (ev.data.size) pedacos.current.push(ev.data) }
    r.start(1_000)
    tocarSomDaVoz('comecar')
    ativa.current = true
    aoComecar?.()
    aoGravando?.(true)
    setEstado({ fase: 'gravando', s: 0 })
    relogio.current = window.setInterval(() => setEstado((e) => (e.fase === 'gravando' ? { fase: 'gravando', s: e.s + 1 } : e)), 1_000)

    // As ondas e o ao vivo usam o mesmo áudio do microfone.
    let ctx: AudioContext
    let fonte: MediaStreamAudioSourceNode
    try {
      ctx = new AudioContext()
      fonte = ctx.createMediaStreamSource(fluxo)
      const a = ctx.createAnalyser()
      a.fftSize = 512
      fonte.connect(a)
      contexto.current = ctx
      setAnalisador(a)
    } catch {
      return
    }
    if (!aoAbrirAoVivo || typeof AudioWorkletNode === 'undefined') return
    try {
      const s = await abrirAoVivo({
        segredo: aoAbrirAoVivo().then((v) => v.segredo),
        contexto: ctx,
        fonte,
        aoParcial: (t) => {
          if (!ativa.current) return
          parcial.current = t
          aoParcial?.(t)
        },
        aoCair: () => { sessao.current = null },
      })
      if (ativa.current) sessao.current = s
      else s.cancelar()
    } catch {
      sessao.current = null
    }
  }

  const gravando = estado.fase === 'gravando'
  const transcrevendo = estado.fase === 'transcrevendo'
  return (
    <span className={cn('c5-mic-area', gravando && 'c5-mic-aberta')}>
      {aviso && <span className="c5-mic-aviso" role="status">{aviso}</span>}
      {gravando ? (
        <span className="c5-mic-gravando" role="group" aria-label="Gravando o pedido">
          <Ondas analisador={analisador} />
          <span className="c5-mic-tempo" aria-hidden>{tempoDaGravacao(estado.s)}</span>
          <button type="button" className="c5-enviar c5-mic" onClick={() => void parar(true)} aria-label="Descartar a gravação" title="Descartar (Esc)">
            <X size={15} strokeWidth={1.9} aria-hidden />
          </button>
          <button type="button" className="c5-mic-pausa" onClick={() => void parar()} aria-label="Pausar a transcrição" title="Pausar: o texto fica na caixa; o microfone continua de onde parou">
            <i aria-hidden />
          </button>
        </span>
      ) : (
        <button
          type="button"
          className={cn('c5-enviar c5-mic', transcrevendo && 'c5-transcrevendo')}
          onClick={() => void comecar()}
          disabled={desligado || transcrevendo}
          aria-label={transcrevendo ? 'Fechando o texto falado' : 'Falar o pedido'}
          title={transcrevendo ? 'Fechando o texto…' : 'Falar o pedido: as palavras aparecem aqui enquanto você fala'}
        >
          {transcrevendo ? <span className="c5-mic-roda" aria-hidden /> : <Mic size={16} strokeWidth={1.8} aria-hidden />}
        </button>
      )}
    </span>
  )
}
