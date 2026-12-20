import { forwardRef, useEffect, useRef } from 'react'
import { exibirVideo } from './videoNavegador'
import type { criarCanal } from './canalNavegador'
import type { QuadroDoNavegador } from './fluxoNavegador'

export type ElementoDaTela = HTMLCanvasElement | HTMLImageElement

export const usaCanvas = (quadro: QuadroDoNavegador | null) => typeof createImageBitmap === 'function' && !!quadro?.video

// A imagem da página remota: canvas com o vídeo, ou <img> de reserva. O ref devolve o elemento da tela.
export const TelaDoNavegador = forwardRef<ElementoDaTela, {
  quadro: QuadroDoNavegador
  canal: { current: ReturnType<typeof criarCanal> | null }
  indicador: { current: HTMLSpanElement | null }
}>(function TelaDoNavegador({ quadro, canal, indicador }, ref) {
  const img = useRef<HTMLCanvasElement>(null)
  const reserva = useRef<HTMLImageElement>(null)
  const usarCanvas = usaCanvas(quadro)
  useEffect(() => {
    const tela = img.current ?? reserva.current
    if (!quadro?.video || !tela) return
    return exibirVideo(quadro.video, tela, n => canal.current?.confirmar(n), texto => {
      if (indicador.current && canal.current) indicador.current.title = canal.current.diagnostico() + ' · ' + texto
    })
  }, [quadro])
  const guardar = (el: ElementoDaTela | null) => {
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }
  return usarCanvas ? <canvas ref={el => { img.current = el; guardar(el) }} className="nv-video" role="img" aria-label="Página que o Copiloto está lendo" />
    : <img ref={el => { reserva.current = el; guardar(el) }} src={quadro.src} alt="Página que o Copiloto está lendo" draggable={false} onLoad={e => {
      const t = e.currentTarget
      t.dataset.pronta = t.naturalWidth + 'x' + t.naturalHeight
      t.parentElement?.style.setProperty('--proporcao', String(t.naturalWidth / t.naturalHeight))
    }} />
})
