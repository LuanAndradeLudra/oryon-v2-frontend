// O kit roda aqui como roda na caixa: o texto de kit.js executado no documento (no jsdom, a "janela
// de cima" é a própria janela). Uma vez por arquivo: `window.oryon` é só leitura.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import KIT_JS from './kit.js?raw'

interface Ui {
  formatar: (v: unknown, u?: string) => string
  numero: (el: unknown, d: unknown, o?: object) => HTMLElement
  linha: (el: unknown, d: unknown, o?: object) => HTMLElement
  barras: (el: unknown, d: unknown, o?: object) => HTMLElement
  rosca: (el: unknown, d: unknown, o?: object) => HTMLElement
  mapaDeCalor: (el: unknown, d: unknown, o?: object) => HTMLElement
  tabela: (el: unknown, d: unknown, o?: object) => HTMLElement
  meta: (el: unknown, d: unknown, o?: object) => HTMLElement
  estado: (el: unknown, codigo: string, mensagem?: string) => HTMLElement
}
interface Oryon { ui: Ui; valores: (a: unknown) => Promise<Record<string, unknown>>; serie: (a: unknown) => Promise<Record<string, unknown>> }

const CANAL = '0123456789abcdef'
let oryon: Oryon
let el: HTMLElement

beforeAll(() => {
  document.documentElement.setAttribute('data-canal', CANAL)
  new Function(KIT_JS)()
  oryon = (window as unknown as { oryon: Oryon }).oryon
})
beforeEach(() => {
  document.body.innerHTML = '<div id="oryon-raiz"><div class="cartao" id="c"><h3 class="cartao-titulo">Título do código</h3></div></div>'
  el = document.getElementById('c')!
})

const estadoDe = (p: HTMLElement) => p.querySelector('.ory-estado')?.getAttribute('data-estado') ?? null

describe('formatar', () => {
  it('formata pela unidade da ponte, em pt-BR', () => {
    const f = oryon.ui.formatar
    expect(f(1234, 'count')).toBe('1.234')
    expect(f(37.25, 'percent')).toBe('37,3%')
    expect(f(42, 'seconds')).toBe('42 s')
    expect(f(125, 'seconds')).toBe('2 min 5 s')
    expect(f(3900, 'seconds')).toBe('1 h 05 min')
    expect(f(1500, 'currency').replace(/\s/g, ' ')).toBe('R$ 1.500')
    expect(f(12345, 'currency_cents').replace(/\s/g, ' ')).toBe('R$ 123,45')
    expect(f(null, 'count')).toBe('—')
    expect(f(Number.NaN, 'count')).toBe('—')
  })
})

