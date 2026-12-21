// O painel de atividade (docs/copiloto-v2/painel-de-atividade): os eventos do gateway, a linha viva, o painel e as fontes.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventoDaTrilha } from './api'
import { agoraNaInternet, aplicarAtividade, atividadeAbreSozinha, fontesDaInternet, guardarAtividadeSozinha, resumoDaInternet, sitesDaInternet, type AtividadeNaInternet } from './atividadeWeb'
import { aplicarEvento, estadoVazio, internetViva, type EstadoDaConversa } from './estado'
import { BotaoDasFontes, IconeDoSite, LinhaDaInternet, PainelDeAtividade } from './PainelDeAtividade'

const api = vi.hoisted(() => ({ icone: vi.fn(), baixarCaptura: vi.fn() }))
vi.mock('./api', async (real) => ({ ...(await real<typeof import('./api')>()), copilotoApi: api }))
beforeEach(() => {
  vi.clearAllMocks()
  api.icone.mockResolvedValue(null)
  api.baixarCaptura.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
  URL.createObjectURL = vi.fn(() => 'blob:foto')
  URL.revokeObjectURL = vi.fn()
  localStorage.clear()
})
afterEach(cleanup)

let seq = 0
const ev = (tipo: string, d: Record<string, unknown>): EventoDaTrilha => ({ seq: ++seq, tipo, em: '2026-12-21T12:00:00Z', ...d }) as EventoDaTrilha
const web = (o: string, d: Record<string, unknown> = {}, usoId = 'u1') => ev('atividade', { usoId, o, ...d })
const juntar = (...evs: EventoDaTrilha[]): AtividadeNaInternet => evs.reduce<AtividadeNaInternet | undefined>(aplicarAtividade, undefined)!
const PESQUISA = () => juntar(
  web('busca', { id: 'b1', texto: 'IA na saúde' }), web('achou', { id: 'b1', paginas: [{ url: 'https://cetic.br/a', titulo: 'TIC Saúde' }, { url: 'https://www.b.com/guia-de-precos.html', titulo: '' }] }),
  web('lendo', { url: 'https://cetic.br/a' }),
)
const doPedido = (...evs: Array<() => EventoDaTrilha>): EstadoDaConversa => [() => ev('turno', { pedido: 'x', agente: 'avancado' }), ...evs].reduce((e, criar) => aplicarEvento(e, criar()), estadoVazio())

describe('os eventos viram etapas', () => {
  it('a página achada e depois lida é uma só, com o título da busca; a fonte é a lida', () => {
    const a = PESQUISA()
    expect(a.etapas).toHaveLength(1)
    expect(a.etapas[0]).toMatchObject({ fase: 'leitura', buscas: ['IA na saúde'], paginas: [{ dominio: 'b.com', lida: false }, { dominio: 'cetic.br', titulo: 'TIC Saúde', lida: true }] })
    expect([agoraNaInternet(a.etapas[0]), resumoDaInternet(a), sitesDaInternet(a, 5)]).toEqual(['Lendo cetic.br', '1 fonte', ['cetic.br']])
  })
  it('sem página lida, valem as achadas; endereço torto e evento desconhecido não entram', () => {
    const a = juntar(web('busca', { texto: 'x' }), web('achou', { paginas: [{ url: 'javascript:alert(1)', titulo: 'a' }, { url: 'https://a.com/1' }, null, 7] }), web('nada'), ev('atividade', { o: 'busca', texto: 'sem uso' }))
    expect(fontesDaInternet(a).map((p) => p.url)).toEqual(['https://a.com/1'])
    expect(a.etapas).toHaveLength(1)
  })
  it('o mapa soma os lotes e nunca anda para trás; o visual guarda só cor de verdade', () => {
    const p = (i: number) => ({ url: `https://s.com/${i}`, titulo: `P${i}` })
    const a = juntar(web('mapa', { dominio: 's.com', lidas: 2, de: 60, paginas: [p(1), p(2)] }), web('mapa', { dominio: 's.com', lidas: 3, de: 12, paginas: [p(2), p(3)] }))
    expect(a.etapas[0]).toMatchObject({ lidas: 3, de: 12, fim: false, paginas: [{ titulo: 'P1' }, { titulo: 'P2' }, { titulo: 'P3' }] })
    expect([agoraNaInternet(a.etapas[0]), resumoDaInternet(a)]).toEqual(['Lendo s.com · 3 de 12 páginas', '3 páginas de s.com'])
    const v = juntar(web('visual', { dominio: 's.com', fim: true, cores: ['#5c8360', 'red;x', 3], capturas: [{ id: 'c1', tela: 'celular' }, {}] }))
    expect(v.etapas[0]).toMatchObject({ cores: ['#5c8360'], capturas: [{ id: 'c1', tela: 'celular' }] })
    expect(resumoDaInternet(v)).toBe('1 site analisado')
  })
  it('viva só enquanto a internet é o passo de agora', () => {
    const t = (e: EstadoDaConversa) => internetViva(e.turnos[0])
    const lendo = doPedido(() => web('busca', { texto: 'x' }))
    expect(t(lendo)).toBe(true)
    expect(t(aplicarEvento(lendo, ev('mensagem', { texto: 'Achei' })))).toBe(false)
    expect(t(aplicarEvento(lendo, web('numeros', { achados: 3, faltam: [], semAbrir: 0 })))).toBe(false)
    expect(t(aplicarEvento(lendo, ev('fim_turno', { motivo: 'end_turn' })))).toBe(false)
    expect(t(doPedido())).toBe(false)
  })
})

