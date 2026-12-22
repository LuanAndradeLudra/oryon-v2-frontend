// A lista do que o Copiloto está fazendo (21/12): cada passo dentro da etapa do plano, sem repetir, e a resposta sem piscar.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { EventoDaTrilha } from './api'
import { emCurso } from './emCurso'
import { aplicarEventos, estadoVazio, separarResposta, type EstadoDaConversa } from './estado'
import { Turno } from './Turno'

const abrirAtividade = vi.fn()
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, abrirAtividade }
const montar = (...evs: Array<[string, Record<string, unknown>]>): EstadoDaConversa =>
  aplicarEventos(estadoVazio(), evs.map(([tipo, d], i) => ({ seq: i + 1, tipo, em: '2026-12-21T12:00:00Z', ...d }) as EventoDaTrilha))
const tela = (e: EstadoDaConversa) => <MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes} /></MemoryRouter>
const plano = (...estados: string[]): [string, Record<string, unknown>] => ['plano', { etapas: estados.map((estado, i) => ({ texto: `Etapa ${'ABCD'[i]}`, estado })) }]
const usou = (id: string, rotulo: string): [string, Record<string, unknown>] => ['ferramenta', { id, nome: 'x', rotulo }]
const etapa = (nome: string) => screen.getByRole('button', { name: nome }).closest('li')!

describe('a lista de execuções', () => {
  it('cada consulta fica dentro da etapa em que aconteceu, e a da vez está no gerúndio', () => {
    render(tela(montar(['turno', { pedido: 'x' }], ['mensagem', { texto: 'Vou olhar.' }], plano('fazendo', 'pendente', 'pendente'), usou('a', 'Consultou a equipe'), ['resultado', { usoId: 'a' }], plano('feito', 'fazendo', 'pendente'), usou('b', 'Leu as metas'))))
    // Trabalhando, a lista começa fechada (22/12); a pessoa abre.
    fireEvent.click(screen.getByRole('button', { name: /Etapa 2 de 3/ }))
    expect(within(etapa('Etapa A')).getByText('Consultou a equipe')).toBeTruthy()
    expect(within(etapa('Etapa B')).getByText('Lendo as metas')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Etapa A' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByRole('button', { name: 'Etapa B' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Etapa 2 de 3')).toBeTruthy()
    // A frase de abertura é andamento, e o que está acontecendo não aparece duas vezes.
    expect(screen.getByText('Vou olhar.').closest('.c5-narra')).toBeTruthy()
    expect(screen.getAllByText('Lendo as metas')).toHaveLength(1)
  })
  it('sem plano, a linha de cima diz o que ele faz e a lista guarda o que já fez', () => {
    const { container } = render(tela(montar(['turno', { pedido: 'x' }], usou('a', 'Consultou a equipe'), usou('b', 'Consultou as metas'))))
    expect(container.querySelector('.c5-atividade')!.textContent).toContain('Consultando as metas')
    expect([...container.querySelectorAll('.c5-fez li')].map((l) => l.textContent)).toEqual(['Consultou a equipe'])
  })
  it('da quarta consulta em diante, as antigas viram uma contagem que abre', () => {
    const { container } = render(tela(montar(['turno', { pedido: 'x' }], plano('fazendo', 'pendente'), usou('a', 'Consultou a'), usou('b', 'Consultou b'), usou('c', 'Consultou c'), usou('d', 'Consultou d'), usou('e', 'Pediu para: salvar'))))
    expect(container.querySelectorAll('.c5-saiu')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Mais 1 consulta' }))
    expect(container.querySelectorAll('.c5-saiu')).toHaveLength(0)
  })
  it('o passo na internet mostra os sites na própria linha e abre o painel', () => {
    render(tela(montar(['turno', { pedido: 'x' }], plano('fazendo', 'pendente'), ['ferramenta_propria', { id: 'w', nome: 'pesquisar_na_web', rotulo: 'Pesquisou na internet' }], ['atividade', { usoId: 'w', o: 'lendo', url: 'https://cetic.br/a' }])))
    fireEvent.click(screen.getByRole('button', { name: 'Lendo cetic.br' }))
    expect(abrirAtividade).toHaveBeenCalledWith(1)
    expect(screen.queryByText('Pesquisou na internet')).toBeNull()
  })
  it('trabalhando, fica só a linha de cima; a lista abre quando a pessoa pede (detalhe das etapas, 22/12)', () => {
    const cab = () => screen.getByRole('button', { name: /Etapa 1 de 2/ })
    render(tela(montar(['turno', { pedido: 'x' }], plano('fazendo', 'pendente'), usou('a', 'Consultou a equipe'), ['mensagem', { texto: 'Agora comparo.' }])))
    expect(cab().getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(cab())
    expect(cab().getAttribute('aria-expanded')).toBe('true')
  })
  it('na conversa a etapa é só o nome, sem contagem; o clique abre o painel nela', () => {
    const { container } = render(tela(montar(['turno', { pedido: 'x' }], usou('a', 'Consultou a equipe'), ['resultado', { usoId: 'a' }], usou('b', 'Consultou a equipe'), ['resultado', { usoId: 'b' }], usou('c', 'Leu as metas'), ['resultado', { usoId: 'c' }], ['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])))
    fireEvent.click(screen.getByRole('button', { name: /Concluído/ }))
    expect(container.textContent).not.toContain('×')
    expect(container.querySelectorAll('.c5-fez .c5-p')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Consultou a equipe' }))
    expect(abrirAtividade).toHaveBeenLastCalledWith(1, 'a')
  })
  it('a frase antes de o plano andar é andamento; no fim do pedido, a última mensagem é sempre a resposta', () => {
    const evs: Array<[string, Record<string, unknown>]> = [['turno', { pedido: 'x' }], ['mensagem', { texto: 'Vou ver.' }], plano('fazendo')]
    expect(separarResposta(montar(...evs).turnos[0]).resposta).toEqual([])
    expect(separarResposta(montar(...evs, ['fim_turno', { motivo: 'end_turn' }]).turnos[0]).resposta).toHaveLength(1)
  })
})
it('do que já foi para o que está sendo', () => {
  expect(['Consultou as métricas', 'Viu o agora da fila', 'Leu mensagens', 'Abriu uma página', 'Começou a mapear um site', 'Identificou o item citado', 'Pediu para: salvar etiqueta', 'Tarefa', ''].map(emCurso))
    .toEqual(['Consultando as métricas', 'Vendo o agora da fila', 'Lendo mensagens', 'Abrindo uma página', 'Mapeando um site', 'Identificando o item citado', 'Pedindo para: salvar etiqueta', 'Tarefa', ''])
})
