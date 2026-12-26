import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ItemDeMemoria, MemoriaDoCopiloto } from './api'
import { ConfiguracoesDoCopiloto } from './ConfiguracoesDoCopiloto'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/**
 * Contrato da onda 2, §4.2: a memória em itens. A pessoa vê o que entra no começo de cada conversa nova, o que não
 * coube, e corrige, arquiva ou apaga cada item (os da empresa, só a gestão).
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
// As travas da empresa saem por axios, não pelo `fetch` do gateway: sem este mock a leitura iria à rede de verdade.
const backend = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), default: backend }))
beforeEach(() => backend.get.mockResolvedValue({ data: { semDisparo: [], descontoMaximoPct: null } }))

afterEach(() => vi.unstubAllGlobals())

const item = (id: string, extra: Partial<ItemDeMemoria> = {}): ItemDeMemoria => ({
  id, escopo: 'empresa', tipo: 'regra', titulo: `Título ${id}`, conteudo: `Conteúdo ${id}`, estado: 'ativa', versao: 1, origem: 'tela',
  conversaId: null, leuDeFora: false, autor: { id: 'u1', voce: true }, validaAte: null, atualizadaEm: '2026-12-10T12:00:00.000Z', ...extra,
})
const memoria = (extra: Partial<MemoriaDoCopiloto> = {}): MemoriaDoCopiloto => ({
  empresa: [item('r1', { titulo: 'Retorno sem custo', conteudo: 'Retorno em até 30 dias não é cobrado.' })],
  pessoa: [item('p1', { escopo: 'pessoa', tipo: 'preferencia', titulo: 'Unidades', conteudo: 'Cuido de Petrópolis.' })],
  podeEditarEmpresa: true, uso: { tokens: 2_790, teto: 4_500 }, foraDoBloco: [], instrucoesCortadas: false, instrucoesLidas: true, ...extra,
})

/** O gateway guarda a memória: a tela relê depois de cada mudança, e o teste muda o que ela vai ler. */
function gateway(inicial: MemoriaDoCopiloto, outras?: (c: Chamada, e: { m: MemoriaDoCopiloto }) => Resposta) {
  const e = { m: inicial }
  return gatewayFalso((c) => (c.metodo === 'GET' && c.caminho === '/memoria' ? { corpo: e.m } : outras?.(c, e) ?? { corpo: {} }))
}
const abrir = () => render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="memoria" /></MemoryRouter>)
const doItem = (titulo: string) => within(screen.getByRole('article', { name: titulo }))

