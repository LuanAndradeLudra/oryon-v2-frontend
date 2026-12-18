// ─── Abas do painel (padrão "tabs" do W3C) ───────────────────────────────────
//
// Só a aba aberta entra no Tab; as setas trocam de aba (Home e End vão às pontas), e cada aba diz qual painel controla.
// O painel usa `propsDoPainel`, com o mesmo `id`.

import type { KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

export const idDaAba = (id: string, k: string) => `${id}-aba-${k}`
export const idDoPainel = (id: string, k: string) => `${id}-painel-${k}`

/** O painel de uma aba: ligado a ela e alcançável pelo Tab (o padrão do W3C, para quem lê com o teclado chegar ao conteúdo). */
export const propsDoPainel = (id: string, k: string) => ({ role: 'tabpanel' as const, id: idDoPainel(id, k), 'aria-labelledby': idDaAba(id, k), tabIndex: 0 })

export function AbasC5<K extends string>({ id, abas, atual, aoTrocar, rotulo, className = 'c5-abas' }: {
  id: string
  abas: ReadonlyArray<readonly [K, string]>
  atual: K
  aoTrocar: (k: K) => void
  rotulo: string
  className?: string
}) {
  const tecla = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = abas.findIndex(([k]) => k === atual)
    const j = e.key === 'ArrowRight' ? (i + 1) % abas.length
      : e.key === 'ArrowLeft' ? (i - 1 + abas.length) % abas.length
        : e.key === 'Home' ? 0
          : e.key === 'End' ? abas.length - 1
            : -1
    if (j < 0) return
    e.preventDefault()
    const k = abas[j][0]
    aoTrocar(k)
    document.getElementById(idDaAba(id, k))?.focus()
  }
  return (
    <div className={cn(className)} role="tablist" aria-label={rotulo} onKeyDown={tecla}>
      {abas.map(([k, n]) => (
        <button
          key={k}
          id={idDaAba(id, k)}
          type="button"
          role="tab"
          aria-selected={atual === k}
          aria-controls={idDoPainel(id, k)}
          tabIndex={atual === k ? 0 : -1}
          onClick={() => aoTrocar(k)}
        >
          {n}
        </button>
      ))}
    </div>
  )
}
