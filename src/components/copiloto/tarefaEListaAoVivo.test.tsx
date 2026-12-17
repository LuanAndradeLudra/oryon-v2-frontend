import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { CopilotProvider } from '@/contexts/CopilotContext'
import { copilotoApi, type ResumoDaConversa } from './api'
import { Conversa } from './Conversa'
import { CopilotoPagina } from './CopilotoPagina'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'
import { apagarRascunhos, gravarRascunho, lerRascunho } from './rascunhos'

/** Onda 5, §2.4 (rascunho), §4 (tarefa e lista ao vivo). */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'u1', tenantId: 't1', firstName: 'João', role: 'business_admin' } }) }))
vi.mock('@/hooks/useAccountState', () => ({ useModuleAccess: () => () => true }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear() })
beforeEach(() => sessionStorage.clear())

const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement
const pedir = (texto: string) => {
  fireEvent.change(caixa(), { target: { value: texto } })
  fireEvent.keyDown(caixa(), { key: 'Enter' })
}
function Pagina({ inicial = 'c1' }: { inicial?: string | null }) {
  const [id, setId] = useState(inicial)
  return <MemoryRouter><Conversa conversaId={id} aoMudarConversa={setId} aoRamificar={() => {}} /></MemoryRouter>
}
const comGateway = (responder: (c: Chamada) => Resposta) => gatewayFalso((c) => {
  const r = responder(c)
  if (r) return r
  if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
  if (c.metodo === 'GET' && c.caminho === '/franquia') return { corpo: { mes: '2026-12', usadoPct: 40, projecao: '', renova: '', esgotada: false, restantePct: 60, tarefaPct: 3, tipicoPct: { rapido: 0.1, analise: 1.3, entrega: 2, configuracao: 0.5 } } }
  return { corpo: { modo: 'perguntar', nivel: 'auto' } }
})

describe('fazer como tarefa', () => {
  it('mostra o típico e o teto da tarefa; o pedido sai com `tarefa` e o `aceitouPct` que a pessoa viu', async () => {
    const g = comGateway((c) => (c.metodo === 'POST' && c.caminho.endsWith('/pedidos') ? { status: 202 } : undefined))
    render(<Pagina />)
    fireEvent.change(caixa(), { target: { value: 'Analise todas as conversas de novembro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções do pedido' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Fazer como tarefa/ }))
    const dialogo = await screen.findByRole('alertdialog', { name: 'Fazer como tarefa' })
    expect(dialogo.textContent).toContain('até 13 minutos')
    expect(dialogo.textContent).toContain('1,3%')
    expect(dialogo.textContent).toContain('3%')
    expect(g.de('POST', '/pedidos')).toHaveLength(0) // nada sai antes de a pessoa aceitar
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Começar a tarefa' }))
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    expect(g.de('POST', '/pedidos')[0].corpo).toMatchObject({ texto: 'Analise todas as conversas de novembro', tarefa: true, aceitouPct: 3 })
    expect(caixa().value).toBe('')
  })

  it('o tempo da tarefa vem da franquia (`tarefaMinutos`); sem o campo, 13', async () => {
    comGateway((c) => (c.metodo === 'GET' && c.caminho === '/franquia' ? { corpo: { mes: '2026-12', usadoPct: 40, projecao: '', renova: '', esgotada: false, restantePct: 60, tarefaPct: 3, tarefaMinutos: 20 } } : undefined))
    render(<Pagina />)
    fireEvent.change(caixa(), { target: { value: 'Analise todas as conversas de novembro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções do pedido' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Fazer como tarefa/ }))
    const dialogo = await screen.findByRole('alertdialog', { name: 'Fazer como tarefa' })
    expect(dialogo.textContent).toContain('até 20 minutos')
  })

  it('sem o teto da franquia, a tarefa não começa', async () => {
    const g = comGateway((c) => (c.metodo === 'GET' && c.caminho === '/franquia' ? { corpo: { mes: '2026-12', usadoPct: 40, projecao: '', renova: '', esgotada: false } } : undefined))
    render(<Pagina />)
    fireEvent.change(caixa(), { target: { value: 'Analise tudo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções do pedido' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Fazer como tarefa/ }))
    const dialogo = await screen.findByRole('alertdialog', { name: 'Fazer como tarefa' })
    expect((within(dialogo).getByRole('button', { name: 'Começar a tarefa' }) as HTMLButtonElement).disabled).toBe(true)
    expect(g.de('POST', '/pedidos')).toHaveLength(0)
  })

  it('409 `tarefa_em_andamento` diz que já há uma tarefa e o texto volta à caixa', async () => {
    comGateway((c) => (c.metodo === 'POST' && c.caminho.endsWith('/pedidos') ? { status: 409, corpo: { error: 'x', codigo: 'tarefa_em_andamento' } } : undefined))
    render(<Pagina />)
    fireEvent.change(caixa(), { target: { value: 'Analise tudo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções do pedido' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Fazer como tarefa/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Começar a tarefa' }))
    expect(await screen.findByText(/já tem uma tarefa em andamento/)).toBeTruthy()
    expect(caixa().value).toBe('Analise tudo')
  })

  it('o pedido que parou no limite de consultas oferece "Continuar como tarefa"', async () => {
    const g = comGateway((c) => (c.metodo === 'POST' && c.caminho.endsWith('/pedidos') ? { status: 202 } : undefined))
    render(<Pagina />)
    await g.emitir(['turno', { pedido: 'Analise tudo' }], ['mensagem', { texto: 'Li parte.' }], ['fim_turno', { motivo: 'end_turn', freio: 'consultas', aviso: 'Este pedido chegou ao limite de consultas.' }])
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar como tarefa' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Começar a tarefa' }))
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    expect(g.de('POST', '/pedidos')[0].corpo).toMatchObject({ texto: 'Continue de onde parou.', tarefa: true, aceitouPct: 3 })
  })
})

