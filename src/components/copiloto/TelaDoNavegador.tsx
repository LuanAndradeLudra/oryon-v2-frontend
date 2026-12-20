import { forwardRef, useEffect, useLayoutEffect, useRef, type ForwardedRef } from 'react'
import { exibirVideo } from './videoNavegador'
import type { criarCanal } from './canalNavegador'
import type { FonteDeVideo, QuadroDoNavegador, TamanhoDaPagina } from './fluxoNavegador'
import { recorteDoVideo } from './geometriaNavegador'

/** O elemento da tela: canvas ou `<img>` (fotos JPEG), ou a moldura do vídeo (WebRTC), que é a área da página. */
export type ElementoDaTela = HTMLCanvasElement | HTMLImageElement | HTMLDivElement

export const usaCanvas = (quadro: QuadroDoNavegador | null) => typeof createImageBitmap === 'function' && !!quadro?.video
/** Só o vídeo: há fonte e não sobrou foto (na volta do vídeo, a foto fica até o primeiro quadro). */
export const soVideo = (quadro: QuadroDoNavegador | null) => !!quadro?.midia && !quadro.video && !quadro.src
/** Como a tela mostra a página agora: muda o elemento, e a entrada precisa ser religada. */
export const modoDaTela = (quadro: QuadroDoNavegador | null) => (soVideo(quadro) ? 'video' : usaCanvas(quadro) ? 'canvas' : 'img')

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
  const video = soVideo(quadro)
  // Chaves fixas: na troca da foto pelo vídeo, o vídeo (que já está tocando por baixo) não é montado de novo.
  return <>
    {quadro.midia && <VideoDaPagina key="video" ref={video ? ref : undefined} fonte={quadro.midia} oculto={!video} indicador={indicador} />}
    {!video && (usarCanvas ? <canvas key="canvas" ref={el => { img.current = el; guardar(ref, el) }} className="nv-video" role="img" aria-label="Página que o Copiloto está lendo" />
      : <img key="img" ref={el => { reserva.current = el; guardar(ref, el) }} src={quadro.src} alt="Página que o Copiloto está lendo" draggable={false} onLoad={e => {
        const t = e.currentTarget
        t.dataset.pronta = t.naturalWidth + 'x' + t.naturalHeight
        t.parentElement?.style.setProperty('--proporcao', String(t.naturalWidth / t.naturalHeight))
      }} />)}
  </>
})

/**
 * O vídeo é a tela inteira do serviço (1440×1080), com a página no canto superior esquerdo. A moldura tem a proporção
 * da página e esconde o resto; o vídeo ocupa `1440/largura` dela, ancorado no topo à esquerda. Tamanho e proporção
 * mudam sem renderizar: chegam a cada `pagina`. O `<video>` é da fonte: o painel que fecha e volta reaproveita a
 * mesma conexão. `oculto`: o vídeo está voltando e toca por baixo da foto até o primeiro quadro.
 */
const VideoDaPagina = forwardRef<ElementoDaTela, { fonte: FonteDeVideo; indicador: Indicador; oculto: boolean }>(function VideoDaPagina({ fonte, indicador, oculto }, ref) {
  const moldura = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const m = moldura.current, v = fonte.video
    if (!m) return
    m.appendChild(v)
    let tela: TamanhoDaPagina | null = null
    // O recorte acompanha a página (`pagina.tela`) e o próprio vídeo (o tamanho dele pode mudar a cada gravação).
    const recortar = () => {
      if (!tela) return
      const r = recorteDoVideo(v, tela)
      v.style.width = r.largura
      v.style.height = r.altura
    }
    v.addEventListener('loadedmetadata', recortar)
    v.addEventListener('resize', recortar)
    const soltar = fonte.assinarTela((nova) => {
      tela = nova
      const { largura, altura } = nova
      if (m.dataset.pronta !== largura + 'x' + altura) {
        m.dataset.pronta = largura + 'x' + altura
        m.parentElement?.style.setProperty('--proporcao', String(largura / altura))
      }
      recortar()
    })
    return () => {
      soltar()
      v.removeEventListener('loadedmetadata', recortar)
      v.removeEventListener('resize', recortar)
      if (v.parentNode === m) m.removeChild(v)
    }
  }, [fonte])
  // Diagnóstico ligado: cada clique (no ponto) e cada rolagem (no centro) começam uma medida do gesto até a imagem.
  useLayoutEffect(() => {
    const m = moldura.current, medicao = fonte.medicao
    const area = m?.closest('.nv-area')
    if (!m || !medicao || !area || oculto) return
    const clique = (e: Event) => {
      const { clientX, clientY } = e as MouseEvent
      const r = m.getBoundingClientRect()
      const fx = (clientX - r.left) / r.width, fy = (clientY - r.top) / r.height
      if (fx >= 0 && fx < 1 && fy >= 0 && fy < 1) medicao.gesto(fx, fy)
    }
    const rolagem = () => medicao.gesto(0.5, 0.5)
    area.addEventListener('click', clique)
    area.addEventListener('wheel', rolagem, { passive: true })
    return () => {
      area.removeEventListener('click', clique)
      area.removeEventListener('wheel', rolagem)
    }
  }, [fonte, oculto])
  useEffect(() => {
    if (indicador.current) indicador.current.title = 'WebRTC'
    return fonte.ligar(n => {
      if (indicador.current) indicador.current.title = 'WebRTC · ' + n + ' quadros/s' + (fonte.medicao ? ' · ' + fonte.medicao.resumo() : '')
    })
  }, [fonte])
  return <div ref={el => { moldura.current = el; guardar(ref, el) }} className="nv-moldura" data-oculto={oculto || undefined}
    {...(oculto ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'Página que o Copiloto está lendo' })} />
})
