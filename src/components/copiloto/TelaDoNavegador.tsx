import { forwardRef, useEffect, useLayoutEffect, useRef, type ForwardedRef } from 'react'
import { exibirVideo } from './videoNavegador'
import type { criarCanal } from './canalNavegador'
import { TELA_DE_VIDEO, type FonteDeVideo, type QuadroDoNavegador } from './fluxoNavegador'

/** O elemento da tela: canvas ou `<img>` (fotos JPEG), ou a moldura do vídeo (WebRTC), que é a área da página. */
export type ElementoDaTela = HTMLCanvasElement | HTMLImageElement | HTMLDivElement

export const usaCanvas = (quadro: QuadroDoNavegador | null) => typeof createImageBitmap === 'function' && !!quadro?.video
/** Como a tela mostra a página agora: muda o elemento, e a entrada precisa ser religada. */
export const modoDaTela = (quadro: QuadroDoNavegador | null) => (quadro?.midia ? 'video' : usaCanvas(quadro) ? 'canvas' : 'img')

type Indicador = { current: HTMLSpanElement | null }

function guardar<T>(ref: ForwardedRef<T>, el: T | null) {
  if (typeof ref === 'function') ref(el)
  else if (ref) ref.current = el
}

// A imagem da página remota: o vídeo (WebRTC), o canvas com as fotos, ou o <img> de reserva. O ref devolve o elemento da tela.
export const TelaDoNavegador = forwardRef<ElementoDaTela, {
  quadro: QuadroDoNavegador
  canal: { current: ReturnType<typeof criarCanal> | null }
  indicador: Indicador
}>(function TelaDoNavegador({ quadro, canal, indicador }, ref) {
  const img = useRef<HTMLCanvasElement>(null)
  const reserva = useRef<HTMLImageElement>(null)
  const usarCanvas = usaCanvas(quadro)
  useEffect(() => {
    const tela = img.current ?? reserva.current
    if (!quadro?.video || !tela) return
    const motivo = quadro.reserva ? ' · reserva JPEG (vídeo: ' + quadro.reserva + ')' : ''
    return exibirVideo(quadro.video, tela, n => canal.current?.confirmar(n), texto => {
      if (indicador.current && canal.current) indicador.current.title = canal.current.diagnostico() + ' · ' + texto + motivo
    })
  }, [quadro])
  if (quadro.midia) return <VideoDaPagina ref={ref} fonte={quadro.midia} indicador={indicador} />
  return usarCanvas ? <canvas ref={el => { img.current = el; guardar(ref, el) }} className="nv-video" role="img" aria-label="Página que o Copiloto está lendo" />
    : <img ref={el => { reserva.current = el; guardar(ref, el) }} src={quadro.src} alt="Página que o Copiloto está lendo" draggable={false} onLoad={e => {
      const t = e.currentTarget
      t.dataset.pronta = t.naturalWidth + 'x' + t.naturalHeight
      t.parentElement?.style.setProperty('--proporcao', String(t.naturalWidth / t.naturalHeight))
    }} />
})

/**
 * O vídeo é a tela inteira do serviço (1440×1080), com a página no canto superior esquerdo. A moldura tem a proporção
 * da página e esconde o resto; o vídeo ocupa `1440/largura` dela, ancorado no topo à esquerda. Tamanho e proporção
 * mudam sem renderizar: chegam a cada `pagina`.
 */
const VideoDaPagina = forwardRef<ElementoDaTela, { fonte: FonteDeVideo; indicador: Indicador }>(function VideoDaPagina({ fonte, indicador }, ref) {
  const moldura = useRef<HTMLDivElement | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  useLayoutEffect(() => {
    const m = moldura.current, v = video.current
    if (!m || !v) return
    return fonte.assinarTela(({ largura, altura }) => {
      if (m.dataset.pronta === largura + 'x' + altura) return
      m.dataset.pronta = largura + 'x' + altura
      m.parentElement?.style.setProperty('--proporcao', String(largura / altura))
      v.style.width = (100 * TELA_DE_VIDEO.largura) / largura + '%'
      v.style.height = (100 * TELA_DE_VIDEO.altura) / altura + '%'
    })
  }, [fonte])
  useEffect(() => {
    const v = video.current
    if (!v) return
    if (indicador.current) indicador.current.title = 'WebRTC'
    return fonte.ligar(v, n => { if (indicador.current) indicador.current.title = 'WebRTC · ' + n + ' quadros/s' })
  }, [fonte])
  return <div ref={el => { moldura.current = el; guardar(ref, el) }} className="nv-moldura" role="img" aria-label="Página que o Copiloto está lendo">
    <video ref={video} className="nv-video" muted playsInline autoPlay disablePictureInPicture aria-hidden />
  </div>
})
