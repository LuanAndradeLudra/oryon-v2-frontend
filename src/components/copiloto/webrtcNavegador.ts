// O vídeo do navegador por WebRTC (caminho B). Só recebe vídeo; os comandos seguem pelo canal de hoje.
// Qualquer falha devolve a tela às fotos JPEG, uma vez só: quem decide é o `aoFalhar` de quem chamou.
import { copilotoApi, ErroDoVideoNavegador } from './api'
import type { FonteDeVideo, TamanhoDaPagina } from './fluxoNavegador'

/**
 * Por que o vídeo caiu. `desligado` (404 ou quadro JPEG no modo vídeo) é definitivo na conversa;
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
/** O vídeo que já tocava e parou de mandar quadros por este tempo caiu (ex.: o servidor reiniciou a gravação). */
export const PARADO_MS = 3_000
/** A página mudou de tamanho: o serviço reinicia a gravação ~400 ms depois; a nova oferta sai depois disto. */
export const REINICIO_MS = 700
/** 409 (a página ainda não abriu): tenta de novo a cada `pagina`, até este tanto de vezes. */
const ESPERAS_PELA_PAGINA = 5

type VideoComQuadros = HTMLVideoElement & {
  requestVideoFrameCallback?: (fn: (agora: number, dados?: { expectedDisplayTime?: number }) => void) => number
  cancelVideoFrameCallback?: (id: number) => void
}
type ReceptorComEspera = { jitterBufferTarget?: number | null; playoutDelayHint?: number | null }

