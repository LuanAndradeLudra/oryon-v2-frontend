// SCRUM-JANELA FJ4 — a janela de 24h nos outros lugares: selo do cabeçalho e
// do perfil (PLANO §3.2/§3.4) e o "fecha em" da lista (§3.3, D5).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SeloDaJanela } from './SeloDaJanela'
import { ConversationItem } from './ConversationList/ConversationItem'
import { estadoDaJanela, zerarRelogio } from '@/lib/janela'
import type { Conversation, JanelaDaConversa } from '@/types'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('@/hooks/useLinhasComIA', () => ({ useLinhasDaIA: () => ({ linhasComIA: new Set<string>(), conhecidas: true }) }))
vi.mock('@/hooks/useContextMenu', () => ({ useContextMenu: () => ({ onContextMenu: vi.fn(), menu: null }) }))

const AGORA = new Date(2026, 9, 26, 12, 31, 40).getTime()
const iso = (ms: number) => new Date(ms).toISOString()
const janela = (over: Partial<JanelaDaConversa> = {}): JanelaDaConversa => ({
  estado: 'aberta', motivo: null, fechaEm: iso(new Date(2026, 9, 26, 17, 31, 40).getTime()), ultimaEntradaEm: iso(AGORA - 19 * 3_600_000),
  templateAguardandoDesde: null, calculadaEm: iso(AGORA), ...over,
})

beforeEach(() => {
  zerarRelogio()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AGORA)
})

describe('SeloDaJanela', () => {
  it('aberta, fechando, fechada e aguardando', () => {
    const casos: Array<[Partial<JanelaDaConversa>, string]> = [
      [{}, 'Janela aberta · 5 h'],
      [{ estado: 'fechando', fechaEm: iso(new Date(2026, 9, 26, 13, 11, 40).getTime()) }, 'Janela fecha em 40 min'],
      [{ estado: 'fechada', motivo: 'passou_24h' }, 'Janela fechada'],
      [{ estado: 'fechada', motivo: 'passou_24h', templateAguardandoDesde: iso(AGORA - 60_000) }, 'Aguardando o contato'],
    ]
    for (const [over, texto] of casos) {
      const { unmount } = render(<SeloDaJanela janela={estadoDaJanela(janela(over), AGORA)} agora={AGORA} />)
      expect(screen.getByTestId('selo-da-janela')).toHaveTextContent(texto)
      unmount()
    }
  })

  it('a explicação vai no title', () => {
    render(<SeloDaJanela janela={estadoDaJanela(janela(), AGORA)} agora={AGORA} />)
    expect(screen.getByTestId('selo-da-janela')).toHaveAttribute('title', 'Texto livre liberado até hoje às 17:31.')
  })
})

describe('lista de conversas (D5)', () => {
  const conv = (j: JanelaDaConversa): Conversation => ({
    id: 'c1', tenantId: 't1', status: 'open', channel: 'whatsapp', lastMessageAt: iso(AGORA - 60_000),
    lastMessagePreview: 'Oi', unreadCount: 0, janela: j,
    contact: { id: 'k1', tenantId: 't1', waId: '5511999999999', displayName: 'Maria', createdAt: '2026-01-01' },
    whatsappNumber: { id: 'linha', displayPhoneNumber: '+55', status: 'active' },
  } as Conversation)

  it('fechando: "fecha em 40 min"', () => {
    render(<ConversationItem conversation={conv(janela({ estado: 'fechando', fechaEm: iso(new Date(2026, 9, 26, 13, 11, 40).getTime()) }))} isActive={false} onSelect={vi.fn()} />)
    expect(screen.getByTestId('lista-janela-fechando')).toHaveTextContent('fecha em 40 min')
  })

  it('aberta ou fechada: nada na lista', () => {
    const { unmount } = render(<ConversationItem conversation={conv(janela())} isActive={false} onSelect={vi.fn()} />)
    expect(screen.queryByTestId('lista-janela-fechando')).toBeNull()
    unmount()
    render(<ConversationItem conversation={conv(janela({ estado: 'fechada', motivo: 'passou_24h' }))} isActive={false} onSelect={vi.fn()} />)
    expect(screen.queryByTestId('lista-janela-fechando')).toBeNull()
  })
})
