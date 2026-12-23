// O painel de atividade dentro da conversa: quando abre sozinho, quando não, e o que sobra na conversa depois.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Conversa } from './Conversa'
import { gatewayFalso } from './gatewayFalso'

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))
beforeEach(() => localStorage.clear())
/** Os bastidores da conversa (23/12): um botão só no topo, com o menu dos painéis. */
const nosBastidores = (item: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Bastidores da conversa' }))
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: new RegExp(`^${item}`) }))
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('dentro da conversa', () => {
  const abrirConversa = async (largo: boolean) => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: largo && q.includes('min-width'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }))
    const g = gatewayFalso((c) => (c.metodo === 'GET' && c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} /></MemoryRouter>)
    return g
  }
  const painel = () => screen.queryByRole('region', { name: 'O que o Copiloto fez' })
  const abrirComTopo = async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('min-width'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }))
    const g = gatewayFalso((c) => (c.metodo === 'GET' && c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} cabecalho={{ recentes: [], aoEscolher: vi.fn(), aoNova: vi.fn() }} /></MemoryRouter>)
    return g
  }
  it('abre sozinho no pedido ao vivo com espaço ao lado; fechado, não volta sozinho, e o botão reabre', async () => {
    const g = await abrirConversa(true)
    await g.emitir(['turno', { pedido: 'Pesquise', agente: 'avancado' }])
    await g.emitir(['atividade', { usoId: 'u', o: 'busca', texto: 'clínicas' }])
    expect(painel()).toBeTruthy()
    fireEvent.click(within(painel()!).getByRole('button', { name: 'Fechar' }))
    await g.emitir(['atividade', { usoId: 'u', o: 'lendo', url: 'https://a.com/x' }])
    await vi.waitFor(() => expect(painel()).toBeNull())
    fireEvent.click(await screen.findByRole('button', { name: 'Lendo a.com' }))
    expect(painel()).toBeTruthy()
    await g.emitir(['mensagem', { texto: 'Pronto.' }])
    await g.emitir(['fim_turno', { motivo: 'end_turn' }])
    expect(screen.getByRole('button', { name: '1 fonte' })).toBeTruthy()
  })
  it('o pedido que passa de 10 s abre o painel sozinho, mesmo sem internet (23/12)', async () => {
    const g = await abrirConversa(true)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    try {
      await g.emitir(['turno', { pedido: 'Monte a análise do mês' }], ['ferramenta', { id: 'u1', nome: 'consultar_metricas', rotulo: 'Consultou as métricas', icone: 'dados' }])
      expect(painel()).toBeNull()
      await act(async () => { vi.advanceTimersByTime(10_500) })
      expect(painel()).toBeTruthy()
    } finally { vi.useRealTimers() }
  })
  it('os bastidores avisam: a pílula do que ele faz agora abre o painel daquilo (23/12)', async () => {
    const g = await abrirComTopo()
    localStorage.setItem('copiloto:atividade-abre-sozinha', '0')
    await g.emitir(['turno', { pedido: 'Como está a fila?' }], ['ferramenta', { id: 'u1', nome: 'consultar_metricas', rotulo: 'Consultou as métricas', icone: 'dados' }])
    await vi.waitFor(() => expect(document.querySelector('.c5-bast-aberta .c5-bast-status')?.textContent).toContain('Consultando as métricas'))
    fireEvent.click(document.querySelector('.c5-bast-aberta .c5-bast-status')!)
    expect(painel()).toBeTruthy()
    // Com a atividade aberta, a pílula some; no fim do pedido também.
    expect(document.querySelector('.c5-bast-aberta')).toBeNull()
  })

  it('os bastidores avisam: o que mudou no ambiente aparece ao lado do botão, com o ponto até ser visto; a dica aparece uma vez (23/12)', async () => {
    const g = await abrirComTopo()
    await g.emitir(['turno', { pedido: 'Guarde o horário' }], ['memoria', { acao: 'proposta', id: 'm1', titulo: 'Horário de atendimento', escopo: 'empresa', tipoDoItem: 'regra', conteudo: '8h às 18h' }], ['fim_turno', { motivo: 'end_turn' }])
    await vi.waitFor(() => expect(document.querySelector('.c5-bast-aberta .c5-bast-status')?.textContent).toBe('Propôs para a memória: Horário de atendimento'))
    expect(document.querySelector('.c5-bastidores-ponto.c5-novo')).toBeTruthy()
    // A dica da primeira vez, depois do primeiro pedido pronto; o "Entendi" a guarda.
    const dica = screen.getByRole('note')
    fireEvent.click(within(dica).getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByRole('note')).toBeNull()
    expect(localStorage.getItem('copiloto:dica-dos-bastidores')).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: 'Bastidores da conversa' }))
    expect(screen.getByRole('menuitemcheckbox', { name: /^Ambiente/ }).textContent).toContain('novo')
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /^Ambiente/ }))
    await vi.waitFor(() => expect(document.querySelector('.c5-bastidores-ponto.c5-novo')).toBeNull())
    expect(document.querySelector('.c5-bast-aberta')).toBeNull()
  })

  it('trocar o raciocínio pela caixa avisa nos bastidores; ao carregar a conversa, não (23/12)', async () => {
    const g = await abrirComTopo()
    await g.emitir(['turno', { pedido: 'Oi' }], ['mensagem', { texto: 'Olá.' }], ['fim_turno', { motivo: 'end_turn' }])
    expect(document.querySelector('.c5-bast-aberta')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Raciocínio:/ }))
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /Avançado/ }))
    await vi.waitFor(() => expect(document.querySelector('.c5-bast-aberta .c5-bast-status')?.textContent).toBe('Raciocínio: Avançado'))
    expect(document.querySelector('.c5-bastidores-ponto.c5-novo')).toBeTruthy()
  })

  it('o ambiente abre pelo topo, fecha a atividade, e a atividade o fecha de volta (23/12)', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('min-width'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }))
    const g = gatewayFalso((c) => (c.metodo === 'GET' && c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} cabecalho={{ recentes: [], aoEscolher: vi.fn(), aoNova: vi.fn() }} /></MemoryRouter>)
    await g.emitir(['turno', { pedido: 'Como está a fila?' }], ['mensagem', { texto: 'Tudo certo.' }], ['fim_turno', { motivo: 'end_turn' }])
    const ambiente = () => screen.queryByRole('region', { name: 'O que está valendo nesta conversa' })
    nosBastidores('Atividade')
    expect(painel()).toBeTruthy()
    nosBastidores('Ambiente')
    expect(await screen.findByRole('radiogroup', { name: 'Raciocínio' })).toBeTruthy()
    await vi.waitFor(() => expect(painel()).toBeNull())
    expect(ambiente()).toBeTruthy()
    nosBastidores('Atividade')
    expect(painel()).toBeTruthy()
    await vi.waitFor(() => expect(ambiente()).toBeNull())
  })
  it('o botão do topo abre e fecha a atividade do último pedido, mesmo sem internet (23/12)', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('min-width'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }))
    const g = gatewayFalso((c) => (c.metodo === 'GET' && c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} cabecalho={{ recentes: [], aoEscolher: vi.fn(), aoNova: vi.fn() }} /></MemoryRouter>)
    await g.emitir(['turno', { pedido: 'Como está a fila?' }], ['mensagem', { texto: 'Tudo certo.' }], ['fim_turno', { motivo: 'end_turn' }])
    expect(painel()).toBeNull()
    nosBastidores('Atividade')
    expect(painel()).toBeTruthy()
    nosBastidores('Atividade')
    await vi.waitFor(() => expect(painel()).toBeNull())
  })
  it('fechar o que a resposta abriu volta à conversa; e a pesquisa seguinte abre o painel dela', async () => {
    const g = await abrirConversa(true)
    await g.emitir(['turno', { pedido: 'Pesquise', agente: 'avancado' }], ['atividade', { usoId: 'u', o: 'lendo', url: 'https://a.com/x' }])
    expect(within(painel()!).getByRole('link', { name: /a\.com/ })).toBeTruthy()
    await g.emitir(['arquivo', { id: 'p1', nome: 'relatorio.pdf', mime: 'application/pdf', tamanho: 500 }], ['fim_turno', { motivo: 'end_turn' }])
    fireEvent.click((await screen.findAllByRole('button', { name: /relatorio/ }))[0])
    await vi.waitFor(() => expect(painel()).toBeNull())
    fireEvent.keyDown(window, { key: 'Escape' })
    await new Promise((r) => setTimeout(r, 400))
    expect(painel()).toBeNull()
    await g.emitir(['turno', { pedido: 'Outra', agente: 'avancado' }], ['atividade', { usoId: 'v', o: 'lendo', url: 'https://b.com/y' }])
    expect(within(painel()!).getByRole('link', { name: /b\.com/ })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    await vi.waitFor(() => expect(painel()).toBeNull())
  })
  it('na tela estreita, só a linha: o painel não cobre a conversa sem a pessoa pedir', async () => {
    const g = await abrirConversa(false)
    await g.emitir(['turno', { pedido: 'Pesquise', agente: 'avancado' }])
    await g.emitir(['atividade', { usoId: 'u', o: 'busca', texto: 'clínicas' }])
    expect(painel()).toBeNull()
    expect(screen.getByRole('button', { name: 'Buscando “clínicas”' })).toBeTruthy()
  })
})
