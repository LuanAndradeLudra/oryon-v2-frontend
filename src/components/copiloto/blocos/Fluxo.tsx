// O fluxo: passos em níveis com as ligações desenhadas; no celular, no painel estreito ou com volta, uma lista numerada.

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { arranjar } from './ordemDoFluxo'
import type { BlocoDoTipo } from './tipos'

type Nos = BlocoDoTipo<'fluxo'>['nos']
type Ligacoes = BlocoDoTipo<'fluxo'>['ligacoes']
interface Traco { d: string; x: number; y: number; rotulo?: string }

function Diagrama({ niveis, ligacoes }: { niveis: Nos[]; ligacoes: Ligacoes }) {
  const caixa = useRef<HTMLDivElement>(null)
  const seta = `c5-seta-${useId().replace(/:/g, '')}`
  const [tracos, setTracos] = useState<Traco[]>([])
  useLayoutEffect(() => {
    const el = caixa.current
    if (!el) return
    const medir = () => {
      const c = el.getBoundingClientRect()
      if (!c.width) return
      const nos = new Map([...el.querySelectorAll<HTMLElement>('[data-no]')].map((n) => [n.dataset.no!, n.getBoundingClientRect()]))
      setTracos(ligacoes.flatMap((l) => {
        const a = nos.get(l.de)
        const t = nos.get(l.para)
        if (!a || !t) return []
        const x1 = a.left + a.width / 2 - c.left
        const y1 = a.bottom - c.top
        const x2 = t.left + t.width / 2 - c.left
        const y2 = t.top - c.top - 1
        const meio = (y1 + y2) / 2
        return [{ d: `M${x1} ${y1} C${x1} ${meio} ${x2} ${meio} ${x2} ${y2}`, x: (x1 + x2) / 2, y: meio, rotulo: l.rotulo }]
      }))
    }
    medir()
    const o = new ResizeObserver(medir)
    o.observe(el)
    return () => o.disconnect()
  }, [niveis, ligacoes])
  return (
    <div ref={caixa} className="c5-bl-fluxo" aria-hidden="true">
      <svg>
        <defs><marker id={seta} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="var(--tx3)" /></marker></defs>
        {tracos.map((t, i) => <path key={i} className="c5-bl-lig" d={t.d} markerEnd={`url(#${seta})`} />)}
      </svg>
      {niveis.map((n, k) => (
        <div key={k} className="c5-bl-nivel">
          {n.map((no) => <div key={no.id} data-no={no.id} className={cn('c5-bl-no', `c5-bl-no-${no.forma}`)}><bdi>{no.rotulo}</bdi></div>)}
        </div>
      ))}
      {tracos.map((t, i) => t.rotulo && <span key={i} className="c5-bl-lig-rot" style={{ left: t.x, top: t.y }}><bdi>{t.rotulo}</bdi></span>)}
    </div>
  )
}

function Lista({ nos, ligacoes }: { nos: Nos; ligacoes: Ligacoes }) {
  const numero = new Map(nos.map((n, i) => [n.id, i + 1]))
  return (
    <ol className="c5-bl-passos">
      {nos.map((n, i) => {
        const saidas = ligacoes.filter((l) => l.de === n.id)
        // A saída única para o passo seguinte é óbvia e não se escreve.
        const obvia = saidas.length === 1 && !saidas[0].rotulo && numero.get(saidas[0].para) === i + 2
        return (
          <li key={n.id} className={cn(n.forma === 'decisao' && 'c5-bl-decide')}>
            <bdi>{n.rotulo}</bdi>
            {!obvia && saidas.map((l, k) => (
              <span key={k} className="c5-bl-det">{l.rotulo ? <>Se <b><bdi>{l.rotulo}</bdi></b>, vá para o passo {numero.get(l.para)}</> : <>Vá para o passo {numero.get(l.para)}</>}</span>
            ))}
          </li>
        )
      })}
    </ol>
  )
}

export function Fluxo({ b }: { b: BlocoDoTipo<'fluxo'> }) {
  const { niveis, lista } = useMemo(() => arranjar(b), [b])
  return (
    <div className={cn('c5-bl-fluxo-envolve', niveis && 'c5-bl-com-desenho')}>
      {niveis && <Diagrama niveis={niveis} ligacoes={b.ligacoes} />}
      <Lista nos={lista} ligacoes={b.ligacoes} />
    </div>
  )
}
