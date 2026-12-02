// SCRUM-JANELA FJ2 — a falha de envio em pt-BR, com o que fazer e um botão.
// Antes a bolha mostrava o título cru da Meta: "Falha no envio: Re-engagement
// message" (Petrópolis, 26/10).
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FalhaDaMensagem } from './FalhaDaMensagem'
import { JanelaDaConversaContexto } from './janelaContexto'
import { MessageInput } from './MessageInput'
import { ContextMenuProvider } from '@/components/ui/ContextMenu'
import { PEDIR_TEMPLATE_EVENT, pedirTemplate } from '@/lib/pedidoDeTemplate'
import { applyStatusUpdate } from '@/lib/messageStatus'
import type { FalhaDaMensagem as Falha, Message } from '@/types'

vi.mock('@/services/api', () => ({
  cannedResponsesApi: { fetchAll: vi.fn(async () => []) },
  templatesApi: { list: vi.fn(async () => ({ data: [] })) },
  contactsApi: { sendTemplate: vi.fn() },
}))
const papel = vi.hoisted(() => ({ atual: 'agent' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: papel.atual } }) }))

const JANELA: Falha = {
  codigo: '131047', titulo: 'Janela de 24 h fechada',
  explicacao: 'O WhatsApp recusou porque o contato não escreve há mais de 24 h.',
  oQueFazer: 'Envie um template. O texto livre volta quando o contato responder.',
  acao: 'enviar_template',
}
const msg = (over: Partial<Message> = {}): Message => ({
  id: 'm1', conversationId: 'c1', direction: 'outbound', type: 'text', status: 'failed', sentAt: '2026-10-26T15:31:30Z',
  errorCode: '131047', errorTitle: 'Re-engagement message', ...over,
} as Message)

