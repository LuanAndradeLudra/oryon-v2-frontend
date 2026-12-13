import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CartaoAprovacao } from './CartaoAprovacao'
import { Turno } from './Turno'
import { aplicarEventos, estadoVazio, type AprovacaoNaTela } from './estado'

/**
 * Onda 3, §9.4: no cartão decidido, cada item diz o que aconteceu: Feita, Não feita (com o motivo) ou Confira no
 * app, no lugar de "Aprovada". A lista inteira abre em "Ver os N"; o lote de 50 mostra os 50.
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))

const decidida = (resultado: AprovacaoNaTela['resultado'], extra: Partial<AprovacaoNaTela> = {}): AprovacaoNaTela => ({
  acaoId: 'a1', seq: 2, nome: 'confirmar_acao', entrada: { acao: 'Mudar a etapa de 3 contatos' }, risco: 'medium', classe: 'comum', critica: true, contaminada: false,
  semOrigem: [], estado: 'aprovada', automacoes: null, motivo: null, resultado, ...extra,
})
const cartao = (a: AprovacaoNaTela) => render(<CartaoAprovacao a={a} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)

describe('o resultado por item', () => {
  it('o evento resultado_da_acao chega ao cartão certo, mesmo de um turno anterior, e o que vier torto sai', () => {
    const e = aplicarEventos(estadoVazio(), [
      { seq: 1, tipo: 'turno', em: '', pedido: 'x' },
      { seq: 2, tipo: 'aprovacao', em: '', acaoId: 'a1', nome: 'confirmar_acao' },
      { seq: 3, tipo: 'decidido', em: '', acaoId: 'a1', aprovada: true },
      { seq: 4, tipo: 'turno', em: '', pedido: 'y' },
      { seq: 5, tipo: 'resultado_da_acao', em: '', acaoId: 'a1', itens: [
        { acao: '2 itens', desfecho: 'feita', motivo: null },
        { acao: 'Ana F.', desfecho: 'nao_feita', motivo: 'O contato não foi encontrado.' },
        { acao: 'torto', desfecho: 'talvez', motivo: null },
      ] },
    ])
    expect(e.turnos[0].aprovacoes[0].resultado).toEqual([
      { acao: '2 itens', desfecho: 'feita', motivo: null },
      { acao: 'Ana F.', desfecho: 'nao_feita', motivo: 'O contato não foi encontrado.' },
    ])
  })

  it('um item: "Feita" no lugar de "Aprovada"', () => {
    cartao(decidida([{ acao: 'Mudar a etapa de 3 contatos', desfecho: 'feita', motivo: null }]))
    const secao = screen.getByRole('region')
    expect(secao.textContent).toContain('Feita')
    expect(secao.textContent).not.toContain('Aprovada')
  })

  it('um item não feito: "Não feita" com o motivo; sem saber, "Confira no app"', () => {
    const { unmount } = cartao(decidida([{ acao: 'x', desfecho: 'nao_feita', motivo: 'Regra da empresa: sem disparo às sextas.' }]))
    expect(screen.getByRole('region').textContent).toContain('Não feita: Regra da empresa: sem disparo às sextas.')
    unmount()
    cartao(decidida([{ acao: 'x', desfecho: 'confira', motivo: null }]))
    expect(screen.getByRole('region').textContent).toContain('Confira no app')
  })

  it('vários: o resumo e cada item com o desfecho', () => {
    cartao(decidida([
      { acao: '2 itens', desfecho: 'feita', motivo: null },
      { acao: 'Ana F.', desfecho: 'nao_feita', motivo: 'O contato não foi encontrado.' },
    ]))
    expect(screen.getByRole('region').textContent).toContain('1 feita, 1 não feita')
    const itens = within(screen.getByRole('list', { name: 'Resultado de cada item' })).getAllByRole('listitem')
    expect(itens.map((li) => li.textContent)).toEqual(['Feita · 2 itens', 'Não feita: O contato não foi encontrado. · Ana F.'])
  })

  it('lote de 50: mostra os primeiros e "Ver os 50" abre os 50', () => {
    cartao(decidida(Array.from({ length: 50 }, (_, i) => ({ acao: `Pessoa ${i + 1}`, desfecho: i === 49 ? 'confira' as const : 'feita' as const, motivo: null }))))
    expect(screen.getByRole('region').textContent).toContain('49 feitas, 1 para conferir')
    expect(within(screen.getByRole('list', { name: 'Resultado de cada item' })).getAllByRole('listitem')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Ver os 50' }))
    const itens = within(screen.getByRole('list', { name: 'Resultado de cada item' })).getAllByRole('listitem')
    expect(itens).toHaveLength(50)
    expect(itens[49].textContent).toBe('Confira no app · Pessoa 50')
  })
})

describe('a aprovação que não saiu por causa do arquivo', () => {
  const eventos = [
    { seq: 1, tipo: 'turno', em: '', pedido: 'x' },
    { seq: 2, tipo: 'aprovacao', em: '', acaoId: 'a1', nome: 'confirmar_acao' },
    { seq: 3, tipo: 'decidido', em: '', acaoId: 'a1', aprovada: false, naoFeita: true, motivo: 'O arquivo não subiu para a Oryon agora.' },
    { seq: 4, tipo: 'resultado_da_acao', em: '', acaoId: 'a1', itens: [{ acao: 'Enviar o arquivo', desfecho: 'nao_feita', motivo: 'O arquivo não subiu para a Oryon agora. Nada foi enviado; peça de novo em instantes.' }] },
  ]

  it('o cartão mostra "Não feita" com o motivo, não "Recusada"', () => {
    const e = aplicarEventos(estadoVazio(), eventos)
    cartao(e.turnos[0].aprovacoes[0])
    const texto = screen.getByRole('region').textContent
    expect(texto).toContain('Não feita: O arquivo não subiu para a Oryon agora. Nada foi enviado; peça de novo em instantes.')
    expect(texto).not.toContain('Recusada')
  })

  it('a Atividade não diz "recusado por você" nem "você recusou"', () => {
    const e = aplicarEventos(estadoVazio(), [
      eventos[0], eventos[1],
      { seq: 5, tipo: 'ferramenta', em: '', id: 'u1', nome: 'confirmar_acao', rotulo: 'Enviar o arquivo' },
      { seq: 6, tipo: 'resultado', em: '', usoId: 'u1', erro: true },
      eventos[2], eventos[3],
      { seq: 7, tipo: 'fim_turno', em: '', motivo: 'completed' },
    ])
    const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }
    const { container } = render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    expect(container.textContent).not.toMatch(/recusou|recusado por você/)
  })

  it('recusa de verdade continua recusa', () => {
    const e = aplicarEventos(estadoVazio(), [eventos[0], eventos[1], { seq: 3, tipo: 'decidido', em: '', acaoId: 'a1', aprovada: false }])
    expect(e.turnos[0].aprovacoes[0]).toMatchObject({ estado: 'recusada' })
    expect(e.turnos[0].aprovacoes[0].naoFeita).toBeFalsy()
  })
})
