import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const agora = Date.now()
const mensagens: Record<string, unknown[]> = {
  c1: [
    { id: 'm1', direction: 'outbound', senderKind: 'ai', type: 'text', body: 'Olá! Como posso ajudar?', sentAt: new Date(agora - 20 * 60_000).toISOString() },
    { id: 'm2', direction: 'inbound', senderKind: 'client', type: 'text', body: 'Queria marcar uma consulta com pediatra', sentAt: new Date(agora - 5 * 60_000).toISOString() },
  ],
  c2: [
    { id: 'm3', direction: 'inbound', senderKind: 'client', type: 'text', body: 'Quero falar com um atendente', sentAt: new Date(agora - 3 * 60_000).toISOString() },
  ],
}
const lerMensagens = vi.fn((id: string) => Promise.resolve({ data: { data: mensagens[id] ?? [] } }))

vi.mock('@/services/api', () => ({
  messagesApi: { list: (id: string) => lerMensagens(id) },
  conversationsApi: { get: (id: string) => Promise.resolve({ data: { id, contact: { id: `p-${id}`, displayName: 'Ana Prado' }, assignedUser: null, janela: { estado: 'aberta' } } }) },
  contactsApi: { get: (id: string) => Promise.resolve({ data: { id, displayName: 'Ana Prado', stage: 'Lead novo', conversationCount: 3, tags: [{ name: 'Retorno' }], customFields: [{ key: 'conv', label: 'Convênio', value: 'Unimed' }] } }) },
  dealsApi: { list: () => Promise.resolve({ data: [] }) },
  cannedResponsesApi: { fetchAll: () => Promise.resolve([{ id: 'r1', title: 'Horários de consulta', shortcut: 'horarios', body: 'Atendemos de segunda a sexta.' }]) },
  practitionersApi: { list: () => Promise.resolve({ data: [{ name: 'Dra. Lia', category: 'Pediatria', active: true }] }) },
  usersApi: { available: () => Promise.resolve({ data: [{ id: 'u1', firstName: 'Bia', lastName: null, isOnline: true, activeConversations: 2 }] }) },
}))

import { PainelDeContexto } from './PainelDeContexto'
import type { Conversation } from '@/types'

const conversa = (id: string) => ({ id, contact: { id: `p-${id}`, displayName: 'Ana Prado' } }) as unknown as Conversation

describe('Conversas · painel Contexto', () => {
  it('monta resumo, intenção, próximo passo, chips e ficha com os dados da conversa', async () => {
    render(<MemoryRouter><PainelDeContexto conversa={conversa('c1')} /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: 'Preparar agendamento' })).toBeInTheDocument()
    expect(screen.getByText('Agendar')).toBeInTheDocument()
    expect(screen.getByText('Queria marcar uma consulta com pediatra')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Horários de consulta' })).toBeInTheDocument()
    expect(await screen.findByText('Agenda não ligada nesta prévia')).toBeInTheDocument()
    expect(await screen.findByText('Unimed')).toBeInTheDocument()
    expect(lerMensagens).toHaveBeenCalledTimes(1) // vários blocos, uma leitura das mensagens
  })

  it('trocar de conversa refaz o painel (esqueleto e depois o novo próximo passo)', async () => {
    const { rerender, container } = render(<MemoryRouter><PainelDeContexto conversa={conversa('c1')} /></MemoryRouter>)
    await screen.findByRole('button', { name: 'Preparar agendamento' })
    rerender(<MemoryRouter><PainelDeContexto conversa={conversa('c2')} /></MemoryRouter>)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Transferir' })).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Preparar agendamento' })).toBeNull()
    expect(screen.getByText(/Bia/)).toBeInTheDocument()
    expect(container.querySelector('[data-bloco="horarios"]')?.textContent).toContain('Nenhum pedido de horário')
  })
})
