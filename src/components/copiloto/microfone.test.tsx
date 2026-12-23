// A digitação por voz (23/12): as palavras ao vivo entram na caixa enquanto a pessoa fala; a pausa deixa o texto final
// (sem enviar); sem o ao vivo, a gravação de reserva é transcrita no fim; o × e o Esc descartam.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatoDaGravacao, juntarAoTexto, MAX_GRAVACAO_S, Microfone, nivelDaVoz, tempoDaGravacao } from './Microfone'

const aoVivo = vi.hoisted(() => ({
  aoParcial: null as ((t: string) => void) | null,
  final: 'quem está esperando?',
  terminar: vi.fn(),
  cancelar: vi.fn(),
}))
vi.mock('./vozAoVivo', () => ({
  abrirAoVivo: vi.fn(async (op: { aoParcial: (t: string) => void; segredo: Promise<string> }) => {
    await op.segredo
    aoVivo.aoParcial = op.aoParcial
    return { terminar: aoVivo.terminar.mockImplementation(async () => aoVivo.final), cancelar: aoVivo.cancelar }
  }),
}))

class GravadorFalso {
  static isTypeSupported = (t: string) => t === 'audio/webm;codecs=opus'
  state = 'inactive'
  mimeType: string
  stream: { getTracks: () => { stop: () => void }[] }
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor(stream: { getTracks: () => { stop: () => void }[] }, op?: { mimeType?: string }) { this.stream = stream; this.mimeType = op?.mimeType ?? '' }
  start() { this.state = 'recording' }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['som'], { type: 'audio/webm' }) }); this.onstop?.() }
}
class ContextoFalso {
  sampleRate = 48_000
  createMediaStreamSource() { return { connect: () => undefined } }
  createAnalyser() { return { fftSize: 512, getByteTimeDomainData: (q: Uint8Array) => q.fill(128) } }
  close() { return Promise.resolve() }
}

const pararFaixa = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  aoVivo.final = 'quem está esperando?'
  Object.assign(window, { MediaRecorder: GravadorFalso, AudioContext: ContextoFalso, AudioWorkletNode: class {} })
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: pararFaixa }] })) } })
})
afterEach(() => { vi.useRealTimers(); pararFaixa.mockClear(); aoVivo.terminar.mockClear(); aoVivo.cancelar.mockClear() })

const montar = (op: { aoTranscrever?: (a: Blob, o?: { aoVivo?: boolean }) => Promise<string>; aoVivo?: boolean } = {}) => {
  const f = {
    aoTranscrever: vi.fn(op.aoTranscrever ?? (async () => 'Texto final, com pontuação.')),
    aoAbrirAoVivo: vi.fn(async () => ({ segredo: 'ek_x' })),
    aoComecar: vi.fn(), aoParcial: vi.fn(), aoTexto: vi.fn(), aoDescartar: vi.fn(), aoGravando: vi.fn(),
  }
  render(<Microfone {...f} aoAbrirAoVivo={op.aoVivo === false ? undefined : f.aoAbrirAoVivo} />)
  return f
}
const clicar = async (nome: RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: nome })) }) }

describe('o microfone da caixa', () => {
  it('ajudas: formato, tempo, como o texto entra e o volume (silêncio vira pontinho)', () => {
    expect(formatoDaGravacao((t) => t === 'audio/mp4')).toBe('audio/mp4')
    expect(formatoDaGravacao(() => false)).toBe('')
    expect(tempoDaGravacao(75)).toBe('1:15')
    expect(juntarAoTexto('Liste as conversas  ', ' de hoje ')).toBe('Liste as conversas de hoje')
    expect(juntarAoTexto('', 'oi')).toBe('oi')
    expect(juntarAoTexto('já tinha', '  ')).toBe('já tinha')
    expect(nivelDaVoz(new Uint8Array(64).fill(128))).toBe(0)
    expect(nivelDaVoz(Uint8Array.from({ length: 64 }, (_, i) => (i % 2 ? 228 : 28)))).toBe(1)
  })

  it('ao vivo: as palavras chegam enquanto grava; na pausa, a passada final (áudio inteiro) substitui o texto ao vivo', async () => {
    const f = montar()
    await clicar(/falar o pedido/i)
    expect(f.aoComecar).toHaveBeenCalled()
    expect(f.aoGravando).toHaveBeenLastCalledWith(true)
    expect(screen.getByRole('group', { name: /gravando o pedido/i })).toBeInTheDocument()
    await act(async () => { aoVivo.aoParcial?.('quem está') })
    expect(f.aoParcial).toHaveBeenLastCalledWith('quem está')
    await act(async () => { vi.advanceTimersByTime(3_000) })
    expect(screen.getByText('0:03')).toBeInTheDocument()
    await clicar(/pausar a transcrição/i)
    expect(aoVivo.terminar).toHaveBeenCalled()
    expect(f.aoTranscrever).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio/webm' }), { aoVivo: true })
    expect(f.aoTexto).toHaveBeenCalledWith('Texto final, com pontuação.')
    expect(pararFaixa).toHaveBeenCalled()
    expect(f.aoGravando).toHaveBeenLastCalledWith(false)
    expect(screen.getByRole('button', { name: /falar o pedido/i })).toBeInTheDocument()
  })

  it('se a passada final falhar, fica o texto do ao vivo', async () => {
    const f = montar({ aoTranscrever: async () => { throw new Error('fora do ar') } })
    await clicar(/falar o pedido/i)
    await clicar(/pausar a transcrição/i)
    expect(f.aoTexto).toHaveBeenCalledWith('quem está esperando?')
  })

  it('sem ao vivo, só a passada final', async () => {
    const g = montar({ aoVivo: false })
    await clicar(/falar o pedido/i)
    await clicar(/pausar a transcrição/i)
    expect(g.aoTranscrever).toHaveBeenCalledWith(expect.anything(), { aoVivo: false })
    expect(g.aoTexto).toHaveBeenCalledWith('Texto final, com pontuação.')
  })

  it('o × e o Esc descartam: a caixa volta a como estava e nada é transcrito', async () => {
    const f = montar()
    await clicar(/falar o pedido/i)
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(aoVivo.cancelar).toHaveBeenCalled()
    expect(f.aoDescartar).toHaveBeenCalledTimes(1)
    await clicar(/falar o pedido/i)
    await clicar(/descartar a gravação/i)
    expect(f.aoDescartar).toHaveBeenCalledTimes(2)
    expect(f.aoTranscrever).not.toHaveBeenCalled()
    expect(f.aoTexto).not.toHaveBeenCalled()
  })

  it('para sozinho no limite de tempo', async () => {
    const f = montar({ aoVivo: false })
    await clicar(/falar o pedido/i)
    await act(async () => { vi.advanceTimersByTime(MAX_GRAVACAO_S * 1_000) })
    expect(f.aoTranscrever).toHaveBeenCalledTimes(1)
  })

  it('microfone negado vira aviso; sem final e sem ao vivo, o erro do servidor vira aviso; o que chegou ao vivo fica', async () => {
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new DOMException('não', 'NotAllowedError'))
    aoVivo.final = ''
    const f = montar({ aoTranscrever: async () => { throw new Error('Muitas gravações seguidas. Espere um pouco e tente de novo.') } })
    await clicar(/falar o pedido/i)
    expect(screen.getByRole('status')).toHaveTextContent('Libere o microfone')
    await clicar(/falar o pedido/i)
    await act(async () => { aoVivo.aoParcial?.('quem está') })
    await clicar(/pausar a transcrição/i)
    expect(f.aoTexto).toHaveBeenCalledWith('quem está')
  })
})
