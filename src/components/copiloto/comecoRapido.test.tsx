import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { aquecerCopiloto, esquecerAquecimentos, INTERVALO_DO_AQUECIMENTO_MS } from './aquecer'
import { aplicarEventos, estadoVazio } from './estado'
import type { EventoDaTrilha } from './api'
import { Conversa } from './Conversa'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/** Onda 4, §4.2 e §10: o pedido que não chegou a começar e o aquecimento ao abrir e ao focar a caixa. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', tenantId: 't1', firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

beforeEach(() => esquecerAquecimentos())
afterEach(() => vi.unstubAllGlobals())

const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement
const gateway = (outras?: (c: Chamada) => Resposta) => gatewayFalso((c) => {
  if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return { status: 202, corpo: { classe: 'simples', agente: 'copiloto' } }
  if (c.metodo === 'POST' && c.caminho === '/aquecer') return { status: 204 }
  if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
  return outras?.(c) ?? { corpo: { modo: 'perguntar', nivel: 'auto' } }
})
const tela = () => render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} /></MemoryRouter>)

describe('o pedido que não chegou a começar', () => {
  const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-15T17:00:00Z', ...dados })

  it('fecha o turno sem recibo de trabalho e guarda o texto do gateway', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'Como foi o mês?' }), ev(2, 'nao_comecou', { motivo: 'sessao', texto: 'Não consegui começar. Tente de novo.' })])
    expect(e.turnos[0].naoComecou).toEqual({ motivo: 'sessao', texto: 'Não consegui começar. Tente de novo.' })
    expect(e.turnos[0].fim).not.toBeNull()
  })

  it('sem texto no evento, a tela usa uma frase própria (nunca o código do motivo)', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), ev(2, 'nao_comecou', { motivo: 'token' })])
    expect(e.turnos[0].naoComecou?.texto).toMatch(/Não consegui começar/)
    expect(e.turnos[0].naoComecou?.texto).not.toContain('token')
  })

  it('mostra o texto e o Tentar de novo manda o MESMO pedido, com os mesmos anexos e chave nova', async () => {
    const g = gateway()
    tela()
    fireEvent.change(caixa(), { target: { value: 'Como foi o mês?' } })
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    await g.emitir(['turno', { pedido: 'Como foi o mês?', anexos: [{ id: 'a1', nome: 'fila.pdf', tamanho: 10 }] }], ['nao_comecou', { motivo: 'prazo', texto: 'Demorei para me preparar e não comecei. Tente de novo.' }])
    expect(await screen.findByText('Demorei para me preparar e não comecei. Tente de novo.')).toBeTruthy()
    expect(screen.queryByText(/Concluído/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    const [primeiro, segundo] = g.de('POST', '/pedidos')
    expect(segundo.corpo.texto).toBe('Como foi o mês?')
    expect(segundo.corpo.chave).toMatch(/^[0-9a-f-]{36}$/)
    expect(segundo.corpo.chave).not.toBe(primeiro.corpo.chave)
    expect(segundo.corpo.anexos).toEqual(['a1'])
  })

  it('dois cliques seguidos em Tentar de novo mandam um pedido só', async () => {
    const g = gateway()
    tela()
    await g.emitir(['turno', { pedido: 'Como foi o mês?' }], ['nao_comecou', { motivo: 'sessao', texto: 'Não comecei.' }])
    const botao = await screen.findByRole('button', { name: 'Tentar de novo' })
    fireEvent.click(botao)
    fireEvent.click(botao)
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 50))
    expect(g.de('POST', '/pedidos')).toHaveLength(1)
  })

  it('depois que o pedido seguinte começa, o aviso antigo fica sem botão', async () => {
    const g = gateway()
    tela()
    await g.emitir(['turno', { pedido: 'Primeiro' }], ['nao_comecou', { motivo: 'sessao', texto: 'Não comecei.' }], ['turno', { pedido: 'Primeiro' }])
    await screen.findByText('Não comecei.')
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
  })
})

describe('aquecer', () => {
  it('uma vez a cada 5 minutos por pessoa, e a falha libera a próxima tentativa', async () => {
    const g = gatewayFalso(() => 'rede')
    let agora = 1_000_000
    aquecerCopiloto('t1:u1', () => agora)
    aquecerCopiloto('t1:u1', () => agora + 1)
    await waitFor(() => expect(g.de('POST', '/aquecer')).toHaveLength(1))
    // a primeira falhou: pode tentar de novo logo
    await new Promise((r) => setTimeout(r, 0))
    aquecerCopiloto('t1:u1', () => agora + 2)
    await waitFor(() => expect(g.de('POST', '/aquecer')).toHaveLength(2))
  })

  it('dentro do intervalo não chama; depois dele, chama; outra pessoa tem o próprio intervalo; sem pessoa, nada', async () => {
    const g = gateway()
    const t0 = 5_000_000
    aquecerCopiloto('t1:u1', () => t0)
    aquecerCopiloto('t1:u1', () => t0 + INTERVALO_DO_AQUECIMENTO_MS - 1)
    aquecerCopiloto('t1:u2', () => t0 + 10)
    aquecerCopiloto(undefined, () => t0)
    await waitFor(() => expect(g.de('POST', '/aquecer')).toHaveLength(2))
    aquecerCopiloto('t1:u1', () => t0 + INTERVALO_DO_AQUECIMENTO_MS)
    await waitFor(() => expect(g.de('POST', '/aquecer')).toHaveLength(3))
  })

  it('focar a caixa aquece uma vez, sem corpo; focar de novo não repete', async () => {
    const g = gateway()
    tela()
    fireEvent.focus(caixa())
    fireEvent.focus(caixa())
    await waitFor(() => expect(g.de('POST', '/aquecer')).toHaveLength(1))
    expect(g.de('POST', '/aquecer')[0].corpo).toEqual({})
  })
})
