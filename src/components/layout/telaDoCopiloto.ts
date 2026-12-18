// O Copiloto abre em tela própria (João, 06/12/2026): sem a lateral do app, com uma passagem que
// nasce de onde a pessoa clicou e a volta para a tela em que ela estava.
//
// A passagem (18/12, pedido do João: "mais ousada e única, suave e fluida") tem duas fases:
//  1. cobrir: a plataforma recua (escala e luz baixam, cantos arredondam) enquanto uma onda de luz no
//     tom da marca nasce do clique e cobre a tela; no centro, a órbita do Copiloto se desenha;
//  2. revelar: com a tela coberta o shell troca, e um "íris" abre do centro (na ida) ou do botão (na
//     volta), enquanto a tela nova volta ao tamanho: a pessoa entra no Copiloto, não troca de página.
// Só transform, opacity, clip-path e máscara: nada de layout animado.
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

export const ehTelaDoCopiloto = (pathname: string) => pathname === '/copilot' || pathname.startsWith('/copilot/')

export type FaseDaPassagem = 'cobrir' | 'revelar'
export interface Passagem {
  sentido: 'entrar' | 'sair'
  fase: FaseDaPassagem
  /** De onde a onda nasce (e, na volta, de onde a plataforma reabre). */
  x: number
  y: number
}

/** Tempos de cada fase, por sentido. Os mesmos do CSS (`.passagem-*` no fim do index.css). */
export const TEMPOS = {
  entrar: { cobrir: 520, revelar: 460 },
  sair: { cobrir: 380, revelar: 380 },
} as const

const semMovimento = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * `noCopiloto`: o shell já está sem a lateral (muda com a tela coberta, para o rearranjo não aparecer).
 * `passagem`: a animação em curso e a fase. `voltarPara`: a última tela fora do Copiloto.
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
    if (semMovimento()) { setNoCopiloto(dentro); setPassagem(null); return }
    const sentido = dentro ? 'entrar' : 'sair'
    const t = TEMPOS[sentido]
    setPassagem({ sentido, fase: 'cobrir', ...clique.current })
    // O shell troca quando a onda já cobriu a tela; a íris abre sobre a tela nova.
    const troca = setTimeout(() => {
      setNoCopiloto(dentro)
      setPassagem((p) => (p ? { ...p, fase: 'revelar' } : p))
    }, t.cobrir)
    const fim = setTimeout(() => setPassagem(null), t.cobrir + t.revelar)
    // Ida e volta rápidas: a passagem nova assume daqui (o shell troca no fim da cobertura dela).
    return () => { clearTimeout(troca); clearTimeout(fim) }
  }, [dentro])

  return { noCopiloto, passagem, voltarPara }
}