describe('a lista ao vivo', () => {
  const conversa = (id: string, titulo: string, extra: Partial<ResumoDaConversa> = {}): ResumoDaConversa => ({ id, nivel: 'auto', estado: 'livre', titulo, atualizadaEm: '2026-12-01T12:00:00.000Z', ...extra })

  it('o evento `conversa` muda o estado da linha sem recarregar a lista', async () => {
    const g = gatewayFalso((c) => {
      if (c.metodo === 'GET' && c.caminho === '/conversas/esperando') return { corpo: { conversas: [] } }
      if (c.metodo === 'GET' && c.caminho === '/conversas') return { corpo: { conversas: [conversa('c1', 'Novembro')], proximo: null } }
      if (c.caminho === '/propostas') return { corpo: { propostas: [] } }
      return { corpo: {} }
    })
    render(<MemoryRouter initialEntries={['/copilot?aba=pendencias']}><CopilotProvider><CopilotoPagina /></CopilotProvider></MemoryRouter>)
    await screen.findByText('Novembro')
    const listas = g.de('GET', '/conversas').length
    await g.emitirNaLista('conversa', { id: 'c1', estado: 'trabalhando', esperando: false, tarefa: true })
    expect(await screen.findByText('Tarefa')).toBeTruthy()
    await g.emitirNaLista('conversa', { id: 'c1', estado: 'livre', esperando: true, tarefa: false })
    await waitFor(() => expect(screen.queryByText('Tarefa')).toBeNull())
    expect(screen.getByLabelText('esperando você')).toBeTruthy()
    expect(g.de('GET', '/conversas')).toHaveLength(listas)
  })

  it('uma conversa que a lista não tem pede a lista de novo', async () => {
    let pagina = [conversa('c1', 'Novembro')]
    const g = gatewayFalso((c) => {
      if (c.metodo === 'GET' && c.caminho === '/conversas/esperando') return { corpo: { conversas: [] } }
      if (c.metodo === 'GET' && c.caminho === '/conversas') return { corpo: { conversas: pagina, proximo: null } }
      if (c.caminho === '/propostas') return { corpo: { propostas: [] } }
      return { corpo: {} }
    })
    render(<MemoryRouter initialEntries={['/copilot?aba=pendencias']}><CopilotProvider><CopilotoPagina /></CopilotProvider></MemoryRouter>)
    await screen.findByText('Novembro')
    pagina = [conversa('c9', 'Conversa de outra aba'), conversa('c1', 'Novembro')]
    await g.emitirNaLista('conversa', { id: 'c9', estado: 'trabalhando', esperando: false, tarefa: false })
    expect(await screen.findByText('Conversa de outra aba')).toBeTruthy()
  })
})

