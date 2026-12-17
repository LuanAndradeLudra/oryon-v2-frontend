import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { acompanharTrilha, lerBlocoSse, type EventoDaTrilha } from './api'
import { Conversa } from './Conversa'
import { aplicarEventos, estadoVazio } from './estado'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/** Onda 5, §2.1 a §2.4: a fila fica no servidor, "Ajustar agora", o pulso da trilha e "tentando de novo". */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-15T12:00:00Z', ...dados })

describe('o estado da conversa com a fila, o ajuste e o "tentando"', () => {
  it('o evento `fila` troca a lista inteira, com ou sem seq (o gateway pode não gravá-lo)', () => {
    const base = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'A' })])
    const a = aplicarEventos(base, [ev(2, 'fila', { itens: [{ id: 'f1', texto: 'B', criadoEm: '2026-12-15T12:01:00Z' }, { id: 'f2', texto: 'C', criadoEm: '2026-12-15T12:02:00Z' }] })])
    expect(a.fila.map((x) => x.id)).toEqual(['f1', 'f2'])
    const semSeq = aplicarEventos(a, [{ seq: 0, tipo: 'fila', em: '', itens: [{ id: 'f2', texto: 'C', criadoEm: '2026-12-15T12:02:00Z' }] }])
    expect(semSeq.fila.map((x) => x.id)).toEqual(['f2'])
    expect(semSeq.ultimoSeq).toBe(a.ultimoSeq)
    // Fila vazia: a lista esvazia.
    expect(aplicarEventos(semSeq, [{ seq: 0, tipo: 'fila', em: '', itens: [] }]).fila).toEqual([])
  })

  it('item torto da fila sai; o texto da fila é dado e vem cortado em 120 caracteres', () => {
    const e = aplicarEventos(estadoVazio(), [{ seq: 0, tipo: 'fila', em: '', itens: [{ id: 'f1', texto: 'x'.repeat(300), criadoEm: '2026-12-15T12:01:00Z' }, { texto: 'sem id' }, null, { id: 7, texto: 'id errado' }] }])
    expect(e.fila).toHaveLength(1)
    expect(e.fila[0].texto.length).toBeLessThanOrEqual(121)
  })

  it('o ajuste da pessoa fica no turno, na ordem em que chegou', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'A' }), ev(2, 'ajuste', { texto: 'Só os últimos 7 dias' })])
    expect(e.turnos[0].ajustes).toEqual([{ seq: 2, texto: 'Só os últimos 7 dias' }])
  })

  it('`tentando` marca a tentativa e some quando o trabalho segue ou o turno acaba', () => {
    const t = (...evs: EventoDaTrilha[]) => aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'A' }), ...evs]).turnos[0]
    expect(t(ev(2, 'tentando', { tentativa: 2 })).tentando).toBe(2)
    expect(t(ev(2, 'tentando', { tentativa: 2 }), ev(3, 'ferramenta', { id: 'u1', nome: 'x' })).tentando).toBeUndefined()
    expect(t(ev(2, 'tentando', { tentativa: 2 }), ev(3, 'fim_turno', { motivo: 'erro' })).tentando).toBeUndefined()
  })

  it('ferramenta própria COM rótulo vira etapa e tira o "tentando"; sem rótulo continua fora', () => {
    const t = (...evs: EventoDaTrilha[]) => aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'A' }), ...evs]).turnos[0]
    const com = t(ev(2, 'tentando', { tentativa: 2 }), ev(3, 'ferramenta_propria', { id: 'p1', nome: 'abrir_pagina', rotulo: 'Abriu uma página', icone: 'web' }))
    expect(com.tentando).toBeUndefined()
    expect(com.itens).toMatchObject([{ tipo: 'etapa', id: 'p1', nome: 'abrir_pagina', texto: 'Abriu uma página', icone: 'web' }])
    const sem = t(ev(2, 'ferramenta_propria', { id: 'p2', nome: 'atualizar_plano' }))
    expect(sem.itens).toEqual([])
  })
})

