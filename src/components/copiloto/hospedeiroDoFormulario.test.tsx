import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { ErroDoCopiloto } from './api'
import type { FormularioNaTela } from './estado'
import { CartaoDoFormulario, esquecerPacoteDosCartoes, TETO_NA_CONVERSA } from './Formulario'
import { gatewayFalso } from './gatewayFalso'
import { criarHospedeiro, CSP_DO_CARTAO, FRASE_DA_APROVACAO, resultadoInicial } from './hospedeiroDoFormulario'

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
beforeEach(() => esquecerPacoteDosCartoes())
afterEach(() => vi.unstubAllGlobals())

const FERRAMENTAS = ['salvar_etiqueta', 'listar_etiquetas', 'preparar_regras_do_agente', 'confirmar_acao']
const DADOS = { formulario: 'lista', valores: { cadastro: 'etiquetas', itens: [{ nome: 'VIP' }] } }

/** Um hospedeiro com um quadro de mentira: o que ele manda ao cartão fica em `enviadas`. */
function montar(chamar: Mock = vi.fn(async () => ({ resultado: { content: [], structuredContent: { resposta: 'Salvei.' }, isError: false }, acaoId: 'a1' }))) {
  const enviadas: Array<Record<string, any>> = []
  const janela = { postMessage: (m: unknown) => { enviadas.push(m as Record<string, any>) } }
  let relogio = 1_000
  let n = 0
  const h = criarHospedeiro({
    janela: () => janela,
    contexto: () => ({ theme: 'dark', styles: { variables: { '--color-text-primary': '#ECEFEF' } } }),
    inicial: resultadoInicial(DADOS, FERRAMENTAS)!,
    ferramentas: FERRAMENTAS,
    chamar,
    aoPedirAltura: vi.fn(),
    agora: () => relogio,
    novaChave: () => `chave-${++n}`,
  })
  const doCartao = (data: unknown) => h.receber({ source: janela, data })
  const esperar = () => new Promise((r) => setTimeout(r, 0))
  return { h, janela, enviadas, chamar, doCartao, esperar, andar: (ms: number) => { relogio += ms } }
}
const chamada = (id: number, name: string, args: Record<string, unknown> = {}) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })

