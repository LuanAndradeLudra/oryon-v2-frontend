import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { TEMPOS, ehTelaDoCopiloto, useTelaDoCopiloto } from './telaDoCopiloto'

function Sonda({ movel }: { movel: boolean }) {
  const { noCopiloto, passagem, voltarPara } = useTelaDoCopiloto(movel)
  const ir = useNavigate()
  return (
    <>
      <output>{JSON.stringify({ noCopiloto, sentido: passagem?.sentido ?? null, fase: passagem?.fase ?? null, x: passagem?.x ?? null, voltarPara })}</output>
      <button onClick={() => ir('/copilot?conversa=c1')}>entrar</button>
      <button onClick={() => ir('/more')}>abrir menu</button>
      <button onClick={() => ir(voltarPara)}>voltar</button>
    </>
  )
}
const estado = () => JSON.parse(screen.getByRole('status').textContent!) as { noCopiloto: boolean; sentido: string | null; fase: string | null; x: number | null; voltarPara: string }
const montar = (rota: string, movel = false) => render(<MemoryRouter initialEntries={[rota]}><Sonda movel={movel} /></MemoryRouter>)
const comMovimento = (reduzido: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: reduzido }))

beforeEach(() => { vi.useFakeTimers(); comMovimento(false) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('Copiloto em tela própria', () => {
  it('reconhece só a rota do Copiloto', () => {
    expect(ehTelaDoCopiloto('/copilot')).toBe(true)
    expect(ehTelaDoCopiloto('/copilot-antigo')).toBe(false)
  })

  it('entra a partir do clique, troca o shell com a tela coberta e volta para a tela de origem com os filtros', () => {
    montar('/conversations?aba=fila')
    fireEvent(window, new MouseEvent('pointerdown', { clientX: 40, clientY: 500 }))
    fireEvent.click(screen.getByText('entrar'))
    expect(estado()).toMatchObject({ noCopiloto: false, sentido: 'entrar', fase: 'cobrir', x: 40, voltarPara: '/conversations?aba=fila' })
    act(() => { vi.advanceTimersByTime(TEMPOS.entrar.cobrir - 10) })
    expect(estado()).toMatchObject({ noCopiloto: false, fase: 'cobrir' })
    act(() => { vi.advanceTimersByTime(10) })
    expect(estado()).toMatchObject({ noCopiloto: true, sentido: 'entrar', fase: 'revelar' })
    act(() => { vi.advanceTimersByTime(TEMPOS.entrar.revelar) })
    expect(estado().sentido).toBeNull()

    // Na volta o Copiloto também fica até a onda cobrir a tela; a plataforma reabre por baixo da íris.
    fireEvent.click(screen.getByText('voltar'))
    act(() => { vi.advanceTimersByTime(1) })
    expect(estado()).toMatchObject({ noCopiloto: true, sentido: 'sair', fase: 'cobrir' })
    act(() => { vi.advanceTimersByTime(TEMPOS.sair.cobrir) })
    expect(estado()).toMatchObject({ noCopiloto: false, fase: 'revelar' })
    act(() => { vi.advanceTimersByTime(TEMPOS.sair.revelar) })
    expect(estado()).toMatchObject({ noCopiloto: false, sentido: null, voltarPara: '/conversations?aba=fila' })
  })

  it('ida e volta rápidas não deixam o shell preso sem a lateral', () => {
    montar('/home')
    fireEvent.click(screen.getByText('entrar'))
    act(() => { vi.advanceTimersByTime(100) })
    fireEvent.click(screen.getByText('voltar'))
    act(() => { vi.advanceTimersByTime(2000) })
    expect(estado()).toMatchObject({ noCopiloto: false, sentido: null })
  })

  it('no celular o menu Mais não substitui a origem com filtro', () => {
    montar('/conversations?aba=fila', true)
    fireEvent.click(screen.getByText('abrir menu'))
    fireEvent.click(screen.getByText('entrar'))
    expect(estado().voltarPara).toBe('/conversations?aba=fila')
  })

  it('aberto direto pelo endereço: já sem a lateral, sem animação, e a volta é a Home', () => {
    montar('/copilot')
    expect(estado()).toEqual({ noCopiloto: true, sentido: null, fase: null, x: null, voltarPara: '/home' })
  })

  it('com movimento reduzido, troca sem animar', () => {
    comMovimento(true)
    montar('/home')
    fireEvent.click(screen.getByText('entrar'))
    expect(estado()).toMatchObject({ noCopiloto: true, sentido: null })
  })
})
