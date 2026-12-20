// O vídeo do navegador por WebRTC (caminho B). Só recebe vídeo; os comandos seguem pelo canal de hoje.
// Qualquer falha devolve a tela às fotos JPEG, uma vez só: quem decide é o `aoFalhar` de quem chamou.
import { copilotoApi, ErroDoVideoNavegador } from './api'
import type { FonteDeVideo, TamanhoDaPagina } from './fluxoNavegador'

/** Por que o vídeo caiu: `desligado` (404) não tenta de novo nesta conversa; os outros também voltam ao JPEG. */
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
 * quadros por segundo a cada segundo. `pagina()` avisa que chegou um evento `pagina`: depois de um 409, tenta de novo.
 */
export function conectarVideo(conversaId: string, video: HTMLVideoElement, { aoFalhar, aoQuadros }: {
  aoFalhar: (motivo: MotivoDaFalha) => void
  aoQuadros?: (porSegundo: number) => void
}): { fechar(): void; pagina(): void } {
  const v = video as VideoComQuadros
  let pc: RTCPeerConnection | null = null
  let sessao: string | null = null
  let fechado = false, falhou = false, esperando = false, esperas = 0
  let semQuadro: ReturnType<typeof setTimeout> | undefined, desconectado: ReturnType<typeof setTimeout> | undefined
  let chamada = 0, primeiro = false, inicio = -1, contados = 0

  const largarSessao = (id: string | null) => { if (id) void copilotoApi.fecharVideoNavegador(conversaId, id).catch(() => undefined) }
  function encerrar() {
    clearTimeout(semQuadro)
    clearTimeout(desconectado)
    if (chamada) v.cancelVideoFrameCallback?.(chamada)
    chamada = 0
    v.removeEventListener('loadeddata', chegouOPrimeiro)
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
    if (primeiro) return
    primeiro = true
    clearTimeout(semQuadro)
  }
  // Os quadros por segundo de verdade, contados no que o navegador mostrou.
  function contar(agora: number) {
    chamada = 0
    if (fechado || falhou) return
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
    if (typeof v.requestVideoFrameCallback === 'function') { if (!chamada) chamada = v.requestVideoFrameCallback(contar) }
    else v.addEventListener('loadeddata', chegouOPrimeiro)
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
      if (pc === conexao && !primeiro) semQuadro = setTimeout(() => falhar('sem_quadro'), SEM_QUADRO_MS)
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
  }
}

/**
 * A fonte de vídeo de uma assinatura do `ao-vivo`: guarda o tamanho da página e só liga o `<video>` depois do
 * primeiro `pagina` desta assinatura (a página existe e o gateway já assinou o serviço com `midia=webrtc`).
 */
export function criarFonteDeVideo(conversaId: string, aoFalhar: (motivo: MotivoDaFalha) => void) {
  let tela: TamanhoDaPagina | null = null
  let ouvinte: ((t: TamanhoDaPagina) => void) | undefined
  let alvo: { video: HTMLVideoElement; aoQuadros: (n: number) => void } | null = null
  let conexao: ReturnType<typeof conectarVideo> | null = null
  let encerrada = false
  const conectar = () => {
    if (encerrada || !alvo || !tela || conexao) return
    conexao = conectarVideo(conversaId, alvo.video, { aoQuadros: alvo.aoQuadros, aoFalhar: motivo => { if (!encerrada) aoFalhar(motivo) } })
  }
  const fonte: FonteDeVideo = {
    assinarTela(fn) {
      ouvinte = fn
      if (tela) fn(tela)
      return () => { if (ouvinte === fn) ouvinte = undefined }
    },
    ligar(video, aoQuadros) {
      const este = alvo = { video, aoQuadros }
      conectar()
      return () => {
        if (alvo !== este) return
        alvo = null
        conexao?.fechar()
        conexao = null
      }
    },
  }
  return {
    fonte,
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
    /** A assinatura acabou: o gateway apaga a sessão junto, e esta fonte não liga mais nada. */
    encerrar() {
      encerrada = true
      conexao?.fechar()
      conexao = null
    },
  }
}
