// O vídeo do navegador por WebRTC (caminho B). Só recebe vídeo; os comandos seguem pelo canal de hoje.
// Qualquer falha devolve a tela às fotos JPEG, uma vez só: quem decide é o `aoFalhar` de quem chamou.
import { copilotoApi, ErroDoVideoNavegador } from './api'
import type { FonteDeVideo, TamanhoDaPagina } from './fluxoNavegador'

/**
 * Por que o vídeo caiu. `desligado` (404, quadro JPEG no modo vídeo, nenhum `pagina`) é definitivo na conversa;
 * os outros voltam ao JPEG e o vídeo é tentado de novo mais tarde.
 */
export type MotivoDaFalha = 'desligado' | 'recusado' | 'sem_pagina' | 'sem_quadro' | 'conexao'

/** Espera pelos candidatos antes da oferta (sem trickle). */
export const COLETA_MS = 1_500
/** Sem o primeiro quadro depois da resposta, o vídeo não serve. */
export const SEM_QUADRO_MS = 6_000
/** `disconnected` por mais que isto é queda. */
export const DESCONECTADO_MS = 5_000
/** O gateway tem 8 s para o servidor de vídeo; a oferta inteira não passa disto. */
export const PRAZO_DA_OFERTA_MS = 12_000
/** 409 (a página ainda não abriu): tenta de novo a cada `pagina`, até este tanto de vezes. */
const ESPERAS_PELA_PAGINA = 5

type VideoComQuadros = HTMLVideoElement & {
  requestVideoFrameCallback?: (fn: (agora: number) => void) => number
  cancelVideoFrameCallback?: (id: number) => void
}

/** H.264 primeiro (o que o serviço codifica), com `packetization-mode=1` na frente; os outros ficam depois. */
function preferirH264(transceptor: RTCRtpTransceiver) {
  try {
    const codecs = typeof RTCRtpReceiver !== 'undefined' ? RTCRtpReceiver.getCapabilities?.('video')?.codecs : undefined
    if (!codecs?.length || typeof transceptor.setCodecPreferences !== 'function') return
    const h264 = (c: RTCRtpCodec) => c.mimeType.toLowerCase() === 'video/h264'
    const modo1 = (c: RTCRtpCodec) => /packetization-mode=1/.test(c.sdpFmtpLine ?? '')
    const preferidos = codecs.filter(h264).sort((a, b) => Number(modo1(b)) - Number(modo1(a)))
    if (preferidos.length) transceptor.setCodecPreferences([...preferidos, ...codecs.filter(c => !h264(c))])
  } catch { /* o navegador escolhe sozinho */ }
}

/** Espera a coleta dos candidatos terminar, até `COLETA_MS`. */
function coletar(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise<void>(pronto => {
    const prazo = setTimeout(fim, COLETA_MS)
    function mudou() { if (pc.iceGatheringState === 'complete') fim() }
    function fim() {
      clearTimeout(prazo)
      pc.removeEventListener('icegatheringstatechange', mudou)
      pronto()
    }
    pc.addEventListener('icegatheringstatechange', mudou)
  })
}

/**
 * Liga o `<video>` ao vídeo da conversa. `aoFalhar` vem uma vez só (e a conexão já fechada); `aoQuadros` traz os
 * quadros por segundo a cada segundo; `aoPrimeiro`, o primeiro quadro mostrado. `pagina()` avisa que chegou um
 * evento `pagina`: depois de um 409, tenta de novo. `mostrar(false)`: o vídeo saiu da vista (painel fechado ou aba
 * oculta); a conexão continua, mas nem a medida nem o prazo do primeiro quadro correm.
 */
