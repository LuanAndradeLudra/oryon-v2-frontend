// ─── A borda que muda a largura de um painel (folha do artefato e "Copiloto ao lado") ───
//
// Padrão "window splitter" do W3C: arrastar com mouse ou dedo, setas no teclado (Shift dá passos maiores), Home e End
// vão aos limites, Enter e duplo clique voltam ao tamanho padrão. O painel fica à direita: a largura é a distância entre
// o ponteiro e a borda direita dele. Durante o arrasto, iframes (PDF, HTML) não roubam o ponteiro.

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

const PASSO = 16
const PASSO_GRANDE = 64

/** A largura escolhida pela pessoa, guardada no navegador. Nula: a padrão do CSS. */
export function useLarguraGuardada(chave: string): [number | null, (l: number | null) => void] {
  const [largura, setLargura] = useState<number | null>(() => {
    try {
      const n = Number(localStorage.getItem(chave))
      return Number.isFinite(n) && n > 0 ? n : null
    } catch {
      return null
    }
  })
  const definir = useCallback((l: number | null) => {
    setLargura(l)
    try {
      if (l === null) localStorage.removeItem(chave)
      else localStorage.setItem(chave, String(Math.round(l)))
    } catch { /* sem armazenamento: só não guarda */ }
  }, [chave])
  return [largura, definir]
}

/** A largura do painel na tela, medida (a padrão do CSS também). */
function useMedida(alvo: RefObject<HTMLElement | null>): number {
  const [medida, setMedida] = useState(0)
  useEffect(() => {
    const el = alvo.current
    if (!el) return
    setMedida(el.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(() => setMedida(el.getBoundingClientRect().width))
    o.observe(el)
    return () => o.disconnect()
  }, [alvo])
  return medida
}

export function AlcaDeLargura({ alvo, min, max, aoMudar, aoSoltar, rotulo, className = 'c5-alca' }: {
  /** O painel que muda de largura (a borda direita dele é a referência). */
  alvo: RefObject<HTMLElement | null>
  min: number
  /** Calculado na hora: depende do espaço que sobra. */
  max: () => number
  /** Durante o arrasto e a cada tecla. Nulo: volta ao padrão. */
  aoMudar: (l: number | null) => void
  /** No fim do arrasto, com a largura final (para guardar). */
  aoSoltar?: (l: number) => void
  rotulo: string
  className?: string
}) {
  const largura = useMedida(alvo)
  // O arrasto em curso: a alça pode sumir no meio dele (Esc fecha a folha, um artefato novo a remonta). Sem isto, a
  // classe do arrasto ficava no <html>, e o app inteiro com cursor de redimensionar e iframes sem clique.
  const emCurso = useRef<(() => void) | null>(null)
  useEffect(() => () => emCurso.current?.(), [])
  const agora = () => alvo.current?.getBoundingClientRect().width ?? largura
  const limitar = (l: number) => Math.round(Math.min(Math.max(min, max()), Math.max(min, l)))

  const arrastar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const alca = e.currentTarget
    try { alca.setPointerCapture(e.pointerId) } catch { /* sem captura: segue enquanto o ponteiro estiver na borda */ }
    const raiz = document.documentElement
    raiz.classList.add('c5-arrastando')
    let ultima = largura
    // Um clique sem arrastar não grava nada: a largura padrão (que acompanha a tela) continua valendo.
    let moveu = false
    const mover = (ev: PointerEvent) => {
      const borda = alvo.current?.getBoundingClientRect().right ?? window.innerWidth
      ultima = limitar(borda - ev.clientX)
      moveu = true
      aoMudar(ultima)
    }
    const soltar = () => {
      emCurso.current = null
      raiz.classList.remove('c5-arrastando')
      alca.removeEventListener('pointermove', mover)
      alca.removeEventListener('pointerup', soltar)
      alca.removeEventListener('pointercancel', soltar)
      alca.removeEventListener('lostpointercapture', soltar)
      if (moveu) aoSoltar?.(ultima)
    }
    emCurso.current = soltar
    alca.addEventListener('pointermove', mover)
    alca.addEventListener('pointerup', soltar)
    alca.addEventListener('pointercancel', soltar)
    alca.addEventListener('lostpointercapture', soltar)
  }

  const tecla = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const passo = e.shiftKey ? PASSO_GRANDE : PASSO
    const largura = agora()
    // O painel está à direita: a seta para a esquerda alarga.
    const nova = e.key === 'ArrowLeft' ? largura + passo
      : e.key === 'ArrowRight' ? largura - passo
        : e.key === 'Home' ? min
          : e.key === 'End' ? max()
            : null
    if (e.key === 'Enter') {
      e.preventDefault()
      aoMudar(null)
      return
    }
    if (nova === null) return
    e.preventDefault()
    const l = limitar(nova)
    aoMudar(l)
    aoSoltar?.(l)
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={rotulo}
      aria-valuemin={min}
      aria-valuemax={Math.max(min, Math.round(max()))}
      aria-valuenow={Math.round(largura)}
      aria-valuetext={`${Math.round(largura)} pixels`}
      title="Arraste ou use as setas. Duplo clique volta ao tamanho padrão."
      className={className}
      onPointerDown={arrastar}
      onKeyDown={tecla}
      onDoubleClick={() => aoMudar(null)}
    />
  )
}
