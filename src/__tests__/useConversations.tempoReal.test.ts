// Correção 4 da auditoria de Conversas (28/09): a lista em tempo real.
//   - mensagem nova atualiza remetente e última resposta humana;
//   - atribuição feita por outra pessoa (nos dois formatos do evento) e
//     resolução corrigem a linha e a tiram do filtro quando não cabe mais;
//   - reconectar o socket relê a lista.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { Conversation, ConversationFilters, SocketMessageNew } from '@/types'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }))

vi.mock('@/services/api', () => ({
  conversationsApi: {
    list: vi.fn(),
    get: vi.fn(),
    markAsRead: vi.fn(() => Promise.resolve({ data: {} })),
  },
}))

const ouvintes = new Map<string, Array<() => void>>()
vi.mock('@/services/socket', () => ({
  connectSocket: () => ({
    on: (ev: string, fn: () => void) => { ouvintes.set(ev, [...(ouvintes.get(ev) ?? []), fn]) },
    off: (ev: string, fn: () => void) => { ouvintes.set(ev, (ouvintes.get(ev) ?? []).filter((f) => f !== fn)) },
  }),
}))

import { comJanelaMaisRecente, useConversations } from '@/hooks/useConversations'
import { conversationsApi } from '@/services/api'

const listMock = vi.mocked(conversationsApi.list)

function conv(id: string, over: Partial<Conversation> = {}): Conversation {
  return { id, status: 'open', unreadCount: 0, lastMessageAt: '2026-09-28T10:00:00.000Z', ...over } as Conversation
}
const resposta = (data: Conversation[]) => ({
  data: { data, hasMore: false, statusCounts: { all: data.length, open: data.length, pending: 0, resolved: 0 }, needsReviewCount: 0 },
})

async function montar(filtros: ConversationFilters, linhas: Conversation[]) {
  listMock.mockResolvedValue(resposta(linhas) as never)
  const view = renderHook(() => useConversations(filtros))
  await act(async () => { await Promise.resolve() })
  return view
}

beforeEach(() => { listMock.mockReset(); ouvintes.clear() })

