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
  const fechar = ouvirEntrada(el, tela, canal, 1, 'https://exemplo.com/', vi.fn(), vi.fn(), vi.fn())
  const mover = (clientX: number) => el.dispatchEvent(new MouseEvent('mousemove', { clientX, clientY: 150 }))
  const rolar = (deltaY: number) => el.dispatchEvent(new WheelEvent('wheel', { clientX: 400, clientY: 300, deltaY }))
  return { el, enviar, acks, fechar, mover, rolar }
}

afterEach(() => { vi.useRealTimers() })

describe('entrada com respostas lentas no WebSocket', () => {
  it('envia hover já no primeiro movimento, limita a janela e retoma só a posição recente', async () => {
    const { el, enviar, acks, mover, fechar } = painel()
    mover(200)
    expect(enviar).toHaveBeenCalledWith('mover', { guia: 1, largura: 800, altura: 600, x: .25, y: .25 })
    for (let i = 1; i <= 100; i++) {
      mover(80 + i * 4)
      await vi.advanceTimersByTimeAsync(1)
    }
    expect(enviar).toHaveBeenCalledTimes(5)
    acks[0]()
    await vi.advanceTimersByTimeAsync(0)
    expect(enviar).toHaveBeenCalledTimes(6)
    expect(enviar.mock.calls.at(-1)?.[1].x).toBe(.6)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    acks[1]()
    await vi.advanceTimersByTimeAsync(16)
    expect(enviar.mock.calls.at(-1)?.[1]).toMatchObject({ fora: true, x: 0, y: 0 })
    fechar()
  })

  it('conserva vagas para rolar e clicar mesmo com cinco movimentos em trânsito', async () => {
    const { el, enviar, mover, rolar, fechar } = painel()
    for (let i = 0; i < 5; i++) {
      mover(80 + i)
      await vi.advanceTimersByTimeAsync(16)
    }
    rolar(75)
    el.dispatchEvent(new MouseEvent('click', { clientX: 400, clientY: 300 }))
    expect(enviar.mock.calls.slice(5).map(([acao]) => acao)).toEqual(['rolar', 'clicar'])
    fechar()
  })

  it('combina deltas sem inverter o sentido e solta a fila no ACK sem esperar outro quadro', async () => {
    const { enviar, acks, mover, rolar, fechar } = painel()
    for (let i = 0; i < 7; i++) {
      rolar(10)
      await vi.advanceTimersByTimeAsync(16)
    }
    rolar(20)
    rolar(50)
    rolar(-30)
    mover(400)
    expect(enviar).toHaveBeenCalledTimes(7)
    acks[0]()
    await vi.advanceTimersByTimeAsync(0)
    expect(enviar.mock.calls[7][1].delta).toBe(70)
    acks[1]()
    await vi.advanceTimersByTimeAsync(16)
    expect(enviar.mock.calls[8][1].delta).toBe(-30)
    acks[2]()
    await vi.advanceTimersByTimeAsync(16)
    expect(enviar.mock.calls[9][0]).toBe('mover')
    mover(600)
    fechar()
    acks[3]()
    await vi.advanceTimersByTimeAsync(200)
    expect(enviar).toHaveBeenCalledTimes(10)
  })
})