describe('hospedeiro do formulário: o protocolo', () => {
  it('ui/initialize devolve o contexto do app; initialized manda o formulário com `podeUsar` sem preparo nem confirmação', () => {
    const { doCartao, enviadas } = montar()
    doCartao({ jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: { protocolVersion: '2026-01-26', appInfo: { name: 'Oryon', version: '1' }, appCapabilities: {} } })
    expect(enviadas[0]).toMatchObject({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'Oryon' }, hostContext: { theme: 'dark' } } })
    doCartao({ jsonrpc: '2.0', method: 'ui/notifications/initialized' })
    doCartao({ jsonrpc: '2.0', method: 'ui/notifications/initialized' })
    const resultados = enviadas.filter((m) => m.method === 'ui/notifications/tool-result')
    expect(resultados).toHaveLength(1)
    expect(resultados[0].params._meta['oryon/cartao']).toEqual({ tipo: 'formulario', formulario: 'lista', valores: DADOS.valores, podeUsar: ['salvar_etiqueta', 'listar_etiquetas'] })
    expect(JSON.stringify(resultados[0])).not.toContain('codigoDoCartao')
  })

  it('mensagem de outra fonte é ignorada', async () => {
    const { h, enviadas, chamar, esperar } = montar()
    h.receber({ source: window, data: chamada(1, 'salvar_etiqueta', { nome: 'VIP' }) })
    h.receber({ source: null, data: { jsonrpc: '2.0', id: 2, method: 'ui/initialize', params: {} } })
    await esperar()
    expect(enviadas).toEqual([])
    expect(chamar).not.toHaveBeenCalled()
  })

  it('ferramenta fora da lista (e preparo ou confirmação, mesmo na lista) é recusada sem chamar a rede', async () => {
    const { doCartao, enviadas, chamar, esperar } = montar()
    doCartao(chamada(1, 'editar_empresa', { nome: 'X' }))
    doCartao(chamada(2, 'preparar_regras_do_agente', {}))
    doCartao(chamada(3, 'confirmar_acao', { token: 't', acao: 'a' }))
    await esperar()
    expect(chamar).not.toHaveBeenCalled()
    expect(enviadas.map((m) => [m.id, m.result.isError, m.result.structuredContent.resposta])).toEqual([
      [1, true, 'Este formulário não pode fazer essa mudança.'],
      [2, true, 'Este formulário não pode fazer essa mudança.'],
      [3, true, 'Este formulário não pode fazer essa mudança.'],
    ])
  })

  it('clique duplo é uma chamada só, com a mesma resposta aos dois; depois de 1 s, outra chamada com outra chave', async () => {
    const { doCartao, enviadas, chamar, esperar, andar } = montar()
    doCartao(chamada(1, 'salvar_etiqueta', { nome: 'VIP' }))
    andar(300)
    doCartao(chamada(2, 'salvar_etiqueta', { nome: 'VIP' }))
    await esperar()
    expect(chamar).toHaveBeenCalledTimes(1)
    expect(chamar).toHaveBeenCalledWith('salvar_etiqueta', { nome: 'VIP' }, 'chave-1')
    expect(enviadas.map((m) => [m.id, m.result.structuredContent.resposta])).toEqual([[1, 'Salvei.'], [2, 'Salvei.']])
    andar(1_000)
    doCartao(chamada(3, 'salvar_etiqueta', { nome: 'VIP' }))
    await esperar()
    expect(chamar).toHaveBeenCalledTimes(2)
    expect(chamar).toHaveBeenLastCalledWith('salvar_etiqueta', { nome: 'VIP' }, 'chave-2')
  })

  it('resposta repetida do gateway chega ao cartão dizendo que já tinha sido feita', async () => {
    const { doCartao, enviadas, esperar } = montar(vi.fn(async () => ({ resultado: { isError: false, structuredContent: {}, content: [] }, acaoId: 'a1', itens: [], repetida: true })))
    doCartao(chamada(1, 'salvar_etiqueta', { nome: 'VIP' }))
    await esperar()
    expect(enviadas[0].result).toEqual({ content: [], structuredContent: { resposta: 'Essa mudança já tinha sido feita.' }, isError: false })
  })

  it('escrita que pede aprovação volta como erro com a frase do Copiloto, sem token nem código', async () => {
    const { doCartao, enviadas, esperar } = montar(vi.fn(async () => ({ resultado: { isError: false, content: [], structuredContent: { pedeAprovacao: true, token: 'ocf.x', acao: 'Mudar' }, _meta: { 'oryon/cartao': { codigoDoCartao: 'c'.repeat(32) } } } })))
    doCartao(chamada(1, 'salvar_etiqueta', { nome: 'VIP' }))
    await esperar()
    expect(enviadas[0].result).toEqual({ content: [{ type: 'text', text: FRASE_DA_APROVACAO }], structuredContent: { resposta: FRASE_DA_APROVACAO }, isError: true })
  })

  it('403, 404, 409 e 502 viram frases simples; erro sem status não mostra o texto técnico', async () => {
    const casos: Array<[unknown, string]> = [
      [new ErroDoCopiloto('ferramenta interna', 403, 'fora_do_formulario'), 'Este formulário não pode fazer essa mudança.'],
      [new ErroDoCopiloto('x', 404), 'Este formulário não está mais disponível. Peça o formulário de novo.'],
      [new ErroDoCopiloto('x', 409, 'ja_enviada'), 'Essa mudança já foi enviada. Confira na tela se foi feita.'],
      [new ErroDoCopiloto('x', 502), 'A Oryon não respondeu agora. Confira na tela se a mudança foi feita.'],
      [new TypeError('Cannot read properties of undefined'), 'Não deu para salvar agora. Tente de novo em instantes.'],
    ]
    for (const [erro, frase] of casos) {
      const { doCartao, enviadas, esperar } = montar(vi.fn(async () => { throw erro }))
      doCartao(chamada(1, 'salvar_etiqueta', { nome: 'VIP' }))
      await esperar()
      expect(enviadas[0].result).toMatchObject({ isError: true, structuredContent: { resposta: frase } })
    }
  })

  it('métodos que não existem aqui (abrir link, mensagem ao modelo, tela cheia) voltam erro JSON-RPC e não abrem nada', () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { doCartao, enviadas, chamar } = montar()
    doCartao({ jsonrpc: '2.0', id: 1, method: 'ui/open-link', params: { url: 'https://exemplo.com' } })
    doCartao({ jsonrpc: '2.0', id: 2, method: 'ui/message', params: { role: 'user', content: [] } })
    doCartao({ jsonrpc: '2.0', id: 3, method: 'ui/update-model-context', params: { content: [] } })
    doCartao({ jsonrpc: '2.0', id: 4, method: 'ui/request-display-mode', params: { mode: 'fullscreen' } })
    doCartao({ jsonrpc: '2.0', method: 'ui/notifications/request-teardown' })
    expect(enviadas.map((m) => [m.id, m.error?.code])).toEqual([[1, -32601], [2, -32601], [3, -32601], [4, -32601]])
    expect(abrir).not.toHaveBeenCalled()
    expect(chamar).not.toHaveBeenCalled()
    abrir.mockRestore()
  })

  it('JSON-RPC inválido e mensagem grande demais são recusados', async () => {
    const { doCartao, enviadas, chamar, esperar } = montar()
    doCartao({ jsonrpc: '1.0', id: 1, method: 'tools/call', params: {} })
    doCartao({ id: 2, method: 'tools/call' })
    doCartao('texto solto')
    doCartao(chamada(3, 'salvar_etiqueta', { nome: 'x'.repeat(300_000) }))
    await esperar()
    expect(enviadas.map((m) => [m.id, m.error?.code])).toEqual([[1, -32600], [2, -32600], [3, -32600]])
    expect(chamar).not.toHaveBeenCalled()
  })

  it('a altura pedida chega ao hospedeiro; valor que não vale é ignorado', () => {
    const aoPedirAltura = vi.fn()
    const janela = { postMessage: vi.fn() }
    const h = criarHospedeiro({ janela: () => janela, contexto: () => ({}), inicial: resultadoInicial(DADOS, FERRAMENTAS)!, ferramentas: FERRAMENTAS, chamar: vi.fn(), aoPedirAltura })
    h.receber({ source: janela, data: { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { height: 420 } } })
    h.receber({ source: janela, data: { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { height: 'muito' } } })
    h.receber({ source: janela, data: { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { height: Number.POSITIVE_INFINITY } } })
    expect(aoPedirAltura.mock.calls).toEqual([[420]])
  })

  it('o formulário de agente (ou outro tipo) não monta resultado: não abre no quadro', () => {
    expect(resultadoInicial({ formulario: 'agente', id: 'ag1', valores: {} }, FERRAMENTAS)).toBeNull()
    expect(resultadoInicial({ valores: {} }, FERRAMENTAS)).toBeNull()
  })
})

