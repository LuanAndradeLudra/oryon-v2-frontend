import { useLayoutEffect, useRef, useState } from 'react'
import { semMovimento } from '../saida'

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

const DESLIZA = { duration: 280, easing: 'cubic-bezier(.22, 1, .36, 1)' }
/**
 * Os filhos que mudam de lugar entre um desenho e outro (ordenar, um item a mais, um detalhe que abre no meio) deslizam de onde
 * estavam. A posição é a do layout, e não a da tela: rolar a conversa não conta como mudança.
 */
export function useDeslizar<T extends HTMLElement>(): React.RefObject<T | null> {
  const ref = useRef<T>(null)
  const antes = useRef<ReadonlyMap<Element, readonly [number, number]>>(new Map())
  useLayoutEffect(() => {
    if (!ref.current || semMovimento()) return
    const agora = new Map<Element, readonly [number, number]>()
    for (const f of ref.current.children) {
      const { offsetLeft: x, offsetTop: y } = f as HTMLElement
      agora.set(f, [x, y])
      const a = antes.current.get(f)
      if (a && (a[0] !== x || a[1] !== y)) f.animate([{ transform: `translate(${a[0] - x}px, ${a[1] - y}px)` }, { transform: 'none' }], DESLIZA)
    }
    antes.current = agora
  })
  return ref
}
