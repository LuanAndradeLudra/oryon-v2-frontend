import { useEffect, useRef, useState } from 'react'

/** A pessoa pediu menos movimento no sistema? */
export function preferePoucoMovimento(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/**
 * O número conta de 0 até o valor (ou do valor anterior até o novo) em ~600 ms, com desaceleração.
 * Sem animação quando a pessoa pede pouco movimento ou o ambiente não tem requestAnimationFrame.
 */
export function useContagem(alvo: number | null, duracaoMs = 600): number | null {
  const semAnimacao = alvo === null || preferePoucoMovimento() || typeof requestAnimationFrame === 'undefined'
  const [mostrado, setMostrado] = useState(0)
  const anterior = useRef(0)

  useEffect(() => {
    if (semAnimacao || alvo === null) { anterior.current = alvo ?? 0; return }
    const de = anterior.current
    const inicio = performance.now()
    let quadro = 0
    const passo = (t: number) => {
      const p = Math.min(1, (t - inicio) / duracaoMs)
      const suave = 1 - Math.pow(1 - p, 3)
      setMostrado(de + (alvo - de) * suave)
      if (p < 1) quadro = requestAnimationFrame(passo)
      else anterior.current = alvo
    }
    quadro = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(quadro)
  }, [alvo, duracaoMs, semAnimacao])

  return semAnimacao ? alvo : mostrado
}
