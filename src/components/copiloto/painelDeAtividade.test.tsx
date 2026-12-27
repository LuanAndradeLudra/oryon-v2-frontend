// O painel de atividade (docs/copiloto-v2/painel-de-atividade): os eventos do gateway, a linha viva, o painel e as fontes.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventoDaTrilha } from './api'
import { agoraNaInternet, aplicarAtividade, atividadeAbreSozinha, fontesDaInternet, guardarAtividadeSozinha, resumoDaInternet, sitesDaInternet, type AtividadeNaInternet } from './atividadeWeb'
import { aplicarEvento, estadoVazio, internetViva, type EstadoDaConversa, type ItemDaTrilha, type TurnoNaTela } from './estado'
import { BotaoDasFontes, IconeDoSite, PainelDeAtividade } from './PainelDeAtividade'
import { esquecerDetalhes } from './detalhesDasEtapas'
import { esquecerPrints, nomeDoPrint } from './prints'

const api = vi.hoisted(() => ({ icone: vi.fn(), baixarCaptura: vi.fn(), detalheDaEtapa: vi.fn(), detalhesDoPedido: vi.fn() }))
vi.mock('./api', async (real) => ({ ...(await real<typeof import('./api')>()), copilotoApi: api }))
beforeEach(() => {
  vi.clearAllMocks()
  esquecerDetalhes()
  esquecerPrints()
  api.icone.mockResolvedValue(null)
  // O gateway de antes não lê o pedido inteiro: cada etapa é lida ao abrir.
  api.detalhesDoPedido.mockRejectedValue(new Error('404'))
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
  it('no fim, o botão das fontes abre o painel', () => {
    const abrir = vi.fn()
    render(<BotaoDasFontes a={PESQUISA()} aberta aoAbrir={abrir} />)
    fireEvent.click(screen.getByRole('button', { name: '1 fonte' }))
    expect(abrir).toHaveBeenCalled()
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

/** Um pedido com o que ele fez na internet e na conta. `fim`: o pedido terminou (a internet não é mais o passo de agora). */
const turno = (a: AtividadeNaInternet | undefined, fim = true, itens: ItemDaTrilha[] = []): TurnoNaTela => ({
  seq: 1, pedido: 'x', agente: 'avancado', rebaixado: null, plano: [], itens, aprovacoes: [], perguntas: [], propostas: [], conferencia: null,
  fim: fim ? { motivo: 'end_turn', aviso: null } : null, inicioEm: '2026-12-22T12:00:00Z', fimEm: null, anexos: [], arquivos: [], ...(a ? { web: a } : {}),
}) as TurnoNaTela

describe('o painel', () => {
  type Props = Omit<Parameters<typeof PainelDeAtividade>[0], 't'> & { viva?: boolean }
  const tela = (a: AtividadeNaInternet, { viva = false, ...props }: Partial<Props> = {}) =>
    <div className="c5"><MemoryRouter><PainelDeAtividade t={turno(a, !viva)} trabalhando={false} conversaId="c1" aoFechar={() => undefined} {...props} /></MemoryRouter></div>
  const abrir = (a: AtividadeNaInternet, props: Partial<Props> = {}) => render(tela(a, props))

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
    rerender(tela(a))
    expect(screen.getAllByRole('link')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: 'Ver mais 18' }))
    expect(screen.getAllByRole('link')).toHaveLength(30)
  })
  it('as fotos da análise visual, e o aviso quando não deu', async () => {
    abrir(juntar(web('visual', { dominio: 's.com', fim: true, cores: ['#ffffff'], capturas: [{ id: 'c1', tela: 'computador' }] })))
    const foto = screen.getByRole('button', { name: 'Abrir o print 1 de 1: No computador' })
    await vi.waitFor(() => expect(foto.querySelector('img')).not.toBeNull())
    expect(api.baixarCaptura).toHaveBeenCalledWith('c1', 'c1')
    cleanup()
    abrir(juntar(web('visual', { dominio: 's.com', fim: false })))
    expect(screen.getByText('Não consegui fotografar s.com')).toBeTruthy()
  })
  it('todos os prints abrem em tela cheia: setas, miniaturas, ampliar e Esc; cada imagem é baixada uma vez', async () => {
    const print = (id: string, tela: string, parte: string, pagina: string) => ({ id, tela, parte, pagina })
    abrir(juntar(web('visual', { dominio: 's.com', fim: true, cores: [], capturas: [
      print('c1', 'computador', 'topo', '/'), print('c2', 'computador', 'meio', '/'), print('c3', 'celular', 'topo', '/'), print('c4', 'computador', 'topo', '/nossa-equipe'),
    ] })))
    const faixa = screen.getByRole('group', { name: 'Prints de s.com' })
    expect(within(faixa).getAllByRole('button')).toHaveLength(4)
    const segundo = screen.getByRole('button', { name: 'Abrir o print 2 de 4: Início, meio' })
    segundo.focus()
    fireEvent.click(segundo)
    const visor = screen.getByRole('dialog', { name: 'Prints de s.com' })
    expect(within(visor).getByText('Início, meio · 2 de 4')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(within(visor).getByText('Nossa equipe, topo · 4 de 4')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(within(visor).getByText('Nossa equipe, topo · 4 de 4')).toBeTruthy()
    expect(within(visor).queryByRole('button', { name: 'Próximo print' })).toBeNull()
    fireEvent.click(within(visor).getByRole('button', { name: 'Print 3: Início, no celular' }))
    expect(within(visor).getByText('Início, no celular · 3 de 4')).toBeTruthy()
    const ampliar = within(visor).getByRole('button', { name: 'Ampliar' })
    fireEvent.click(ampliar)
    expect(ampliar.getAttribute('aria-pressed')).toBe('true')
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(ampliar.getAttribute('aria-pressed')).toBe('false')
    await vi.waitFor(() => expect(visor.querySelectorAll('img')).toHaveLength(8))
    expect(api.baixarCaptura).toHaveBeenCalledTimes(4)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Prints de s.com' })).toBeNull()
    expect(document.activeElement).toBe(segundo)
  })
  it('o nome do print: a página e a parte; nas conversas de antes, só a tela', () => {
    const nome = (c: Partial<Parameters<typeof nomeDoPrint>[0]>) => nomeDoPrint({ id: 'x', tela: 'computador', parte: '', pagina: '', ...c })
    expect(nome({})).toBe('No computador')
    expect(nome({ tela: 'celular' })).toBe('No celular')
    expect(nome({ pagina: '/', parte: 'fim' })).toBe('Início, fim')
    expect(nome({ pagina: '/a/gestão%20de-leitos.html?x=1', parte: 'topo' })).toBe('Gestão de leitos, topo')
    expect(nome({ pagina: '/%E0%A4%A', parte: 'topo' })).toBe('%E0%A4%A, topo')
  })
  it('com o navegador aberto, dá para ir a ele; a internet terminou e ele segue trabalhando: "Pensando" com o tempo', () => {
    const ver = vi.fn()
    abrir(aplicarAtividade(PESQUISA(), web('numeros', { achados: 1, faltam: [], semAbrir: 0 }))!, { aoVerNavegador: ver, trabalhando: true })
    fireEvent.click(screen.getByRole('button', { name: 'Ver navegador' }))
    expect(ver).toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: /^Pensando/ }).textContent).toMatch(/^Pensando(\d+ s|\d+ min \d+ s)?$/)
  })
})

