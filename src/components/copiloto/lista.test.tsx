import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CopilotProvider } from '@/contexts/CopilotContext'
import { copilotoApi, type ResumoDaConversa } from './api'
import { Busca } from './Busca'
import { Conversa } from './Conversa'
import { CopilotoPagina } from './CopilotoPagina'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/** Contrato da onda 2, §5: a lista vem por páginas (cursor), a busca é no servidor e "Esperando você" vem inteiro. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { firstName: 'João', role: 'business_admin' } }) }))
vi.mock('@/hooks/useAccountState', () => ({ useModuleAccess: () => () => true }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => vi.unstubAllGlobals())

const ANTIGA = '2026-11-01T12:00:00.000Z'
const conversa = (id: string, titulo: string, extra: Partial<ResumoDaConversa> = {}): ResumoDaConversa => ({ id, nivel: 'auto', estado: 'livre', titulo, atualizadaEm: ANTIGA, ...extra })

/** O gateway da página: a lista por cursor, as que esperam e o mínimo do resto. */
function gatewayDaPagina(paginas: Record<string, { conversas: ResumoDaConversa[]; proximo: string | null }>, esperando: ResumoDaConversa[] | 'falha' = [], outras?: (c: Chamada) => Resposta) {
  return gatewayFalso((c) => {
    if (c.metodo === 'GET' && c.caminho === '/conversas/esperando') return esperando === 'falha' ? { status: 404, corpo: {} } : { corpo: { conversas: esperando } }
    if (c.metodo === 'GET' && c.caminho === '/conversas') return { corpo: paginas[c.consulta.cursor ?? ''] ?? { conversas: [], proximo: null } }
    if (c.caminho === '/propostas') return { corpo: { propostas: [] } }
    return outras?.(c) ?? { corpo: {} }
  })
}
const abrirPagina = () => render(<MemoryRouter initialEntries={['/copilot?aba=pendencias']}><CopilotProvider><CopilotoPagina /></CopilotProvider></MemoryRouter>)
const barra = () => within(screen.getByRole('navigation', { name: 'Conversas' }))

