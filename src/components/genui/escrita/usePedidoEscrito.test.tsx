// O fluxo do painel escrito com o gateway simulado: o `fetch` devolve um SSE controlado pelo teste.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { chaveDosEscritos, useEscritos } from './armazenamento'
import { catalogoParaOGateway, gerarPeloGateway } from './gerar'
import type { LeitorDaPonte } from './ponte'
import { usePedidoEscrito } from './usePedidoEscrito'

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))

const CATALOGO = { metricas: [{ id: 'new_contacts', nome: 'Contatos novos', unidade: 'count' }], fonte: 'Oryon', lidoEm: 'x' }
const leitor = (async () => CATALOGO) as unknown as LeitorDaPonte

/** Um SSE que o teste alimenta aos poucos. */
function sse() {
  const fila: Array<string | null> = []
  let acordar: (() => void) | null = null
  const cod = new TextEncoder()
  const reader = {
    read: async (): Promise<{ value?: Uint8Array; done: boolean }> => {
      while (!fila.length) await new Promise<void>((r) => { acordar = r })
      const x = fila.shift()!
      return x === null ? { done: true } : { value: cod.encode(x), done: false }
    },
    cancel: async () => undefined,
  }
  const empurrar = (x: string | null) => { fila.push(x); acordar?.(); acordar = null }
  return {
    resposta: { ok: true, status: 200, body: { getReader: () => reader }, json: async () => ({}) },
    evento: (tipo: string, dados: object) => empurrar(`event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`),
    fim: () => empurrar(null),
  }
}

const v3Antes = JSON.stringify({ versao: 3, paineis: [], historico: {}, pontos: [] })

function montar(leitorDoTeste: LeitorDaPonte = leitor) {
  const hook = renderHook(() => {
    const escritos = useEscritos('u1')
    const fluxo = usePedidoEscrito({ painel: () => escritos.vivo('e1'), gerador: gerarPeloGateway, leitor: leitorDoTeste, origem: 'gateway', aplicar: escritos.aplicar })
    return { escritos, fluxo }
  })
  act(() => { hook.result.current.escritos.criar('e1', 'Tela escrita') })
  return hook
}
const corpoDe = (fetch: ReturnType<typeof vi.fn>, i: number) => JSON.parse((fetch.mock.calls[i][1] as RequestInit).body as string)
const passar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

