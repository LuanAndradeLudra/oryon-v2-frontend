// A navegação do Copiloto (22/12): "abra…" leva à tela direto, uma vez, com o Copiloto ao lado; o cartão fica no chat.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventoDaTrilha } from './api'
import { aplicarEventos, estadoVazio } from './estado'
import { CartaoDeNavegacao, NavegacaoDaConversa, rotuloDoDestino, tomarConversaAoLado } from './Navegacao'

const copiloto = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn() }))
vi.mock('@/contexts/CopilotContext', () => ({ useCopilotContextOpcional: () => copiloto }))
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }))
beforeEach(() => { sessionStorage.clear(); vi.clearAllMocks() })
afterEach(cleanup)

const ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6'
const FILA = { tela: 'conversas', filtros: { aba: 'fila', aguardando_resposta: true }, periodo: { de: '2026-12-16', ate: '2026-12-22' } }
const turnos = (...navs: Array<{ seq: number; modo: string; usoId: string; destino?: unknown }>) =>
  aplicarEventos(estadoVazio(), [
    { seq: 1, tipo: 'turno', em: '2026-12-22T12:00:00Z', pedido: 'Abra a fila' },
    ...navs.map((n) => ({ tipo: 'navegar', em: '2026-12-22T12:00:01Z', destino: FILA, ...n })),
  ] as EventoDaTrilha[]).turnos

function Onde() {
  const l = useLocation()
  return <p data-testid="onde">{l.pathname}{l.search}</p>
}
const naTela = (no: string, conteudo: React.ReactNode) => render(
  <MemoryRouter initialEntries={[no]}><Routes><Route path="*" element={<>{conteudo}<Onde /></>} /></Routes></MemoryRouter>,
)
const onde = () => decodeURIComponent(screen.getByTestId('onde').textContent ?? '')

describe('ao vivo', () => {
  it('"abra a fila…": da tela do Copiloto vai direto à caixa filtrada, e a conversa passa ao painel ao lado', () => {
    naTela('/copilot?conversa=c1', <NavegacaoDaConversa turnos={turnos({ seq: 2, modo: 'abrir', usoId: 'n1' })} aoVivoDesde={1} />)
    expect(onde()).toBe('/conversations?aba=fila&aguardando=1&de=2026-12-16T03:00:00.000Z&ate=2026-12-23T03:00:00.000Z')
    expect(copiloto.open).toHaveBeenCalledTimes(1)
    expect(tomarConversaAoLado()).toBe('c1')
  })
  it('reabrir a conversa (o pedido veio antes) não leva a lugar nenhum; a mesma navegação não acontece duas vezes', () => {
    naTela('/copilot?conversa=c1', <NavegacaoDaConversa turnos={turnos({ seq: 2, modo: 'abrir', usoId: 'n2' })} aoVivoDesde={5} />)
    expect(onde()).toBe('/copilot?conversa=c1')
    cleanup()
    naTela('/dashboard', <NavegacaoDaConversa turnos={turnos({ seq: 2, modo: 'abrir', usoId: 'n3' })} aoVivoDesde={1} />)
    expect(onde()).toContain('/conversations?aba=fila')
    // No painel ao lado (fora da tela do Copiloto), só a tela muda.
    expect(copiloto.open).not.toHaveBeenCalled()
    cleanup()
    naTela('/dashboard', <NavegacaoDaConversa turnos={turnos({ seq: 2, modo: 'abrir', usoId: 'n3' })} aoVivoDesde={1} />)
    expect(onde()).toBe('/dashboard')
  })
  it('a sugestão não navega sozinha', () => {
    naTela('/copilot?conversa=c1', <NavegacaoDaConversa turnos={turnos({ seq: 2, modo: 'sugerir', usoId: 'n4' })} aoVivoDesde={1} />)
    expect(onde()).toBe('/copilot?conversa=c1')
  })
})

describe('o cartão', () => {
  it('a sugestão é um botão que diz o recorte e abre a tela', () => {
    const [t] = turnos({ seq: 2, modo: 'sugerir', usoId: 'n5', destino: { tela: 'contatos', item: ID } })
    naTela('/copilot?conversa=c1', <CartaoDeNavegacao n={t.navegacoes![0]} />)
    fireEvent.click(screen.getByRole('button', { name: /Contatos · a ficha do contato/ }))
    expect(onde()).toBe(`/contacts/${ID}`)
  })
  it('a que já abriu diz "Abri" e reabre; o que a tela não aplica fica dito', () => {
    sessionStorage.setItem('copiloto:navegacoes-feitas', JSON.stringify(['n6']))
    const [t] = turnos({ seq: 2, modo: 'abrir', usoId: 'n6', destino: { tela: 'contatos', filtros: { etapa: 'lead' }, periodo: { de: '2026-12-01', ate: '2026-12-07' } } })
    naTela('/dashboard', <CartaoDeNavegacao n={t.navegacoes![0]} />)
    expect(screen.getByText('Abri')).toBeTruthy()
    expect(screen.getByText('a tela abre sem período')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Contatos · “lead” · 01\/12 a 07\/12/ }))
    expect(onde()).toBe('/contacts?etapa=lead')
  })
  it('o rótulo diz o recorte em português, nunca o id', () => {
    expect(rotuloDoDestino({ tela: 'conversas', filtros: { aba: 'fila', aguardando_resposta: true, etiqueta: ID, responsavel: 'sem_responsavel' }, periodo: { de: '2026-12-16', ate: '2026-12-22' } }))
      .toBe('Conversas · fila · aguardando resposta · uma etiqueta · sem responsável · 16/12 a 22/12')
    expect(rotuloDoDestino({ tela: 'modelos', item: ID, filtros: { situacao: 'aprovados' } })).toBe('Modelos de mensagem · o registro · aprovados')
  })
})

describe('o evento na trilha', () => {
  it('destino que não vale não entra; o mesmo uso, uma vez', () => {
    const t = aplicarEventos(estadoVazio(), [
      { seq: 1, tipo: 'turno', em: 'x', pedido: 'p' },
      { seq: 2, tipo: 'navegar', em: 'x', usoId: 'a', modo: 'abrir', destino: { tela: 'cobranca' } },
      { seq: 3, tipo: 'navegar', em: 'x', usoId: 'b', modo: 'qualquer', destino: FILA },
      { seq: 4, tipo: 'navegar', em: 'x', usoId: 'b', modo: 'abrir', destino: FILA },
    ] as EventoDaTrilha[]).turnos[0]
    expect(t.navegacoes).toEqual([{ seq: 3, usoId: 'b', modo: 'sugerir', destino: expect.objectContaining({ tela: 'conversas' }) }])
  })
})