describe('o fluxo da trilha', () => {
  it('evento sem seq passa pela trilha só quando é dos que não são gravados', () => {
    expect(lerBlocoSse('event: fila\ndata: {"itens":[]}')).toMatchObject({ tipo: 'fila', seq: 0 })
  })

  it('sem pulso por 60 s, a tela fecha a conexão e reconecta a partir do último seq', async () => {
    vi.useFakeTimers()
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      urls.push(url)
      // A conexão fica aberta e muda; só o `abort` a fecha.
      return new Response(new ReadableStream<Uint8Array>({
        start: (c) => {
          if (urls.length === 1) c.enqueue(new TextEncoder().encode('id: 4\nevent: turno\ndata: {"seq":4,"pedido":"A","em":"2026-12-15T12:00:00Z"}\n\n'))
          init.signal?.addEventListener('abort', () => c.error(new DOMException('abort', 'AbortError')))
        },
      }))
    }))
    const chegou: string[] = []
    const parar = acompanharTrilha('c1', 0, (e) => chegou.push(e.tipo))
    await vi.advanceTimersByTimeAsync(100)
    expect(urls).toHaveLength(1)
    // O pulso chega a cada 20 s: conexão viva, nada de reconectar.
    await vi.advanceTimersByTimeAsync(50_000)
    expect(urls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(20_000)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(urls.length).toBeGreaterThanOrEqual(2)
    expect(urls[1]).toContain('desde=4')
    parar()
  })

  it('o pulso (comentário) mantém a conexão viva', async () => {
    vi.useFakeTimers()
    const urls: string[] = []
    let canal: ReadableStreamDefaultController<Uint8Array> | null = null
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(url)
      return new Response(new ReadableStream<Uint8Array>({ start: (c) => { canal = c } }))
    }))
    const parar = acompanharTrilha('c1', 0, () => {})
    await vi.advanceTimersByTimeAsync(100)
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(20_000)
      canal!.enqueue(new TextEncoder().encode(': pulso\n\n'))
    }
    await vi.advanceTimersByTimeAsync(5_000)
    expect(urls).toHaveLength(1)
    parar()
  })
})

const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement
const pedir = (texto: string) => {
  fireEvent.change(caixa(), { target: { value: texto } })
  fireEvent.keyDown(caixa(), { key: 'Enter' })
}
function Pagina({ inicial = 'c1' }: { inicial?: string | null }) {
  const [id, setId] = useState(inicial)
  return <MemoryRouter><Conversa conversaId={id} aoMudarConversa={setId} aoRamificar={() => {}} /></MemoryRouter>
}
const comGateway = (responder: (c: Chamada) => Resposta) => gatewayFalso((c) => {
  const r = responder(c)
  if (r) return r
  if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
  return { corpo: { modo: 'perguntar', nivel: 'auto' } }
})