describe('o pedido num painel escrito', () => {
  let fetch: ReturnType<typeof vi.fn>
  beforeEach(() => {
    localStorage.setItem('oryon.genui.paineis.v3:u1', v3Antes)
    fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('mostra o código chegando, aplica no "pronto" com o resumo e os alertas', async () => {
    const s = sse()
    fetch.mockResolvedValueOnce(s.resposta)
    const { result } = montar()
    let fim!: Promise<void>
    act(() => { fim = result.current.fluxo.pedir('Dois cartões e um gráfico') })
    await passar()
    expect(result.current.fluxo.fase).toBe('escrevendo')
    const corpo = corpoDe(fetch, 0)
    expect(corpo).toEqual({
      versao: 1,
      pedido: 'Dois cartões e um gráfico',
      catalogo: { metricas: [{ id: 'new_contacts', nome: 'Contatos novos', unidade: 'count', serie: false, distribuicoes: [] }], conjuntos: [], porUnidade: false },
    })
    expect((fetch.mock.calls[0][1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer token-de-teste' })

    s.evento('parcial', { trecho: '<div class="tela"><h2 class="secao-titulo">Contatos</h2>' })
    await passar()
    s.evento('parcial', { trecho: '<h2>Resolução</h2>' })
    await passar()
    expect(result.current.fluxo.secoes).toEqual(['Contatos', 'Resolução'])
    expect(result.current.escritos.vivo('e1')!.codigo).toBe('')

    s.evento('pronto', { codigo: '<div class="tela">final</div>', resumo: 'Fiz os dois cartões.', alertas: ['Número literal: "37%"'], custo: { usd: 0.01 }, modelo: 'claude-sonnet-5-5' })
    await act(async () => { await fim })
    const p = result.current.escritos.vivo('e1')!
    expect(p.codigo).toBe('<div class="tela">final</div>')
    expect(p.versoes).toHaveLength(1)
    expect(p.versoes[0]).toMatchObject({ pedido: 'Dois cartões e um gráfico', resumo: 'Fiz os dois cartões.', origem: 'gateway' })
    expect(result.current.fluxo).toMatchObject({ fase: 'parado', desfecho: 'aplicada', resposta: { texto: 'Fiz os dois cartões.', tom: 'aviso', alertas: ['Número literal: "37%"'] } })
    // Os painéis montáveis (chave v3) não foram tocados.
    expect(localStorage.getItem('oryon.genui.paineis.v3:u1')).toBe(v3Antes)
    expect(JSON.parse(localStorage.getItem(chaveDosEscritos('u1'))!).paineis[0].codigo).toBe('<div class="tela">final</div>')
  })

  it('catálogo que falhou: não chama o gateway e diz o porquê (403 = papel; o resto = falha genérica)', async () => {
    const negado = Object.assign(new Error('403'), { isAxiosError: true, response: { status: 403, data: {} } })
    const r1 = montar((async () => { throw negado }) as unknown as LeitorDaPonte)
    await act(async () => { await r1.result.current.fluxo.pedir('Uma tela') })
    expect(fetch).not.toHaveBeenCalled()
    expect(r1.result.current.fluxo.resposta?.texto).toContain('o seu papel não permite ler as métricas da empresa')
    expect(r1.result.current.fluxo).toMatchObject({ fase: 'parado', desfecho: 'nao_aplicada' })
    const r2 = montar((async () => { throw new Error('rede') }) as unknown as LeitorDaPonte)
    await act(async () => { await r2.result.current.fluxo.pedir('Uma tela') })
    expect(fetch).not.toHaveBeenCalled()
    expect(r2.result.current.fluxo.resposta?.texto).toContain('não consegui ler as métricas da conta agora')
  })

  it('o ajuste manda o código atual; erro do gateway mantém a versão anterior numa linha', async () => {
    const s1 = sse()
    fetch.mockResolvedValueOnce(s1.resposta)
    const { result } = montar()
    let fim!: Promise<void>
    act(() => { fim = result.current.fluxo.pedir('Primeira') })
    await passar()
    s1.evento('pronto', { codigo: '<p>v1</p>', resumo: 'ok', alertas: [] })
    await act(async () => { await fim })

    const s2 = sse()
    fetch.mockResolvedValueOnce(s2.resposta)
    act(() => { fim = result.current.fluxo.pedir('Troque para barras') })
    await passar()
    expect(corpoDe(fetch, 1)).toMatchObject({ pedido: 'Troque para barras', codigoAtual: '<p>v1</p>' })
    s2.evento('parcial', { trecho: '<p>v2 pela met' })
    await passar()
    s2.evento('erro', { codigo: 'codigo_recusado', mensagem: 'fetch não é permitido' })
    await act(async () => { await fim })
    expect(result.current.escritos.vivo('e1')!.codigo).toBe('<p>v1</p>')
    expect(result.current.escritos.vivo('e1')!.versoes).toHaveLength(1)
    expect(result.current.fluxo.desfecho).toBe('nao_aplicada')
    expect(result.current.fluxo.resposta?.texto).toBe('Não deu para escrever a tela: O código da tela não passou na conferência de segurança. A versão anterior continua.')
  })

  it('recusa HTTP, corte no meio e "pronto" sem código também mantêm a versão', async () => {
    const { result } = montar()
    fetch.mockResolvedValueOnce({ ok: false, status: 429, body: null, json: async () => ({ codigo: 'muitos_pedidos', error: 'x' }) })
    await act(async () => { await result.current.fluxo.pedir('a') })
    expect(result.current.fluxo.resposta?.texto).toContain('Há pedidos demais em andamento')
    fetch.mockResolvedValueOnce({ ok: false, status: 402, body: null, json: async () => ({ codigo: 'franquia_esgotada' }) })
    await act(async () => { await result.current.fluxo.pedir('a') })
    expect(result.current.fluxo.resposta?.texto).toContain('A franquia do Copiloto deste mês acabou')

    const corte = sse()
    fetch.mockResolvedValueOnce(corte.resposta)
    let fim!: Promise<void>
    act(() => { fim = result.current.fluxo.pedir('b') })
    await passar()
    corte.evento('parcial', { trecho: '<p>meio' })
    await passar()
    corte.fim()
    await act(async () => { await fim })
    expect(result.current.fluxo.resposta?.texto).toContain('A resposta do Copiloto parou no meio')

    const vazio = sse()
    fetch.mockResolvedValueOnce(vazio.resposta)
    act(() => { fim = result.current.fluxo.pedir('c') })
    await passar()
    vazio.evento('pronto', { codigo: '   ', resumo: 'nada' })
    await act(async () => { await fim })
    expect(result.current.fluxo.resposta?.texto).toContain('terminou sem devolver a tela')

    fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await act(async () => { await result.current.fluxo.pedir('d') })
    expect(result.current.fluxo.resposta?.texto).toContain('Não consegui falar com o Copiloto')
    expect(result.current.escritos.vivo('e1')!.versoes).toHaveLength(0)
  })

  it('quando a tentativa muda, o progresso recomeça do zero', async () => {
    const s = sse()
    fetch.mockResolvedValueOnce(s.resposta)
    const { result } = montar()
    let fim!: Promise<void>
    act(() => { fim = result.current.fluxo.pedir('x') })
    await passar()
    s.evento('parcial', { trecho: '<h2>Primeira tentativa</h2>', tentativa: 1 })
    await passar()
    s.evento('pulso', {})
    s.evento('parcial', { trecho: '<h2>Segunda</h2>', tentativa: 2 })
    await passar()
    expect(result.current.fluxo.parcial).toBe('<h2>Segunda</h2>')
    expect(result.current.fluxo.secoes).toEqual(['Segunda'])
    s.evento('pronto', { codigo: '<h2>Segunda</h2>', resumo: 'ok', alertas: [], custo: { pctDoPedido: 1, usadoPct: 2 }, modelo: 'm' })
    await act(async () => { await fim })
    expect(result.current.escritos.vivo('e1')!.codigo).toBe('<h2>Segunda</h2>')
  })

  it('cancelar mantém a versão e não aplica o que chegar depois', async () => {
    const s = sse()
    fetch.mockResolvedValueOnce(s.resposta)
    const { result } = montar()
    let fim!: Promise<void>
    act(() => { fim = result.current.fluxo.pedir('x') })
    await passar()
    act(() => { result.current.fluxo.cancelar() })
    s.evento('pronto', { codigo: '<p>tarde</p>', resumo: 'ok' })
    s.fim()
    await act(async () => { await fim })
    expect(result.current.escritos.vivo('e1')!.codigo).toBe('')
    expect(result.current.fluxo.resposta?.texto).toBe('Pedido cancelado. A versão anterior continua.')
  })
})

describe('o catálogo no formato do gateway', () => {
  it('normaliza a resposta da ponte e cai no vazio quando a leitura falhou', () => {
    const bruto = {
      metricas: [
        { id: 'attendances', nome: 'Atendimentos', unidade: 'count', serie: true, distribuicoes: ['dia_da_semana', 'x y'], extra: 1 },
        { id: 'resolution_rate', nome: 'Taxa', unidade: 'percent', series: ['dia'], quebras: ['unidade'], descricao: 'd' },
        { id: 'mal formado!' },
        { id: 'ai_credits', nome: 'Créditos', unidade: 'count', formato: 'creditos', series: ['dia'], quebras: [], disponivel: false },
      ],
      conjuntos: [{ id: 'team_performance', nome: 'Equipe', colunas: [{ id: 'nome', rotulo: 'Pessoa' }] }],
      fonte: 'Oryon',
    }
    expect(catalogoParaOGateway(bruto)).toEqual({
      metricas: [
        { id: 'attendances', nome: 'Atendimentos', unidade: 'count', serie: true, distribuicoes: ['dia_da_semana'] },
        { id: 'resolution_rate', nome: 'Taxa', unidade: 'percent', descricao: 'd', serie: true, distribuicoes: ['unidade'] },
      ],
      conjuntos: [{ id: 'team_performance', nome: 'Equipe', colunas: [{ id: 'nome', rotulo: 'Pessoa' }] }],
      porUnidade: true,
    })
    const longo = 'n'.repeat(150)
    const cortado = catalogoParaOGateway({ metricas: [{ id: 'a', nome: longo }], conjuntos: [{ id: 'c', nome: longo, colunas: [{ id: 'k', rotulo: longo }] }] })
    expect(cortado.metricas[0].nome).toHaveLength(120)
    expect(cortado.conjuntos[0].nome).toHaveLength(120)
    expect(cortado.conjuntos[0].colunas[0].rotulo).toHaveLength(120)
    expect(catalogoParaOGateway({ erro: { codigo: 'falha' } })).toEqual({ metricas: [], conjuntos: [], porUnidade: false })
    expect(catalogoParaOGateway(Array.from({ length: 200 }, () => 0))).toEqual({ metricas: [], conjuntos: [], porUnidade: false })
  })
})

describe('versões do painel escrito', () => {
  const versao = (n: number) => ({ id: `v${n}`, em: n, pedido: `p${n}`, codigo: `<p>${n}</p>`, resumo: '', alertas: [], origem: 'gateway' as const })

  it('desfazer, refazer, voltar ao vazio, e pedido novo depois de desfazer descarta o que estava à frente', () => {
    const { result } = renderHook(() => useEscritos('u1'))
    act(() => { result.current.criar('e1', 'T') })
    act(() => { result.current.aplicar('e1', versao(1)) })
    act(() => { result.current.aplicar('e1', versao(2)) })
    act(() => { result.current.aplicar('e1', versao(3)) })
    const p = () => result.current.vivo('e1')!
    expect(p().codigo).toBe('<p>3</p>')
    act(() => { result.current.irPara('e1', p().atual + 1) })
    expect(p().codigo).toBe('<p>2</p>')
    act(() => { result.current.irPara('e1', p().atual - 1) })
    expect(p().codigo).toBe('<p>3</p>')
    act(() => { result.current.irPara('e1', 3) })
    expect(p().codigo).toBe('')
    act(() => { result.current.irPara('e1', 1) })
    act(() => { result.current.aplicar('e1', versao(4)) })
    expect(p().versoes.map((v) => v.id)).toEqual(['v4', 'v2', 'v1'])
    expect(p().atual).toBe(0)
  })

  it('lê de novo o que gravou; o que vier fora do formato some', () => {
    const { result } = renderHook(() => useEscritos('u1'))
    act(() => { result.current.criar('e1', 'T') })
    act(() => { result.current.aplicar('e1', versao(1)) })
    const bruto = JSON.parse(localStorage.getItem(chaveDosEscritos('u1'))!)
    bruto.paineis.push({ tipo: 'outro' }, { tipo: 'escrito', painel: 'e2', titulo: 'X', versoes: [{ id: 1 }], atual: 9 })
    localStorage.setItem(chaveDosEscritos('u1'), JSON.stringify(bruto))
    const { result: relido } = renderHook(() => useEscritos('u1'))
    expect(relido.current.paineis.map((p) => [p.painel, p.codigo, p.atual])).toEqual([['e1', '<p>1</p>', 0], ['e2', '', 0]])
  })
})