export function conectarVideo(conversaId: string, video: HTMLVideoElement, { aoFalhar, aoQuadros, aoPrimeiro }: {
  aoFalhar: (motivo: MotivoDaFalha) => void
  aoQuadros?: (porSegundo: number) => void
  aoPrimeiro?: () => void
}): { fechar(): void; pagina(): void; mostrar(sim: boolean): void } {
  const v = video as VideoComQuadros
  let pc: RTCPeerConnection | null = null
  let sessao: string | null = null
  let fechado = false, falhou = false, esperando = false, esperas = 0
  let semQuadro: ReturnType<typeof setTimeout> | undefined, desconectado: ReturnType<typeof setTimeout> | undefined
  let chamada = 0, primeiro = false, inicio = -1, contados = 0, oculto = false, respondida = false

  const largarSessao = (id: string | null) => { if (id) void copilotoApi.fecharVideoNavegador(conversaId, id).catch(() => undefined) }
  function pararDeMedir() {
    clearTimeout(semQuadro)
    if (chamada) v.cancelVideoFrameCallback?.(chamada)
    chamada = 0
    inicio = -1
    contados = 0
    v.removeEventListener('loadeddata', chegouOPrimeiro)
  }
  function encerrar() {
    pararDeMedir()
    clearTimeout(desconectado)
    pc?.close()
    pc = null
    largarSessao(sessao)
    sessao = null
    v.srcObject = null
  }
  function falhar(motivo: MotivoDaFalha) {
    if (fechado || falhou) return
    falhou = true
    encerrar()
    aoFalhar(motivo)
  }
  function chegouOPrimeiro() {
    if (primeiro || fechado || falhou) return
    primeiro = true
    clearTimeout(semQuadro)
    aoPrimeiro?.()
  }
  /** O prazo do primeiro quadro só corre com a resposta aplicada e o vídeo à vista. */
  function vigiarPrimeiro() {
    clearTimeout(semQuadro)
    if (!primeiro && respondida && !oculto && !fechado && !falhou) semQuadro = setTimeout(() => falhar('sem_quadro'), SEM_QUADRO_MS)
  }
  // Os quadros por segundo de verdade, contados no que o navegador mostrou.
  function contar(agora: number) {
    chamada = 0
    if (fechado || falhou || oculto) return
    chegouOPrimeiro()
    if (inicio < 0) inicio = agora
    else contados++
    if (agora - inicio >= 1_000) {
      aoQuadros?.(Math.round((1_000 * contados) / (agora - inicio)))
      inicio = agora
      contados = 0
    }
    chamada = v.requestVideoFrameCallback!(contar)
  }
  function medir() {
    if (oculto || !v.srcObject || fechado || falhou) return
    if (typeof v.requestVideoFrameCallback === 'function') { if (!chamada) chamada = v.requestVideoFrameCallback(contar) }
    else if (!primeiro) v.addEventListener('loadeddata', chegouOPrimeiro)
  }

  async function tentar() {
    esperando = false
    const conexao = pc = new RTCPeerConnection({ iceServers: [] })
    preferirH264(conexao.addTransceiver('video', { direction: 'recvonly' }))
    conexao.ontrack = (ev) => {
      if (pc !== conexao) return
      v.srcObject = ev.streams[0] ?? new MediaStream([ev.track])
      medir()
    }
    conexao.onconnectionstatechange = () => {
      if (pc !== conexao) return
      const estado = conexao.connectionState
      if (estado === 'failed') falhar('conexao')
      else if (estado === 'disconnected') { if (!desconectado) desconectado = setTimeout(() => falhar('conexao'), DESCONECTADO_MS) }
      else if (estado === 'connected') { clearTimeout(desconectado); desconectado = undefined }
    }
    try {
      await conexao.setLocalDescription(await conexao.createOffer())
      await coletar(conexao)
      if (pc !== conexao || fechado) return
      const prazo = new AbortController()
      const relogio = setTimeout(() => prazo.abort(), PRAZO_DA_OFERTA_MS)
      let resposta: { sdp: string; sessao: string }
      try {
        resposta = await copilotoApi.abrirVideoNavegador(conversaId, conexao.localDescription?.sdp ?? '', prazo.signal)
      } finally { clearTimeout(relogio) }
      // Fechou enquanto a oferta ia: a sessão nova não tem dono e sai já.
      if (pc !== conexao || fechado || falhou) { largarSessao(resposta.sessao); return }
      sessao = resposta.sessao
      await conexao.setRemoteDescription({ type: 'answer', sdp: resposta.sdp })
      if (pc !== conexao) return
      respondida = true
      vigiarPrimeiro()
    } catch (e) {
      if (pc !== conexao || fechado) return
      const falha = e instanceof ErroDoVideoNavegador ? e.falha : 'video_falhou'
      if (falha === 'sem_pagina' && esperas < ESPERAS_PELA_PAGINA) {
        esperas++
        conexao.close()
        pc = null
        esperando = true
        return
      }
      falhar(falha === 'video_desligado' ? 'desligado' : falha === 'sem_pagina' ? 'sem_pagina' : 'recusado')
    }
  }
  void tentar()

  return {
    fechar() {
      if (fechado) return
      fechado = true
      encerrar()
    },
    pagina() {
      if (esperando && !fechado && !falhou) void tentar()
    },
    mostrar(sim) {
      if (fechado || falhou || oculto === !sim) return
      oculto = !sim
      if (oculto) pararDeMedir()
      else { medir(); vigiarPrimeiro() }
    },
  }
}

