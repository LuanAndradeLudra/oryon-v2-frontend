import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ItemDeMemoria, MemoriaDoCopiloto } from './api'
import { ConfiguracoesDoCopiloto } from './ConfiguracoesDoCopiloto'
import { gatewayFalso } from './gatewayFalso'
import { AutomacoesDaAcao } from './Previa'

/**
 * Tela, onda 2, M5: um caractere de direção (ou um nome em hebraico) inverte a linha inteira quando o texto que vem
 * de fora não fica isolado. Os efeitos das automações e o título do histórico vão num `<bdi>`; o conteúdo do item da
 * memória e das versões, num parágrafo com `dir="auto"`.
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
// As travas da empresa saem por axios, não pelo `fetch` do gateway: sem este mock a leitura iria à rede de verdade.
const backend = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), default: backend }))
beforeEach(() => backend.get.mockResolvedValue({ data: { semDisparo: [], descontoMaximoPct: null } }))
afterEach(() => vi.unstubAllGlobals())

const INVERTE = '‮olá'

describe('a direção do texto que vem de fora', () => {
  it('cada efeito da automação fica isolado num <bdi>', () => {
    render(<AutomacoesDaAcao automacoes={{ conferidas: true, disparadas: [{ id: 'a1', nome: 'Boas-vindas', fala: false, emCascata: false, efeitos: [`Manda o modelo ${INVERTE}`, 'Muda a etapa'] }] }} />)
    const lista = screen.getByRole('list', { name: 'Automações que isto dispara' })
    const isolados = [...lista.querySelectorAll('bdi')].map((b) => b.textContent)
    expect(isolados).toContain(`Manda o modelo ${INVERTE}`)
    expect(isolados).toContain('Muda a etapa')
  })

  it('na memória, o conteúdo tem dir="auto" e o histórico isola o título e o conteúdo', async () => {
    const item: ItemDeMemoria = {
      id: 'r1', escopo: 'empresa', tipo: 'regra', titulo: 'Retorno', conteudo: `Retorno ${INVERTE}`, estado: 'ativa', versao: 2, origem: 'conversa',
      conversaId: null, leuDeFora: false, autor: { id: 'u1', voce: true }, validaAte: null, atualizadaEm: '2026-12-10T12:00:00.000Z',
    }
    const memoria: MemoriaDoCopiloto = { empresa: [item], pessoa: [], podeEditarEmpresa: true, uso: { tokens: 1, teto: 10 }, foraDoBloco: [], instrucoesCortadas: false, instrucoesLidas: true }
    gatewayFalso((c) => {
      if (c.caminho === '/memoria') return { corpo: memoria }
      if (c.caminho === '/memoria/r1/versoes') return { corpo: { versoes: [{ versao: 1, titulo: `Antigo ${INVERTE}`, conteudo: `Antes ${INVERTE}`, estado: 'substituida', por: { id: 'u1', voce: true }, em: '2026-12-09T12:00:00.000Z' }] } }
      return { corpo: {} }
    })
    render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="memoria" /></MemoryRouter>)
    const artigo = await screen.findByRole('article', { name: 'Retorno' })
    expect(within(artigo).getByText(`Retorno ${INVERTE}`).getAttribute('dir')).toBe('auto')
    fireEvent.click(within(artigo).getByRole('button', { name: 'Histórico' }))
    const historico = await screen.findByRole('list', { name: 'Histórico' })
    expect(within(historico).getByText(`Antigo ${INVERTE}`).tagName).toBe('BDI')
    expect(within(historico).getByText(`Antes ${INVERTE}`).getAttribute('dir')).toBe('auto')
  })
})