const PACOTE = { uri: 'ui://oryon/abc123/cartoes.html', mimeType: 'text/html;profile=mcp-app', text: '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8" /><script type="module">/* cartão */</script></head><body><div id="raiz"></div></body></html>' }
const formulario = (extra: Partial<FormularioNaTela> = {}): FormularioNaTela => ({ seq: 2, id: 'fm1', tipo: 'lista', recurso: PACOTE.uri, dados: DADOS, ferramentas: FERRAMENTAS, contaminada: false, encerrado: false, ...extra })
const montarNaTela = (f: FormularioNaTela, chamar = vi.fn()) => render(<div className="c5"><CartaoDoFormulario f={f} chamar={chamar} /></div>)
const quadro = () => waitFor(() => {
  const el = document.querySelector('iframe')
  if (!el) throw new Error('sem quadro')
  return el
})
/** Uma mensagem que chega na janela do app, vinda de `fonte`. */
function mensagem(fonte: unknown, data: unknown) {
  const ev = new MessageEvent('message', { data })
  Object.defineProperty(ev, 'source', { value: fonte })
  act(() => { window.dispatchEvent(ev) })
}

describe('hospedeiro do formulário: o quadro na tela', () => {
  it('quadro com sandbox só de scripts (sem allow-same-origin), documento por srcdoc com a política sem rede no começo do <head>', async () => {
    const g = gatewayFalso((c) => (c.caminho === '/cartoes' ? { corpo: PACOTE } : undefined))
    montarNaTela(formulario())
    const el = await quadro()
    expect(el.getAttribute('sandbox')).toBe('allow-scripts')
    expect(el.getAttribute('sandbox')).not.toMatch(/allow-same-origin|allow-forms|allow-popups/)
    expect(el.hasAttribute('src')).toBe(false)
    const doc = el.getAttribute('srcdoc')!
    expect(doc).toContain(`<head><meta http-equiv="Content-Security-Policy" content="${CSP_DO_CARTAO}">`)
    expect(doc.indexOf('Content-Security-Policy')).toBeLessThan(doc.indexOf('<script'))
    expect(CSP_DO_CARTAO).toMatch(/^default-src 'none';/)
    expect(CSP_DO_CARTAO).toContain("connect-src 'none'")
    expect(g.de('GET', '/cartoes')).toHaveLength(1)
  })

  it('o pacote é buscado uma vez por versão: o segundo formulário usa o guardado', async () => {
    const g = gatewayFalso((c) => (c.caminho === '/cartoes' ? { corpo: PACOTE } : undefined))
    const um = montarNaTela(formulario())
    await quadro()
    um.unmount()
    montarNaTela(formulario({ id: 'fm2' }))
    await quadro()
    expect(g.de('GET', '/cartoes')).toHaveLength(1)
  })

  it('onda 6, F5: versão nova do pacote que o gateway diz estar igual (304): pergunta com o ETag guardado e usa o guardado', async () => {
    gatewayFalso((c) => (c.caminho === '/cartoes' ? { corpo: PACOTE } : undefined))
    const comGateway = globalThis.fetch
    const pedidos: Array<string | undefined> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      if (!String(url).endsWith('/copiloto/cartoes')) return comGateway(url, init)
      const etag = (init.headers as Record<string, string> | undefined)?.['If-None-Match']
      pedidos.push(etag)
      return etag ? new Response(null, { status: 304 }) : comGateway(url, init)
    }))
    const um = montarNaTela(formulario())
    await quadro()
    um.unmount()
    montarNaTela(formulario({ id: 'fm2', recurso: 'ui://oryon/outra/cartoes.html' }))
    await waitFor(() => expect(pedidos).toHaveLength(2))
    expect(pedidos).toEqual([undefined, `"${PACOTE.uri}"`])
    expect((await quadro()).getAttribute('srcdoc')).toContain('/* cartão */')
  })

  it('só a janela do quadro conversa com o hospedeiro; a chamada vai à rota do formulário', async () => {
    gatewayFalso((c) => (c.caminho === '/cartoes' ? { corpo: PACOTE } : undefined))
    const chamar = vi.fn(async () => ({ resultado: { content: [], structuredContent: { resposta: 'Salvei.' }, isError: false } }))
    montarNaTela(formulario(), chamar)
    const el = await quadro()
    const janela = el.contentWindow!
    const recebidas: unknown[] = []
    vi.spyOn(janela, 'postMessage').mockImplementation((m: unknown) => { recebidas.push(m) })
    mensagem(window, chamada(1, 'salvar_etiqueta', { nome: 'VIP' }))
    mensagem(janela, chamada(2, 'salvar_etiqueta', { nome: 'VIP' }))
    await waitFor(() => expect(recebidas).toHaveLength(1))
    expect(chamar).toHaveBeenCalledTimes(1)
    expect(chamar).toHaveBeenCalledWith('fm1', 'salvar_etiqueta', { nome: 'VIP' }, expect.stringMatching(/^[0-9a-f-]{36}$/))
    expect(recebidas[0]).toMatchObject({ id: 2, result: { isError: false, structuredContent: { resposta: 'Salvei.' } } })
  })

  it('cartão grande abre na folha ao lado; a altura na conversa tem teto', async () => {
    gatewayFalso((c) => (c.caminho === '/cartoes' ? { corpo: PACOTE } : undefined))
    montarNaTela(formulario())
    const el = await quadro()
    mensagem(el.contentWindow, { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { height: 300 } })
    expect(el.style.height).toBe('300px')
    mensagem(el.contentWindow, { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { height: 2_000 } })
    expect(screen.getByRole('region', { name: 'Formulário' }).className).toContain('c5-ao-lado')
    act(() => screen.getAllByRole('button', { name: 'Trazer para a conversa' })[0].click())
    expect(screen.getByRole('region', { name: 'Formulário' }).className).not.toContain('c5-ao-lado')
    expect(el.style.height).toBe(`${TETO_NA_CONVERSA}px`)
    // Continua o mesmo quadro: trazer de volta não recarrega o cartão.
    expect(document.querySelector('iframe')).toBe(el)
  })

  it('formulário de agente fica na prévia comum, sem quadro e sem buscar o pacote', () => {
    const g = gatewayFalso(() => ({ corpo: PACOTE }))
    montarNaTela(formulario({ tipo: 'agente', dados: { formulario: 'agente', id: 'ag1', valores: {} } }))
    expect(document.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('status').textContent).toMatch(/não abre nesta tela/)
    expect(g.chamadas).toHaveLength(0)
  })

  it('sem o pacote (503), a conversa diz em frase simples e oferece tentar de novo', async () => {
    gatewayFalso(() => ({ status: 503, corpo: { error: 'x', codigo: 'tente_de_novo' } }))
    montarNaTela(formulario())
    await waitFor(() => expect(screen.getByText(/Não consegui abrir o formulário agora/)).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
    expect(document.querySelector('iframe')).toBeNull()
  })
})
