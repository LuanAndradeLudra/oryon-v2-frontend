import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GuiasDoNavegador } from './api'
import type { criarCanal } from './canalNavegador'
import { ouvirEntrada } from './entradaNavegador'
import { gatewayFalso, VIDEO_ABERTO, webRtcFalso, type Resposta } from './gatewayFalso'
import { pontoNaImagem } from './geometriaNavegador'
import { conectarVideo, criarFonteDeVideo } from './webrtcNavegador'

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))

/** Deixa a oferta andar (promessas e o fetch falso) sem mexer no relógio falso. */
const andar = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)) }

/** Um `<video>` com `requestVideoFrameCallback` na mão do teste: `quadro(t)` mostra um quadro no instante t. */
function videoFalso() {
  const video = document.createElement('video')
  let proximo: VideoFrameRequestCallback | null = null
  video.requestVideoFrameCallback = (fn) => { proximo = fn; return 1 }
  return { video, quadro: (t: number) => { const fn = proximo; proximo = null; fn?.(t, {} as VideoFrameCallbackMetadata) } }
}

function cenario(...respostas: Resposta[]) {
  const rtc = webRtcFalso()
  const fila = [...respostas]
  const g = gatewayFalso(() => ({ corpo: {} }), { video: (c) => (c.metodo === 'POST' ? fila.shift() ?? VIDEO_ABERTO : undefined) })
  const { video, quadro } = videoFalso()
  const aoFalhar = vi.fn(), aoQuadros = vi.fn()
  return { rtc, g, video, quadro, aoFalhar, aoQuadros }
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('o vídeo do navegador por WebRTC', () => {
  it('só recebe vídeo, prefere H.264, manda a oferta inteira, aplica a resposta e mede os quadros por segundo', async () => {
    const { rtc, g, video, quadro, aoFalhar, aoQuadros } = cenario()
    const conexao = conectarVideo('c1', video, { aoFalhar, aoQuadros })
    await andar()
    const [pc] = rtc.conexoes
    expect(pc.config).toEqual({ iceServers: [] })
    expect(pc.transceptores).toMatchObject([{ tipo: 'video', direcao: 'recvonly' }])
    expect((pc.transceptores[0].preferencias as Array<{ mimeType: string; sdpFmtpLine?: string }>).map((c) => c.mimeType + ' ' + (c.sdpFmtpLine ?? ''))).toEqual([
      'video/H264 packetization-mode=1;profile-level-id=42e01f', 'video/H264 packetization-mode=0', 'video/VP8 ',
    ])
    expect(g.de('POST', '/navegador/video').map((c) => [c.caminho, c.corpo])).toEqual([['/conversas/c1/navegador/video', { sdp: 'v=0\r\noferta' }]])
    expect(pc.remoteDescription).toEqual({ type: 'answer', sdp: VIDEO_ABERTO.corpo.sdp })
    pc.entregarTrilha()
    expect(video.srcObject).toEqual({ id: 'fluxo' })
    pc.mudarEstado('connected')
    for (let t = 0; t <= 1_000; t += 40) quadro(t)
    expect(aoQuadros).toHaveBeenLastCalledWith(25)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(aoFalhar).not.toHaveBeenCalled()
    conexao.fechar()
  })

  it('espera a coleta dos candidatos até 1,5 s, sem trickle', async () => {
    webRtcFalso({ coletaCompleta: false })
    const g = gatewayFalso(() => ({ corpo: {} }), { video: () => VIDEO_ABERTO })
    conectarVideo('c1', videoFalso().video, { aoFalhar: vi.fn() })
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1_500)
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
  })

  it('404: vídeo desligado no ambiente, falha uma vez e não tenta de novo', async () => {
    const { g, video, aoFalhar } = cenario({ status: 404, corpo: { erro: 'video_desligado' } })
    const conexao = conectarVideo('c1', video, { aoFalhar })
    await andar()
    expect(aoFalhar.mock.calls).toEqual([['desligado']])
    conexao.pagina()
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
    expect(g.chamadas.filter((c) => c.metodo === 'DELETE')).toHaveLength(0)
  })

  it('409: a página ainda não abriu; espera o próximo `pagina` e tenta de novo', async () => {
    const { rtc, g, video, aoFalhar } = cenario({ status: 409, corpo: { erro: 'sem_pagina' } })
    const conexao = conectarVideo('c1', video, { aoFalhar })
    await andar()
    expect(aoFalhar).not.toHaveBeenCalled()
    expect(rtc.conexoes[0].fechada).toBe(true)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
    conexao.pagina()
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(2)
    expect(rtc.conexoes[1].remoteDescription?.sdp).toBe(VIDEO_ABERTO.corpo.sdp)
    expect(aoFalhar).not.toHaveBeenCalled()
  })

  it('502: o servidor de vídeo falhou; cai para o JPEG uma vez só', async () => {
    const { g, video, aoFalhar } = cenario({ status: 502, corpo: { erro: 'video_falhou' } })
    const conexao = conectarVideo('c1', video, { aoFalhar })
    await andar()
    conexao.pagina()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(aoFalhar.mock.calls).toEqual([['recusado']])
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
  })

  it('sem quadro em 6 s: cai para o JPEG uma vez, fecha a conexão e apaga a sessão', async () => {
    const { rtc, g, video, aoFalhar } = cenario()
    conectarVideo('c1', video, { aoFalhar })
    await andar()
    await vi.advanceTimersByTimeAsync(5_900)
    expect(aoFalhar).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    rtc.conexoes[0].onconnectionstatechange?.()
    expect(aoFalhar.mock.calls).toEqual([['sem_quadro']])
    expect(rtc.conexoes[0].fechada).toBe(true)
    await andar()
    expect(g.de('DELETE', '/navegador/video/' + VIDEO_ABERTO.corpo.sessao)).toHaveLength(1)
  })

  it('`failed` cai na hora; `disconnected` só depois de 5 s sem voltar', async () => {
    const { rtc, video, quadro, aoFalhar } = cenario()
    conectarVideo('c1', video, { aoFalhar })
    await andar()
    const [pc] = rtc.conexoes
    pc.entregarTrilha()
    quadro(0)
    pc.mudarEstado('disconnected')
    await vi.advanceTimersByTimeAsync(4_000)
    pc.mudarEstado('connected')
    await vi.advanceTimersByTimeAsync(4_000)
    expect(aoFalhar).not.toHaveBeenCalled()
    pc.mudarEstado('disconnected')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(aoFalhar.mock.calls).toEqual([['conexao']])
    pc.mudarEstado('failed')
    expect(aoFalhar).toHaveBeenCalledTimes(1)
  })

  it('`fechar` encerra a conexão, chama o DELETE da sessão e solta o vídeo', async () => {
    const { rtc, g, video, quadro, aoFalhar } = cenario()
    const conexao = conectarVideo('c1', video, { aoFalhar })
    await andar()
    rtc.conexoes[0].entregarTrilha()
    quadro(0)
    conexao.fechar()
    await andar()
    expect(rtc.conexoes[0].fechada).toBe(true)
    expect(video.srcObject).toBeNull()
    expect(g.de('DELETE', '/navegador/video/' + VIDEO_ABERTO.corpo.sessao)).toHaveLength(1)
    rtc.conexoes[0].mudarEstado('failed')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(aoFalhar).not.toHaveBeenCalled()
  })

  it('fechar com a oferta no ar: a sessão que chega depois é apagada', async () => {
    webRtcFalso()
    let liberar!: () => void
    const g = gatewayFalso(() => ({ corpo: {} }), { video: (c) => (c.metodo === 'POST' ? new Promise<Resposta>((r) => { liberar = () => r(VIDEO_ABERTO) }) : undefined) })
    const aoFalhar = vi.fn()
    const conexao = conectarVideo('c1', videoFalso().video, { aoFalhar })
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
    conexao.fechar()
    liberar()
    await andar()
    expect(g.de('DELETE', '/navegador/video/' + VIDEO_ABERTO.corpo.sessao)).toHaveLength(1)
    expect(aoFalhar).not.toHaveBeenCalled()
  })

  it('fora da vista (painel fechado ou aba oculta), o prazo do primeiro quadro não corre; de volta, corre de novo', async () => {
    const { rtc, video, aoFalhar } = cenario()
    const conexao = conectarVideo('c1', video, { aoFalhar })
    await andar()
    conexao.mostrar(false)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(aoFalhar).not.toHaveBeenCalled()
    expect(rtc.conexoes[0].fechada).toBe(false)
    conexao.mostrar(true)
    await vi.advanceTimersByTimeAsync(6_000)
    expect(aoFalhar.mock.calls).toEqual([['sem_quadro']])
  })

  it('o primeiro quadro avisa uma vez (a foto sai da frente só aí)', async () => {
    const { rtc, video, quadro, aoFalhar } = cenario()
    const aoPrimeiro = vi.fn()
    conectarVideo('c1', video, { aoFalhar, aoPrimeiro })
    await andar()
    expect(aoPrimeiro).not.toHaveBeenCalled()
    rtc.conexoes[0].entregarTrilha()
    quadro(0)
    quadro(40)
    expect(aoPrimeiro).toHaveBeenCalledTimes(1)
  })

  it('a fonte só liga o vídeo depois do primeiro `pagina`, repassa o tamanho e guarda a conexão quando a tela sai', async () => {
    const { g, rtc } = cenario()
    const aoFalhar = vi.fn(), aoPronto = vi.fn()
    const fonte = criarFonteDeVideo('c1', { aoFalhar, aoPronto })
    const tamanhos: unknown[] = []
    fonte.fonte.assinarTela((t) => tamanhos.push(t))
    expect(fonte.fonte.video.autoplay && fonte.fonte.video.muted && fonte.fonte.video.hasAttribute('playsinline')).toBe(true)
    const desligar = fonte.fonte.ligar(vi.fn())
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(0)
    fonte.pagina({ largura: 720, altura: 540 })
    fonte.pagina({ largura: 720, altura: 540 })
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
    expect(tamanhos).toEqual([{ largura: 720, altura: 540 }])
    // A tela sai (painel fechado) e volta: a mesma conexão, sem oferta nova nem DELETE, e sem cair por falta de quadro.
    desligar()
    await vi.advanceTimersByTimeAsync(20_000)
    const religar = fonte.fonte.ligar(vi.fn())
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
    expect(g.chamadas.filter((c) => c.metodo === 'DELETE')).toHaveLength(0)
    expect(rtc.conexoes).toHaveLength(1)
    expect(aoFalhar).not.toHaveBeenCalled()
    religar()
    fonte.encerrar()
    await andar()
    expect(g.de('DELETE', '/navegador/video/' + VIDEO_ABERTO.corpo.sessao)).toHaveLength(1)
    fonte.pagina({ largura: 800, altura: 600 })
    await andar()
    expect(g.de('POST', '/navegador/video')).toHaveLength(1)
  })
})

