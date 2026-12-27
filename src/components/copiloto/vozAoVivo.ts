// ─── A transcrição ao vivo da digitação por voz (23/12) ────────────────────────
//
// O gateway entrega uma senha de uso único (`POST /copiloto/voz/ao-vivo`); o navegador conecta direto na
// transcrição ao vivo da OpenAI e manda o áudio do microfone em pedaços de 100 ms (PCM de 16 bits, 24 kHz).
// As palavras voltam aos pedaços enquanto a pessoa fala; na pausa, o "commit" fecha o texto final.
// Medido em 23/12: ~0,5 s entre falar e a palavra aparecer; o texto final, ~0,7 s depois da pausa.

export const URL_AO_VIVO = 'wss://api.openai.com/v1/realtime?intent=transcription'
export const TAXA_AO_VIVO = 24_000
const LOTE = 2_400 // 100 ms a 24 kHz
const ESPERA_DO_FIM_MS = 6_000

const COLETOR = `class Coletor extends AudioWorkletProcessor {
  process(entradas) { const c = entradas[0] && entradas[0][0]; if (c) this.port.postMessage(c.slice(0)); return true }
}
registerProcessor('oryon-coletor', Coletor)`

/** Converte o áudio do microfone (na taxa do aparelho) para 24 kHz e 16 bits, sem perder a emenda entre pedaços. */
export class Reamostrador {
  private pos = 0
  private anterior = 0
  private readonly passo: number
  constructor(taxaDeEntrada: number, taxaDeSaida = TAXA_AO_VIVO) {
    this.passo = taxaDeEntrada / taxaDeSaida
  }
  empurrar(x: Float32Array): Int16Array {
    const n = x.length
    const saida: number[] = []
    while (n > 0 && Math.floor(this.pos) + 1 < n) {
      const i = Math.floor(this.pos)
      const f = this.pos - i
      const a = i < 0 ? this.anterior : x[i]
      const s = Math.max(-1, Math.min(1, a + (x[i + 1] - a) * f))
      saida.push(s < 0 ? s * 0x8000 : s * 0x7fff)
      this.pos += this.passo
    }
    if (n > 0) {
      this.pos -= n
      this.anterior = x[n - 1]
    }
    return Int16Array.from(saida)
  }
}

export function emBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** Junta os pedaços de texto que chegam, na ordem em que cada trecho começou. */
export class TextoAoVivo {
  private readonly itens = new Map<string, { parcial: string; final?: string }>()
  private readonly ordem: string[] = []
  private item(id: string) {
    let i = this.itens.get(id)
    if (!i) {
      i = { parcial: '' }
      this.itens.set(id, i)
      this.ordem.push(id)
    }
    return i
  }
  pedaco(id: string, delta: string) { this.item(id).parcial += delta }
  fechar(id: string, final: string) { this.item(id).final = final }
  get texto(): string {
    return this.ordem.map((id) => { const i = this.itens.get(id)!; return i.final ?? i.parcial }).join(' ').replace(/\s+/g, ' ').trim()
  }
}

export interface SessaoAoVivo {
  /** Para de mandar áudio, fecha o trecho e devolve o texto final (ou o que chegou, se a conexão cair). */
  terminar(): Promise<string>
  cancelar(): void
}

type Socket = Pick<WebSocket, 'send' | 'close' | 'readyState'> & {
  onopen: ((e: Event) => void) | null
  onmessage: ((e: MessageEvent) => void) | null
  onerror: ((e: Event) => void) | null
  onclose: ((e: CloseEvent) => void) | null
}

