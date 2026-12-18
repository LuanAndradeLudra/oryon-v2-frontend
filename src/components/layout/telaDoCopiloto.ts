// O Copiloto abre em tela própria (João, 06/12/2026): sem a lateral do app, com uma transição que
// nasce de onde a pessoa clicou e a volta para a tela em que ela estava.
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

export const ehTelaDoCopiloto = (pathname: string) => pathname === '/copilot' || pathname.startsWith('/copilot/')

export interface Passagem {
  sentido: 'entrar' | 'sair'
  /** De onde o círculo nasce (ou para onde recolhe). */
  x: number
  y: number
}

/** Duração do círculo (entra ou sai) e do sumiço do véu. Os mesmos tempos do CSS `.passagem-copiloto`. */
export const CIRCULO_MS = 420
const VEU_MS = 260

const semMovimento = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * `noCopiloto`: o shell já está sem a lateral (muda com o véu cobrindo a tela, para o rearranjo não
 * aparecer). `passagem`: a animação em curso. `voltarPara`: a última tela fora do Copiloto.
 */
export function useTelaDoCopiloto(ignorarMenuMovel = false) {
  const { pathname, search } = useLocation()
  const dentro = ehTelaDoCopiloto(pathname)
  const [noCopiloto, setNoCopiloto] = useState(dentro)
  const [passagem, setPassagem] = useState<Passagem | null>(null)
  const [voltarPara, setVoltarPara] = useState('/home')
  const clique = useRef({ x: 38, y: 420 })
  const estava = useRef(dentro)

  useEffect(() => {
    const guardar = (e: PointerEvent) => { clique.current = { x: e.clientX, y: e.clientY } }
    window.addEventListener('pointerdown', guardar, true)
    return () => window.removeEventListener('pointerdown', guardar, true)
  }, [])

  useEffect(() => {
    // No celular, "Mais" é o caminho até o Copiloto. A volta abre o trabalho de origem.
    if (!dentro && !(ignorarMenuMovel && pathname === '/more')) setVoltarPara(pathname + search)
  }, [dentro, ignorarMenuMovel, pathname, search])

  useEffect(() => {
    if (estava.current === dentro) return
    estava.current = dentro
    if (semMovimento()) { setNoCopiloto(dentro); return }
    setPassagem({ sentido: dentro ? 'entrar' : 'sair', ...clique.current })
    // Entrando, o shell muda quando o círculo já cobriu a tela; saindo, o véu já nasce cobrindo tudo.
    const troca = setTimeout(() => setNoCopiloto(dentro), dentro ? CIRCULO_MS : 0)
    const fim = setTimeout(() => setPassagem(null), CIRCULO_MS + VEU_MS)
    return () => { clearTimeout(troca); clearTimeout(fim) }
  }, [dentro])

  return { noCopiloto, passagem, voltarPara }
}