describe('Memória nas Configurações', () => {
  it('mostra os itens da empresa e os seus, com o tipo, e quanto do espaço o começo da conversa usa', async () => {
    gateway(memoria())
    abrir()
    expect(await screen.findByRole('article', { name: 'Retorno sem custo' })).toBeTruthy()
    expect(doItem('Retorno sem custo').getByText('Retorno em até 30 dias não é cobrado.')).toBeTruthy()
    expect(doItem('Retorno sem custo').getByText('Regra')).toBeTruthy()
    expect(doItem('Unidades').getByText('Preferência')).toBeTruthy()
    expect(screen.getByText('62%')).toBeTruthy()
    // Não promete gravar o que a pessoa diz numa conversa; o jeito de responder fica em Personalização.
    const apoio = screen.getByText(/O que eu leio no começo de cada conversa nova/)
    expect(apoio.textContent).toContain('Personalização')
    // As travas da empresa foram lidas pelo mock, não pela rede.
    await waitFor(() => expect(backend.get).toHaveBeenCalledWith('/regras-da-empresa'))
  })

  it('o que não coube, as instruções cortadas ou não lidas aparecem, nada some calado', async () => {
    gateway(memoria({ foraDoBloco: ['r1'], instrucoesCortadas: true, instrucoesLidas: true }))
    abrir()
    expect(await screen.findByText('1 item não coube no começo das conversas. Encurte ou arquive o que não vale mais.')).toBeTruthy()
    expect(doItem('Retorno sem custo').getByText('Não coube')).toBeTruthy()
    expect(screen.getByText(/As instruções da Base de conhecimento passam do limite/)).toBeTruthy()
  })

  it('instruções que não deu para ler: avisa', async () => {
    gateway(memoria({ instrucoesLidas: false }))
    abrir()
    expect(await screen.findByText(/Não deu para ler as instruções da Base de conhecimento agora/)).toBeTruthy()
  })

  it('a proposta espera a decisão; a que veio de conversa com mensagens de clientes avisa; a vencida diz até quando', async () => {
    gateway(memoria({ empresa: [item('r2', { titulo: 'Desconto', estado: 'proposta', origem: 'conversa', leuDeFora: true }), item('r3', { titulo: 'Plantão', validaAte: '2026-12-31' })] }))
    abrir()
    await screen.findByRole('article', { name: 'Desconto' })
    expect(doItem('Desconto').getByText('Esperando a sua decisão em Esperando você')).toBeTruthy()
    expect(doItem('Desconto').getByText(/em que li texto de fora da sua equipe/)).toBeTruthy()
    expect(doItem('Desconto').queryByRole('button', { name: 'Corrigir' })).toBeNull()
    expect(doItem('Plantão').getByText('Vale até 31/12/2026')).toBeTruthy()
  })

  it('sem a gestão, os da empresa são só leitura; os seus, não', async () => {
    gateway(memoria({ podeEditarEmpresa: false }))
    abrir()
    await screen.findByRole('article', { name: 'Retorno sem custo' })
    expect(doItem('Retorno sem custo').queryByRole('button', { name: 'Corrigir' })).toBeNull()
    expect(doItem('Unidades').getByRole('button', { name: 'Corrigir' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    expect(screen.queryByRole('radio', { name: 'Da empresa' })).toBeNull()
  })

  it('adicionar: o assunto que já existe oferece substituir, e manda `substitui`', async () => {
    const g = gateway(memoria(), (c, e) => {
      if (c.metodo !== 'POST' || c.caminho !== '/memoria') return undefined
      if (!c.corpo.substitui) return { status: 409, corpo: { error: 'Já há um item ativo com este assunto.', codigo: 'ja_existe', id: 'r1' } }
      const novo = item('r9', { titulo: 'Retorno sem custo', conteudo: 'Até 45 dias.', versao: 2 })
      e.m = { ...e.m, empresa: [novo] }
      return { status: 201, corpo: novo }
    })
    abrir()
    await screen.findByRole('article', { name: 'Retorno sem custo' })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Da empresa' }))
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'regra' } })
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Retorno sem custo' } })
    fireEvent.change(screen.getByLabelText('O que vale'), { target: { value: 'Até 45 dias.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Substituir o que existe' }))
    await waitFor(() => expect(doItem('Retorno sem custo').getByText('Até 45 dias.')).toBeTruthy())
    expect(g.de('POST', '/memoria').map((c) => c.corpo)).toEqual([
      { escopo: 'empresa', tipo: 'regra', titulo: 'Retorno sem custo', conteudo: 'Até 45 dias.' },
      { escopo: 'empresa', tipo: 'regra', titulo: 'Retorno sem custo', conteudo: 'Até 45 dias.', substitui: 'r1' },
    ])
    expect(screen.getAllByRole('article', { name: 'Retorno sem custo' })).toHaveLength(1)
  })

  it('corrigir manda a versão vista; se o item mudou, avisa e relê', async () => {
    const g = gateway(memoria(), (c) => (c.metodo === 'PATCH' ? { status: 409, corpo: { error: 'Este item mudou desde que você abriu.', codigo: 'mudou' } } : undefined))
    abrir()
    await screen.findByRole('article', { name: 'Unidades' })
    fireEvent.click(doItem('Unidades').getByRole('button', { name: 'Corrigir' }))
    fireEvent.change(screen.getByLabelText('O que vale'), { target: { value: 'Cuido de Petrópolis e Itaipava.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText(/Este item mudou desde que você abriu/)).toBeTruthy()
    expect(g.de('PATCH', '/memoria/p1')[0].corpo).toEqual({ titulo: 'Unidades', conteudo: 'Cuido de Petrópolis e Itaipava.', validaAte: null, versao: 1 })
    await waitFor(() => expect(g.de('GET', '/memoria')).toHaveLength(2))
  })

  it('corrigir com `mudou` não perde o que a pessoa escreveu: o formulário fica, mostra o que está salvo e a próxima tentativa leva a versão nova', async () => {
    let tentativas = 0
    const g = gateway(memoria(), (c, e) => {
      if (c.metodo !== 'PATCH') return undefined
      if (++tentativas > 1) return { corpo: item('p1', { escopo: 'pessoa', tipo: 'preferencia', titulo: 'Unidades', versao: 3 }) }
      e.m = { ...e.m, pessoa: [item('p1', { escopo: 'pessoa', tipo: 'preferencia', titulo: 'Unidades', conteudo: 'Só Itaipava.', versao: 2 })] }
      return { status: 409, corpo: { error: 'Este item mudou desde que você abriu.', codigo: 'mudou' } }
    })
    abrir()
    await screen.findByRole('article', { name: 'Unidades' })
    fireEvent.click(doItem('Unidades').getByRole('button', { name: 'Corrigir' }))
    fireEvent.change(screen.getByLabelText('O que vale'), { target: { value: 'Cuido de Petrópolis e Itaipava.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText(/Mudou enquanto você editava/)).toBeTruthy()
    expect(await screen.findByText('Só Itaipava.')).toBeTruthy()
    expect((screen.getByLabelText('O que vale') as HTMLTextAreaElement).value).toBe('Cuido de Petrópolis e Itaipava.')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(g.de('PATCH', '/memoria/p1')).toHaveLength(2))
    expect(g.de('PATCH', '/memoria/p1')[1].corpo).toMatchObject({ conteudo: 'Cuido de Petrópolis e Itaipava.', versao: 2 })
  })

  it('arquivar tira do começo das conversas e marca o item', async () => {
    const g = gateway(memoria(), (c, e) => {
      if (c.caminho !== '/memoria/p1/arquivar') return undefined
      const arquivado = item('p1', { escopo: 'pessoa', tipo: 'preferencia', titulo: 'Unidades', estado: 'arquivada', versao: 2 })
      e.m = { ...e.m, pessoa: [arquivado] }
      return { corpo: arquivado }
    })
    abrir()
    await screen.findByRole('article', { name: 'Unidades' })
    fireEvent.click(doItem('Unidades').getByRole('button', { name: 'Arquivar' }))
    await waitFor(() => expect(doItem('Unidades').getByText('Arquivado')).toBeTruthy())
    expect(g.de('POST', '/memoria/p1/arquivar')).toHaveLength(1)
  })

  it('apagar pede confirmação com o que acontece e tira o item da lista', async () => {
    const g = gateway(memoria(), (c, e) => {
      if (c.metodo !== 'DELETE') return undefined
      e.m = { ...e.m, pessoa: [] }
      return { status: 204 }
    })
    abrir()
    await screen.findByRole('article', { name: 'Unidades' })
    fireEvent.click(doItem('Unidades').getByRole('button', { name: 'Apagar' }))
    expect(await screen.findByText('Sai na hora daqui. Conversas abertas que já leram o item deixam de vê-lo quando abrirem sessão nova.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Apagar de vez' }))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Unidades' })).toBeNull())
    expect(g.de('DELETE', '/memoria/p1')).toHaveLength(1)
  })

  it('o histórico mostra as versões, de quem e quando', async () => {
    gateway(memoria(), (c) => (c.caminho === '/memoria/r1/versoes'
      ? { corpo: { versoes: [{ versao: 2, titulo: 'Retorno sem custo', conteudo: 'Até 30 dias.', estado: 'ativa', por: { id: 'u1', voce: true }, em: '2026-12-10T12:00:00.000Z' }, { versao: 1, titulo: 'Retorno', conteudo: 'Até 15 dias.', estado: 'substituida', por: { id: 'u2', voce: false }, em: '2026-12-01T12:00:00.000Z' }] } }
      : undefined))
    abrir()
    await screen.findByRole('article', { name: 'Retorno sem custo' })
    fireEvent.click(doItem('Retorno sem custo').getByRole('button', { name: 'Histórico' }))
    expect(await doItem('Retorno sem custo').findByText('Até 15 dias.')).toBeTruthy()
    expect(doItem('Retorno sem custo').getByText(/Versão 1 · outra pessoa da equipe · 01\/12/)).toBeTruthy()
    expect(doItem('Retorno sem custo').getByText(/Versão 2 · você · 10\/12/)).toBeTruthy()
  })
})

describe('Dados e privacidade', () => {
  it('diz o prazo do fim de vida: quem sai da empresa, ou a empresa que encerra, tem os dados do Copiloto apagados em 30 dias', () => {
    render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="dados" /></MemoryRouter>)
    expect(screen.getByText(/apagamos 30 dias depois da saída/).textContent).toMatch(/memória pessoal e as conversas/)
  })
})
