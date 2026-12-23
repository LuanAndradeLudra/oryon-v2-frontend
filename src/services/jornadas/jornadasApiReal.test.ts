import { describe, it, expect, vi, beforeEach } from 'vitest'

const { get, post, patch, del } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
}))

vi.mock('@/services/api', () => ({
  api: { get, post, patch, delete: del },
}))

import { jornadasApiReal } from './jornadasApiReal'
import type { ConexoesDasJornadas, PropostaDaIa } from './tipos'

describe('jornadasApiReal · rotas P2', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    patch.mockReset()
    del.mockReset()
  })

  it('proporComIa → POST /v1/journeys/ai/propose', async () => {
    const pedido = { descricao: 'Confirmação de consulta' }
    const proposta: PropostaDaIa = {
      name: 'Nova',
      description: 'x',
      version: {
        version: 1,
        status: 'draft',
        graph: { start: null, nodes: {}, layout: {} },
        entry: { doors: [], criteria: { mode: 'all', conditions: [] }, reentry: { mode: 'one_open' } },
        goals: { goals: [], exitIf: [], ttlDays: 30 },
        catalogVersion: '1',
        publishedAt: null,
        publishedBy: null,
      },
      explanation: [],
      checks: [],
    }
    post.mockResolvedValueOnce({ data: proposta })

    await expect(jornadasApiReal.proporComIa(pedido)).resolves.toEqual(proposta)
    expect(post).toHaveBeenCalledWith(
      '/v1/journeys/ai/propose',
      { description: pedido.descricao },
      undefined,
    )
  })

  it('historicoDoRascunho → GET draft-history', async () => {
    const item = { id: 'h1', at: '2026-01-01T00:00:00.000Z', author: 'Ana', tipo: 'mudou' as const, titulo: 'Porta' }
    get.mockResolvedValueOnce({ data: [item] })

    await expect(jornadasApiReal.historicoDoRascunho('j1')).resolves.toEqual([item])
    expect(get).toHaveBeenCalledWith('/v1/journeys/j1/draft-history', undefined)
  })

  it('conexoes → GET /v1/journeys/connections', async () => {
    const conexoes: ConexoesDasJornadas = { byEvent: [], byLine: [] }
    get.mockResolvedValueOnce({ data: conexoes })

    await expect(jornadasApiReal.conexoes()).resolves.toEqual(conexoes)
    expect(get).toHaveBeenCalledWith('/v1/journeys/connections', undefined)
  })

  it('presenca → POST presence com nodeId', async () => {
    const lista = [{ name: 'Rui', nodeId: 'n1', since: '2026-01-01T00:00:00.000Z' }]
    post.mockResolvedValueOnce({ data: lista })

    await expect(jornadasApiReal.presenca('j1', 'n1')).resolves.toEqual(lista)
    expect(post).toHaveBeenCalledWith('/v1/journeys/j1/presence', { nodeId: 'n1' }, undefined)
  })

  it('presenca sem passo manda nodeId null', async () => {
    post.mockResolvedValueOnce({ data: [] })

    await jornadasApiReal.presenca('j1', null)
    expect(post).toHaveBeenCalledWith('/v1/journeys/j1/presence', { nodeId: null }, undefined)
  })

  it('comentarios → GET comments', async () => {
    const cm = { id: 'c1', nodeId: null, author: 'Ana', text: 'Oi', mentions: [], at: '2026-01-01T00:00:00.000Z', resolved: false }
    get.mockResolvedValueOnce({ data: [cm] })

    await expect(jornadasApiReal.comentarios('j1')).resolves.toEqual([cm])
    expect(get).toHaveBeenCalledWith('/v1/journeys/j1/comments', undefined)
  })

  it('comentar → POST comments', async () => {
    const entrada = { nodeId: 'n1' as string | null, text: 'teste', mentions: ['u1'] }
    const criado = { id: 'c2', ...entrada, author: 'Você', at: '2026-01-01T00:00:00.000Z', resolved: false }
    post.mockResolvedValueOnce({ data: criado })

    await expect(jornadasApiReal.comentar('j1', entrada)).resolves.toEqual(criado)
    expect(post).toHaveBeenCalledWith('/v1/journeys/j1/comments', entrada, undefined)
  })

  it('resolverComentario → PATCH comments/{id}', async () => {
    const atualizado = { id: 'c1', nodeId: null, author: 'Ana', text: 'Oi', mentions: [], at: '2026-01-01T00:00:00.000Z', resolved: true }
    patch.mockResolvedValueOnce({ data: atualizado })

    await expect(jornadasApiReal.resolverComentario('j1', 'c1', true)).resolves.toEqual(atualizado)
    expect(patch).toHaveBeenCalledWith('/v1/journeys/j1/comments/c1', { resolved: true }, undefined)
  })
})

describe('jornadasApiReal · apoio().segments', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    patch.mockReset()
    del.mockReset()
  })

  it('monta segments a partir de /v1/journeys/segments', async () => {
    const vazio = { data: [] }
    get.mockImplementation(async (url: string) => {
      if (url === '/v1/journeys/segments') {
        return { data: [{ id: 'seg1', name: 'VIP', size: 42 }] }
      }
      if (url === '/connectors') {
        return { data: [{ name: 'Hub', installed: true }] }
      }
      return vazio
    })

    const apoio = await jornadasApiReal.apoio()
    expect(apoio.segments).toEqual([{ id: 'seg1', name: 'VIP', size: 42 }])
    expect(get).toHaveBeenCalledWith('/v1/journeys/segments', undefined)
  })

  it('segments vazio quando a rota falha', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/v1/journeys/segments') throw new Error('404')
      if (url === '/connectors') return { data: [] }
      return { data: [] }
    })

    const apoio = await jornadasApiReal.apoio()
    expect(apoio.segments).toEqual([])
  })
})