describe('a lista de conversas por páginas', () => {
  it('a API manda cursor, busca e limite; sem `proximo` (gateway antigo), não há mais páginas', async () => {
    const g = gatewayFalso(() => ({ corpo: { conversas: [conversa('c1', 'Novembro')] } }))
    const pagina = await copilotoApi.conversas({ cursor: 'abc', busca: 'novembro' })
    expect(g.chamadas[0].consulta).toEqual({ limite: '30', cursor: 'abc', busca: 'novembro' })
    expect(pagina).toEqual({ conversas: [conversa('c1', 'Novembro')], proximo: null })
  })

  it('"Mostrar mais" traz a página seguinte pelo cursor e some quando acaba', async () => {
    const g = gatewayDaPagina({
      '': { conversas: [conversa('c1', 'Fila de hoje')], proximo: 'p2' },
      p2: { conversas: [conversa('c2', 'Campanha de outubro')], proximo: null },
    })
    abrirPagina()
    await screen.findByText('Fila de hoje')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }))
    expect(await barra().findByText('Campanha de outubro')).toBeTruthy()
    expect(g.de('GET', '/conversas').map((c) => c.consulta.cursor)).toEqual([undefined, 'p2'])
    expect(screen.queryByRole('button', { name: 'Mostrar mais' })).toBeNull()
  })

  it('"Mostrar mais" com uma conversa repetida entre as páginas não a mostra duas vezes', async () => {
    gatewayDaPagina({
      '': { conversas: [conversa('c1', 'Fila de hoje')], proximo: 'p2' },
      p2: { conversas: [conversa('c1', 'Fila de hoje'), conversa('c2', 'Campanha de outubro')], proximo: null },
    })
    abrirPagina()
    await screen.findByText('Fila de hoje')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }))
    await barra().findByText('Campanha de outubro')
    expect(barra().getAllByText('Fila de hoje')).toHaveLength(1)
  })

  it('recarregar depois de "Mostrar mais" não esconde a conversa que saiu da primeira página', async () => {
    const paginas = {
      '': { conversas: [conversa('c1', 'Fila de hoje'), conversa('c2', 'Segunda da fila')], proximo: 'p2' },
      p2: { conversas: [conversa('c3', 'Campanha de outubro')], proximo: null },
    }
    gatewayDaPagina(paginas)
    abrirPagina()
    await screen.findByText('Fila de hoje')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }))
    await barra().findByText('Campanha de outubro')
    // Nasce uma conversa: a primeira página agora é [c0, c1] e a c2 cai fora dela.
    paginas[''] = { conversas: [conversa('c0', 'Conversa nova'), conversa('c1', 'Fila de hoje')], proximo: 'p2' }
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await barra().findByText('Conversa nova')
    expect(barra().getByText('Segunda da fila')).toBeTruthy()
    expect(barra().getAllByText('Fila de hoje')).toHaveLength(1)
  })

  it('"Esperando você" conta e mostra todas as que esperam, mesmo fora da primeira página', async () => {
    gatewayDaPagina({ '': { conversas: [conversa('c1', 'Fila de hoje')], proximo: 'p2' } }, [conversa('c9', 'Aprovar a campanha', { esperando: true }), conversa('c8', 'Etiquetar leads', { esperando: true })])
    abrirPagina()
    expect(await screen.findByText('Aprovar a campanha')).toBeTruthy()
    expect(screen.getByText('Etiquetar leads')).toBeTruthy()
    await waitFor(() => expect(within(screen.getByRole('button', { name: /Esperando você/ })).getByText('2')).toBeTruthy())
  })

  it('sem a rota das que esperam, usa as da lista', async () => {
    gatewayDaPagina({ '': { conversas: [conversa('c1', 'Fila de hoje', { esperando: true })], proximo: null } }, 'falha')
    abrirPagina()
    await waitFor(() => expect(within(screen.getByRole('button', { name: /Esperando você/ })).getByText('1')).toBeTruthy())
  })

  it('apagar diz que todas as versões da conversa saem juntas', async () => {
    gatewayDaPagina({ '': { conversas: [conversa('c1', 'Fila de hoje', { versoes: 3 })], proximo: null } })
    abrirPagina()
    await screen.findByText('Fila de hoje')
    fireEvent.click(screen.getByRole('button', { name: 'Opções da conversa Fila de hoje' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Apagar' }))
    expect(await screen.findByText(/sai da sua lista com as 3 versões/)).toBeTruthy()
  })
})

describe('apagar pelo título da conversa aberta', () => {
  it('uma versão antiga, fora da lista: usa as versões que a conversa já carregou e a contagem chega ao diálogo', async () => {
    gatewayFalso((c) => (c.caminho.endsWith('/versoes') ? { corpo: { versoes: [{ seq: 1, ids: ['c1', 'c1b', 'c1c'], atual: 0 }] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
    const pedirApagar = vi.fn()
    const acoes = { renomear: vi.fn(async () => {}), fixar: vi.fn(async () => {}), pedirApagar }
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} titulo="Fila de hoje" cabecalho={{ recentes: [], aoEscolher: vi.fn(), aoNova: vi.fn(), acoes }} /></MemoryRouter>)
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/conversas/c1/versoes'), expect.anything()))
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    fireEvent.click(screen.getByRole('button', { name: /Fila de hoje/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Apagar conversa' }))
    expect(pedirApagar).toHaveBeenCalledWith('c1', 'Fila de hoje', 3, undefined)
  })
})

describe('a busca', () => {
  const abrirBusca = (recentes: ResumoDaConversa[]) => render(<Busca aberta aoFechar={vi.fn()} conversas={recentes} aoAbrir={vi.fn()} acoes={[]} />)
  const digitar = (q: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Buscar conversas e ações' }), { target: { value: q } })

  it('procura no servidor (título e pedidos), não só nas que estão na lista', async () => {
    const g = gatewayFalso((c) => (c.consulta.busca === 'novembro' ? { corpo: { conversas: [conversa('c7', 'Resumo do mês passado')], proximo: null } } : { corpo: { conversas: [], proximo: null } }))
    abrirBusca([conversa('c1', 'Fila de hoje')])
    expect(screen.getByText('Fila de hoje')).toBeTruthy()
    digitar('novembro')
    expect(await screen.findByText('Resumo do mês passado')).toBeTruthy()
    expect(screen.queryByText('Fila de hoje')).toBeNull()
    expect(g.de('GET', '/conversas').map((c) => c.consulta.busca)).toEqual(['novembro'])
  })

  it('espera a pessoa parar de digitar: uma busca só', async () => {
    const g = gatewayFalso(() => ({ corpo: { conversas: [], proximo: null } }))
    abrirBusca([])
    await act(async () => { digitar('n'); digitar('no'); digitar('nov') })
    expect(await screen.findByText(/Nada encontrado/)).toBeTruthy()
    expect(g.de('GET', '/conversas').map((c) => c.consulta.busca)).toEqual(['nov'])
  })

  it('a resposta velha, que chega depois da nova, não aparece', async () => {
    let soltar: (r: Resposta) => void = () => {}
    const velha = new Promise<Resposta>((resolver) => { soltar = resolver })
    gatewayFalso((c) => (c.consulta.busca === 'nov' ? velha : { corpo: { conversas: [conversa('c2', 'Resumo de novembro')], proximo: null } }))
    abrirBusca([])
    digitar('nov')
    await act(async () => { await new Promise((r) => setTimeout(r, 300)) })
    digitar('novembro')
    expect(await screen.findByText('Resumo de novembro')).toBeTruthy()
    await act(async () => { soltar({ corpo: { conversas: [conversa('c9', 'Resposta velha')], proximo: null } }); await new Promise((r) => setTimeout(r, 0)) })
    expect(screen.queryByText('Resposta velha')).toBeNull()
    expect(screen.getByText('Resumo de novembro')).toBeTruthy()
  })

  it('falha na busca: diz que não deu', async () => {
    gatewayFalso(() => ({ status: 500, corpo: {} }))
    abrirBusca([])
    digitar('novembro')
    expect(await screen.findByText('Não deu para buscar agora. Tente de novo em instantes.')).toBeTruthy()
  })
})
