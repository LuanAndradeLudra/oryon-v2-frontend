// SCRUM-JANELA FJ3 — a ponte "template enviado daqui → aguardando o contato"
// só vale até o servidor recalcular a janela. Antes ela nunca saía: com a Meta
// recusando o template (message:status failed traz a janela "fechada" sem
// template aguardando), o composer seguia "aguardando o contato".
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { MessageInput } from './MessageInput'
import { ContextMenuProvider } from '@/components/ui/ContextMenu'
import { estadoDaJanela, zerarRelogio } from '@/lib/janela'
import type { JanelaDaConversa } from '@/types'

vi.mock('@/services/api', () => ({
  cannedResponsesApi: { fetchAll: vi.fn(async () => []) },
  templatesApi: {
    list: vi.fn(async () => ({ data: [{ id: 't1', name: 'retomada', language: 'pt_BR', body: 'Olá! Podemos continuar?', status: 'APPROVED' }] })),
  },
  contactsApi: { sendTemplate: vi.fn() },
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'agent' } }) }))
// O modal de envio não é o assunto: só confirma o envio.
vi.mock('@/components/templates/TemplateSendModal', () => ({
  TemplateSendModal: ({ template, onSent }: { template: unknown; onSent: (r: { conversationId: string; messageId: string }) => void }) =>
    template ? <button type="button" onClick={() => onSent({ conversationId: 'c1', messageId: 'm1' })}>confirmar envio</button> : null,
}))

const AGORA = new Date(2026, 9, 26, 12, 31, 40).getTime()
const H = 3_600_000
const iso = (ms: number) => new Date(ms).toISOString()
const fechada = (over: Partial<JanelaDaConversa> = {}): JanelaDaConversa => ({
  estado: 'fechada', motivo: 'passou_24h', fechaEm: null, ultimaEntradaEm: iso(AGORA - 30 * H),
  templateAguardandoDesde: null, calculadaEm: iso(AGORA - 60_000), ...over,
})

const tela = (j: JanelaDaConversa, conversationId = 'c1') => (
  <MemoryRouter>
    <ContextMenuProvider>
      <MessageInput onSend={vi.fn()} contactId="k1" conversationId={conversationId} windowOpen={false} janela={estadoDaJanela(j, Date.now())} />
    </ContextMenuProvider>
  </MemoryRouter>
)

async function enviarTemplate() {
  fireEvent.click(screen.getByRole('button', { name: /Enviar template/ }))
  fireEvent.click(await screen.findByText('retomada'))
  fireEvent.click(screen.getByRole('button', { name: 'confirmar envio' }))
}

beforeEach(() => {
  zerarRelogio()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AGORA)
})
afterEach(() => vi.useRealTimers())

describe('composer: template enviado daqui', () => {
  it('mostra "aguardando" enquanto a janela da tela é de antes do envio', async () => {
    const { rerender } = render(tela(fechada()))
    await enviarTemplate()
    expect(screen.getByText('Template enviado · aguardando o contato')).toBeInTheDocument()
    // Evento atrasado, calculado antes do envio: ainda vale a ponte.
    rerender(tela(fechada({ calculadaEm: iso(AGORA - 30_000) })))
    expect(screen.getByText('Template enviado · aguardando o contato')).toBeInTheDocument()
  })

  it('a Meta recusou o template: a janela recalculada depois do envio (sem template aguardando) manda', async () => {
    const { rerender } = render(tela(fechada()))
    await enviarTemplate()
    expect(screen.getByText('Template enviado · aguardando o contato')).toBeInTheDocument()
    vi.setSystemTime(AGORA + 5_000)
    rerender(tela(fechada({ calculadaEm: iso(AGORA + 5_000) })))
    expect(screen.queryByText('Template enviado · aguardando o contato')).toBeNull()
    expect(screen.getByText('Janela de 24 h fechada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Enviar template/ })).toBeInTheDocument()
  })

  it('o servidor confirmou: "aguardando" vem dele', async () => {
    const { rerender } = render(tela(fechada()))
    await enviarTemplate()
    rerender(tela(fechada({ calculadaEm: iso(AGORA + 2_000), templateAguardandoDesde: iso(AGORA), templateOrigem: { tipo: 'atendente', nome: 'Ana' } })))
    expect(screen.getByText('Template enviado · aguardando o contato')).toBeInTheDocument()
    expect(screen.getByText(/Ana enviou um template hoje às 12:31/)).toBeInTheDocument()
  })

  it('não passa para outra conversa', async () => {
    const { rerender } = render(tela(fechada()))
    await enviarTemplate()
    rerender(tela(fechada(), 'c2'))
    expect(screen.queryByText('Template enviado · aguardando o contato')).toBeNull()
    expect(screen.getByText('Janela de 24 h fechada')).toBeInTheDocument()
  })
})
