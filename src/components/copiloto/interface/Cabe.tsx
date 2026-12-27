import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'

/** O texto grande e curto (um valor em destaque) numa linha só: a letra diminui até caber no cartão. */
export function Cabe({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const cheio = typeof style?.fontSize === 'number' ? style.fontSize : 28
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ajustar = () => {
      el.style.fontSize = `${cheio}px`
      const falta = el.clientWidth && el.scrollWidth > el.clientWidth ? el.clientWidth / el.scrollWidth : 1
      if (falta < 1) el.style.fontSize = `${Math.max(13, Math.floor(cheio * falta * 0.98))}px`
    }
    ajustar()
    if (typeof ResizeObserver === 'undefined' || !el.parentElement) return
    const o = new ResizeObserver(ajustar)
    o.observe(el.parentElement)
    return () => o.disconnect()
  }, [cheio, children])
  return <p ref={ref} className={className} style={{ ...style, whiteSpace: 'nowrap' }}>{children}</p>
}