/** Sem colchão de espera no receptor (50–100 ms a menos). `jitterBufferTarget` no Chrome novo, `playoutDelayHint` no antigo. */
function esperaMinima(receptor?: RTCRtpReceiver | null) {
  if (!receptor) return
  const r = receptor as unknown as ReceptorComEspera
  try { if ('jitterBufferTarget' in r) r.jitterBufferTarget = 0 } catch { /* sem suporte: segue normal */ }
  try { r.playoutDelayHint = 0 } catch { /* idem */ }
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
export function conectarVideo(conversaId: string, video: HTMLVideoElement, { aoFalhar, aoQuadros, aoPrimeiro, aoQuadro, tela }: {
  aoFalhar: (motivo: MotivoDaFalha) => void
  aoQuadros?: (porSegundo: number) => void
  aoPrimeiro?: () => void
  /** Cada quadro mostrado, com a hora em que vai à tela (a medição do gesto até a imagem). */
  aoQuadro?: (exibidoEm: number) => void
  /** O tamanho da página na hora da oferta (o da gravação, enquanto o vídeo não diz o dele). */
  tela?: TamanhoDaPagina | null
}): { fechar(): void; pagina(): void; mostrar(sim: boolean): void; tamanho(tela: TamanhoDaPagina): void } {
  const v = video as VideoComQuadros
  let pc: RTCPeerConnection | null = null
  let sessao: string | null = null
  let fechado = false, falhou = false, esperando = false, esperas = 0
  let semQuadro: ReturnType<typeof setTimeout> | undefined, desconectado: ReturnType<typeof setTimeout> | undefined
  let chamada = 0, primeiro = false, inicio = -1, contados = 0, oculto = false, respondida = false
  // `religou`: a nova oferta rápida (uma por queda) está no ar; volta a valer no primeiro quadro dela.
  let religou = false, parado: ReturnType<typeof setTimeout> | undefined
  let foto: HTMLCanvasElement | null = null
  // A mudança de tamanho já atendida (uma oferta por tamanho) e o relógio da oferta que a acompanha.
  let telaAtual: TamanhoDaPagina | null = tela ?? null, telaDaOferta: TamanhoDaPagina | null = null
  let atendido = '', reinicio: ReturnType<typeof setTimeout> | undefined

  const largarSessao = (id: string | null) => { if (id) void copilotoApi.fecharVideoNavegador(conversaId, id).catch(() => undefined) }
  function pararDeMedir() {
    clearTimeout(semQuadro)
    clearTimeout(parado)
    if (chamada) v.cancelVideoFrameCallback?.(chamada)
    chamada = 0
    inicio = -1
    contados = 0
    v.removeEventListener('loadeddata', chegouOPrimeiro)
  }
  /** O último quadro numa foto por cima do vídeo: fica à vista durante a nova oferta, até o primeiro quadro novo. */
  function congelar() {
    soltarFoto()
    const pai = v.parentNode
    if (!pai || !v.videoWidth || !v.videoHeight) return
    try {
      const c = document.createElement('canvas')
      c.width = v.videoWidth
      c.height = v.videoHeight
      const ctx = c.getContext('2d')
      if (!ctx) return
      ctx.drawImage(v, 0, 0)
      c.className = 'nv-foto-video'
      c.setAttribute('aria-hidden', 'true')
      c.style.width = v.style.width
      c.style.height = v.style.height
      pai.insertBefore(c, v.nextSibling)
      foto = c
    } catch { /* sem a foto, o vídeo some um instante */ }
  }
  function soltarFoto() {
    foto?.remove()
    foto = null
  }
  /**
   * Uma nova oferta na hora para a conexão que caiu, tenha ou não mostrado quadro (a gravação reinicia ao
   * redimensionar). Uma por queda: se esta também cair, a queda vale (e entra a espera de quem chamou).
   */
  function religar() {
    if (religou || fechado || falhou) return false
    religou = true
    novaOferta()
    return true
  }
  /** Troca a conexão por uma nova, com o último quadro numa foto por cima até o primeiro quadro novo. */
  function novaOferta() {
    clearTimeout(reinicio)
    congelar()
    pararDeMedir()
    clearTimeout(desconectado)
    desconectado = undefined
    const velha = pc
    pc = null
    velha?.close()
    largarSessao(sessao)
    sessao = null
    primeiro = false
    respondida = false
    void tentar()
  }
  function encerrar() {
    pararDeMedir()
    soltarFoto()
    clearTimeout(reinicio)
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
    religou = false
    clearTimeout(semQuadro)
    soltarFoto()
    aoPrimeiro?.()
  }
  /** O prazo do primeiro quadro só corre com a resposta aplicada e o vídeo à vista. */
  function vigiarPrimeiro() {
    clearTimeout(semQuadro)
    if (!primeiro && respondida && !oculto && !fechado && !falhou) semQuadro = setTimeout(() => { if (!religar()) falhar('sem_quadro') }, SEM_QUADRO_MS)
  }
  // Os quadros por segundo de verdade, contados no que o navegador mostrou.
  function contar(agora: number, dados?: { expectedDisplayTime?: number }) {
    chamada = 0
    if (fechado || falhou || oculto) return
    chegouOPrimeiro()
    clearTimeout(parado)
    parado = setTimeout(() => { religar() }, PARADO_MS)
    aoQuadro?.(dados?.expectedDisplayTime ?? agora)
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
    telaDaOferta = telaAtual
    const conexao = pc = new RTCPeerConnection({ iceServers: [] })
    const transceptor = conexao.addTransceiver('video', { direction: 'recvonly' })
    preferirH264(transceptor)
    esperaMinima(transceptor?.receiver)
    conexao.ontrack = (ev) => {
      if (pc !== conexao) return
      esperaMinima(ev.receiver)
      v.srcObject = ev.streams[0] ?? new MediaStream([ev.track])
      ev.track?.addEventListener?.('ended', () => { if (pc === conexao && !religar()) falhar('conexao') })
      medir()
    }
    conexao.onconnectionstatechange = () => {
      if (pc !== conexao) return
      const estado = conexao.connectionState
      // O vídeo que já tocava e cai ganha uma nova oferta na hora; antes do primeiro quadro, valem as regras de sempre.
      if (estado === 'failed' || estado === 'closed') { if (!religar()) falhar('conexao') }
      else if (estado === 'disconnected') {
        if (!religar() && !desconectado) desconectado = setTimeout(() => falhar('conexao'), DESCONECTADO_MS)
      } else if (estado === 'connected') { clearTimeout(desconectado); desconectado = undefined }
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
    // A página tem outro tamanho que o vídeo (1 px de folga): a gravação vai reiniciar. A nova oferta sai sozinha,
    // `REINICIO_MS` depois (um arrasto só gera uma), sem esperar a queda; uma vez por tamanho.
    tamanho(nova) {
      telaAtual = nova
      if (fechado || falhou) return
      const gravada = v.videoWidth && v.videoHeight ? { largura: v.videoWidth, altura: v.videoHeight } : telaDaOferta
      if (!gravada) return
      if (Math.abs(gravada.largura - nova.largura) <= 1 && Math.abs(gravada.altura - nova.altura) <= 1) {
        clearTimeout(reinicio)
        atendido = ''
        return
      }
      const chave = nova.largura + 'x' + nova.altura
      if (chave === atendido) return
      atendido = chave
      clearTimeout(reinicio)
      reinicio = setTimeout(() => { if (!fechado && !falhou) novaOferta() }, REINICIO_MS)
    },
    mostrar(sim) {
      if (fechado || falhou || oculto === !sim) return
      oculto = !sim
      if (oculto) pararDeMedir()
      else { medir(); vigiarPrimeiro() }
    },
  }
}

/** Diagnóstico ligado nesta máquina (`localStorage['oryon:medirNavegador'] = '1'`). Desligado, nada é criado. */
export function medicaoLigada() {
  try { return localStorage.getItem('oryon:medirNavegador') === '1' } catch { return false }
}

/** O recorte em volta do ponto, em px do vídeo. */
const RECORTE = 24
/** Diferença média (0–255, por canal RGB) a partir da qual o recorte mudou de verdade. */
export const LIMITE_DA_MUDANCA = 8
/** Depois do gesto, a imagem que muda depois disto já não é resposta a ele. */
export const JANELA_DO_GESTO_MS = 1_500
const AMOSTRAS = 50

function diferencaMedia(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let soma = 0, n = 0
  for (let i = 0; i + 3 < a.length && i + 3 < b.length; i += 4) {
    soma += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
    n += 3
  }
  return n ? soma / n : 0
}
const percentil = (ordenadas: number[], q: number) => ordenadas[Math.max(0, Math.ceil(q * ordenadas.length) - 1)]

/**
 * Mede o tempo do gesto (clique ou rolagem) até a imagem mudar em volta do ponto. `recortar(x, y)` lê o recorte
 * 24×24 do quadro atual (lança se o canvas ficar contaminado: aí a medição fica indisponível).
 */
export function criarMedidorDeGesto({ recortar, agora = () => performance.now(), limite = LIMITE_DA_MUDANCA }: {
  recortar: (x: number, y: number) => Uint8ClampedArray | null
  agora?: () => number
  limite?: number
}) {
  let indisponivel = false, total = 0
  let pendente: { em: number; x: number; y: number; base: Uint8ClampedArray } | null = null
  const amostras: number[] = []
  const ler = (x: number, y: number) => {
    try { return recortar(x, y) } catch { indisponivel = true; pendente = null; return null }
  }
  function resumo() {
    if (indisponivel) return 'medição indisponível'
    if (!amostras.length) return 'gesto→imagem sem amostras'
    const o = [...amostras].sort((a, b) => a - b)
    return 'gesto→imagem p50 ' + percentil(o, 0.5) + ' ms · p95 ' + percentil(o, 0.95) + ' ms · n ' + o.length
  }
  return {
    resumo,
    /** Um clique ou uma rolagem no ponto (px do vídeo): guarda a hora e o recorte de agora. */
    gesto(x: number, y: number) {
      if (indisponivel) return
      const base = ler(x, y)
      if (base) pendente = { em: agora(), x, y, base: new Uint8ClampedArray(base) }
    },
    /** Um quadro foi à tela: o primeiro que muda o recorte, até 1,5 s depois do gesto, vira uma amostra. */
    quadro(exibidoEm: number) {
      if (!pendente || indisponivel) return
      const passou = exibidoEm - pendente.em
      if (passou > JANELA_DO_GESTO_MS) { pendente = null; return }
      if (passou < 0) return
      const atual = ler(pendente.x, pendente.y)
      if (!atual || diferencaMedia(pendente.base, atual) <= limite) return
      pendente = null
      amostras.push(Math.round(passou))
      if (amostras.length > AMOSTRAS) amostras.shift()
      if (++total % 10 === 0) console.info('[navegador] ' + resumo())
    },
  }
}

/** A medição sobre o `<video>`: um canvas 24×24 fora da tela, criado só no primeiro gesto. */
function medirOVideo(video: HTMLVideoElement, tela: () => TamanhoDaPagina | null) {
  let ctx: CanvasRenderingContext2D | null | undefined
  const medidor = criarMedidorDeGesto({
    recortar(x, y) {
      if (ctx === undefined) {
        const c = document.createElement('canvas')
        c.width = c.height = RECORTE
        ctx = c.getContext('2d', { willReadFrequently: true })
      }
      if (!ctx) throw new Error('sem canvas')
      if (!video.videoWidth) return null
      ctx.drawImage(video, x - RECORTE / 2, y - RECORTE / 2, RECORTE, RECORTE, 0, 0, RECORTE, RECORTE)
      return ctx.getImageData(0, 0, RECORTE, RECORTE).data
    },
  })
  return {
    resumo: medidor.resumo,
    quadro: medidor.quadro,
    /** O ponto em fração da moldura; no vídeo, o px é o da página (o vídeo começa no canto dela, em escala 1). */
    gesto(fx: number, fy: number) {
      const t = tela()
      if (!t) return
      const x = Math.min(Math.max(fx * t.largura, RECORTE / 2), Math.max(RECORTE / 2, t.largura - RECORTE / 2))
      const y = Math.min(Math.max(fy * t.altura, RECORTE / 2), Math.max(RECORTE / 2, t.altura - RECORTE / 2))
      medidor.gesto(x, y)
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
  const medicao = medicaoLigada() ? medirOVideo(video, () => tela) : null
  const atualizar = () => {
    const aVista = !!aoQuadros && visivel
    conexao?.mostrar(aVista)
    // Fora do documento o <video> pausa; de volta, continua de onde está (mudo, sem pedir licença).
    if (aVista && video.paused && typeof MediaStream !== 'undefined' && video.srcObject instanceof MediaStream) void video.play().catch(() => undefined)
  }
  const conectar = () => {
    if (encerrada || !aoQuadros || !tela || conexao) return
    conexao = conectarVideo(conversaId, video, {
      tela,
      aoQuadros: n => aoQuadros?.(n),
      aoPrimeiro: () => { pronta = true; aoPronto?.() },
      aoQuadro: medicao ? t => medicao.quadro(t) : undefined,
      aoFalhar: motivo => { if (!encerrada) aoFalhar(motivo) },
    })
    atualizar()
  }
  const fonte: FonteDeVideo = {
    video,
    medicao: medicao ? { gesto: medicao.gesto, resumo: medicao.resumo } : undefined,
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
      if (conexao) { conexao.tamanho(novo); conexao.pagina() }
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
