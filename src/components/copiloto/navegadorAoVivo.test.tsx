import { pontoNaImagem } from './canalNavegador'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Conversa } from './Conversa'
import { destinoDaBarra, Navegador } from './Navegador'
import { gatewayFalso } from './gatewayFalso'
import { lerPonteiro, lerQuadro } from './PainelDoNavegador'

/** Onda 5, §5.2: o quadro ao vivo, o endereço atual e "Fechar"; só enquanto há página aberta. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => vi.unstubAllGlobals())

const QUADRO = 'AAAA'.repeat(8) // base64 qualquer: o teste não decodifica
const tela = () => render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} /></MemoryRouter>)
const gateway = () => gatewayFalso((c) => (c.metodo === 'GET' && c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))

describe('o painel do navegador', () => {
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

  it('separa pesquisa de endereço e descarta protocolos e credenciais inadequados', () => {
    expect(destinoDaBarra(' exemplo.com.br/a ')).toBe('https://exemplo.com.br/a')
    expect(destinoDaBarra('café e chá')).toBe('https://www.google.com/search?q=caf%C3%A9%20e%20ch%C3%A1')
    expect(destinoDaBarra('javascript:alert(1)')).toBe('')
    expect(destinoDaBarra('https://nome:senha@exemplo.com')).toBe('')
  })
  it('abre um site pela barra e alterna para o PDF sem encerrar a página', async () => {
    const g = gateway()
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} cabecalho={{ recentes: [], aoEscolher: vi.fn(), aoNova: vi.fn() }} /></MemoryRouter>)
    await g.emitir(['turno', { pedido: 'Monte o relatório' }], ['arquivo', { id: 'p1', nome: 'relatorio.pdf', mime: 'application/pdf', tamanho: 500 }], ['fim_turno', { motivo: 'end_turn' }])
    fireEvent.click(screen.getByRole('button', { name: 'Abrir o navegador' }))
    const campo = await screen.findByLabelText('Endereço do site')
    fireEvent.change(campo, { target: { value: 'exemplo.com.br' } })
    fireEvent.submit(campo.closest('form')!)
    await waitFor(() => expect(g.de('POST', '/navegador/abrir')[0]?.corpo).toEqual({ endereco: 'https://exemplo.com.br/' }))
    await g.emitirNoNavegador('quadro', { imagem: QUADRO, endereco: 'https://exemplo.com.br/' })
    fireEvent.click(screen.getByRole('button', { name: /Artefatos/ }))
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /relatorio.pdf/ }))
    expect(await screen.findByRole('region', { name: 'Arquivo: relatorio.pdf' })).toBeTruthy()
    expect(g.de('POST', '/navegador/fechar')).toHaveLength(0)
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

  it('o domínio vem em destaque, com o selo "Site externo", e o controle manual fica bloqueado durante o turno (M3)', async () => {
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
    expect(within(janela).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Nova guia', 'Fechar', 'Voltar', 'Avançar', 'Recarregar', 'Copiar endereço', 'Diminuir zoom', '100%', 'Aumentar zoom'])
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
    expect(within(janela).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Nova guia', 'Fechar', 'Voltar', 'Avançar', 'Recarregar', 'Copiar endereço', 'Diminuir zoom', '100%', 'Aumentar zoom'])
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

  it('some sozinha quando os quadros param (a página fechou)', async () => {
    const g = gateway()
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
