import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Conversa } from '../Conversa'
import { gatewayFalso } from '../gatewayFalso'

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => vi.unstubAllGlobals())

const CERCA = '```bloco\n{}\n```'
const MENSAGEM = { texto: CERCA, blocos: [{ inicio: 0, fim: CERCA.length, estado: 'ok', bloco: { tipo: 'acoes', itens: [{ rotulo: 'Etiquetar', pedido: 'Etiquete quem respondeu.' }] } }] }
const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement

function conversa() {
  const g = gatewayFalso((c) => {
    if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return { status: 202 }
    if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
    return { corpo: { modo: 'perguntar', nivel: 'auto' } }
  })
  render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} /></MemoryRouter>)
  return g
}

describe('o botão de um bloco de ações, na conversa', () => {
  it('manda o pedido como fala da pessoa', async () => {
    const g = conversa()
    await g.emitir(['turno', { pedido: 'E agora?' }], ['mensagem', MENSAGEM], ['fim_turno', { motivo: 'end_turn' }])
    fireEvent.click(await screen.findByRole('button', { name: 'Etiquetar' }))
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    expect(JSON.stringify(g.de('POST', '/pedidos')[0].corpo)).toContain('Etiquete quem respondeu.')
  })

  it('com uma decisão aberta, o botão espera: o clique viraria a resposta dela', async () => {
    const g = conversa()
    await g.emitir(['turno', { pedido: 'E agora?' }], ['mensagem', MENSAGEM], ['fim_turno', { motivo: 'end_turn' }],
      ['turno', { pedido: 'Outro' }], ['pergunta', { perguntaId: 'p1', perguntas: [{ pergunta: 'Qual período?', opcoes: [{ texto: 'Novembro' }, { texto: 'Dezembro' }] }] }])
    expect(await screen.findByText('Qual período?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Etiquetar' })).toBeDisabled()
  })

  it('se o Copiloto leu conteúdo de fora, o pedido vai para a caixa, sem apagar o rascunho, e a pessoa envia', async () => {
    const g = conversa()
    await g.emitir(['turno', { pedido: 'E agora?' }], ['contaminada', {}], ['mensagem', MENSAGEM], ['fim_turno', { motivo: 'end_turn' }])
    fireEvent.change(caixa(), { target: { value: 'Meu rascunho' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Etiquetar' }))
    expect(caixa().value).toBe('Meu rascunho\nEtiquete quem respondeu.')
    expect(g.de('POST', '/pedidos')).toHaveLength(0)
  })
})