describe('os três estados e o rodapé', () => {
  it('zero é um número de verdade, com o selo, e diferente de sem dado', () => {
    const p = oryon.ui.numero(el, { metrica: 'a', unidade: 'count', valor: 0, anterior: 4, variacao: null, fonte: 'Atendimentos (Oryon)', lidoEm: '2026-12-15T15:30:00Z' })
    expect(p.querySelector('.ory-num-valor')?.textContent).toBe('0')
    expect(p.querySelector('.ory-zero')?.textContent).toBe('zero real')
    expect(estadoDe(p)).toBeNull()
    expect(p.querySelector('.ory-fonte')?.textContent).toBe('Atendimentos (Oryon) · lido às 12:30')
  })

  it('sem dado diz o motivo; sem permissão é outro estado', () => {
    expect(estadoDe(oryon.ui.numero(el, { metrica: 'a', unidade: 'count', valor: null, anterior: null, variacao: null }))).toBe('sem_dado')
    const p = oryon.ui.numero(el, { erro: { codigo: 'sem_permissao', mensagem: '' }, metrica: 'a' })
    expect(estadoDe(p)).toBe('sem_permissao')
    expect(p.textContent).toContain('Sem permissão')
    const f = oryon.ui.linha(el, { erro: { codigo: 'limite', mensagem: 'Leituras demais.' }, pontos: [] })
    expect(estadoDe(f)).toBe('falha')
    expect(f.textContent).toContain('Leituras demais.')
  })

  it('cada peça desenha os estados (linha, barras, rosca, mapa, tabela, meta)', () => {
    expect(estadoDe(oryon.ui.linha(el, { pontos: [{ x: '2026-12-01', y: null }] }))).toBe('sem_dado')
    expect(estadoDe(oryon.ui.barras(el, { itens: [], por: 'dia_da_semana' }))).toBe('sem_dado')
    expect(estadoDe(oryon.ui.rosca(el, { itens: [{ chave: 'a', rotulo: 'A', valor: 0 }] }))).toBe('zero')
    expect(estadoDe(oryon.ui.mapaDeCalor(el, { erro: { codigo: 'sem_permissao' }, itens: [] }))).toBe('sem_permissao')
    expect(estadoDe(oryon.ui.tabela(el, { colunas: [{ id: 'n', rotulo: 'Nome', tipo: 'texto' }], linhas: [], total: 0 }))).toBe('zero')
    expect(estadoDe(oryon.ui.meta(el, { metrica: 'a', unidade: 'percent', valor: 70 }))).toBe('sem_dado')
    expect(estadoDe(oryon.ui.estado(el, 'sem_dado', 'A conta não tem agenda ligada.'))).toBe('sem_dado')
  })

  it('a peça entra depois do título do código e troca a anterior', () => {
    oryon.ui.numero(el, { metrica: 'a', unidade: 'count', valor: 3 })
    oryon.ui.numero(el, { metrica: 'a', unidade: 'count', valor: 5 })
    expect(el.querySelector('.cartao-titulo')?.textContent).toBe('Título do código')
    expect(el.querySelectorAll('.ory-peca')).toHaveLength(1)
    expect(el.querySelector('.ory-num-valor')?.textContent).toBe('5')
  })

  it('elemento que não existe vira erro legível', () => {
    expect(() => oryon.ui.barras('#nao-existe', { itens: [] })).toThrow(/não achei o elemento #nao-existe/)
  })
})

describe('as peças com dado', () => {
  it('número com variação: taxa em p.p., contagem em %, com o tom pelo sentido', () => {
    const t = oryon.ui.numero(el, { metrica: 'r', unidade: 'percent', valor: 72.5, anterior: 70 })
    expect(t.querySelector('.ory-var')?.textContent).toBe('↑ +2,5 p.p.')
    expect(t.querySelector('.ory-var')?.getAttribute('data-tom')).toBe('bom')
    const c = oryon.ui.numero(el, { metrica: 'c', unidade: 'seconds', valor: 120, anterior: 100 })
    expect(c.querySelector('.ory-var')?.textContent).toBe('↑ +20%')
    expect(c.querySelector('.ory-var')?.getAttribute('data-tom')).toBe('ruim')
    const valores = { itens: [{ metrica: 'x', unidade: 'count', valor: 9, anterior: 0 }], fonte: 'F', lidoEm: null }
    const z = oryon.ui.numero(el, valores, { metrica: 'x' })
    expect(z.querySelector('.ory-var')?.textContent).toBe('antes era zero')
    expect(z.querySelector('.ory-fonte')?.textContent).toBe('F')
  })

  it('barras por dia da semana vão de segunda a domingo, com o pico marcado', () => {
    const itens = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ chave: String(d), rotulo: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d], valor: d === 2 ? 50 : 10 }))
    const p = oryon.ui.barras(el, { metrica: 'attendances', unidade: 'count', por: 'dia_da_semana', itens })
    expect([...p.querySelectorAll('.ory-barras-rotulos span')].map((s) => s.textContent)).toEqual(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'])
    expect(p.querySelector('.ory-barra[data-pico]')?.getAttribute('title')).toBe('terça: 50')
  })

  it('linha desenha o traço e a rosca junta o resto em "Outros"', () => {
    const l = oryon.ui.linha(el, { unidade: 'count', pontos: [{ x: '2026-12-01', y: 3 }, { x: '2026-12-02', y: 5 }] })
    expect(l.querySelector('path.ory-traco')?.getAttribute('d')).toMatch(/^M/)
    expect(l.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain('maior 5 em 02/12')
    const r = oryon.ui.rosca(el, { unidade: 'count', itens: 'abcdefg'.split('').map((c, i) => ({ chave: c, rotulo: c.toUpperCase(), valor: 10 - i })) })
    expect([...r.querySelectorAll('.ory-rosca-nome')].map((s) => s.textContent)).toEqual(['A', 'B', 'C', 'D', 'Outros'])
  })

  it('mapa de calor dia × hora e tabela formatada', () => {
    const itens = [{ chave: '1-9', rotulo: '', valor: 8 }, { chave: '0-3', rotulo: '', valor: 1 }]
    const m = oryon.ui.mapaDeCalor(el, { unidade: 'count', por: 'dia_hora', itens })
    expect(m.querySelectorAll('.ory-cel[title]')).toHaveLength(7 * 24)
    expect(m.querySelector('.ory-cel[title="segunda, 9 h: 8"]')?.getAttribute('data-nivel')).toBe('4')
    const t = oryon.ui.tabela(el, { colunas: [{ id: 'n', rotulo: 'Pessoa', tipo: 'texto' }, { id: 'r', rotulo: 'Resolução', tipo: 'percent' }], linhas: [{ n: 'Ana F.', r: 71.25 }], total: 9 })
    expect([...t.querySelectorAll('td')].map((c) => c.textContent)).toEqual(['Ana F.', '71,3%'])
    expect(t.textContent).toContain('Mostrando 1 de 9.')
  })

  it('texto do dado nunca vira HTML', () => {
    const p = oryon.ui.tabela(el, { colunas: [{ id: 'n', rotulo: '<img src=x>', tipo: 'texto' }], linhas: [{ n: '<b>oi</b>' }] })
    expect(p.querySelector('img, b')).toBeNull()
    expect(p.querySelector('td')?.textContent).toBe('<b>oi</b>')
  })
})

