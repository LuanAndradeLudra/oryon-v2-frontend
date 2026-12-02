// ─── Nível, modo e franquia (ORY-198) ────────────────────────────────────────

import { useEffect, useState } from 'react'
import { Tooltip } from '@/components/ui/Tooltip'
import { cn } from '@/lib/utils'
import { copilotoApi, type EstadoDaFranquia, type ModoDaConversa, type NivelDaConversa } from './api'
import { MODOS, NIVEIS } from './opcoes'

const seletor = 'rounded-md border border-surface-700 bg-surface-900 px-2 py-1 text-xs text-surface-100'

export function Controles({ nivel, modo, aoAjustar, desligado }: {
  nivel: NivelDaConversa
  modo: ModoDaConversa
  aoAjustar: (c: { nivel?: NivelDaConversa; modo?: ModoDaConversa }) => void
  desligado?: boolean
}) {
  const dicaDoModo = MODOS.find((m) => m.valor === modo)?.dica
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1 text-xs text-surface-400">
        Nível
        <select className={seletor} value={nivel} disabled={desligado} onChange={(e) => aoAjustar({ nivel: e.target.value as NivelDaConversa })}>
          {NIVEIS.map((n) => <option key={n.valor} value={n.valor}>{n.nome}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-1 text-xs text-surface-400" title={dicaDoModo}>
        Mudanças
        <select className={seletor} value={modo} disabled={desligado} onChange={(e) => aoAjustar({ modo: e.target.value as ModoDaConversa })}>
          {MODOS.map((m) => <option key={m.valor} value={m.valor}>{m.nome}</option>)}
        </select>
      </label>
      <IndicadorDaFranquia />
    </div>
  )
}

/** A franquia do mês: só a porcentagem; a projeção e a renovação ficam na dica. */
export function IndicadorDaFranquia() {
  const [f, setF] = useState<EstadoDaFranquia | null>(null)
  useEffect(() => {
    let ativo = true
    const ler = () => copilotoApi.franquia().then((x) => { if (ativo) setF(x) }).catch(() => undefined)
    void ler()
    const t = setInterval(ler, 60_000)
    return () => {
      ativo = false
      clearInterval(t)
    }
  }, [])
  if (!f) return null
  const pct = Math.min(100, f.usadoPct)
  const dica = f.esgotada
    ? `A franquia deste mês acabou: até renovar (${f.renova}), respondo no nível Rápido.`
    : `Franquia do Copiloto: ${f.usadoPct}% usada este mês (${f.projecao}; renova em ${f.renova}).`
  return (
    <Tooltip content={dica} side="bottom" wide>
      <span className="flex items-center gap-1.5 text-xs text-surface-400" aria-label={dica}>
        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-800" aria-hidden="true">
          <span className={cn('block h-full rounded-full', pct >= 100 ? 'bg-[var(--color-danger)]' : pct >= 80 ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-brand-500)]')} style={{ width: `${pct}%` }} />
        </span>
        {Math.round(f.usadoPct)}%
      </span>
    </Tooltip>
  )
}
