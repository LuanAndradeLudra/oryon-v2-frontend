// As palavras ditas (23/12): entram uma a uma, num ritmo que acelera quando estão atrasadas; o texto de antes fica parado.
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pedacosDoTexto, ritmoDaFala, TextoFalado } from './TextoFalado'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const avancar = (ms: number) => { for (let f = 0; f < ms; f += 20) act(() => { vi.advanceTimersByTime(20) }) }

describe('as palavras ditas', () => {
  it('acinzentadas enquanto a transcrição corre; no fim, todas de uma vez e na cor normal', () => {
    const { container, rerender } = render(<TextoFalado antes="" falado=" quem está" />)
    expect(container.firstElementChild).not.toHaveClass('c5-falado-fim')
    rerender(<TextoFalado antes="" falado="Quem está esperando?" fim />)
    expect(container.firstElementChild).toHaveClass('c5-falado-fim')
    expect(container.textContent).toBe('Quem está esperando?')
  })

  it('pedaços com o espaço de antes; ritmo entre 35 e 110 ms, mais rápido com mais atraso', () => {
    expect(pedacosDoTexto(' Quais  conversas?')).toEqual([' Quais', '  conversas?'])
    expect(pedacosDoTexto('')).toEqual([])
    expect(ritmoDaFala(1)).toBe(110)
    expect(ritmoDaFala(3)).toBe(80)
    expect(ritmoDaFala(20)).toBe(35)
  })

  it('um bloco de palavras entra uma a uma; o texto de antes aparece inteiro, sem animação', () => {
    const { container, rerender } = render(<TextoFalado antes="Liste " falado="" />)
    expect(container.textContent).toBe('Liste')
    rerender(<TextoFalado antes="Liste " falado=" as conversas de hoje" />)
    const palavras = () => [...container.querySelectorAll('.c5-palavra')].map((p) => p.textContent)
    expect(palavras()).toEqual([])
    avancar(60)
    expect(palavras()).toEqual(['as'])
    avancar(1_000)
    expect(palavras()).toEqual(['as', 'conversas', 'de', 'hoje'])
    expect(container.textContent).toBe('Liste as conversas de hoje')
  })

  it('o texto final que muda a pontuação vale na hora para o que já apareceu', () => {
    const { container, rerender } = render(<TextoFalado antes="" falado=" quem está esperando" />)
    avancar(1_000)
    rerender(<TextoFalado antes="" falado="Quem está esperando?" />)
    expect(container.textContent).toBe('Quem está esperando?')
  })
})