describe('a ponte dentro da caixa', () => {
  const responder = (data: object) => window.dispatchEvent(new MessageEvent('message', { data: { canal: CANAL, tipo: 'resposta', ...data }, source: window }))

  it('pede ao app com o canal e devolve a resposta com a fonte em cada item', async () => {
    const enviar = vi.spyOn(window, 'postMessage')
    const promessa = oryon.valores({ metricas: ['a'], periodo: '7d' })
    const pedido = enviar.mock.calls.map((c) => c[0] as { tipo: string; id: string; chamada: string; canal: string }).find((m) => m.tipo === 'pedido')!
    expect(pedido).toMatchObject({ canal: CANAL, chamada: 'valores', args: { metricas: ['a'], periodo: '7d' } })
    responder({ id: pedido.id, ok: true, dados: { itens: [{ metrica: 'a', valor: 2 }], fonte: 'Oryon', lidoEm: 'x' } })
    const r = await promessa
    expect((r.itens as Array<{ fonte: string }>)[0].fonte).toBe('Oryon')
    enviar.mockRestore()
  })

  it('erro da ponte resolve no formato da resposta (r.itens[0] não quebra) e ignora outro canal', async () => {
    const enviar = vi.spyOn(window, 'postMessage')
    const promessa = oryon.valores({ metricas: ['a', 'b'], periodo: '7d' })
    const pedido = enviar.mock.calls.map((c) => c[0] as { tipo: string; id: string }).find((m) => m.tipo === 'pedido')!
    window.dispatchEvent(new MessageEvent('message', { data: { canal: 'outro', tipo: 'resposta', id: pedido.id, ok: true, dados: { itens: [] } }, source: window }))
    responder({ id: pedido.id, ok: false, erro: { codigo: 'sem_permissao', mensagem: '' } })
    const r = await promessa
    expect((r.itens as Array<{ metrica: string; erro: { codigo: string } }>).map((i) => [i.metrica, i.erro.codigo])).toEqual([['a', 'sem_permissao'], ['b', 'sem_permissao']])
    expect(estadoDe(oryon.ui.numero(el, (r.itens as unknown[])[0]))).toBe('sem_permissao')
    enviar.mockRestore()
  })
})

describe('a chegada ao vivo do desenho', () => {
  const mandar = (data: object) => window.dispatchEvent(new MessageEvent('message', { data: { canal: CANAL, ...data }, source: window }))
  const raiz = () => document.getElementById('oryon-raiz')!

  it('fora do documento ao vivo, o código por mensagem não entra', () => {
    document.documentElement.removeAttribute('data-ao-vivo')
    document.body.innerHTML = '<div id="oryon-raiz"></div>'
    mandar({ tipo: 'parcial', html: '<p>nada</p>' })
    expect(raiz().innerHTML).toBe('')
  })

  it('ajusta a raiz no lugar a cada pedaço e põe os scripts uma vez só, no fim', () => {
    document.documentElement.setAttribute('data-ao-vivo', '1')
    document.body.innerHTML = '<div id="oryon-raiz"></div>'
    mandar({ tipo: 'parcial', html: '<div class="a"><b>305</b> entre' })
    const primeiro = raiz().querySelector('.a')!
    expect(raiz().textContent).toBe('305 entre')
    // A pessoa mexe; o pedaço seguinte não refaz o que já estava.
    primeiro.setAttribute('data-mexeu', '1')
    mandar({ tipo: 'parcial', html: '<div class="a" data-mexeu="1"><b>305</b> entregues</div><p>depois</p><script>window.__rodou = (window.__rodou || 0) + 1</script>' })
    expect(raiz().querySelector('.a')).toBe(primeiro)
    expect(raiz().querySelector('p')?.textContent).toBe('depois')
    expect((window as unknown as { __rodou?: number }).__rodou).toBeUndefined()
    const fim = '<div class="a" data-mexeu="1"><b>305</b> entregues</div><p>depois</p><script>window.__rodou = (window.__rodou || 0) + 1; document.addEventListener("DOMContentLoaded", function () { window.__pronto = true })</script>'
    mandar({ tipo: 'final', html: fim })
    mandar({ tipo: 'final', html: fim })
    mandar({ tipo: 'parcial', html: '<p>tarde demais</p>' })
    expect(raiz().querySelector('.a')).toBe(primeiro)
    // O script entra uma vez, novo (o do pedaço não roda); o jsdom do teste não executa script, o navegador sim.
    const scripts = raiz().querySelectorAll('script')
    expect(scripts).toHaveLength(1)
    expect(scripts[0].textContent).toContain('window.__rodou')
    expect(raiz().textContent).not.toContain('tarde demais')
    // A troca do addEventListener (para quem espera o documento carregar) só vale enquanto o script entra.
    expect(Object.hasOwn(document, 'addEventListener')).toBe(false)
    expect(Object.hasOwn(window, 'addEventListener')).toBe(false)
  })
})
