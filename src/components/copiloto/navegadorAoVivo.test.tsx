import { exibirVideo } from './videoNavegador'
import { copilotoApi } from './api'
import { pontoNaImagem } from './geometriaNavegador'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Conversa } from './Conversa'
import { enderecoWeb, Navegador, pedidoDaPagina } from './Navegador'
import { gatewayFalso, VIDEO_ABERTO, webRtcFalso, type Chamada, type Resposta } from './gatewayFalso'
import { lerPonteiro, TEMPOS_DO_VIDEO } from './PainelDoNavegador'
import { lerPagina, lerQuadro } from './fluxoNavegador'
import { criarLeitorDeFrames } from './framesNavegador'

/** Onda 5, §5.2: o quadro ao vivo, o endereço atual e "Fechar"; só enquanto há página aberta. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

const QUADRO = 'AAAA'.repeat(8) // base64 qualquer: o teste não decodifica
const tela = () => render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} /></MemoryRouter>)
const responder = (c: Chamada): Resposta => (c.metodo === 'GET' && c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } })
const gateway = () => gatewayFalso(responder)

describe('o painel do navegador', () => {
  it('confirma apenas o quadro efetivamente desenhado, sem fila de bitmaps', async () => {
    const canvas = document.createElement('canvas')
    const drawImage = vi.fn(), confirmar = vi.fn(), close = vi.fn()
    vi.spyOn(canvas, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 640, height: 480, close }))
    let desenhar!: FrameRequestCallback
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { desenhar = f; return 1 })
    let quadro!: (src: string, id: number, y?: number, blob?: Blob) => void
    const parar = exibirVideo({ assinar(fn) { quadro = fn; return vi.fn() } }, canvas, confirmar, vi.fn())
    for (const id of [1, 2, 3]) quadro('', id, 0, new Blob(['jpeg']))
    await act(async () => {})
    expect(confirmar).not.toHaveBeenCalled()
    expect(createImageBitmap).toHaveBeenCalledTimes(2)
    desenhar(0)
    expect(confirmar.mock.calls).toEqual([[3]])
    expect(drawImage).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(2)
    parar()
  })

  it('rola para ler, mas não envia clique, movimento nem digitação (a janela é para assistir)', async () => {
    vi.stubGlobal('WebSocket', undefined)
    vi.stubGlobal('ResizeObserver', undefined)
    const endereco = 'https://exemplo.com/'
    const estado = { ativa: 1, voltar: false, avancar: false, guias: [{ id: 1, titulo: 'Página', endereco }] }
    const enviar = vi.spyOn(copilotoApi, 'controlarNavegador').mockResolvedValue(estado)
    const q = { src: 'data:image/jpeg;base64,AAAA', antes: '', dominio: 'exemplo.com', endereco }
    const { container } = render(<Navegador conversaId="teste" quadro={q} aoFechar={vi.fn()}>{null}</Navegador>)
    const img = container.querySelector('img')!
    Object.defineProperties(img, { naturalWidth: { value: 800 }, naturalHeight: { value: 600 } })
    img.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400)
    fireEvent.load(img)
    const area = container.querySelector('.nv-area')!
    await waitFor(() => expect(area.getAttribute('tabindex')).toBe('0'))
    enviar.mockClear()
    fireEvent.mouseMove(area, { clientX: 100, clientY: 150 })
    fireEvent.click(area, { clientX: 100, clientY: 150 })
    fireEvent.mouseLeave(area)
    fireEvent.keyDown(area, { key: 'a' })
    fireEvent.keyDown(area, { key: 'Enter' })
    await act(async () => { await new Promise((r) => setTimeout(r, 80)) })
    expect(enviar).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Texto no site')).toBeNull()
    expect(container.querySelector('input, textarea')).toBeNull()
    for (const deltaY of [5, 10, -5]) fireEvent.wheel(area, { clientX: 100, clientY: 200, deltaY })
    fireEvent.wheel(area, { clientX: 200, clientY: 200, deltaY: -10 })
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(3))
    expect(enviar.mock.calls.map(([, acao]) => acao)).toEqual(['rolar', 'rolar', 'rolar'])
    expect(enviar.mock.calls.map(([, , dados]) => [dados?.x, dados?.delta])).toEqual([[.25, 30], [.25, -10], [.5, -20]])
  })

  it('sem "Assumir", sem barra editável, voltar, recarregar, zoom nem "+"; o canal não pede a posse', async () => {
    const enviados: unknown[] = []
    class Socket {
      static OPEN = 1
      readyState = 1
      onopen?: () => void
      onmessage?: (ev: { data: string }) => void
      constructor() { socket = this }
      send(dados: string) { enviados.push(JSON.parse(dados)) }
      close() {}
    }
    let socket!: Socket
    vi.stubGlobal('WebSocket', Socket)
    vi.spyOn(copilotoApi, 'canalNavegador').mockResolvedValue({ ingresso: 'teste' })
    vi.spyOn(copilotoApi, 'controlarNavegador').mockResolvedValue({ guias: [{ id: 1, titulo: 'Preços', endereco: 'https://exemplo.com/p' }], ativa: 1, voltar: true, avancar: true })
    const q = { src: 'data:image/jpeg;base64,AAAA', antes: '', dominio: 'exemplo.com', endereco: 'https://exemplo.com/p' }
    const { container } = render(<Navegador ocupado legenda="Lendo a página" conversaId="teste" quadro={q} aoFechar={vi.fn()} aoUsarNoPedido={vi.fn()}>{null}</Navegador>)
    await waitFor(() => expect(socket).toBeTruthy())
    socket.onopen?.()
    expect(enviados).toEqual([])
    await screen.findByRole('tab', { name: 'Preços' })
    expect(screen.getByText('Lendo a página')).toBeTruthy()
    expect(container.querySelector('input, textarea, form')).toBeNull()
    expect(container.querySelector('.nv-endereco')?.textContent).toBe('https://exemplo.com/p')
    for (const nome of ['Assumir', 'Devolver ao Copiloto', 'Voltar', 'Avançar', 'Recarregar', 'Nova guia', 'Diminuir zoom', 'Aumentar zoom', 'Fechar guia Preços']) {
      expect(screen.queryByRole('button', { name: nome })).toBeNull()
    }
  })

  it('"Abrir no meu navegador" abre o endereço numa aba nova da pessoa, só para http(s)', async () => {
    vi.spyOn(copilotoApi, 'controlarNavegador').mockResolvedValue({ guias: [], ativa: 0, voltar: false, avancar: false })
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null)
    const q = (endereco: string) => ({ src: 'data:image/jpeg;base64,AAAA', antes: '', dominio: 'exemplo.com', endereco })
    const { rerender } = render(<Navegador conversaId="teste" quadro={q('https://exemplo.com/a?b=1')} aoFechar={vi.fn()}>{null}</Navegador>)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir no meu navegador' }))
    expect(abrir).toHaveBeenCalledWith('https://exemplo.com/a?b=1', '_blank', 'noopener,noreferrer')
    rerender(<Navegador conversaId="teste" quadro={q('ftp://exemplo.com/a')} aoFechar={vi.fn()}>{null}</Navegador>)
    expect((screen.getByRole('button', { name: 'Abrir no meu navegador' }) as HTMLButtonElement).disabled).toBe(true)
    expect(enderecoWeb('javascript:alert(1)')).toBe('')
    expect(enderecoWeb('http://a.com/')).toBe('http://a.com/')
    expect(pedidoDaPagina('Preços', 'https://a.com/p')).toBe('Analise esta página: Preços — https://a.com/p')
  })

  it('mantém o último desenho visível se um JPEG falha e retoma no próximo', async () => {
    const drawImage = vi.fn(), close = vi.fn()
    const ctx = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
    const decodificar = vi.fn().mockResolvedValue({ width: 640, height: 480, close })
    vi.stubGlobal('createImageBitmap', decodificar)
    let enviar!: (src: string, n: number, y?: number, jpeg?: Blob) => void
    const video = { assinar(fn: typeof enviar) { enviar = fn; return () => {} } }
    const q = { src: '', antes: '', dominio: 'exemplo.com', endereco: 'https://exemplo.com/', video }
    try {
      const { container } = render(<Navegador quadro={q} aoFechar={() => {}}>{null}</Navegador>)
      const imagem = container.querySelector('canvas')!
      const jpeg = new Blob(['jpeg'], { type: 'image/jpeg' })
      enviar('', 1, 0, jpeg)
      await waitFor(() => expect(drawImage).toHaveBeenCalledTimes(1))
      decodificar.mockRejectedValueOnce(new Error('jpeg incompleto'))
      await act(async () => enviar('', 2, 0, jpeg))
      expect(imagem.width).toBe(640)
      expect(imagem.height).toBe(480)
      expect(drawImage).toHaveBeenCalledTimes(1)
      enviar('', 3, 0, jpeg)
      await waitFor(() => expect(drawImage).toHaveBeenCalledTimes(2))
      expect(container.querySelector('canvas')).toBe(imagem)
      expect(close).toHaveBeenCalledTimes(2)
    } finally { ctx.mockRestore() }
  })

  it('ignora margens e corrige a posição com o painel mais largo ou mais alto que o quadro', () => {
    const img = { naturalWidth: 640, naturalHeight: 480, getBoundingClientRect: () => ({ width: 1280, height: 480, left: 100, top: 10 }) } as HTMLImageElement
    expect(pontoNaImagem(img, 200, 20)).toBeNull()
    expect(pontoNaImagem(img, 580, 250)).toEqual({ largura: 640, altura: 480, x: 0.25, y: 0.5 })
    Object.defineProperty(img, 'naturalHeight', { value: 120 })
    expect(pontoNaImagem(img, 200, 20)).toBeNull()
    expect(pontoNaImagem(img, 420, 250)).toMatchObject({ x: 0.25, y: 0.5 })
  })

  it('o globo abre o painel vazio, sem busca, e alterna para o PDF sem encerrar a página', async () => {
    const g = gateway()
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} cabecalho={{ recentes: [], aoEscolher: vi.fn(), aoNova: vi.fn() }} /></MemoryRouter>)
    await g.emitir(['turno', { pedido: 'Monte o relatório' }], ['arquivo', { id: 'p1', nome: 'relatorio.pdf', mime: 'application/pdf', tamanho: 500 }], ['fim_turno', { motivo: 'end_turn' }])
    fireEvent.click(screen.getByRole('button', { name: 'Bastidores da conversa' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /^Navegador/ }))
    const janela = await screen.findByRole('region', { name: /na internet/ })
    expect(within(janela).getByText('O Copiloto mostra aqui as páginas que abre. Para ele abrir uma página, cole o link no chat.')).toBeTruthy()
    expect(janela.querySelector('input, form')).toBeNull()
    expect((within(janela).getByRole('button', { name: 'Abrir no meu navegador' }) as HTMLButtonElement).disabled).toBe(true)
    expect((within(janela).getByRole('button', { name: 'Usar esta página no pedido' }) as HTMLButtonElement).disabled).toBe(true)
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br/' })
    fireEvent.click(screen.getByRole('button', { name: 'Bastidores da conversa' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /^Artefatos/ }))
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /relatorio.pdf/ }))
    expect(await screen.findByRole('region', { name: 'Arquivo: relatorio.pdf' })).toBeTruthy()
    expect(g.de('POST', '/navegador/fechar')).toHaveLength(0)
  })

  it('"Usar esta página no pedido" põe o rascunho na caixa, sem enviar, e dá foco nela', async () => {
    const endereco = 'https://exemplo.com.br/precos'
    const g = gatewayFalso((c) => (c.caminho.endsWith('/navegador/controle') ? { corpo: { ativa: 1, voltar: false, avancar: false, guias: [{ id: 1, titulo: 'Tabela de preços', endereco }] } } : responder(c)))
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página' }], ['fim_turno', { motivo: 'end_turn' }])
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco })
    const janela = await screen.findByRole('region', { name: /na internet/ })
    await within(janela).findByRole('tab', { name: 'Tabela de preços' })
    const antes = g.chamadas.length
    fireEvent.click(within(janela).getByRole('button', { name: 'Usar esta página no pedido' }))
    const caixa = document.getElementById('copiloto-pedido') as HTMLTextAreaElement
    await waitFor(() => expect(caixa.value).toBe('Analise esta página: Tabela de preços — https://exemplo.com.br/precos'))
    await waitFor(() => expect(document.activeElement).toBe(caixa))
    // Nada saiu: o pedido espera a pessoa conferir e enviar.
    expect(g.chamadas.slice(antes).filter((c) => c.metodo === 'POST')).toEqual([])
  })

  it('só abre a janela depois que o Copiloto usa o navegador, e mostra o quadro com o endereço', async () => {
    const g = gateway()
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }])
    expect(g.chamadas.some((c) => c.caminho.endsWith('/navegador/ao-vivo'))).toBe(false)
    expect(screen.queryByRole('region', { name: /na internet/ })).toBeNull()
    await g.emitir(['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página', icone: 'web' }])
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br/precos' })
    const janela = await screen.findByRole('region', { name: /na internet/ })
    expect(janela.querySelector('img')?.getAttribute('src')).toBe(`data:image/jpeg;base64,${QUADRO}`)
    expect(janela.querySelector('strong')?.textContent).toBe('exemplo.com.br')
    expect(janela.querySelector('[data-endereco]')?.getAttribute('title')).toBe('https://exemplo.com.br/precos')
    // Na conversa fica só a linha com o domínio (18/12: o quadro mora no painel lateral).
    expect(screen.getByRole('button', { name: /Navegador ao vivo/ }).textContent).toContain('exemplo.com.br')
  })

  it('o domínio vem em destaque, com o selo "Site externo", e a página não é operável (M3)', async () => {
    const g = gateway()
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página' }])
    // A página que imita a Oryon no começo do nome: o domínio de verdade é o do fim.
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://app.oryon.com.br.entrar-agora.com/login?volta=1' })
    const janela = await screen.findByRole('region', { name: /na internet/ })
    expect(janela.querySelector('strong')?.textContent).toBe('entrar-agora.com')
    expect(janela.textContent).toContain('app.oryon.com.br.')
    expect(within(janela).getByText('Site externo')).toBeTruthy()
    const img = janela.querySelector('img')!
    expect(img.getAttribute('draggable')).toBe('false')
    expect(img.closest('a, button, [role=button], [tabindex]')).toBeNull()
    expect(janela.querySelectorAll('a')).toHaveLength(0)
    expect(within(janela).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Fechar', 'Abrir no meu navegador', 'Usar esta página no pedido'])
  })

  it('fase 1 ao vivo: o cursor vai ao item, com contorno e pulso, e a legenda diz o que o Copiloto faz; o cursor não intercepta a página', async () => {
    const g = gateway()
    tela()
    await g.emitir(['turno', { pedido: 'Entre em Notícias' }], ['ferramenta_propria', { id: 'u1', nome: 'clicar', rotulo: 'Clicou' }])
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br' })
    const janela = await screen.findByRole('region', { name: /na internet/ })
    // Antes do primeiro clique, o cursor espera escondido.
    expect(janela.querySelector('.c5-nav-cursor[data-escondido]')).toBeTruthy()
    await g.emitirNoNavegador('legenda', { texto: 'Clicando em "Notícias"' })
    await g.emitirNoNavegador('ponteiro', { acao: 'apontar', x: 512, y: 320, largura: 100, altura: 20, tela: { largura: 1024, altura: 640 } })
    expect(within(janela).getByText('Clicando em "Notícias"')).toBeTruthy()
    expect(janela.querySelector('.c5-nav-cursor-x')?.getAttribute('style')).toContain('translateX(52.34375%)')
    expect(janela.querySelector('.c5-nav-cursor-y')?.getAttribute('style')).toContain('translateY(51.5625%)')
    expect(janela.querySelector('.c5-nav-alvo')?.getAttribute('style')).toContain('left: 50%')
    expect(janela.querySelector('.c5-nav-clique')).toBeNull()
    await g.emitirNoNavegador('ponteiro', { acao: 'clicar', x: 512, y: 320, largura: 100, altura: 20, tela: { largura: 1024, altura: 640 } })
    expect(janela.querySelector('.c5-nav-clique')).toBeTruthy()
    // O ponteiro estranho não move o cursor.
    await g.emitirNoNavegador('ponteiro', { acao: 'apontar', x: 'longe', y: 1, largura: 1, altura: 1, tela: { largura: 1024, altura: 640 } })
    expect(janela.querySelector('.c5-nav-clique')).toBeTruthy()
    expect(janela.querySelector('.c5-nav-camada')?.getAttribute('aria-hidden')).toBe('true')
    expect(within(janela).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Fechar', 'Abrir no meu navegador', 'Usar esta página no pedido'])
  })

  it('fechar o painel avisa o gateway (sem cursor nem pausas) e não apaga a linha; reabrir volta ao normal', async () => {
    const g = gateway()
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página' }])
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br' })
    fireEvent.click(await screen.findByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(g.conexoesDoNavegador).toContain('?painel=fechado'))
    expect(screen.getByRole('button', { name: /Navegador ao vivo/ }).textContent).toContain('exemplo.com.br')
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br/b' })
    // O quadro seguinte da mesma página não reabre o painel que a pessoa fechou.
    expect(screen.queryByRole('region', { name: /na internet/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Navegador ao vivo/ }))
    await screen.findByRole('region', { name: /na internet/ })
    await waitFor(() => expect(g.conexoesDoNavegador.at(-1)).toBe(''))
  })

  it('o ponteiro fora da tela fica na borda, e sem a tela do navegador não vira cursor', () => {
    expect(lerPonteiro({ acao: 'apontar', x: 5_000, y: -50, largura: 10, altura: 10, tela: { largura: 1000, altura: 500 } }, 1)).toMatchObject({ x: 100, y: 0 })
    expect(lerPonteiro({ acao: 'apontar', x: 1, y: 1, largura: 1, altura: 1 }, 1)).toBeNull()
    expect(lerPonteiro({ acao: 'arrastar', x: 1, y: 1, largura: 1, altura: 1, tela: { largura: 10, altura: 10 } }, 1)).toBeNull()
  })

  it('"Fechar" fecha a janela', async () => {
    const g = gateway()
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página' }])
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br' })
    fireEvent.click(await screen.findByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: /na internet/ })).toBeNull())
    // A linha da conversa reabre o painel com o quadro mais recente.
    fireEvent.click(screen.getByRole('button', { name: /Navegador ao vivo/ }))
    expect(await screen.findByRole('region', { name: /na internet/ })).toBeTruthy()
  })

  it('fecha após silêncio somente se o servidor confirmar que não há guias', async () => {
    const g = gateway()
    vi.spyOn(copilotoApi, 'controlarNavegador').mockResolvedValue({ guias: [], ativa: 0, voltar: false, avancar: false })
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'ler_pagina', rotulo: 'Leu a página' }])
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br' })
    await screen.findByRole('region', { name: /na internet/ })
    await act(async () => { await new Promise((r) => setTimeout(r, 7_500)) })
    expect(screen.queryByRole('region', { name: /na internet/ })).toBeNull()
  }, 15_000)
})

describe('o domínio em destaque não é enganado pelo corte (item 6 da revisão)', () => {
  it('o nome longo que termina em "app.oryon.com.br" no 200º caractere mostra o domínio de verdade', () => {
    const rotulos = `${Array.from({ length: 4 }, () => 'x'.repeat(40)).join('.')}.`
    const enchimento = `${'y'.repeat(200 - ('https://'.length + rotulos.length + 'app.oryon.com.br'.length) - 1)}.`
    const endereco = `https://${rotulos}${enchimento}app.oryon.com.br.evil.com/login`
    expect(endereco.slice(0, 200).endsWith('app.oryon.com.br')).toBe(true)
    expect(lerQuadro({ imagem: QUADRO, endereco })).toMatchObject({ dominio: 'evil.com' })
  })
})

describe('o quadro que chega', () => {
  it('só vira imagem se for base64 de tamanho razoável; endereço vem sem caractere de direção', () => {
    expect(lerQuadro({ imagem: QUADRO, endereco: 'https://a.com\u202e/x' })).toEqual({ src: `data:image/jpeg;base64,${QUADRO}`, endereco: 'https://a.com/x', antes: '', dominio: 'a.com' })
    expect(lerQuadro({ imagem: QUADRO, endereco: 'https://www.saude.rj.gov.br/x' })).toMatchObject({ antes: 'www.saude.', dominio: 'rj.gov.br' })
    // Item 6 da revisão: o domínio registrável vem de uma lista curta de sufixos de dois níveis; fora dela, os 2 últimos.
    expect(lerQuadro({ imagem: QUADRO, endereco: 'https://app.oryon.com.br.ag/login' })).toMatchObject({ antes: 'app.oryon.com.', dominio: 'br.ag' })
    expect(lerQuadro({ imagem: QUADRO, endereco: 'https://loja.co.uk/' })).toMatchObject({ antes: '', dominio: 'loja.co.uk' })
    expect(lerQuadro({ imagem: QUADRO, endereco: 'https://blog.clinica.com.br/' })).toMatchObject({ antes: 'blog.', dominio: 'clinica.com.br' })
    expect(lerQuadro({ imagem: QUADRO, endereco: 'não é endereço' })).toMatchObject({ antes: '', dominio: '' })
    expect(lerQuadro({ imagem: 'javascript:alert(1)' })).toBeNull()
    expect(lerQuadro({ imagem: '<img onerror=x>' })).toBeNull()
    expect(lerQuadro({ imagem: 'A'.repeat(700_000) })).toBeNull()
    expect(lerQuadro({ endereco: 'https://a.com' })).toBeNull()
  })
})

describe('o vídeo WebRTC no painel (caminho B)', () => {
  const tempos = { ...TEMPOS_DO_VIDEO, esperasMs: [...TEMPOS_DO_VIDEO.esperasMs] }
  afterEach(() => { Object.assign(TEMPOS_DO_VIDEO, tempos, { esperasMs: [...tempos.esperasMs] }) })
  const PAGINA = { endereco: 'https://exemplo.com.br/precos', guia: 1, tela: { largura: 720, altura: 540 } }
  const abrirPagina = async (g: ReturnType<typeof gatewayFalso>) => {
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página' }])
    await waitFor(() => expect(g.conexoesDoNavegador).toContain('?midia=webrtc'))
    await g.emitirNoNavegador('pagina', PAGINA)
    return screen.findByRole('region', { name: /na internet/ })
  }

  it('com WebRTC, assina com midia=webrtc e mostra o vídeo recortado no mesmo painel, sem reconectar a cada navegação', async () => {
    const rtc = webRtcFalso()
    const g = gatewayFalso(responder, { video: (c) => (c.metodo === 'POST' ? VIDEO_ABERTO : undefined) })
    const janela = await abrirPagina(g)
    const moldura = janela.querySelector<HTMLDivElement>('.nv-moldura')!
    expect(moldura.dataset.pronta).toBe('720x540')
    expect(moldura.parentElement!.style.getPropertyValue('--proporcao')).toBe(String(720 / 540))
    const video = moldura.querySelector<HTMLVideoElement>('video.nv-video')!
    // Sem as medidas do vídeo, ele ocupa a moldura; o vídeo de 1440×1080 (a página no canto) pede o dobro.
    expect([video.style.width, video.style.height]).toEqual(['100%', '100%'])
    const medidas = (l: number, a: number) => act(() => {
      Object.defineProperties(video, { videoWidth: { value: l, configurable: true }, videoHeight: { value: a, configurable: true } })
      video.dispatchEvent(new Event('resize'))
    })
    medidas(1440, 1080)
    expect([video.style.width, video.style.height]).toEqual(['200%', '200%'])
    expect(video.autoplay && video.muted && video.hasAttribute('playsinline')).toBe(true)
    expect(janela.querySelector('img, canvas')).toBeNull()
    // O mesmo visual: domínio, selo, rodapé, cursor e os mesmos botões.
    expect(janela.querySelector('strong')?.textContent).toBe('exemplo.com.br')
    expect(within(janela).getByText('Site externo')).toBeTruthy()
    expect(janela.querySelector('.c5-nav-cursor[data-escondido]')).toBeTruthy()
    expect(within(janela).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Fechar', 'Abrir no meu navegador', 'Usar esta página no pedido'])
    await waitFor(() => expect(rtc.conexoes[0]?.remoteDescription?.sdp).toBe(VIDEO_ABERTO.corpo.sdp))
    expect(janela.querySelector('.nv-status')?.getAttribute('title')).toBe('WebRTC')
    // Outra página e outro tamanho: o endereço e o recorte mudam; a conexão de vídeo é a mesma.
    await g.emitirNoNavegador('pagina', { ...PAGINA, endereco: 'https://exemplo.com.br/b', tela: { largura: 1440, altura: 1080 } })
    expect(janela.querySelector('[data-endereco]')?.getAttribute('title')).toBe('https://exemplo.com.br/b')
    expect(moldura.dataset.pronta).toBe('1440x1080')
    expect([video.style.width, video.style.height]).toEqual(['100%', '100%'])
    // O vídeo do tamanho exato da página (a gravação nova): ocupa a moldura inteira.
    await g.emitirNoNavegador('pagina', { ...PAGINA, endereco: 'https://exemplo.com.br/c', tela: { largura: 960, altura: 600 } })
    medidas(960, 600)
    expect([video.style.width, video.style.height]).toEqual(['100%', '100%'])
    medidas(1440, 1080)
    expect([video.style.width, video.style.height]).toEqual(['150%', '180%'])
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
    expect(rtc.conexoes).toHaveLength(1)
    expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc'])
  })

  it('se o vídeo falha, as fotos JPEG voltam sozinhas e uma vez só, com o rótulo no diagnóstico', async () => {
    webRtcFalso()
    const g = gatewayFalso(responder, { video: (c) => (c.metodo === 'POST' ? { status: 502, corpo: { erro: 'video_falhou' } } : undefined) })
    await abrirPagina(g)
    await waitFor(() => expect(g.conexoesDoNavegador.at(-1)).toBe(''))
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: PAGINA.endereco })
    const janela = await screen.findByRole('region', { name: /na internet/ })
    await waitFor(() => expect(janela.querySelector('img')?.getAttribute('src')).toBe(`data:image/jpeg;base64,${QUADRO}`))
    expect(janela.querySelector('.nv-moldura')).toBeNull()
    expect(janela.querySelector('strong')?.textContent).toBe('exemplo.com.br')
    // Nada de nova tentativa nesta conversa: um POST, e o ao-vivo segue sem `midia`.
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br/b' })
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
    expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc', ''])
  })

  it('gateway ou serviço antigo: um quadro JPEG no modo vídeo vai à tela na hora, e a assinatura volta sem midia de vez', async () => {
    webRtcFalso()
    const g = gatewayFalso(responder, { video: (c) => (c.metodo === 'POST' ? VIDEO_ABERTO : undefined) })
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página' }])
    await waitFor(() => expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc']))
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: PAGINA.endereco })
    const janela = await screen.findByRole('region', { name: /na internet/ })
    expect(janela.querySelector('img')?.getAttribute('src')).toBe(`data:image/jpeg;base64,${QUADRO}`)
    await waitFor(() => expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc', '']))
    expect(g.de('POST', '/navegador/video')).toHaveLength(0)
  })

  it('sem página aberta ainda, continua esperando no modo vídeo, sem cair para o JPEG', async () => {
    const rtc = webRtcFalso()
    const g = gatewayFalso(responder, { video: (c) => (c.metodo === 'POST' ? VIDEO_ABERTO : undefined) })
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página' }])
    await waitFor(() => expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc']))
    await act(async () => { await new Promise((r) => setTimeout(r, 3_500)) })
    expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc'])
    // O Copiloto abre o site: o primeiro `pagina` liga o vídeo.
    await g.emitirNoNavegador('pagina', PAGINA)
    expect((await screen.findByRole('region', { name: /na internet/ })).querySelector('.nv-moldura video')).toBeTruthy()
    await waitFor(() => expect(rtc.conexoes[0]?.remoteDescription?.sdp).toBe(VIDEO_ABERTO.corpo.sdp))
    expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc'])
  }, 15_000)

  it('falha que não é definitiva: o vídeo volta depois da espera, e a foto fica até o primeiro quadro de vídeo', async () => {
    TEMPOS_DO_VIDEO.esperasMs = [200, 400, 600]
    const rtc = webRtcFalso()
    const respostas: Resposta[] = [{ status: 502, corpo: { erro: 'video_falhou' } }, VIDEO_ABERTO]
    const g = gatewayFalso(responder, { video: (c) => (c.metodo === 'POST' ? respostas.shift() : undefined) })
    await abrirPagina(g)
    await waitFor(() => expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc', '']))
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: PAGINA.endereco })
    await waitFor(() => expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc', '', '?midia=webrtc']))
    await g.emitirNoNavegador('pagina', PAGINA)
    await waitFor(() => expect(rtc.conexoes[1]?.remoteDescription?.sdp).toBe(VIDEO_ABERTO.corpo.sdp))
    const janela = screen.getByRole('region', { name: /na internet/ })
    // Ainda sem quadro de vídeo: a foto à vista, o vídeo tocando por baixo.
    expect(janela.querySelector('img')?.getAttribute('src')).toBe(`data:image/jpeg;base64,${QUADRO}`)
    const moldura = janela.querySelector<HTMLDivElement>('.nv-moldura')!
    expect(moldura.hasAttribute('data-oculto')).toBe(true)
    const video = moldura.querySelector('video')!
    act(() => { rtc.conexoes[1].entregarTrilha(); video.dispatchEvent(new Event('loadeddata')) })
    await waitFor(() => expect(janela.querySelector('img')).toBeNull())
    expect(janela.querySelector('.nv-moldura')).toBe(moldura)
    expect(moldura.hasAttribute('data-oculto')).toBe(false)
    expect(moldura.querySelector('video')).toBe(video)
    expect(g.de('POST', '/navegador/video')).toHaveLength(2)
  })

  it('fechar e reabrir o painel não refaz a assinatura nem a oferta; só depois do prazo o vídeo é largado', async () => {
    TEMPOS_DO_VIDEO.manterMs = 300
    const rtc = webRtcFalso()
    const g = gatewayFalso(responder, { video: (c) => (c.metodo === 'POST' ? VIDEO_ABERTO : undefined) })
    const janela = await abrirPagina(g)
    const video = janela.querySelector('video')!
    await waitFor(() => expect(rtc.conexoes[0]?.remoteDescription).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: /na internet/ })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /Navegador ao vivo/ }))
    const outra = await screen.findByRole('region', { name: /na internet/ })
    expect(outra.querySelector('video')).toBe(video)
    expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc'])
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
    expect(rtc.conexoes[0].fechada).toBe(false)
    // Fechado além do prazo: reassina avisando o painel fechado e larga o vídeo.
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(g.conexoesDoNavegador).toEqual(['?midia=webrtc', '?midia=webrtc&painel=fechado']))
    await waitFor(() => expect(g.de('DELETE', '/navegador/video/' + VIDEO_ABERTO.corpo.sessao)).toHaveLength(1))
    expect(rtc.conexoes[0].fechada).toBe(true)
  })

  it('sem WebRTC no navegador, o ao-vivo assina como hoje e o `pagina` não vira tela', async () => {
    const g = gateway()
    tela()
    await g.emitir(['turno', { pedido: 'Veja o preço no site' }], ['ferramenta_propria', { id: 'u1', nome: 'abrir_pagina', rotulo: 'Abriu uma página' }])
    await waitFor(() => expect(g.conexoesDoNavegador).toEqual(['']))
    await g.emitirNoNavegador('pagina', PAGINA)
    expect(screen.queryByRole('region', { name: /na internet/ })).toBeNull()
  })

  it('o `pagina` chega também no formato binário, com JPEG de comprimento 0, e só vale com o tamanho dentro da tela de vídeo', () => {
    const receber = vi.fn()
    const meta = new TextEncoder().encode(JSON.stringify({ tipo: 'pagina', ...PAGINA }))
    const b = new Uint8Array(8 + meta.length)
    new DataView(b.buffer).setUint32(0, meta.length)
    new DataView(b.buffer).setUint32(4, 0)
    b.set(meta, 8)
    criarLeitorDeFrames(receber)(b)
    expect(receber.mock.calls[0][0]).toMatchObject({ tipo: 'pagina', endereco: PAGINA.endereco, tela: PAGINA.tela, seq: 0 })
    expect(lerPagina(receber.mock.calls[0][0])).toEqual({ endereco: PAGINA.endereco, antes: '', dominio: 'exemplo.com.br', tela: { largura: 720, altura: 540 } })
    expect(lerPagina({ endereco: PAGINA.endereco, tela: { largura: 2000, altura: 540 } })).toBeNull()
    expect(lerPagina({ endereco: PAGINA.endereco })).toBeNull()
  })
})
