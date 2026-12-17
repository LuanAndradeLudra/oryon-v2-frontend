// ─── Desenhar sem travar nem derrubar a tela ─────────────────────────────────
//
// Dos blocos do documento (onda 6) e dos blocos do chat: montar só o que chega perto da tela, e conter o que quebra. Fica
// fora de `BlocosDoDocumento` porque aquele arquivo traz o recharts, que só carrega quando há gráfico.

import { Component, useEffect, useState, type ReactNode } from 'react'

/** Verdadeiro quando o elemento chega perto da tela (ou com `forcar`). */
export function useChegou(forcar: boolean): [(el: HTMLElement | null) => void, boolean] {
  const [chegou, setChegou] = useState(forcar || typeof IntersectionObserver === 'undefined')
  const [el, setEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (chegou || !el) return
    // Um navegador que não sabe observar (ou um que falha ao criar o observador) mostra o gráfico de uma vez.
    let o: IntersectionObserver
    try {
      o = new IntersectionObserver((vistos) => { if (vistos.some((v) => v.isIntersecting)) setChegou(true) }, { rootMargin: '400px 0px' })
      o.observe(el)
    } catch {
      setChegou(true)
      return
    }
    return () => o.disconnect()
  }, [chegou, el])
  return [setEl, chegou]
}

/** Um gráfico que quebra não leva o documento junto: mostra o aviso e os números. */
export class Contem extends Component<{ children: ReactNode; reserva: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false }
  static getDerivedStateFromError() { return { quebrou: true } }
  render() { return this.state.quebrou ? this.props.reserva : this.props.children }
}