describe('na conversa', () => {
  it('a linha diz o que ele faz agora e abre o painel; no fim, o botão das fontes', () => {
    const abrir = vi.fn()
    const { rerender } = render(<LinhaDaInternet a={PESQUISA()} viva aberta={false} aoAbrir={abrir} />)
    fireEvent.click(screen.getByRole('button', { name: 'Lendo cetic.br' }))
    expect(abrir).toHaveBeenCalled()
    rerender(<BotaoDasFontes a={PESQUISA()} aberta aoAbrir={abrir} />)
    expect(screen.getByRole('button', { name: '1 fonte' }).getAttribute('aria-expanded')).toBe('true')
  })
  it('o ícone vem do gateway, um pedido por site; sem ícone, o globo', async () => {
    api.icone.mockResolvedValueOnce(new Blob(['p'], { type: 'image/png' }))
    const { container } = render(<><IconeDoSite dominio="umsite.com" /><IconeDoSite dominio="umsite.com" /><IconeDoSite dominio="semicone.com" /></>)
    await vi.waitFor(() => expect(container.querySelectorAll('img')).toHaveLength(2))
    expect(container.querySelectorAll('svg')).toHaveLength(1)
    expect(api.icone.mock.calls.map(([d]) => d)).toEqual(['umsite.com', 'semicone.com'])
  })
  it('fechar o painel fica lembrado', () => {
    expect(atividadeAbreSozinha()).toBe(true)
    guardarAtividadeSozinha(false)
    expect(atividadeAbreSozinha()).toBe(false)
  })
})

describe('o painel', () => {
  const abrir = (a: AtividadeNaInternet, props: Partial<Parameters<typeof PainelDeAtividade>[0]> = {}) =>
    render(<div className="c5"><PainelDeAtividade a={a} viva={false} trabalhando={false} conversaId="c1" aoFechar={() => undefined} {...props} /></div>)

  it('a pesquisa: buscas, páginas com link seguro e a conferência dos números', () => {
    abrir(aplicarAtividade(PESQUISA(), web('numeros', { achados: 22, faltam: ['21%', '45%'], semAbrir: 1 }))!)
    expect(screen.getByRole('heading', { name: 'Buscou' })).toBeTruthy()
    const link = within(screen.getByRole('list', { name: 'Páginas lidas' })).getByRole('link')
    expect([link.getAttribute('href'), link.getAttribute('rel'), link.getAttribute('target')]).toEqual(['https://cetic.br/a', 'noopener noreferrer', '_blank'])
    expect(screen.getByText('guia de precos')).toBeTruthy()
    expect(screen.getByText('22 números achados na página citada')).toBeTruthy()
    expect(screen.getByText(/não estavam na página citada/).textContent).toBe('21%, 45%: não estavam na página citada')
    expect(screen.getByText('1 página não abriu para conferir')).toBeTruthy()
  })
  it('o mapa ao vivo mostra as últimas e a barra; parado, as primeiras e o resto num clique', () => {
    const paginas = Array.from({ length: 30 }, (_, i) => ({ url: `https://s.com/${i}`, titulo: `Página ${i}` }))
    const a = juntar(web('mapa', { dominio: 's.com', lidas: 30, de: 60, paginas }))
    const { rerender } = abrir(a, { viva: true, trabalhando: true })
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('30')
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(Array.from({ length: 8 }, (_, i) => `Página ${22 + i}`))
    rerender(<div className="c5"><PainelDeAtividade a={a} viva={false} trabalhando={false} conversaId="c1" aoFechar={() => undefined} /></div>)
    expect(screen.getAllByRole('link')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: 'Ver mais 18' }))
    expect(screen.getAllByRole('link')).toHaveLength(30)
  })
  it('as fotos da análise visual, e o aviso quando não deu', async () => {
    abrir(juntar(web('visual', { dominio: 's.com', fim: true, cores: ['#ffffff'], capturas: [{ id: 'c1', tela: 'computador' }] })))
    expect(await screen.findByAltText('A página no computador')).toBeTruthy()
    expect(api.baixarCaptura).toHaveBeenCalledWith('c1', 'c1')
    cleanup()
    abrir(juntar(web('visual', { dominio: 's.com', fim: false })))
    expect(screen.getByText('Não consegui fotografar s.com')).toBeTruthy()
  })
  it('com o navegador aberto, dá para ir a ele', () => {
    const ver = vi.fn()
    abrir(PESQUISA(), { aoVerNavegador: ver, trabalhando: true })
    fireEvent.click(screen.getByRole('button', { name: 'Ver navegador' }))
    expect(ver).toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Escrevendo a resposta' })).toBeTruthy()
  })
})