describe('o rascunho da caixa', () => {
  it('fica por conversa neste navegador, volta ao reabrir e nunca vai ao servidor', async () => {
    const g = comGateway(() => undefined)
    const a = render(<Pagina inicial="c1" />)
    fireEvent.change(caixa(), { target: { value: 'Estava escrevendo isto' } })
    expect(sessionStorage.getItem('copiloto:rascunho:c1')).toBe('Estava escrevendo isto')
    a.unmount()
    render(<Pagina inicial="c1" />)
    expect(caixa().value).toBe('Estava escrevendo isto')
    // Outra conversa tem o próprio rascunho.
    const b = render(<Pagina inicial="c2" />)
    expect(screen.getAllByRole('combobox').at(-1)).toHaveProperty('value', '')
    b.unmount()
    expect(g.chamadas.filter((c) => c.metodo !== 'GET').every((c) => !JSON.stringify(c.corpo).includes('Estava escrevendo'))).toBe(true)
  })

  it('enviar apaga o rascunho', async () => {
    comGateway((c) => (c.metodo === 'POST' && c.caminho.endsWith('/pedidos') ? { status: 202 } : undefined))
    render(<Pagina />)
    pedir('Como foi novembro?')
    await waitFor(() => expect(sessionStorage.getItem('copiloto:rascunho:c1')).toBeNull())
  })

  it('o rascunho de outra pessoa ou de outra empresa não aparece, e sai no logout', () => {
    gravarRascunho('t1:u1', 'c1', 'texto da Ana')
    expect(lerRascunho('t1:u1', 'c1')).toBe('texto da Ana')
    expect(lerRascunho('t2:u1', 'c1')).toBe('') // outra empresa
    expect(sessionStorage.getItem('copiloto:rascunho:c1')).toBeNull()
    gravarRascunho('t2:u1', 'c1', 'outro texto')
    apagarRascunhos()
    expect(lerRascunho('t2:u1', 'c1')).toBe('')
  })

  it('o logout limpa os rascunhos (a limpeza da sessão os apaga)', async () => {
    const { limparSessao } = await import('@/lib/limpezaDaSessao')
    gravarRascunho('t1:u1', 'c1', 'texto da Ana')
    limparSessao()
    expect(sessionStorage.getItem('copiloto:rascunho:c1')).toBeNull()
  })

  it('texto em branco ou grande demais não é guardado', () => {
    gravarRascunho('t1:u1', 'c1', '   ')
    expect(sessionStorage.getItem('copiloto:rascunho:c1')).toBeNull()
    gravarRascunho('t1:u1', 'c1', 'x'.repeat(20_001))
    expect(sessionStorage.getItem('copiloto:rascunho:c1')).toBeNull()
  })
})

describe('a API da lista ao vivo e da fila', () => {
  it('as rotas são as do contrato', async () => {
    const g = gatewayFalso(() => ({ status: 204 }))
    await copilotoApi.tirarDaFila('c1', 'f1')
    await copilotoApi.proximoDaFila('c1')
    expect(g.chamadas.map((c) => `${c.metodo} ${c.caminho}`)).toEqual(['DELETE /conversas/c1/fila/f1', 'POST /conversas/c1/fila/proximo'])
  })
})
