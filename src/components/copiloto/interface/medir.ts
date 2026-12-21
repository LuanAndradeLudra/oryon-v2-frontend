import { useLayoutEffect, useRef, useState } from 'react'

/** A largura do elemento na tela, para desenhar em pixels de verdade: a letra não encolhe no celular. */
export function useLargura<T extends HTMLElement>(padrao = 640): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(padrao)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ler = () => { const l = Math.round(el.getBoundingClientRect().width); if (l > 0) setW(l) }
    ler()
    if (typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(ler)
    o.observe(el)
    return () => o.disconnect()
  }, [])
  return [ref, w]
}

let tela: CanvasRenderingContext2D | null | undefined
/** A largura de um texto na fonte do app. Sem canvas (teste), uma estimativa. */
export function larguraDoTexto(t: string, px = 13, peso = 400): number {
  if (tela === undefined) { try { tela = document.createElement('canvas').getContext('2d') } catch { tela = null } }
  if (!tela?.measureText) return t.length * px * 0.56
  tela.font = `${peso} ${px}px "Plus Jakarta Sans", system-ui, sans-serif`
  return tela.measureText(t).width || t.length * px * 0.56
}