describe('a geometria com o recorte do vídeo', () => {
  /** A moldura de uma página de 720×540 mostrada em 360×270, a partir de (100, 50). */
  function moldura() {
    const el = document.createElement('div')
    el.dataset.pronta = '720x540'
    el.getBoundingClientRect = () => new DOMRect(100, 50, 360, 270)
    return el
  }

  it('o ponto é relativo à moldura (a área da página), com o tamanho de `pagina.tela`', () => {
    const m = moldura()
    expect(pontoNaImagem(m, 100, 50)).toEqual({ x: 0, y: 0, largura: 720, altura: 540 })
    expect(pontoNaImagem(m, 280, 185)).toEqual({ x: 0.5, y: 0.5, largura: 720, altura: 540 })
    expect(pontoNaImagem(m, 460, 185)).toBeNull()
    expect(pontoNaImagem(m, 99, 50)).toBeNull()
    delete m.dataset.pronta
    expect(pontoNaImagem(m, 280, 185)).toBeNull()
  })

  it('a entrada manda o mesmo formato de hoje, com a moldura no lugar da imagem', () => {
    const area = document.createElement('div')
    const m = moldura()
    area.appendChild(m)
    const enviar = vi.fn(async () => ({ ativa: 1, guias: [], voltar: false, avancar: false }) as GuiasDoNavegador)
    const canal = { enviar, conectado: () => true } as unknown as ReturnType<typeof criarCanal>
    const parar = ouvirEntrada(area, m as unknown as HTMLCanvasElement, canal, 1, 'https://exemplo.com/', vi.fn(), vi.fn(), vi.fn())
    area.dispatchEvent(new MouseEvent('mousemove', { clientX: 280, clientY: 185 }))
    expect(enviar).toHaveBeenCalledWith('mover', { guia: 1, x: 0.5, y: 0.5, largura: 720, altura: 540 })
    parar()
  })
})
