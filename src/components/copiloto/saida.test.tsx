// O painel ao lado: um movimento só, na ida e na volta (21/12).
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ComSaida, PAINEL_MS } from './saida'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('MODE', 'production')
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })

const painel = (chave: string | null, texto = '') => <ComSaida chave={chave}>{chave && <p>{texto}</p>}</ComSaida>
const classe = () => screen.getByText(/páginas/).parentElement!.className

it('ao fechar, sai o painel como estava, e não como abriu; a marca de abertura acaba depois do movimento', () => {
  const { rerender, container } = render(painel(null))
  rerender(painel('w', '0 páginas'))
  expect(classe()).toBe('c5-envolve c5-abrindo')
  rerender(painel('w', '8 páginas'))
  act(() => { vi.advanceTimersByTime(PAINEL_MS) })
  expect(classe()).toContain('c5-abrindo')
  act(() => { vi.advanceTimersByTime(60) })
  expect(classe()).toBe('c5-envolve')
  rerender(painel(null))
  expect(screen.getByText('8 páginas').parentElement).toHaveClass('c5-saindo-envolve')
  act(() => { vi.advanceTimersByTime(PAINEL_MS + 1) })
  expect(container).toBeEmptyDOMElement()
})
it('trocar de um painel para outro não abre de novo', () => {
  const { rerender } = render(painel('a', '1 páginas'))
  rerender(painel('b', '2 páginas'))
  expect(classe()).toBe('c5-envolve')
})
