// A transcrição ao vivo (23/12): o áudio vira 24 kHz em lotes, as palavras chegam aos pedaços e o ✓ fecha o texto.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { abrirAoVivo, emBase64, Reamostrador, TextoAoVivo, URL_AO_VIVO } from './vozAoVivo'

describe('as peças', () => {
  it('reamostra 48 kHz para 24 kHz sem perder a emenda entre pedaços', () => {
    const r = new Reamostrador(48_000)
    const a = r.empurrar(new Float32Array(480).fill(0.5))
    const b = r.empurrar(new Float32Array(480).fill(0.5))
    expect(a.length + b.length).toBeGreaterThanOrEqual(479)
    expect(a.length + b.length).toBeLessThanOrEqual(481)

    expect([...a, ...b].every((v) => Math.abs(v - 0.5 * 0x7fff) < 1)).toBe(true)
    expect(new Reamostrador(24_000).empurrar(new Float32Array([2, -2, 0]))).toEqual(Int16Array.from([32767, -32768]))
  })
  it('base64 do PCM em little-endian', () => {
    expect(emBase64(Int16Array.from([1, 256]))).toBe(btoa(String.fromCharCode(1, 0, 0, 1)))
  })
  it('junta os pedaços na ordem em que cada trecho começou; o final substitui o parcial', () => {
    const t = new TextoAoVivo()
    t.pedaco('a', ' Quais')
    t.pedaco('a', ' conversas')
    t.pedaco('b', ' hoje')
    expect(t.texto).toBe('Quais conversas hoje')
    t.fechar('a', 'Quais conversas,')
    expect(t.texto).toBe('Quais conversas, hoje')
  })
})

class SocketFalso {
  static ultimo: SocketFalso
  readyState = 0
  enviados: { type: string; audio?: string }[] = []
  url: string
  protocolos: string[]
  onopen: ((e: Event) => void) | null = null
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: ((e: Event) => void) | null = null
  onclose: ((e: CloseEvent) => void) | null = null
  constructor(url: string, p: string[]) { this.url = url; this.protocolos = p; SocketFalso.ultimo = this }
  send(m: string) { this.enviados.push(JSON.parse(m)) }
  close() { this.readyState = 3 }
  abrir() { this.readyState = 1; this.onopen?.(new Event('open')) }
  evento(e: object) { this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(e) })) }
}

let porta: { onmessage: ((m: MessageEvent<Float32Array>) => void) | null }
beforeEach(() => {
  porta = { onmessage: null }
  vi.stubGlobal('AudioWorkletNode', class { port = porta; connect(x: unknown) { return x } disconnect() {} })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }))
})
afterEach(() => vi.unstubAllGlobals())

const contexto = () => ({
  sampleRate: 48_000,
  audioWorklet: { addModule: vi.fn(async () => undefined) },
  createGain: () => ({ gain: { value: 1 }, connect: (x: unknown) => x, disconnect() {} }),
  destination: {},
}) as unknown as AudioContext
const fonte = { connect: vi.fn(), disconnect: vi.fn() } as unknown as AudioNode
const falar = (amostras: number) => porta.onmessage?.(new MessageEvent('message', { data: new Float32Array(amostras).fill(0.2) }))

describe('a sessão ao vivo', () => {
  it('conecta com a senha, guarda o áudio até abrir, manda lotes de 100 ms e fecha o texto no ✓', async () => {
    const parciais: string[] = []
    const s = await abrirAoVivo({ segredo: Promise.resolve('ek_1'), contexto: contexto(), fonte, aoParcial: (t) => parciais.push(t), aoCair: vi.fn(), criarSocket: (u, p) => new SocketFalso(u, p) })
    await Promise.resolve()
    const ws = SocketFalso.ultimo
    expect([ws.url, ws.protocolos]).toEqual([URL_AO_VIVO, ['realtime', 'openai-insecure-api-key.ek_1']])
    falar(4_800) // 100 ms a 48 kHz
    expect(ws.enviados).toEqual([])
    ws.abrir()
    expect(ws.enviados.map((e) => e.type)).toEqual(['input_audio_buffer.append'])
    expect(atob(ws.enviados[0].audio!).length).toBeGreaterThanOrEqual(4_798)
    ws.evento({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'i', delta: ' Quais' })
    ws.evento({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'i', delta: ' conversas' })
    expect(parciais.at(-1)).toBe('Quais conversas')
    const fim = s.terminar()
    expect(ws.enviados.at(-1)?.type).toBe('input_audio_buffer.commit')
    ws.evento({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'i', transcript: 'Quais conversas?' })
    await expect(fim).resolves.toBe('Quais conversas?')
    expect(ws.readyState).toBe(3)
  })

  it('a conexão que cai avisa (a tela usa a reserva); a senha que não vem também', async () => {
    const aoCair = vi.fn()
    const s = await abrirAoVivo({ segredo: Promise.resolve('ek_2'), contexto: contexto(), fonte, aoParcial: vi.fn(), aoCair, criarSocket: (u, p) => new SocketFalso(u, p) })
    await Promise.resolve()
    SocketFalso.ultimo.abrir()
    SocketFalso.ultimo.onclose?.(new CloseEvent('close'))
    expect(aoCair).toHaveBeenCalledTimes(1)
    await expect(s.terminar()).resolves.toBe('')
    const aoCair2 = vi.fn()
    await abrirAoVivo({ segredo: Promise.reject(new Error('503')), contexto: contexto(), fonte, aoParcial: vi.fn(), aoCair: aoCair2 })
    await new Promise((r) => setTimeout(r, 0))
    expect(aoCair2).toHaveBeenCalledTimes(1)
  })
})
