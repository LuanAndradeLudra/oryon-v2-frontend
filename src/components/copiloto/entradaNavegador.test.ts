import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GuiasDoNavegador } from './api'
import type { criarCanal } from './canalNavegador'
import { ouvirEntrada } from './entradaNavegador'

function painel() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const el = document.createElement('div')
  const tela = document.createElement('canvas')
  tela.dataset.pronta = '800x600'
  tela.width = 800
  tela.height = 600
  tela.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  el.appendChild(tela)
  const acks: (() => void)[] = []
  const enviar = vi.fn((_acao: string, _dados: Record<string, unknown>) => new Promise<GuiasDoNavegador>(resolve => {
    acks.push(() => resolve({ ativa: 1, guias: [], voltar: false, avancar: false }))
  }))
  const canal = { enviar, conectado: () => true } as unknown as ReturnType<typeof criarCanal>
  const fechar = ouvirEntrada(el, tela, canal, 1)
  const rolar = (deltaY: number) => el.dispatchEvent(new WheelEvent('wheel', { clientX: 400, clientY: 300, deltaY, cancelable: true }))
  return { el, enviar, acks, fechar, rolar }
}

afterEach(() => { vi.useRealTimers() })

describe('a janela do navegador só rola (20/12: assistir, não operar)', () => {
  it('não envia clique, movimento, saída do mouse nem digitação', async () => {
    const { el, enviar, fechar } = painel()
    el.dispatchEvent(new MouseEvent('mousemove', { clientX: 200, clientY: 150 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 400, clientY: 300 }))
    el.dispatchEvent(new MouseEvent('mouseleave'))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await vi.advanceTimersByTimeAsync(100)
    expect(enviar).not.toHaveBeenCalled()
    fechar()
  })

  it('rola pela roda e pelas teclas de rolagem, no ponto (roda) ou no centro (teclado)', async () => {
    const { el, enviar, fechar, rolar } = painel()
    rolar(75)
    expect(enviar).toHaveBeenLastCalledWith('rolar', { guia: 1, largura: 800, altura: 600, x: 0.5, y: 0.5, delta: 75 })
    await vi.advanceTimersByTimeAsync(16)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true }))
    expect(enviar).toHaveBeenLastCalledWith('rolar', { guia: 1, largura: 800, altura: 600, x: 0.5, y: 0.5, delta: 540 })
    expect(enviar.mock.calls.map(([acao]) => acao)).toEqual(['rolar', 'rolar'])
    fechar()
  })

  it('combina deltas sem inverter o sentido e solta a fila no ACK', async () => {
    const { enviar, acks, rolar, fechar } = painel()
    for (let i = 0; i < 7; i++) {
      rolar(10)
      await vi.advanceTimersByTimeAsync(16)
    }
    rolar(20)
    rolar(50)
    rolar(-30)
    expect(enviar).toHaveBeenCalledTimes(7)
    acks[0]()
    await vi.advanceTimersByTimeAsync(0)
    expect(enviar.mock.calls[7][1].delta).toBe(70)
    acks[1]()
    await vi.advanceTimersByTimeAsync(16)
    expect(enviar.mock.calls[8][1].delta).toBe(-30)
    fechar()
    rolar(10)
    acks[2]()
    await vi.advanceTimersByTimeAsync(200)
    expect(enviar).toHaveBeenCalledTimes(9)
  })
})
