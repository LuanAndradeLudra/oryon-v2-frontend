// A digitação por voz (23/12): gravar, parar, o texto entra na caixa sem enviar; Esc descarta; erros viram aviso.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatoDaGravacao, juntarAoTexto, MAX_GRAVACAO_S, Microfone, tempoDaGravacao } from './Microfone'

class GravadorFalso {
  static ultimo: GravadorFalso | null = null
  static isTypeSupported = (t: string) => t === 'audio/webm;codecs=opus'
  state = 'inactive'
  mimeType: string
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  stream: { getTracks: () => { stop: () => void }[] }
  constructor(stream: { getTracks: () => { stop: () => void }[] }, op?: { mimeType?: string }) { this.stream = stream; this.mimeType = op?.mimeType ?? ''; GravadorFalso.ultimo = this }
  start() { this.state = 'recording' }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['som'], { type: 'audio/webm' }) }); this.onstop?.() }
}

const pararFaixa = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  Object.assign(window, { MediaRecorder: GravadorFalso })
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: pararFaixa }] })) } })
})
afterEach(() => { vi.useRealTimers(); pararFaixa.mockClear() })

const montar = (aoTranscrever = vi.fn(async () => 'quem está esperando?')) => {
  const aoTexto = vi.fn()
  render(<Microfone aoTranscrever={aoTranscrever} aoTexto={aoTexto} />)
  return { aoTexto, aoTranscrever }
}
const clicar = async (nome: RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: nome })) }) }

describe('o microfone da caixa', () => {
  it('ajudas: formato, tempo e como o texto entra', () => {
    expect(formatoDaGravacao((t) => t === 'audio/mp4')).toBe('audio/mp4')
    expect(formatoDaGravacao(() => false)).toBe('')
    expect(tempoDaGravacao(75)).toBe('1:15')
    expect(juntarAoTexto('Liste as conversas  ', ' de hoje ')).toBe('Liste as conversas de hoje')
    expect(juntarAoTexto('', 'oi')).toBe('oi')
    expect(juntarAoTexto('já tinha', '  ')).toBe('já tinha')
  })

  it('grava, mostra o tempo, para e põe o texto (sem enviar); o microfone é solto', async () => {
    const { aoTexto, aoTranscrever } = montar()
    await clicar(/falar o pedido/i)
    expect(screen.getByRole('group', { name: /gravando o pedido/i })).toBeInTheDocument()
    await act(async () => { vi.advanceTimersByTime(3_000) })
    expect(screen.getByText('0:03')).toBeInTheDocument()
    await clicar(/transcrever a gravação/i)
    expect(aoTranscrever).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio/webm' }))
    expect(aoTexto).toHaveBeenCalledWith('quem está esperando?')
    expect(pararFaixa).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /falar o pedido/i })).toBeInTheDocument()
  })

  it('Esc e o × descartam a gravação: nada é transcrito', async () => {
    const { aoTranscrever } = montar()
    await clicar(/falar o pedido/i)
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(aoTranscrever).not.toHaveBeenCalled()
    expect(pararFaixa).toHaveBeenCalled()
    await clicar(/falar o pedido/i)
    await clicar(/descartar a gravação/i)
    expect(aoTranscrever).not.toHaveBeenCalled()
  })

  it('para sozinho no limite de tempo', async () => {
    const { aoTranscrever } = montar()
    await clicar(/falar o pedido/i)
    await act(async () => { vi.advanceTimersByTime(MAX_GRAVACAO_S * 1_000) })
    expect(aoTranscrever).toHaveBeenCalledTimes(1)
  })

  it('microfone negado e erro do servidor viram aviso, sem quebrar', async () => {
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new DOMException('não', 'NotAllowedError'))
    const { aoTexto } = montar(vi.fn(async () => { throw new Error('Muitas gravações seguidas. Espere um pouco e tente de novo.') }))
    await clicar(/falar o pedido/i)
    expect(screen.getByRole('status')).toHaveTextContent('Libere o microfone')
    await clicar(/falar o pedido/i)
    await clicar(/transcrever a gravação/i)
    expect(screen.getByRole('status')).toHaveTextContent('Muitas gravações seguidas')
    expect(aoTexto).not.toHaveBeenCalled()
  })
})
