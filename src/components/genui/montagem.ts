// A montagem à vista (desenho v2 §5.3): as operações entram uma a uma, com uma linha de narração do
// Copiloto, ~300–420 ms entre elas. A pessoa pode assumir a qualquer momento: `pausar` para tudo onde
// está, e o que ela fez vence; `continuar` segue com o que falta. Serve ao painel e à campanha.

import { useCallback, useEffect, useRef, useState } from 'react'
import { preferePoucoMovimento } from './movimento'

export type EstadoDaMontagem = 'parada' | 'montando' | 'pausada'

/** O intervalo entre uma operação e a próxima (curto e sem ritmo com pouco movimento). */
export const intervaloDaMontagem = (i: number) => (preferePoucoMovimento() ? 90 : 300 + (i % 3) * 60)

export interface Montagem<T> {
  estado: EstadoDaMontagem
  narracao: string | null
  /** Quantas já entraram e quantas são. */
  feitas: number
  total: number
  iniciar: (itens: T[]) => void
  pausar: () => void
  continuar: () => void
  /** Para de vez (o que já entrou fica). */
  parar: () => void
}

export function useMontagem<T>(opcoes: {
  aplicar: (item: T) => void
  narrar: (item: T) => string
  /** `interrompida` = a pessoa mandou parar antes do fim. */
  aoTerminar?: (interrompida: boolean) => void
}): Montagem<T> {
  const cb = useRef(opcoes)
  cb.current = opcoes
  const fila = useRef<T[]>([])
  const indice = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const estadoRef = useRef<EstadoDaMontagem>('parada')
  const [estado, setEstadoState] = useState<EstadoDaMontagem>('parada')
  const [narracao, setNarracao] = useState<string | null>(null)
  const [feitas, setFeitas] = useState(0)
  const [total, setTotal] = useState(0)

  const setEstado = (e: EstadoDaMontagem) => { estadoRef.current = e; setEstadoState(e) }
  const limpar = () => { if (timer.current) clearTimeout(timer.current); timer.current = null }

  const passo = useCallback(() => {
    timer.current = null
    if (estadoRef.current !== 'montando') return
    if (indice.current >= fila.current.length) {
      setEstado('parada')
      setNarracao(null)
      cb.current.aoTerminar?.(false)
      return
    }
    const item = fila.current[indice.current++]
    setNarracao(cb.current.narrar(item))
    cb.current.aplicar(item)
    setFeitas(indice.current)
    timer.current = setTimeout(passo, intervaloDaMontagem(indice.current))
  }, [])

  const iniciar = useCallback((itens: T[]) => {
    limpar()
    fila.current = itens
    indice.current = 0
    setFeitas(0)
    setTotal(itens.length)
    setEstado('montando')
    timer.current = setTimeout(passo, preferePoucoMovimento() ? 0 : 120)
  }, [passo])

  const pausar = useCallback(() => {
    if (estadoRef.current !== 'montando') return
    limpar()
    setEstado('pausada')
    setNarracao(null)
  }, [])

  const continuar = useCallback(() => {
    if (estadoRef.current !== 'pausada') return
    setEstado('montando')
    timer.current = setTimeout(passo, 150)
  }, [passo])

  const parar = useCallback(() => {
    if (estadoRef.current === 'parada') return
    limpar()
    fila.current = []
    setEstado('parada')
    setNarracao(null)
    cb.current.aoTerminar?.(true)
  }, [])

  useEffect(() => () => limpar(), [])

  return { estado, narracao, feitas, total, iniciar, pausar, continuar, parar }
}