/** O `<video>` da fonte: é dela, e não da tela, para sobreviver ao painel fechado sem nova oferta. */
function criarElementoDeVideo() {
  const video = document.createElement('video')
  video.className = 'nv-video'
  video.muted = true
  video.autoplay = true
  video.setAttribute('playsinline', '')
  video.setAttribute('disablepictureinpicture', '')
  video.setAttribute('aria-hidden', 'true')
  return video
}

/**
 * A fonte de vídeo de uma assinatura do `ao-vivo`: guarda o tamanho da página e só liga o vídeo depois do primeiro
 * `pagina` desta assinatura (a página existe e o gateway já assinou o serviço com `midia=webrtc`). A conexão vive até
 * `encerrar`: a tela que sai (painel fechado) só a tira da vista, e a que volta reaproveita o mesmo `<video>`.
 */
export function criarFonteDeVideo(conversaId: string, { aoFalhar, aoPronto }: {
  aoFalhar: (motivo: MotivoDaFalha) => void
  /** O primeiro quadro de vídeo chegou: a tela pode trocar as fotos pelo vídeo. */
  aoPronto?: () => void
}, visivelNoInicio = true) {
  const video = criarElementoDeVideo()
  let tela: TamanhoDaPagina | null = null
  let ouvinte: ((t: TamanhoDaPagina) => void) | undefined
  let aoQuadros: ((n: number) => void) | undefined
  let conexao: ReturnType<typeof conectarVideo> | null = null
  let encerrada = false, pronta = false, visivel = visivelNoInicio
  const atualizar = () => {
    const aVista = !!aoQuadros && visivel
    conexao?.mostrar(aVista)
    // Fora do documento o <video> pausa; de volta, continua de onde está (mudo, sem pedir licença).
    if (aVista && video.paused && typeof MediaStream !== 'undefined' && video.srcObject instanceof MediaStream) void video.play().catch(() => undefined)
  }
  const conectar = () => {
    if (encerrada || !aoQuadros || !tela || conexao) return
    conexao = conectarVideo(conversaId, video, {
      aoQuadros: n => aoQuadros?.(n),
      aoPrimeiro: () => { pronta = true; aoPronto?.() },
      aoFalhar: motivo => { if (!encerrada) aoFalhar(motivo) },
    })
    atualizar()
  }
  const fonte: FonteDeVideo = {
    video,
    assinarTela(fn) {
      ouvinte = fn
      if (tela) fn(tela)
      return () => { if (ouvinte === fn) ouvinte = undefined }
    },
    ligar(fn) {
      aoQuadros = fn
      conectar()
      atualizar()
      return () => {
        if (aoQuadros !== fn) return
        aoQuadros = undefined
        atualizar()
      }
    },
  }
  return {
    fonte,
    /** Já mostrou o primeiro quadro de vídeo. */
    pronta: () => pronta,
    /** Chegou um `pagina`: atualiza o tamanho, liga o vídeo se faltava e reanima a espera do 409. */
    pagina(novo: TamanhoDaPagina) {
      if (encerrada) return
      if (!tela || tela.largura !== novo.largura || tela.altura !== novo.altura) {
        tela = novo
        ouvinte?.(novo)
      }
      if (conexao) conexao.pagina()
      else conectar()
    },
    /** A aba ficou oculta ou voltou. */
    visivel(sim: boolean) {
      visivel = sim
      atualizar()
    },
    /** Acabou (fim da assinatura, troca de modo ou 30 s fora da vista): fecha a conexão e apaga a sessão. */
    encerrar() {
      encerrada = true
      conexao?.fechar()
      conexao = null
      video.remove()
    },
  }
}
