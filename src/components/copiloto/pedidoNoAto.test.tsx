import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { Conversa } from './Conversa'
import { gatewayFalso, type Resposta } from './gatewayFalso'

/** 20/12, João: "quando o usuário está na tela inicial e envia o primeiro request, demora um tempo até a tela de chat atualizar". */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => vi.unstubAllGlobals())

const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement
const pedir = (texto: string) => {
  fireEvent.change(caixa(), { target: { value: texto } })
  fireEvent.keyDown(caixa(), { key: 'Enter' })
}
function Pagina({ inicial }: { inicial: string | null }) {
  const [id, setId] = useState(inicial)
  return <MemoryRouter><Conversa conversaId={id} aoMudarConversa={setId} /></MemoryRouter>
}
const turno = (texto: string) => screen.queryAllByRole('article', { name: `Pedido: ${texto}` })

/**
 * O gateway segura o pedido até o teste soltar. A conversa nova nasce com o primeiro pedido (22/12): não há mais a ida
 * de criação antes dele (a de `/conversas` só acontece com o gateway de antes, que responde 404 ao pedido).
 */
function gatewayLento() {
  const soltar: Record<string, (r: Resposta) => void> = {}
  const g = gatewayFalso((c) => {
    if (c.metodo === 'POST' && c.caminho === '/conversas') return new Promise<Resposta>((r) => { soltar.conversa = r })
    if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return new Promise<Resposta>((r) => { soltar.pedido = r })
    if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
    return { corpo: { modo: 'perguntar', nivel: 'auto' } }
  })
  const quando = async (qual: 'conversa' | 'pedido', r: Resposta) => {
    await waitFor(() => expect(soltar[qual]).toBeTruthy())
    await act(async () => { soltar[qual](r); await new Promise((ok) => setTimeout(ok, 0)) })
  }
  return { g, quando }
}

describe('o pedido aparece no ato do envio', () => {
  it('no primeiro envio a tela inicial sai antes de qualquer resposta, e o turno de verdade toma o lugar sem remontar', async () => {
    const { g, quando } = gatewayLento()
    render(<Pagina inicial={null} />)
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy()
    pedir('Como foi novembro?')
    // Nada respondeu ainda: a conversa já está na tela, com o pedido e o sinal de trabalho.
    expect(turno('Como foi novembro?')).toHaveLength(1)
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getByText('Pensando')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Editar e reenviar' })).toBeNull()
    expect(caixa().value).toBe('')
    const elemento = turno('Como foi novembro?')[0]

    await quando('pedido', { status: 202 })
    expect(g.de('POST', '/conversas')).toHaveLength(0)
    expect(turno('Como foi novembro?')).toEqual([elemento])

    await g.emitir(['turno', { pedido: 'Como foi novembro?' }], ['mensagem', { texto: 'Foi bem.' }], ['fim_turno', { motivo: 'end_turn' }])
    expect(turno('Como foi novembro?')).toEqual([elemento]) // o mesmo elemento: a entrada não anima de novo
    expect(await screen.findByText('Foi bem.')).toBeTruthy()
  })

  it('o contador não volta a zero quando o turno de verdade chega', async () => {
    const { g, quando } = gatewayLento()
    render(<Pagina inicial={null} />)
    pedir('Como foi novembro?')
    await act(async () => { await new Promise((r) => setTimeout(r, 1_100)) })
    await quando('pedido', { status: 202 })
    await g.emitir(['turno', { pedido: 'Como foi novembro?' }])
    expect(turno('Como foi novembro?')[0].textContent).toMatch(/Pensando.*[1-9] s/)
  })

  it('o envio falhou: volta ao início com o texto na caixa e o motivo', async () => {
    const { quando } = gatewayLento()
    render(<Pagina inicial={null} />)
    pedir('Como foi novembro?')
    expect(turno('Como foi novembro?')).toHaveLength(1)
    await quando('pedido', 'rede')
    expect(turno('Como foi novembro?')).toHaveLength(0)
    expect(caixa().value).toBe('Como foi novembro?')
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.getByText(/Não consegui falar com o Copiloto/)).toBeTruthy()
  })

  it('numa conversa aberta o pedido seguinte também entra na hora, uma vez só', async () => {
    const { g, quando } = gatewayLento()
    render(<Pagina inicial="c1" />)
    await g.emitir(['turno', { pedido: 'Oi' }], ['mensagem', { texto: 'Olá.' }], ['fim_turno', { motivo: 'end_turn' }])
    pedir('E a fila?')
    expect(turno('E a fila?')).toHaveLength(1)
    await quando('pedido', { status: 202 })
    await g.emitir(['turno', { pedido: 'E a fila?' }])
    expect(turno('E a fila?')).toHaveLength(1)
    expect(turno('Oi')).toHaveLength(1)
  })
})
