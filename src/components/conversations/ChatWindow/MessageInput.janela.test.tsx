// SCRUM-JANELA FJ3 — o composer em cada estado da janela de 24h, com os textos
// do PLANO §3.1. O estado vem do servidor: "aguardando o contato" continua
// igual depois de recarregar (antes era um estado local que sumia).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { MessageInput } from './MessageInput'
import { ContextMenuProvider } from '@/components/ui/ContextMenu'
import { estadoDaJanela, zerarRelogio } from '@/lib/janela'
import type { JanelaDaConversa } from '@/types'

vi.mock('@/services/api', () => ({
  cannedResponsesApi: { fetchAll: vi.fn(async () => []) },
  templatesApi: { list: vi.fn(async () => ({ data: [] })) },
  contactsApi: { sendTemplate: vi.fn() },
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'agent' } }) }))

const AGORA = new Date(2026, 9, 26, 12, 31, 40).getTime()
const H = 3_600_000
const iso = (ms: number) => new Date(ms).toISOString()
const janela = (over: Partial<JanelaDaConversa>): JanelaDaConversa => ({
  estado: 'aberta', motivo: null, fechaEm: iso(new Date(2026, 9, 26, 17, 31, 40).getTime()),
  ultimaEntradaEm: iso(AGORA - 19 * H), templateAguardandoDesde: null, calculadaEm: iso(AGORA), ...over,
})

function montar(j: JanelaDaConversa) {
  const tela = estadoDaJanela(j, AGORA)
  const aberta = tela.estado === 'aberta' || tela.estado === 'fechando'
  return render(
    <MemoryRouter>
      <ContextMenuProvider>
        <MessageInput onSend={vi.fn()} contactId="k1" conversationId="c1" windowOpen={aberta} janela={tela} />
      </ContextMenuProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  zerarRelogio()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AGORA)
})

describe('composer × janela de 24h', () => {
  it('aberta: campo normal e o rodapé com o que falta (e até quando, ao passar o mouse)', () => {
    montar(janela({}))
    expect(screen.getByPlaceholderText(/Escreva uma mensagem/)).toBeInTheDocument()
    const rodape = screen.getByTestId('window-notice')
    expect(rodape).toHaveTextContent('Janela de 24 h aberta · fecha em 5 h')
    expect(rodape).toHaveAttribute('title', 'Texto livre liberado até hoje às 17:31.')
    expect(screen.queryByTestId('janela-fechando')).toBeNull()
  })

  it('fechando: campo normal e a faixa âmbar visível em qualquer tela', () => {
    montar(janela({ estado: 'fechando', fechaEm: iso(new Date(2026, 9, 26, 13, 11, 40).getTime()) }))
    expect(screen.getByPlaceholderText(/Escreva uma mensagem/)).toBeInTheDocument()
    expect(screen.getByTestId('janela-fechando'))
      .toHaveTextContent('A janela fecha em 40 min (hoje às 13:11). Depois, só template até o contato responder.')
    expect(screen.getByTestId('window-notice')).toHaveTextContent('Janela fecha em 40 min')
  })

  it('fechada, passou 24 h: sem campo de texto; motivo, data da última mensagem e "Enviar template"', () => {
    montar(janela({ estado: 'fechada', motivo: 'passou_24h', ultimaEntradaEm: iso(new Date(2026, 9, 24, 7, 59).getTime()) }))
    expect(screen.queryByPlaceholderText(/Escreva uma mensagem/)).toBeNull()
    expect(screen.getByText('Janela de 24 h fechada')).toBeInTheDocument()
    expect(screen.getByText('A última mensagem do contato foi em 24/10 às 07:59. Agora o WhatsApp só aceita template.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Enviar template/ })).toBeInTheDocument()
    // O texto errado de antes: template não "reabre" a conversa.
    expect(screen.queryByText(/reabrir a conversa/)).toBeNull()
  })

  it('o contato nunca escreveu', () => {
    montar(janela({ estado: 'fechada', motivo: 'sem_entrada', ultimaEntradaEm: null, fechaEm: null }))
    expect(screen.getByText('O contato ainda não escreveu')).toBeInTheDocument()
    expect(screen.getByText('Para começar, envie um template. O texto livre libera quando ele responder.')).toBeInTheDocument()
  })

  it('o WhatsApp recusou', () => {
    montar(janela({ estado: 'fechada', motivo: 'recusada_pela_meta' }))
    expect(screen.getByText('O WhatsApp recusou a última mensagem porque a janela já tinha fechado. Envie um template.')).toBeInTheDocument()
  })

  it('Petrópolis: template enviado → "aguardando o contato", vindo do servidor (sobrevive a recarregar)', () => {
    montar(janela({
      estado: 'fechada', motivo: 'passou_24h', ultimaEntradaEm: iso(AGORA - 52.5 * H),
      templateAguardandoDesde: iso(new Date(2026, 9, 26, 12, 31, 26).getTime()),
    }))
    expect(screen.queryByPlaceholderText(/Escreva uma mensagem/)).toBeNull()
    expect(screen.getByText('Template enviado · aguardando o contato')).toBeInTheDocument()
    expect(screen.getByText('Enviado hoje às 12:31. O texto livre volta quando o contato responder.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Enviar outro template/ })).toBeInTheDocument()
  })

  it('backend antigo (sem `janela`): o cartão fechado ainda explica em pt-BR', () => {
    render(
      <MemoryRouter>
        <ContextMenuProvider>
          <MessageInput onSend={vi.fn()} contactId="k1" windowOpen={false} />
        </ContextMenuProvider>
      </MemoryRouter>,
    )
    expect(screen.getByText('Janela de 24 h fechada')).toBeInTheDocument()
    expect(screen.getByText('O contato não escreve há mais de 24 h. Agora o WhatsApp só aceita template.')).toBeInTheDocument()
  })
})
