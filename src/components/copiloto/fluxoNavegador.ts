import { limpo } from './fontes'

/** Um quadro reduzido é pequeno; maior que isto não é o que o gateway manda e não vai à tela. */
const MAIOR_QUADRO = 600_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

export interface QuadroDoNavegador {
  /** Só JPEG em memória, nunca um endereço vindo da página. */
  src: string
  video?: { assinar: (fn: (src: string, n: number, y?: number, jpeg?: Blob) => void) => () => void }
  /** O endereço da página, só o que cabe mostrar (sem caractere invisível). */
  endereco: string
  /** O nome do site partido em dois: o começo ("app.oryon.com.br.") e o domínio que manda nele ("entrar-agora.com"). */
  antes: string
  dominio: string
  /**
   * Modo vídeo (WebRTC): a fonte que liga o `<video>` e dá o tamanho da página. Sem ela, as fotos JPEG de hoje.
   * Com ela e ainda com foto (`video` ou `src`), o vídeo está voltando: a foto fica à vista até o primeiro quadro.
   */
  midia?: FonteDeVideo
  /** As fotos JPEG estão aqui como reserva, porque o vídeo falhou nesta conversa (o motivo vai ao diagnóstico). */
  reserva?: string
}

/** O tamanho da página remota, em px, do evento `pagina` (o canto superior esquerdo do vídeo de 1440×1080). */
export interface TamanhoDaPagina { largura: number; altura: number }

/**
 * O que a tela precisa para mostrar o vídeo: o `<video>` (da fonte, para sobreviver ao painel fechado), o tamanho
 * da página (assinado) e `ligar`, que põe o vídeo à vista e devolve o tirar da vista.
 */
export interface FonteDeVideo {
  video: HTMLVideoElement
  assinarTela: (fn: (tela: TamanhoDaPagina) => void) => () => void
  ligar: (aoQuadros: (porSegundo: number) => void) => () => void
  /** Só com o diagnóstico ligado: o gesto (em fração da moldura) e o resumo das medidas do gesto até a imagem. */
  medicao?: { gesto: (fx: number, fy: number) => void; resumo: () => string }
}

/** Os sufixos de dois níveis mais comuns: o domínio registrável fica com três partes ("clinica.com.br"). */
const SUFIXOS_DE_DOIS_NIVEIS = new Set([
  'com.br', 'gov.br', 'org.br', 'net.br', 'edu.br', 'art.br', 'med.br', 'adv.br', 'eng.br', 'ind.br', 'inf.br', 'blog.br', 'coop.br',
  'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'com.au', 'net.au', 'org.au', 'gov.au', 'com.ar', 'com.mx', 'com.pt', 'co.jp', 'co.nz', 'com.co',
])
/** Quanto do endereço é lido para achar o nome: o gateway manda até 2000; o nome do site cabe sempre nisso. */
const ENDERECO_LIDO = 2000

/**
 * O domínio que manda no nome (item 6 da revisão): as duas últimas partes, ou três quando as duas últimas são um
 * sufixo da lista ("clinica.com.br"). Fora da lista, nada de adivinhar: "app.oryon.com.br.ag" é de "br.ag".
 */
export function partesDoNome(endereco: string): { antes: string; dominio: string } {
  let host = ''
  try {
    host = new URL(endereco).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return { antes: '', dominio: '' }
  }
  const partes = host.split('.')
  const tres = partes.length >= 3 && SUFIXOS_DE_DOIS_NIVEIS.has(partes.slice(-2).join('.'))
  const dominio = partes.slice(tres ? -3 : -2).join('.')
  return { antes: host.slice(0, host.length - dominio.length), dominio }
}

/** O quadro como o gateway manda (`imagem` em base64 e o `endereco`); o que vier fora disso não vira imagem. */
export function lerQuadro(ev: Record<string, unknown>): QuadroDoNavegador | null {
  const { imagem, endereco } = ev
  if (ev.jpeg instanceof Blob && ev.jpeg.type === 'image/jpeg' && ev.jpeg.size <= 450000) {
    const inteiro = typeof endereco === 'string' ? limpo(endereco, ENDERECO_LIDO) : ''
    return { src: typeof createImageBitmap === 'function' ? '' : URL.createObjectURL(ev.jpeg), endereco: inteiro, ...partesDoNome(inteiro) }
  }
  if (typeof imagem !== 'string' || imagem.length === 0 || imagem.length > MAIOR_QUADRO || !BASE64.test(imagem)) return null
  // O nome sai do endereço inteiro, e não do cortado: o corte faria "….app.oryon.com.br.evil.com" parecer da Oryon.
  const inteiro = typeof endereco === 'string' ? limpo(endereco, ENDERECO_LIDO) : ''
  return { src: `data:image/jpeg;base64,${imagem}`, endereco: inteiro, ...partesDoNome(inteiro) }
}

/** A tela de vídeo do serviço (§4 do contrato): a página fica no canto superior esquerdo dela. */
export const TELA_DE_VIDEO: TamanhoDaPagina = { largura: 1440, altura: 1080 }
const dentro = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= max

/**
 * O evento `pagina { endereco, guia, tela }` do modo vídeo: o endereço (como o do quadro) e o tamanho da página.
 * Fora da tela de vídeo não há recorte possível: o evento não vale.
 */
export function lerPagina(ev: Record<string, unknown>): { endereco: string; antes: string; dominio: string; tela: TamanhoDaPagina } | null {
  const tela = (ev.tela ?? {}) as Record<string, unknown>
  if (!dentro(tela.largura, TELA_DE_VIDEO.largura) || !dentro(tela.altura, TELA_DE_VIDEO.altura)) return null
  const inteiro = typeof ev.endereco === 'string' ? limpo(ev.endereco, ENDERECO_LIDO) : ''
  return { endereco: inteiro, ...partesDoNome(inteiro), tela: { largura: Math.round(tela.largura), altura: Math.round(tela.altura) } }
}

/** O barramento de quadros: guarda o último, entrega aos que assinam e controla os blobs em memória. */
export function criarBarramentoDeQuadros() {
  let imagem = '', numero = 0
  let jpeg: Blob | undefined, y: number | undefined
  const blobs: string[] = []
  let mostrar: ((src: string, n: number, y?: number, jpeg?: Blob) => void) | undefined
  const video = { assinar(fn: (src: string, n: number, y?: number, jpeg?: Blob) => void) {
    mostrar = fn
    fn(imagem, numero, y, jpeg)
    return () => { if (mostrar === fn) mostrar = undefined }
  } }
  return {
    video,
    /** Guarda o quadro que chegou (e o blob, se houver), sem mostrar ainda. */
    guardar(q: QuadroDoNavegador, ev: Record<string, unknown>) {
      numero = typeof ev.quadroId === 'number' ? ev.quadroId : 0
      y = typeof ev.scrollY === 'number' ? ev.scrollY : undefined
      jpeg = ev.jpeg instanceof Blob ? ev.jpeg : undefined
      imagem = q.src
      if (imagem.startsWith('blob:')) {
        blobs.push(imagem)
        if (blobs.length > 4) URL.revokeObjectURL(blobs.shift()!)
      }
    },
    /** Mostra o último quadro guardado a quem assina. */
    mostrar() { mostrar?.(imagem, numero, y, jpeg) },
    liberar() { blobs.forEach(url => URL.revokeObjectURL(url)) },
  }
}