describe('com a conversa trabalhando', () => {
  beforeEach(() => { vi.useRealTimers() })

  it('"Depois" (o Enter) manda o pedido ao servidor, que o põe na fila; a fila aparece pelo evento e o Tirar apaga no servidor', async () => {
    const g = comGateway((c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return c.corpo.texto === 'Primeiro' ? { status: 202, corpo: { classe: 'x', agente: 'y' } } : { status: 202, corpo: { fila: { id: 'f1', posicao: 1 } } }
      if (c.metodo === 'DELETE') return { status: 204 }
      return undefined
    })
    render(<Pagina />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    pedir('Segundo')
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    expect(g.de('POST', '/pedidos')[1].corpo).toMatchObject({ texto: 'Segundo', chave: expect.any(String) })
    expect(g.de('POST', '/pedidos')[1].corpo.quando).toBeUndefined()
    // O aceite já mostra o item; o evento depois o confirma (mesmo id, sem repetir).
    expect(await screen.findByRole('button', { name: 'Tirar da fila: Segundo' })).toBeTruthy()
    await g.emitirSemSeq('fila', { itens: [{ id: 'f1', texto: 'Segundo', criadoEm: '2026-12-15T12:00:00Z' }] })
    expect(screen.getAllByRole('button', { name: 'Tirar da fila: Segundo' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Tirar da fila: Segundo' }))
    await waitFor(() => expect(g.de('DELETE', '/conversas/c1/fila/f1')).toHaveLength(1))
    expect(screen.queryByRole('button', { name: 'Tirar da fila: Segundo' })).toBeNull()
  })

  it('"Ajustar agora" manda só o texto, com `quando: agora`; o ajuste aparece no turno', async () => {
    const g = comGateway((c) => (c.metodo === 'POST' && c.caminho.endsWith('/pedidos') ? { status: 202 } : undefined))
    render(<Pagina />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    fireEvent.change(caixa(), { target: { value: 'Só os últimos 7 dias' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustar agora' }))
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    const corpo = g.de('POST', '/pedidos')[1].corpo
    expect(corpo).toMatchObject({ texto: 'Só os últimos 7 dias', quando: 'agora' })
    expect(Object.keys(corpo).sort()).toEqual(['chave', 'quando', 'texto'])
    expect(caixa().value).toBe('')
    await g.emitir(['ajuste', { texto: 'Só os últimos 7 dias' }])
    expect(await screen.findByText(/Só os últimos 7 dias/, { selector: '.c5-ajuste bdi' })).toBeTruthy()
  })

  it('409 `decida_o_cartao` e `fila_cheia` viram a frase do contrato e o texto volta à caixa', async () => {
    const g = comGateway((c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) {
        if (c.corpo.quando === 'agora') return { status: 409, corpo: { error: 'x', codigo: 'decida_o_cartao' } }
        if (c.corpo.texto === 'Cheia') return { status: 409, corpo: { error: 'x', codigo: 'fila_cheia' } }
        return { status: 202 }
      }
      return undefined
    })
    render(<Pagina />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    fireEvent.change(caixa(), { target: { value: 'Ajuste' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustar agora' }))
    expect(await screen.findByText('Decida o cartão aberto ou cancele antes de ajustar.')).toBeTruthy()
    expect(caixa().value).toBe('Ajuste')
    pedir('Cheia')
    expect(await screen.findByText(/fila desta conversa está cheia/)).toBeTruthy()
    expect(caixa().value).toBe('Cheia')
  })

  it('gateway antigo (409 `ja_trabalhando`): o pedido espera na fila da tela e sai quando o turno acaba, sem erro', async () => {
    let trabalhando = false
    const g = comGateway((c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) {
        if (trabalhando) return { status: 409, corpo: { error: 'x', codigo: 'ja_trabalhando' } }
        trabalhando = true
        return { status: 202 }
      }
      return undefined
    })
    render(<Pagina />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    pedir('Segundo')
    expect(await screen.findByRole('button', { name: 'Tirar da fila: Segundo' })).toBeTruthy()
    expect(screen.queryByText(/Ainda estou trabalhando/)).toBeNull()
    trabalhando = false
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(g.de('POST', '/pedidos').map((c) => c.corpo.texto)).toEqual(['Primeiro', 'Segundo', 'Segundo']))
    expect(g.de('POST', '/pedidos')[2].corpo.chave).toBe(g.de('POST', '/pedidos')[1].corpo.chave)
  })

  it('no fim do turno, com pedido na fila do servidor, a aba chama `fila/proximo` uma vez', async () => {
    const g = comGateway((c) => (c.metodo === 'POST' && c.caminho.endsWith('/fila/proximo') ? { status: 204 } : undefined))
    render(<Pagina />)
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    await g.emitirSemSeq('fila', { itens: [{ id: 'f1', texto: 'Segundo', criadoEm: '2026-12-15T12:00:00Z' }] })
    expect(g.de('POST', '/fila/proximo')).toHaveLength(0) // ainda trabalhando
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(g.de('POST', '/conversas/c1/fila/proximo')).toHaveLength(1))
    await act(async () => { await new Promise((r) => setTimeout(r, 900)) })
    expect(g.de('POST', '/fila/proximo')).toHaveLength(1)
  })

  it('429 e 409 passageiros no `fila/proximo`: a aba tenta de novo com espera crescente, uma chamada por vez, sem mostrar erro', async () => {
    let n = 0
    const g = comGateway((c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/fila/proximo')) {
        n++
        if (n === 1) return { status: 429, corpo: { error: 'x', codigo: 'muitos_pedidos' } }
        if (n === 2) return { status: 409, corpo: { error: 'x', codigo: 'tarefa_em_andamento' } }
        return { status: 204 }
      }
      return undefined
    })
    render(<Pagina />)
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    await g.emitirSemSeq('fila', { itens: [{ id: 'f1', texto: 'Segundo', criadoEm: '2026-12-15T12:00:00Z' }] })
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(g.de('POST', '/fila/proximo')).toHaveLength(1))
    // A segunda tentativa não sai colada na primeira (espera crescente).
    await act(async () => { await new Promise((r) => setTimeout(r, 700)) })
    expect(g.de('POST', '/fila/proximo')).toHaveLength(1)
    await waitFor(() => expect(g.de('POST', '/fila/proximo')).toHaveLength(3), { timeout: 8_000 })
    await act(async () => { await new Promise((r) => setTimeout(r, 1_500)) })
    expect(g.de('POST', '/fila/proximo')).toHaveLength(3)
    expect(screen.queryByRole('alert')).toBeNull()
  }, 15_000)

  it('"tentando de novo" aparece no lugar da falha, discreto', async () => {
    const g = comGateway(() => undefined)
    render(<Pagina />)
    await g.emitir(['turno', { pedido: 'Primeiro' }], ['tentando', { tentativa: 2 }])
    expect(await screen.findByText('Tentando de novo…')).toBeTruthy()
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(screen.queryByText('Tentando de novo…')).toBeNull())
  })
})