describe('o painel: as etapas da conta (detalhe das etapas, 22/12)', () => {
  const etapa = (id: string, texto: string, icone: string, extra: Partial<Extract<ItemDaTrilha, { tipo: 'etapa' }>> = {}): ItemDaTrilha =>
    ({ tipo: 'etapa', seq: ++seq, id, texto, icone, menor: false, fonte: null, erro: false, pronta: true, ...extra })
  const painel = (itens: ItemDaTrilha[], props: { etapa?: string; trabalhando?: boolean } = {}) =>
    render(<div className="c5"><MemoryRouter><PainelDeAtividade t={turno(undefined, !props.trabalhando, itens)} trabalhando={Boolean(props.trabalhando)} conversaId="c1" aoFechar={() => undefined} etapa={props.etapa ?? null} /></MemoryRouter></div>)

  it('a consulta clicada na conversa abre já aberta: o que pediu, o que voltou e a tela de origem', async () => {
    api.detalheDaEtapa.mockResolvedValue({
      estado: 'pronta', duracaoMs: 1400,
      pedido: [{ rotulo: 'Período', valor: '15/12/2026 a 21/12/2026' }, { rotulo: 'Status', valor: 'resolvida' }],
      resultado: { linhas: ['214 conversas', 'Ana F.'], mais: 3 },
      fontes: [{ tela: '/conversations', filtros: { status: 'resolved' }, periodo: { de: '2026-12-15', ate: '2026-12-21' }, rotulo: 'Conversas resolvidas' }],
    })
    painel([
      etapa('sevt_g', 'Leu o guia de análise', 'guia'),
      etapa('sevt_c', 'Consultou as conversas', 'dados', { em: '2026-12-22T12:00:00.000Z', fimEm: '2026-12-22T12:00:01.400Z' }),
    ], { etapa: 'sevt_c' })
    expect(await screen.findByText('15/12/2026 a 21/12/2026')).toBeTruthy()
    expect(api.detalheDaEtapa).toHaveBeenCalledTimes(1)
    expect(api.detalheDaEtapa).toHaveBeenCalledWith('c1', 'sevt_c')
    expect(screen.getByText('Ana F.')).toBeTruthy()
    expect(screen.getByText('e mais 3 linhas')).toBeTruthy()
    expect(screen.getByText('1,4 s')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver em Conversas resolvidas' }).getAttribute('href')).toContain('/conversations')
    // O mouse em cima já pede o detalhe; o clique usa o que veio, sem pedir de novo.
    fireEvent.pointerOver(screen.getByRole('button', { name: 'Consultou as conversas' }))
    expect(api.detalheDaEtapa).toHaveBeenCalledTimes(1)
    // O guia fica fechado e o mouse em cima não pede nada; aberto (23/12: toda etapa tem detalhe), o pedido e a nota.
    const guia = screen.getByRole('button', { name: 'Leu o guia de análise' })
    expect(guia.getAttribute('aria-expanded')).toBe('false')
    fireEvent.pointerOver(guia)
    expect(api.detalheDaEtapa).toHaveBeenCalledTimes(1)
    api.detalheDaEtapa.mockResolvedValueOnce({ estado: 'pronta', pedido: [{ rotulo: 'Objetivo', valor: 'ver a fila' }], resultado: null, fontes: [], duracaoMs: 5, nota: 'Um dos guias que orientam o Copiloto. O texto dos guias não aparece aqui.' })
    fireEvent.click(guia)
    expect(guia.getAttribute('aria-expanded')).toBe('true')
    expect(await screen.findByText(/O texto dos guias não aparece aqui/)).toBeTruthy()
    expect(screen.getByText('ver a fila')).toBeTruthy()
    expect(api.detalheDaEtapa).toHaveBeenCalledTimes(2)
  })

  it('abrir o painel lê todas as etapas de uma vez: a etapa abre sem pedir de novo; a que termina ao vivo é lida na hora', async () => {
    const pronta = (valor: string) => ({ estado: 'pronta', duracaoMs: 5, pedido: [{ rotulo: 'Status', valor }], resultado: null, fontes: [] })
    api.detalhesDoPedido.mockResolvedValue({ sevt_1: pronta('resolvidas') })
    api.detalheDaEtapa.mockResolvedValue(pronta('abertas'))
    const tela = (dois: boolean) => (
      <div className="c5"><MemoryRouter><PainelDeAtividade t={turno(undefined, false, [
        { ...etapa('sevt_1', 'Consultou as conversas', 'dados'), seq: 901 }, { ...etapa('sevt_2', 'Consultou as métricas', 'guia', { pronta: dois }), seq: 902 },
      ])} trabalhando conversaId="c1" aoFechar={() => undefined} /></MemoryRouter></div>
    )
    const { rerender } = render(tela(false))
    await vi.waitFor(() => expect(api.detalhesDoPedido).toHaveBeenCalledWith('c1', 1))
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Consultou as conversas' }))
    expect(screen.getByText('resolvidas')).toBeTruthy()
    expect(api.detalheDaEtapa).not.toHaveBeenCalled()
    rerender(tela(true))
    await vi.waitFor(() => expect(api.detalheDaEtapa).toHaveBeenCalledWith('c1', 'sevt_2'))
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Consultou as métricas' }))
    expect(screen.getByText('abertas')).toBeTruthy()
    expect(api.detalheDaEtapa).toHaveBeenCalledTimes(1)
    expect(api.detalhesDoPedido).toHaveBeenCalledTimes(1)
  })

  it('o trabalho no ambiente de análise conta o que fez, os arquivos, o código e a saída, sem repetir o objetivo da trilha (23/12)', async () => {
    api.detalheDaEtapa.mockResolvedValueOnce({
      estado: 'pronta', duracaoMs: 1300, fontes: [], pedido: [],
      descricao: {
        objetivo: 'Vou calcular a mediana da primeira resposta por pessoa.', feito: 'Rodou um cálculo em Python com os dados em tabela, e gerou tempos.csv.', arquivos: ['tempos.csv'],
        codigo: { titulo: 'calculo.py', linguagem: 'python', texto: Array.from({ length: 15 }, (_, i) => `linha_${i + 1} = ${i}`).join('\n') },
        saida: { texto: 'Mediana: 16 min 54 s', cortada: false },
      },
      resultado: null,
    })
    painel([etapa('sevt_b', 'Fez um cálculo no ambiente', 'calculo')], { etapa: 'sevt_b' })
    expect(await screen.findByText('O que fez')).toBeTruthy()
    // O objetivo já está na trilha, acima da etapa: no detalhe, não se repete.
    expect(screen.queryByText('Vou calcular a mediana da primeira resposta por pessoa.')).toBeNull()
    expect(screen.getByText('Rodou um cálculo em Python com os dados em tabela, e gerou tempos.csv.')).toBeTruthy()
    expect(screen.getByText('tempos.csv')).toBeTruthy()
    // Como no Claude Code: o código (fechado nas primeiras 12 linhas, com "ver tudo") e a saída.
    // Recolhidos: o nome e o tamanho; o clique abre o bloco inteiro, e de novo fecha.
    const cabCodigo = screen.getByRole('button', { name: /Código\s*calculo\.py\s*15 linhas/ })
    expect(cabCodigo.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByLabelText('Código: calculo.py')).toBeNull()
    fireEvent.click(cabCodigo)
    expect(screen.getByLabelText('Código: calculo.py').textContent).toContain('linha_15 = 14')
    fireEvent.click(cabCodigo)
    expect(screen.queryByLabelText('Código: calculo.py')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Saída\s*1 linha/ }))
    expect(screen.getByLabelText('Saída').textContent).toBe('Mediana: 16 min 54 s')
    expect(screen.queryByText(/ambiente de análise do Copiloto/)).toBeNull()
  })

  it('toda etapa pronta diz para que serviu sem abrir, e o comando solto se chama Comando (27/12)', async () => {
    api.detalhesDoPedido.mockResolvedValue({
      sevt_1: { estado: 'pronta', duracaoMs: 5, pedido: [], resultado: null, fontes: [], descricao: { feito: 'Confere os campos obrigatórios do formulário.', codigo: { titulo: 'O comando', linguagem: 'bash', texto: '# Confere os campos\npython3 chk.py' } } },
      sevt_2: { estado: 'pronta', duracaoMs: 5, pedido: [{ rotulo: 'Período', valor: 'Últimos 7 dias' }], resultado: null, fontes: [] },
    })
    render(<div className="c5"><MemoryRouter><PainelDeAtividade t={turno(undefined, false, [{ ...etapa('sevt_1', 'Fez um cálculo no ambiente', 'calculo'), seq: 901 }, { ...etapa('sevt_2', 'Consultou as métricas', 'dados'), seq: 902 }])} trabalhando={false} conversaId="c1" aoFechar={() => undefined} /></MemoryRouter></div>)
    expect(await screen.findByText('Confere os campos obrigatórios do formulário.')).toBeTruthy()
    expect(screen.getByText('Últimos 7 dias')).toBeTruthy()
    // O rótulo gravado nas conversas de antes aparece com o nome novo.
    fireEvent.click(screen.getByRole('button', { name: 'Rodou um código no ambiente' }))
    // Aberta, o detalhe conta o que fez: o resumo sai para não repetir.
    expect(screen.getAllByText('Confere os campos obrigatórios do formulário.')).toHaveLength(1)
    // O título vinha em letra de código, e "O comando" se lia "0 comando".
    expect(screen.getByRole('button', { name: /^Comando\s*2 linhas/ })).toBeTruthy()
    expect(screen.queryByText('O comando')).toBeNull()
  })

  it('a página lida do site guardado: o caminho, o título e o começo do texto (23/12)', async () => {
    api.detalheDaEtapa.mockResolvedValueOnce({
      estado: 'pronta', duracaoMs: 30, fontes: [],
      pedido: [{ rotulo: 'Página', valor: '/plataforma/atendimento-ia' }, { rotulo: 'Título', valor: 'Atendimento com IA' }],
      resultado: { linhas: ['O agente responde na hora.'], mais: 40 },
    })
    painel([etapa('sevt_s', 'Consultou o site mapeado', 'web')], { etapa: 'sevt_s' })
    expect(await screen.findByText('/plataforma/atendimento-ia')).toBeTruthy()
    expect(screen.getByText('O agente responde na hora.')).toBeTruthy()
    expect(screen.queryByText('Sem detalhe para mostrar.')).toBeNull()
  })

  it('ao vivo: a consulta de agora brilha e espera a resposta; o detalhe que não veio avisa', async () => {
    api.detalheDaEtapa.mockResolvedValueOnce({ estado: 'andamento', pedido: [{ rotulo: 'Métricas', valor: 'resolvidas' }], resultado: null, fontes: [], duracaoMs: null })
    painel([etapa('sevt_m', 'Consultou as métricas', 'dados', { pronta: false })], { etapa: 'sevt_m', trabalhando: true })
    // Enquanto o detalhe chega, o esqueleto guarda o lugar (sem a linha "Carregando…" que pulava).
    expect(screen.getByRole('status').textContent).toBe('Carregando o detalhe')
    expect(await screen.findByText('Esperando a resposta…')).toBeTruthy()
    expect(screen.getByText('agora')).toBeTruthy()
    cleanup()
    api.detalheDaEtapa.mockRejectedValueOnce(new Error('404'))
    painel([etapa('sevt_x', 'Consultou os contatos', 'dados')], { etapa: 'sevt_x' })
    expect(await screen.findByText('O detalhe desta etapa não veio.')).toBeTruthy()
  })

  it('as frases entre as consultas entram na ordem; sem nada vivo e trabalhando, "Pensando" com o tempo (23/12)', () => {
    // A frase depois da última consulta é resposta; entre duas, é andamento.
    painel([etapa('sevt_1', 'Consultou as conversas', 'dados'), { tipo: 'mensagem', seq: ++seq, texto: 'Vou comparar com a semana anterior.' }, etapa('sevt_2', 'Consultou as métricas', 'dados')], { trabalhando: true })
    expect(screen.getByText('Vou comparar com a semana anterior.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /^Pensando/ }).textContent).toMatch(/^Pensando(\d+ s|\d+ min \d+ s)?$/)
  })
})
