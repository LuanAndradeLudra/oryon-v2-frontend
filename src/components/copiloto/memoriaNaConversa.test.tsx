import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { lerBlocoSse, type ItemDeMemoria, type MemoriaDoCopiloto } from './api'
import { ConfiguracoesDoCopiloto } from './ConfiguracoesDoCopiloto'
import { Conversa } from './Conversa'
import { aplicarEventos, estadoVazio } from './estado'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/**
 * Onda 3, §3.3 e §3.4: lembrar e esquecer na conversa. O que grava sozinho oferece Desfazer; o que pede a pessoa vira
 * cartão (Para a equipe, Só para mim, Agora não, com edição antes); item vencido oferece renovar.
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
// As travas da empresa saem por axios, não pelo `fetch` do gateway: sem este mock a leitura iria à rede de verdade.
const backend = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), default: backend }))
beforeEach(() => backend.get.mockResolvedValue({ data: { semDisparo: [], descontoMaximoPct: null } }))
const quem = vi.hoisted(() => ({ papel: 'admin' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João', role: quem.papel } }) }))

afterEach(() => { vi.unstubAllGlobals(); quem.papel = 'admin' })

const memoria = (extra: Record<string, unknown> = {}) => ['memoria', {
  id: 'm1', acao: 'gravada', escopo: 'pessoa', tipoDoItem: 'preferencia', titulo: 'Unidades', conteudo: 'Cuido de Petrópolis.', validaAte: null, parecidos: [], podeParaEquipe: false, ...extra,
}] as [string, Record<string, unknown>]

const abrir = (outras?: (c: Chamada) => Resposta) => {
  const g = gatewayFalso((c) => outras?.(c) ?? (c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
  render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
  return g
}
const turno = ['turno', { pedido: 'Lembre que cuido de Petrópolis' }] as [string, Record<string, unknown>]

describe('a memória na conversa', () => {
  it('o evento memoria chega ao turno, com o que a tela precisa', () => {
    // O SSE leva o tipo do item em `tipoDoItem`: não bate mais com o `tipo` do evento.
    const ev = lerBlocoSse(`id: 2
event: memoria
data: ${JSON.stringify({ seq: 2, em: '', ...memoria({ acao: 'proposta', parecidos: [{ id: 'm0', titulo: 'Unidade' }], versao: 3 })[1] })}`)!
    expect(ev).toMatchObject({ tipo: 'memoria', tipoDoItem: 'preferencia' })
    const e = aplicarEventos(estadoVazio(), [{ seq: 1, tipo: 'turno', em: '', pedido: 'x' }, ev])
    expect(e.turnos[0].memorias).toEqual([{
      seq: 2, id: 'm1', acao: 'proposta', escopo: 'pessoa', tipo: 'preferencia', titulo: 'Unidades', conteudo: 'Cuido de Petrópolis.', validaAte: null,
      parecidos: [{ id: 'm0', titulo: 'Unidade' }], podeParaEquipe: false, versao: 3,
    }])
  })

  it('o evento memoria_decidida fecha o cartão da proposta com o resultado, e reabrir a conversa não o reabre', () => {
    const proposta = { seq: 2, tipo: 'memoria', em: '', id: 'm1', acao: 'proposta', escopo: 'empresa', tipoDoItem: 'regra', titulo: 'Retorno', conteudo: 'x', podeParaEquipe: true, versao: 2 }
    const decidida = (resultado: string) => ({ seq: 5, tipo: 'memoria_decidida', em: '', id: 'm1', decisao: 'equipe', resultado })
    const turnoNovo = { seq: 1, tipo: 'turno', em: '', pedido: 'x' }
    // O evento pode chegar num turno depois: acha a proposta onde ela estiver.
    const e = aplicarEventos(estadoVazio(), [turnoNovo, proposta, { seq: 4, tipo: 'turno', em: '', pedido: 'y' }, decidida('com_a_gestao')])
    expect(e.turnos[0].memorias?.[0].decidida).toEqual({ decisao: 'equipe', resultado: 'com_a_gestao' })
    // Resultado de fora da lista não vale.
    expect(aplicarEventos(estadoVazio(), [turnoNovo, proposta, decidida('talvez')]).turnos[0].memorias?.[0].decidida).toBeUndefined()
  })

  it.each([
    ['valendo', /Guardado para a equipe/],
    ['recusada', /Ficou de fora da memória/],
    ['com_a_gestao', /Pedido enviado à gestão/],
  ])('proposta já decidida (%s): o cartão abre fechado, sem botões', async (resultado, texto) => {
    const g = abrir()
    await g.emitir(turno, memoria({ acao: 'proposta', escopo: 'empresa', tipoDoItem: 'regra', titulo: 'Retorno', podeParaEquipe: true }), ['memoria_decidida', { id: 'm1', decisao: 'equipe', resultado }])
    const cartao = await screen.findByRole('region', { name: 'Para a memória: Retorno' })
    expect(cartao.textContent).toMatch(texto)
    expect(within(cartao).queryByRole('button')).toBeNull()
  })

  it('gravada: diz o que guardou e Desfazer apaga', async () => {
    const g = abrir((c) => (c.caminho === '/memoria/m1/desfazer' ? { status: 204 } : undefined))
    await g.emitir(turno, memoria())
    expect(await screen.findByText(/Guardei na sua memória/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(g.de('POST', '/memoria/m1/desfazer')).toHaveLength(1))
    expect(await screen.findByText(/Desfeito/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })

  it('Desfazer depois do prazo: o gateway diz que não dá mais, e a tela mostra', async () => {
    const g = abrir((c) => (c.caminho === '/memoria/m1/desfazer' ? { status: 409, corpo: { error: 'Não dá mais para desfazer.', codigo: 'nao_da_mais' } } : undefined))
    await g.emitir(turno, memoria({ acao: 'esquecida' }))
    expect(await screen.findByText(/Tirei da memória/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(await screen.findByText('Não dá mais para desfazer.')).toBeTruthy()
  })

  it('proposta de regra: edita antes e manda "Para a equipe" com o texto novo e a versão', async () => {
    const g = abrir((c) => (c.caminho === '/memoria/m1/decidir' ? { corpo: {} } : undefined))
    await g.emitir(turno, memoria({ acao: 'proposta', escopo: 'empresa', tipoDoItem: 'regra', titulo: 'Retorno', conteudo: 'Retorno grátis.', parecidos: [{ id: 'm0', titulo: 'Retorno sem custo' }], podeParaEquipe: true, versao: 2 }))
    const cartao = await screen.findByRole('region', { name: 'Para a memória: Retorno' })
    expect(cartao.textContent).toContain('Parecido com o que já existe: Retorno sem custo')
    fireEvent.click(within(cartao).getByRole('button', { name: 'Editar' }))
    fireEvent.change(within(cartao).getByLabelText('O que vale'), { target: { value: 'Retorno em 30 dias é grátis.' } })
    fireEvent.click(within(cartao).getByRole('button', { name: 'Para a equipe' }))
    await waitFor(() => expect(g.de('POST', '/memoria/m1/decidir')).toHaveLength(1))
    expect(g.de('POST', '/memoria/m1/decidir')[0].corpo).toEqual({ decisao: 'equipe', titulo: 'Retorno', conteudo: 'Retorno em 30 dias é grátis.', versao: 2 })
    expect(await screen.findByText(/Guardado para a equipe/)).toBeTruthy()
  })

  it('fora da gestão, o primeiro botão é "Pedir à gestão"; "Só para mim" e "Agora não" seguem', async () => {
    quem.papel = 'agent'
    const g = abrir((c) => (c.caminho === '/memoria/m1/decidir' ? { status: 204 } : undefined))
    await g.emitir(turno, memoria({ acao: 'proposta', escopo: 'empresa', tipoDoItem: 'decisao', titulo: 'Pacote', podeParaEquipe: true }))
    const cartao = await screen.findByRole('region', { name: 'Para a memória: Pacote' })
    expect(within(cartao).queryByRole('button', { name: 'Para a equipe' })).toBeNull()
    expect(within(cartao).getByRole('button', { name: 'Só para mim' })).toBeTruthy()
    fireEvent.click(within(cartao).getByRole('button', { name: 'Pedir à gestão' }))
    await waitFor(() => expect(g.de('POST', '/memoria/m1/decidir')[0]?.corpo).toEqual({ decisao: 'equipe', versao: 1 }))
    expect(await screen.findByText(/Pedido enviado à gestão/)).toBeTruthy()
  })

  it('pedido de esquecer: "Tirar" arquiva o item; "Agora não" deixa como está, sem chamar nada', async () => {
    const g = abrir((c) => (c.caminho === '/memoria/m1/arquivar' ? { corpo: {} } : undefined))
    await g.emitir(turno, memoria({ acao: 'pedido_de_esquecer', escopo: 'empresa', tipoDoItem: 'regra', titulo: 'Retorno', podeParaEquipe: true }), memoria({ id: 'm2', acao: 'pedido_de_esquecer', titulo: 'Outro' }))
    fireEvent.click(within(await screen.findByRole('region', { name: 'Tirar da memória: Retorno' })).getByRole('button', { name: 'Tirar' }))
    await waitFor(() => expect(g.de('POST', '/memoria/m1/arquivar')).toHaveLength(1))
    expect(await screen.findByText(/Tirei da memória/)).toBeTruthy()
    fireEvent.click(within(screen.getByRole('region', { name: 'Tirar da memória: Outro' })).getByRole('button', { name: 'Agora não' }))
    expect(await screen.findByText(/Ficou como estava/)).toBeTruthy()
    expect(g.de('POST', '/memoria/m2/arquivar')).toHaveLength(0)
  })

  it('pedido de esquecer item da empresa, fora da gestão: sem "Tirar", explica que só a gestão tira', async () => {
    quem.papel = 'agent'
    const g = abrir()
    await g.emitir(turno, memoria({ acao: 'pedido_de_esquecer', escopo: 'empresa', tipoDoItem: 'regra', titulo: 'Retorno', podeParaEquipe: true }))
    const cartao = await screen.findByRole('region', { name: 'Tirar da memória: Retorno' })
    expect(within(cartao).queryByRole('button', { name: 'Tirar' })).toBeNull()
    expect(cartao.textContent).toContain('Só a gestão tira um item da memória da empresa. Peça a quem cuida da conta.')
    expect(within(cartao).getByRole('button', { name: 'Agora não' })).toBeTruthy()
    expect(g.de('POST', '/memoria/m1/arquivar')).toHaveLength(0)
  })

  it('proposta já decidida (409 mudou): diz "Isto já foi decidido" e fecha o cartão, sem convidar a tentar de novo', async () => {
    const g = abrir((c) => (c.caminho === '/memoria/m1/decidir' ? { status: 409, corpo: { error: 'Este item mudou desde que você abriu. Confira a versão atual e tente de novo.', codigo: 'mudou' } } : undefined))
    await g.emitir(turno, memoria({ acao: 'proposta', tipoDoItem: 'decisao', titulo: 'Pacote' }))
    fireEvent.click(within(await screen.findByRole('region', { name: 'Para a memória: Pacote' })).getByRole('button', { name: 'Guardar para mim' }))
    const feita = await screen.findByText(/Isto já foi decidido/)
    expect(feita.textContent).not.toMatch(/tente de novo/i)
    expect(screen.queryByRole('button', { name: 'Guardar para mim' })).toBeNull()
  })

  it('conversas antigas encontradas: só os títulos, e cada um abre a conversa', async () => {
    const aoMudarConversa = vi.fn()
    const g = gatewayFalso((c) => (c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={aoMudarConversa} /></MemoryRouter>)
    await g.emitir(['turno', { pedido: 'O que decidimos sobre o pacote?' }], ['conversas_encontradas', { busca: 'pacote', itens: [{ conversaId: 'c7', titulo: 'Pacote de verão', em: '2026-11-02T12:00:00.000Z' }, { conversaId: 'c8', titulo: null, em: '2026-11-01T12:00:00.000Z' }] }])
    const lista = await screen.findByRole('list', { name: 'Conversas antigas que li' })
    expect(within(lista).getAllByRole('button').map((b) => b.textContent)).toEqual(['Pacote de verão', 'Conversa sem título'])
    fireEvent.click(within(lista).getByRole('button', { name: 'Pacote de verão' }))
    expect(aoMudarConversa).toHaveBeenCalledWith('c7')
  })
})

describe('item vencido na Memória', () => {
  it('mostra que venceu e Renovar abre a correção com a validade em branco', async () => {
    const item: ItemDeMemoria = {
      id: 'r1', escopo: 'empresa', tipo: 'decisao', titulo: 'Pacote de verão', conteudo: 'Desconto no verão.', estado: 'ativa', versao: 1, origem: 'tela',
      conversaId: null, leuDeFora: false, autor: { id: 'u1', voce: true }, validaAte: '2026-12-01', atualizadaEm: '2026-12-10T12:00:00.000Z', vencido: true,
    }
    const m: MemoriaDoCopiloto = { empresa: [item], pessoa: [], podeEditarEmpresa: true, uso: { tokens: 1, teto: 10 }, foraDoBloco: [], instrucoesCortadas: false, instrucoesLidas: true }
    gatewayFalso((c) => (c.caminho === '/memoria' ? { corpo: m } : { corpo: {} }))
    render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="memoria" /></MemoryRouter>)
    const artigo = await screen.findByRole('article', { name: 'Pacote de verão' })
    expect(within(artigo).getByText('Venceu: não entra nas conversas')).toBeTruthy()
    fireEvent.click(within(artigo).getByRole('button', { name: 'Renovar' }))
    const form = await screen.findByRole('form', { name: 'Corrigir Pacote de verão' })
    expect((within(form).getByLabelText('Vale até (opcional)') as HTMLInputElement).value).toBe('')
  })

  it('a proposta pessoal aparece à dona, esperando o clique na conversa de onde veio', async () => {
    const item: ItemDeMemoria = {
      id: 'p1', escopo: 'pessoa', tipo: 'preferencia', titulo: 'Unidades', conteudo: 'Cuido de Petrópolis.', estado: 'proposta', versao: 1, origem: 'conversa',
      conversaId: 'c1', leuDeFora: true, autor: { id: 'u1', voce: true }, validaAte: null, atualizadaEm: '2026-12-10T12:00:00.000Z',
    }
    const m: MemoriaDoCopiloto = { empresa: [], pessoa: [item], podeEditarEmpresa: true, uso: { tokens: 1, teto: 10 }, foraDoBloco: [], instrucoesCortadas: false, instrucoesLidas: true }
    gatewayFalso((c) => (c.caminho === '/memoria' ? { corpo: m } : { corpo: {} }))
    render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="memoria" /></MemoryRouter>)
    const artigo = await screen.findByRole('article', { name: 'Unidades' })
    expect(within(artigo).getByText('Esperando o seu clique na conversa de onde veio')).toBeTruthy()
  })
})