export async function abrirAoVivo(op: {
  /** A senha pode ainda estar chegando: o áudio já é coletado e espera a conexão (a primeira palavra não se perde). */
  segredo: Promise<string>
  contexto: AudioContext
  fonte: AudioNode
  aoParcial: (texto: string) => void
  /** A conexão caiu antes da pausa: a tela usa a gravação de reserva. */
  aoCair: () => void
  criarSocket?: (url: string, protocolos: string[]) => Socket
}): Promise<SessaoAoVivo> {
  let ws: Socket | null = null
  const texto = new TextoAoVivo()
  const fila: string[] = []
  let encerrada = false
  let aoFim: ((t: string) => void) | null = null
  const fimOuQueda = () => {
    if (aoFim) aoFim(texto.texto)
    else if (!encerrada) { encerrada = true; op.aoCair() }
  }
  const enviar = (msg: object) => {
    const m = JSON.stringify(msg)
    if (ws?.readyState === 1) ws.send(m)
    else if (!ws || ws.readyState === 0) fila.push(m)
  }
  const ligar = (s: Socket) => {
    s.onopen = () => { for (const m of fila.splice(0)) s.send(m) }
    s.onmessage = (ev) => {
      let e: { type?: string; item_id?: string; delta?: unknown; transcript?: unknown }
      try { e = JSON.parse(String(ev.data)) } catch { return }
      if (e.type === 'conversation.item.input_audio_transcription.delta' && typeof e.delta === 'string') {
        texto.pedaco(String(e.item_id), e.delta)
        op.aoParcial(texto.texto)
      } else if (e.type === 'conversation.item.input_audio_transcription.completed') {
        texto.fechar(String(e.item_id), typeof e.transcript === 'string' ? e.transcript : '')
        op.aoParcial(texto.texto)
        aoFim?.(texto.texto)
      } else if (e.type === 'conversation.item.input_audio_transcription.failed' || e.type === 'error') {
        fimOuQueda()
      }
    }
    s.onerror = () => fimOuQueda()
    s.onclose = () => fimOuQueda()
  }

  // O áudio: o coletor copia cada quadro do microfone; aqui ele vira 24 kHz e sai em lotes de 100 ms.
  const endereco = URL.createObjectURL(new Blob([COLETOR], { type: 'application/javascript' }))
  let no: AudioWorkletNode
  try {
    await op.contexto.audioWorklet.addModule(endereco)
    no = new AudioWorkletNode(op.contexto, 'oryon-coletor')
  } finally {
    URL.revokeObjectURL(endereco)
  }
  const mudo = op.contexto.createGain()
  mudo.gain.value = 0
  op.fonte.connect(no)
  no.connect(mudo).connect(op.contexto.destination)
  const re = new Reamostrador(op.contexto.sampleRate)
  let pendentes: Int16Array[] = []
  let tamanho = 0
  const despachar = () => {
    if (!tamanho) return
    const lote = new Int16Array(tamanho)
    let k = 0
    for (const p of pendentes) { lote.set(p, k); k += p.length }
    pendentes = []
    tamanho = 0
    enviar({ type: 'input_audio_buffer.append', audio: emBase64(lote) })
  }
  no.port.onmessage = (m: MessageEvent<Float32Array>) => {
    if (encerrada || aoFim) return
    const pcm = re.empurrar(m.data)
    pendentes.push(pcm)
    tamanho += pcm.length
    if (tamanho >= LOTE) despachar()
  }
  op.segredo.then(
    (segredo) => {
      if (encerrada && !aoFim) return
      ws = (op.criarSocket ?? ((u, p) => new WebSocket(u, p) as Socket))(URL_AO_VIVO, ['realtime', `openai-insecure-api-key.${segredo}`])
      ligar(ws)
    },
    () => fimOuQueda(),
  )
  const soltarAudio = () => {
    no.port.onmessage = null
    try { op.fonte.disconnect(no) } catch { /* já solto */ }
    no.disconnect()
    mudo.disconnect()
  }

  return {
    terminar: () => new Promise<string>((resolver) => {
      if (encerrada) { soltarAudio(); resolver(texto.texto); return }
      let feito = false
      const limite = window.setTimeout(() => aoFim?.(texto.texto), ESPERA_DO_FIM_MS)
      aoFim = (t) => {
        if (feito) return
        feito = true
        encerrada = true
        window.clearTimeout(limite)
        ws?.close()
        resolver(t)
      }
      despachar()
      soltarAudio()
      enviar({ type: 'input_audio_buffer.commit' })
    }),
    cancelar: () => {
      encerrada = true
      aoFim = null
      soltarAudio()
      ws?.close()
    },
  }
}