describe('useConversations — tempo real', () => {
  it('mensagem humana nova grava remetente e última resposta humana (a linha não volta a "sem resposta")', async () => {
    const { result } = await montar({}, [conv('c1', { lastMessageSenderKind: 'client', lastAgentReplyAt: null })])
    act(() => {
      result.current.handleNewMessage({
        conversationId: 'c1',
        unreadCount: 0,
        message: { id: 'm', conversationId: 'c1', direction: 'outbound', sentByUserId: 'user-1', body: 'oi', sentAt: '2026-09-28T10:05:00.000Z', type: 'text' },
      } as unknown as SocketMessageNew)
    })
    const c = result.current.conversations[0]
    expect(c.lastMessageSenderKind).toBe('operator')
    expect(c.lastAgentReplyAt).toBe('2026-09-28T10:05:00.000Z')
  })

  it('SCRUM-JANELA: a mensagem nova traz a janela do servidor para a linha (Petrópolis: template → aguardando)', async () => {
    const aberta = { estado: 'aberta', motivo: null, fechaEm: '2026-09-29T10:00:00.000Z', ultimaEntradaEm: '2026-09-28T10:00:00.000Z', templateAguardandoDesde: null, calculadaEm: '2026-09-28T10:00:00.000Z' } as const
    const { result } = await montar({}, [conv('c1', { lastMessageSenderKind: 'client', janela: aberta })])
    const aguardando = { ...aberta, estado: 'fechada', motivo: 'passou_24h', templateAguardandoDesde: '2026-09-30T12:31:26.000Z', calculadaEm: '2026-09-30T12:31:26.000Z' } as const
    act(() => {
      result.current.handleNewMessage({
        conversationId: 'c1',
        unreadCount: 0,
        message: { id: 'm', conversationId: 'c1', direction: 'outbound', senderKind: 'operator', type: 'template', body: 'Olá', sentAt: '2026-09-30T12:31:26.000Z' },
        janela: aguardando,
      } as unknown as SocketMessageNew)
    })
    expect(result.current.conversations[0].janela).toEqual(aguardando)
  })

  it('SCRUM-JANELA: evento atrasado (janela mais velha) não volta o estado da linha', async () => {
    const fechada = { estado: 'fechada', motivo: 'passou_24h', fechaEm: null, ultimaEntradaEm: '2026-09-28T10:00:00.000Z', templateAguardandoDesde: null, calculadaEm: '2026-09-30T12:00:00.000Z' } as const
    const { result } = await montar({}, [conv('c1', { janela: fechada })])
    const velha = { ...fechada, estado: 'aberta', motivo: null, fechaEm: '2026-09-29T10:00:00.000Z', calculadaEm: '2026-09-28T10:00:00.000Z' } as const
    act(() => {
      result.current.handleNewMessage({
        conversationId: 'c1', unreadCount: 0,
        message: { id: 'm', conversationId: 'c1', direction: 'inbound', type: 'text', body: 'oi', sentAt: '2026-09-28T10:00:00.000Z' },
        janela: velha,
      } as unknown as SocketMessageNew)
    })
    expect(result.current.conversations[0].janela).toEqual(fechada)
    // O status da mensagem (message:status) pelo mesmo caminho: só a mais nova entra.
    act(() => { result.current.aplicarJanela('c1', velha) })
    expect(result.current.conversations[0].janela).toEqual(fechada)
    const nova = { ...fechada, motivo: 'recusada_pela_meta', calculadaEm: '2026-09-30T12:05:00.000Z' } as const
    act(() => { result.current.aplicarJanela('c1', nova) })
    expect(result.current.conversations[0].janela).toEqual(nova)
  })

  it('SCRUM-JANELA: a recarga da lista não troca a janela da linha por uma mais velha', () => {
    const nova = { estado: 'fechada', motivo: 'passou_24h', fechaEm: null, ultimaEntradaEm: null, templateAguardandoDesde: '2026-09-30T12:00:00.000Z', calculadaEm: '2026-09-30T12:00:00.000Z' } as const
    const velha = { ...nova, templateAguardandoDesde: null, calculadaEm: '2026-09-30T11:59:00.000Z' } as const
    const recarregadas = comJanelaMaisRecente([conv('c1', { janela: nova })], [conv('c1', { janela: velha, unreadCount: 3 }), conv('c2', { janela: velha })])
    expect(recarregadas[0].janela).toEqual(nova)
    expect(recarregadas[0].unreadCount).toBe(3)
    expect(recarregadas[1].janela).toEqual(velha)
  })

  it('mensagem da IA não mexe na última resposta humana', async () => {
    const { result } = await montar({}, [conv('c1', { lastAgentReplyAt: null })])
    act(() => {
      result.current.handleNewMessage({
        conversationId: 'c1',
        unreadCount: 0,
        message: { id: 'm', conversationId: 'c1', direction: 'outbound', senderKind: 'ai', body: 'oi', sentAt: '2026-09-28T10:05:00.000Z', type: 'text' },
      } as unknown as SocketMessageNew)
    })
    expect(result.current.conversations[0].lastMessageSenderKind).toBe('ai')
    expect(result.current.conversations[0].lastAgentReplyAt).toBeNull()
  })

  it('atribuição de um colega tira a linha de "Fila" (sem dono) — formato das automações', async () => {
    const { result } = await montar({ assignedTo: 'unassigned' }, [conv('c1'), conv('c2')])
    act(() => { result.current.handleAssigned({ conversationId: 'c1', assignedUserId: 'u9', assignedUserName: 'Bruno Lima' }) })
    expect(result.current.conversations.map((c) => c.id)).toEqual(['c2'])
  })

  it('atribuição em "Todas" só corrige o dono da linha', async () => {
    const { result } = await montar({}, [conv('c1')])
    act(() => { result.current.handleAssigned({ conversationId: 'c1', assignedTo: { id: 'u9', firstName: 'Bruno', lastName: 'Lima' } }) })
    expect(result.current.conversations[0].assignedUser?.firstName).toBe('Bruno')
  })

  it('resolução feita em outro lugar tira a linha de "Abertas"', async () => {
    const { result } = await montar({ status: 'open' }, [conv('c1'), conv('c2')])
    act(() => { result.current.handleResolved({ conversationId: 'c2' }) })
    expect(result.current.conversations.map((c) => c.id)).toEqual(['c1'])
  })

  it('Fila: carrega todas as páginas (de 100) para ordenar pela espera', async () => {
    const pag = (ids: string[], hasMore: boolean) => ({ data: { data: ids.map((id) => conv(id)), hasMore, statusCounts: {}, needsReviewCount: 0 } })
    listMock.mockReset()
    listMock
      .mockResolvedValueOnce(pag(['a', 'b'], true) as never)
      .mockResolvedValueOnce(pag(['c'], false) as never)
    const { result } = renderHook(() => useConversations({ assignedTo: 'unassigned', status: 'pending' }))
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
    expect(listMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ status: 'pending' }), 1, 100)
    expect(listMock).toHaveBeenNthCalledWith(2, expect.anything(), 2, 100)
    expect(result.current.conversations.map((c) => c.id)).toEqual(['a', 'b', 'c'])
    expect(result.current.hasMore).toBe(false)
    expect(result.current.filaIncompleta).toBe(false)
  })

  it('reconectar o socket relê a lista', async () => {
    await montar({}, [conv('c1')])
    const antes = listMock.mock.calls.length
    await act(async () => { for (const fn of ouvintes.get('connect') ?? []) fn(); await Promise.resolve() })
    expect(listMock.mock.calls.length).toBe(antes + 1)
  })
})