describe('FalhaDaMensagem', () => {
  it('mostra o título, a explicação e o que fazer em pt-BR — nunca o inglês da Meta', () => {
    render(<MemoryRouter><FalhaDaMensagem message={msg({ falha: JANELA })} /></MemoryRouter>)
    expect(screen.getByText('Falha no envio')).toBeInTheDocument()
    expect(screen.getByText('Janela de 24 h fechada')).toBeInTheDocument()
    expect(screen.getByText(/O WhatsApp recusou porque o contato não escreve há mais de 24 h\. Envie um template\./)).toBeInTheDocument()
    expect(screen.queryByText(/Re-engagement/)).toBeNull()
  })

  it('"Enviar template" pede ao composer desta conversa que abra a escolha', () => {
    const ouvinte = vi.fn()
    window.addEventListener(PEDIR_TEMPLATE_EVENT, ouvinte)
    render(<MemoryRouter><FalhaDaMensagem message={msg({ falha: JANELA })} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar template' }))
    expect((ouvinte.mock.calls[0][0] as CustomEvent).detail).toEqual({ conversationId: 'c1' })
    window.removeEventListener(PEDIR_TEMPLATE_EVENT, ouvinte)
  })

  it('template com problema: administrador vai a Disparos → Templates; os demais são orientados a pedir', () => {
    const revisar = msg({ falha: { ...JANELA, acao: 'revisar_template' } })
    const atendente = render(<MemoryRouter><FalhaDaMensagem message={revisar} /></MemoryRouter>)
    expect(screen.queryByRole('link', { name: 'Revisar template' })).toBeNull()
    expect(screen.getByText('Peça a um administrador para revisar o template.')).toBeInTheDocument()
    atendente.unmount()
    papel.atual = 'supervisor'
    const supervisor = render(<MemoryRouter><FalhaDaMensagem message={revisar} /></MemoryRouter>)
    expect(screen.queryByRole('link', { name: 'Revisar template' })).toBeNull()
    supervisor.unmount()
    papel.atual = 'admin'
    const { unmount } = render(<MemoryRouter><FalhaDaMensagem message={revisar} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Revisar template' })).toHaveAttribute('href', '/campaigns?tab=templates')
    expect(screen.queryByText(/Peça a um administrador/)).toBeNull()
    unmount()
    papel.atual = 'agent'
  })

  it('reconectar só aparece para administrador', () => {
    const reconectar = msg({ falha: { ...JANELA, acao: 'reconectar_numero' } })
    const atendente = render(<MemoryRouter><FalhaDaMensagem message={reconectar} /></MemoryRouter>)
    expect(screen.queryByRole('link', { name: 'Reconectar número' })).toBeNull()
    atendente.unmount()
    papel.atual = 'admin'
    render(<MemoryRouter><FalhaDaMensagem message={reconectar} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Reconectar número' })).toHaveAttribute('href', '/settings/numbers')
    papel.atual = 'agent'
  })

  it('FJ6: o contato trocou de número — a bolha não oferece "Enviar template"', () => {
    const troca = { estado: 'fechada', motivo: 'trocou_numero', restanteMs: 0, fechaEm: null, ultimaEntradaEm: null,
      templateEnviadoEm: null, templateOrigem: null, trocouNumeroEm: new Date(), numeroNovo: null } as const
    render(
      <MemoryRouter>
        <JanelaDaConversaContexto.Provider value={troca}>
          <FalhaDaMensagem message={msg({ falha: JANELA })} />
        </JanelaDaConversaContexto.Provider>
      </MemoryRouter>,
    )
    expect(screen.getByText('Janela de 24 h fechada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar template' })).toBeNull()
  })

  it('janela aberta ou fechando (o contato respondeu depois da falha): sem "Enviar template" — não abriria nada', () => {
    const base = { motivo: null, fechaEm: new Date(), ultimaEntradaEm: new Date(), templateEnviadoEm: null, templateOrigem: null, trocouNumeroEm: null, numeroNovo: null } as const
    for (const estado of ['aberta', 'fechando'] as const) {
      const { unmount } = render(
        <MemoryRouter>
          <JanelaDaConversaContexto.Provider value={{ ...base, estado, restanteMs: 3_600_000 }}>
            <FalhaDaMensagem message={msg({ falha: JANELA })} />
          </JanelaDaConversaContexto.Provider>
        </MemoryRouter>,
      )
      expect(screen.getByText('Janela de 24 h fechada')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Enviar template' })).toBeNull()
      unmount()
    }
    render(
      <MemoryRouter>
        <JanelaDaConversaContexto.Provider value={{ ...base, estado: 'fechada', motivo: 'recusada_pela_meta', restanteMs: 0 }}>
          <FalhaDaMensagem message={msg({ falha: JANELA })} />
        </JanelaDaConversaContexto.Provider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: 'Enviar template' })).toBeInTheDocument()
  })

  it('sem `falha` (backend antigo): a linha de antes', () => {
    render(<MemoryRouter><FalhaDaMensagem message={msg()} /></MemoryRouter>)
    expect(screen.getByText('Falha no envio: Re-engagement message')).toBeInTheDocument()
  })

  it('o status ao vivo (message:status) traz a falha traduzida para a bolha', () => {
    const sent = msg({ status: 'sent', errorCode: undefined, errorTitle: undefined })
    const depois = applyStatusUpdate(sent, { messageId: 'm1', conversationId: 'c1', status: 'failed', errorCode: '131047', falha: JANELA })
    expect(depois.falha).toEqual(JANELA)
  })
})

describe('composer: o pedido da bolha abre a escolha de template', () => {
  it('janela fechada + pedido desta conversa → lista de templates aberta; outra conversa não abre', async () => {
    render(
      <MemoryRouter>
        <ContextMenuProvider>
          <MessageInput onSend={vi.fn()} contactId="k1" conversationId="c1" windowOpen={false} />
        </ContextMenuProvider>
      </MemoryRouter>,
    )
    await act(async () => { pedirTemplate('outra') })
    expect(screen.queryByText(/Nenhum template aprovado|Carregando templates/)).toBeNull()
    await act(async () => { pedirTemplate('c1') })
    // Atendente (28/10): não é mandado criar template em Disparos.
    expect(await screen.findByText(/Nenhum template aprovado para a linha do seu setor/)).toBeInTheDocument()
  })

  it('janela aberta: o pedido é ignorado e o seletor não fica "aberto" para quando a janela fechar', async () => {
    const montar = (windowOpen: boolean) => (
      <MemoryRouter>
        <ContextMenuProvider>
          <MessageInput onSend={vi.fn()} contactId="k1" conversationId="c1" windowOpen={windowOpen} />
        </ContextMenuProvider>
      </MemoryRouter>
    )
    const { rerender } = render(montar(true))
    await act(async () => { pedirTemplate('c1') })
    rerender(montar(false))
    await act(async () => { await Promise.resolve() })
    expect(screen.getByTestId('janela-fechada')).toBeInTheDocument()
    expect(screen.queryByText(/Nenhum template aprovado|Carregando templates/)).toBeNull()
  })
})
