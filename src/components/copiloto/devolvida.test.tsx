import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { EventoDaTrilha } from './api'
import { CartaoAprovacao } from './CartaoAprovacao'
import { CartaoPerguntas } from './CartaoPerguntas'
import { aplicarEventos, estadoVazio } from './estado'

/** Onda 5, lote 2: o evento `devolvida` (a decisão não chegou ao trabalho) reabre o cartão na hora, com o texto do gateway. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
afterEach(() => vi.unstubAllGlobals())

const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-16T12:00:00Z', ...dados })
const TEXTO = 'Não consegui levar a sua decisão ao trabalho. Decida de novo.'
const aprovacao = (id: string, extra: Record<string, unknown> = {}) => ev(2, 'aprovacao', { acaoId: id, nome: 'salvar_etiqueta', risco: 'low', entrada: { nome: 'VIP' }, ...extra })
const pergunta = ev(2, 'pergunta', { id: 'q1', rotulo: 'x', motivo: '', perguntas: [{ pergunta: 'Qual funil?', opcoes: [{ texto: 'Vendas' }] }] })

describe('`devolvida`', () => {
  it('a aprovação decidida volta a ficar aberta, com o texto, e o resultado antigo sai', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), aprovacao('a1'), ev(3, 'decidido', { acaoId: 'a1', aprovada: true }), ev(4, 'devolvida', { acaoId: 'a1', texto: TEXTO })])
    expect(e.turnos[0].aprovacoes[0]).toMatchObject({ estado: 'aberta', devolvida: TEXTO })
  })

  it('só volta a ação do turno que ainda está aberto; outra ação segue como estava', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), aprovacao('a1'), ev(3, 'aprovacao', { acaoId: 'a2', nome: 'salvar_etiqueta', risco: 'low', entrada: {} }), ev(4, 'decidido', { acaoId: 'a1', aprovada: true }), ev(5, 'decidido', { acaoId: 'a2', aprovada: false }), ev(6, 'devolvida', { acaoId: 'a1', texto: TEXTO })])
    expect(e.turnos[0].aprovacoes.map((a) => a.estado)).toEqual(['aberta', 'recusada'])
    const fechado = aplicarEventos(e, [ev(7, 'fim_turno', { motivo: 'end_turn' }), ev(8, 'devolvida', { acaoId: 'a2', texto: TEXTO })])
    expect(fechado.turnos[0].aprovacoes[1].estado).toBe('recusada')
  })

  it('a pergunta respondida volta a ficar aberta, com o texto', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), pergunta, ev(3, 'respondido', { id: 'q1', resumo: 'Vendas', acao: 'responder' }), ev(4, 'devolvida', { perguntaId: 'q1', texto: TEXTO })])
    expect(e.turnos[0].perguntas[0]).toMatchObject({ respondida: null, devolvida: TEXTO })
  })

  it('sem texto, usa a frase da tela; evento torto (sem alvo) não muda nada', () => {
    const base = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), aprovacao('a1'), ev(3, 'decidido', { acaoId: 'a1', aprovada: true })])
    expect(aplicarEventos(base, [ev(4, 'devolvida', { acaoId: 'a1' })]).turnos[0].aprovacoes[0].devolvida).toMatch(/Decida de novo/)
    expect(aplicarEventos(base, [ev(4, 'devolvida', { texto: TEXTO })]).turnos[0].aprovacoes[0].estado).toBe('aprovada')
  })

  it('o cartão da aprovação mostra o texto da devolução; o das perguntas também', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), aprovacao('a1'), { ...pergunta, seq: 3 }, ev(4, 'devolvida', { acaoId: 'a1', texto: TEXTO }), ev(5, 'devolvida', { perguntaId: 'q1', texto: 'Resposta devolvida.' })])
    const t = e.turnos[0]
    const { unmount } = render(<CartaoAprovacao a={t.aprovacoes[0]} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} />)
    expect(screen.getByText(TEXTO)).toBeTruthy()
    unmount()
    render(<CartaoPerguntas p={t.perguntas[0]} aoResponder={vi.fn(async () => {})} />)
    expect(screen.getByText('Resposta devolvida.')).toBeTruthy()
  })
})
