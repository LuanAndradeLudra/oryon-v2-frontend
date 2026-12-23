import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Conversa } from './Conversa'
import { gatewayFalso } from './gatewayFalso'

/**
 * Ajustes de 22/12. A tela inicial é um conjunto só (saudação, o que espera a pessoa, a caixa e as tarefas prontas), com o
 * aviso de erro no rodapé. E o texto que um botão põe na caixa leva o teclado junto: antes o foco ficava no botão, o Enter
 * clicava nele de novo e o texto era colado outra vez na linha de baixo, sem enviar.
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', tenantId: 't1', firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: { waitingCount: 12, unassignedCount: 0, conversationsResolvedToday: 0 } }) } }))

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement
const gateway = () => gatewayFalso((c) => {
  if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return { status: 202, corpo: { classe: 'simples', agente: 'rapido' } }
  if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
  return { corpo: { modo: 'perguntar', nivel: 'auto' } }
})

describe('a tela inicial', () => {
  it('saudação, o que espera a pessoa numa linha, e o aviso de erro uma vez só', async () => {
    gateway()
    render(<MemoryRouter><Conversa conversaId={null} aoMudarConversa={() => {}} paraVoce={3} /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/João$/)
    const linha = screen.getByRole('list', { name: 'Agora na conta' })
    expect(linha.textContent).toContain('3 decisões esperam você')
    await waitFor(() => expect(linha.textContent).toContain('12 conversas esperando resposta'))
    expect(linha.textContent).not.toContain('resolvida')
    expect(screen.getAllByText(/O Copiloto pode errar/)).toHaveLength(1)
  })

  it('uma decisão só: no singular', () => {
    gateway()
    render(<MemoryRouter><Conversa conversaId={null} aoMudarConversa={() => {}} paraVoce={1} /></MemoryRouter>)
    expect(screen.getByRole('list', { name: 'Agora na conta' }).textContent).toContain('1 decisão espera você')
  })

  it('a tarefa pronta põe o texto na caixa com o teclado nela, e o Enter envia', async () => {
    // As tarefas do começo mudam com a hora e o dia (comecoPessoal.ts): numa manhã de terça, a fila está entre elas.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T09:00:00-03:00') })
    const g = gateway()
    render(<MemoryRouter><Conversa conversaId={null} aoMudarConversa={() => {}} /></MemoryRouter>)
    const tarefa = screen.getByRole('button', { name: 'Fila de atendimento' })
    tarefa.focus()
    fireEvent.click(tarefa)
    expect(caixa().value).toMatch(/^Quem está esperando resposta agora/)
    expect(document.activeElement).toBe(caixa())
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    expect(g.de('POST', '/pedidos')[0].corpo.texto).toMatch(/^Quem está esperando resposta agora/)
    vi.useRealTimers()
  })
})

describe('o botão da resposta, numa conversa que leu conteúdo de fora', () => {
  it('o pedido vai para a caixa uma vez só, o teclado vai junto e o Enter envia', async () => {
    const g = gateway()
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} /></MemoryRouter>)
    await g.emitir(
      ['turno', { pedido: 'E se eu vender mais?' }],
      ['contaminada', {}],
      ['mensagem', { texto: 'Comece pelas clientes de outubro.\n\n<button pedido="Liste as clientes de outubro">Ver as clientes</button>', ui: { v: 1 } }],
      ['fim_turno', { motivo: 'end_turn' }],
    )
    const botao = await screen.findByRole('button', { name: 'Ver as clientes' }, { timeout: 4_000 })
    botao.focus()
    fireEvent.click(botao)
    await waitFor(() => expect(caixa().value).toBe('Liste as clientes de outubro'))
    expect(document.activeElement).toBe(caixa())
    // Outro clique no mesmo botão não cola o pedido de novo.
    fireEvent.click(botao)
    expect(caixa().value).toBe('Liste as clientes de outubro')
    expect(g.de('POST', '/pedidos')).toHaveLength(0)
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    expect(g.de('POST', '/pedidos')[0].corpo.texto).toBe('Liste as clientes de outubro')
  })
})
