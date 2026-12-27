// O desenho que o modelo compõe com formas do SVG. Elemento e atributo só da lista (`aparencia.ts`): não há script, estilo, link
// nem imagem de fora. Enquanto a resposta chega, o desenho se forma peça por peça.

import { Fragment, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { ajustarDesenho } from './ajustarDesenho'
import { atributosDoSvg, caixaDoDesenho, tinta, tintaDeLetra } from './aparencia'
import { MONTANDO } from './compilador'
import type { Peca } from './motor'

type Elemento = Exclude<Peca, { m: string }>
const texto = (f: readonly Peca[]): string => f.map((x) => ('m' in x ? x.m : texto(x.f))).join('').replace(/\*\*/g, '').replace(/\s*\[F\d{1,3}\]/g, '').trim()
/** As cores que o próprio desenho escreve ao lado da forma: ali a cor é o assunto, e em cinza a resposta mentiria. */
const amostrasDe = (f: readonly Peca[]): ReadonlySet<string> => new Set(f.flatMap(function textos(x: Peca): string[] { return 'm' in x ? [] : x.t === 'text' ? [texto(x.f)] : x.f.flatMap(textos) }).flatMap((t) => t.toLowerCase().match(/#[\da-f]{6}\b|#[\da-f]{3}\b/g) ?? []))
const FORMAS = new Set(['rect', 'circle', 'ellipse', 'line', 'path', 'polyline', 'polygon'])
const PONTAS = ['teal', 'violet', 'amber', 'blue', 'pink', 'green', 'orange', 'red', 'text', 'muted', 'faint', 'line'] as const

export function Desenho({ n }: { n: Elemento }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const caixa = caixaDoDesenho(n.p.viewBox) ?? [0, 0, 680, 260]
  const ref = useRef<SVGSVGElement>(null)
  // A cada pedaço que chega, e de novo quando a fonte do app termina de carregar.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    ajustarDesenho(el, caixa)
    let vale = true
    const deNovo = () => { if (vale) ajustarDesenho(el, caixa) }
    void document.fonts?.ready.then(deNovo)
    document.fonts?.addEventListener?.('loadingdone', deNovo)
    return () => { vale = false; document.fonts?.removeEventListener?.('loadingdone', deNovo) }
  })
  const amostras = amostrasDe(n.f)
  const alt = typeof n.p.alt === 'string' ? n.p.alt : ''
  const no = (x: Peca, k: number): ReactNode => {
    if ('m' in x) return null
    if (x.t === null || x.t === MONTANDO) return x.t === null ? <Fragment key={k}>{x.f.map(no)}</Fragment> : null
    const a = atributosDoSvg(x.p)
    const clicar = typeof x.p.aoClicar === 'function' ? { onClick: () => (x.p.aoClicar as () => void)(), className: 'c5-ui-clicavel', role: 'button', tabIndex: 0, onKeyDown: (e: { key: string; preventDefault: () => void }) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (x.p.aoClicar as () => void)() } } } : {}
    if (x.t === 'text') { const letra = tintaDeLetra(x.p.fill ?? x.p.color) ?? 'var(--tx)'; return <text key={k} fontSize={14} {...a} fill={letra} data-letra={letra}>{texto(x.f)}</text> }
    if (x.t === 'title') return <title key={k}>{texto(x.f)}</title>
    if (x.t === 'g') return <g key={k} {...a} {...clicar}>{x.f.map(no)}</g>
    if (!FORMAS.has(x.t)) return null
    const aberta = x.t === 'line' || x.t === 'polyline' || (x.t === 'path' && (x.p.fill === undefined || x.p.fill === 'none'))
    const cor = String(x.p.stroke)
    const F = x.t as 'path'
    return (
      <F
        key={k}
        {...(aberta ? { fill: 'none', stroke: 'var(--tx3)', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } : a.fill === undefined && a.stroke === undefined ? { fill: 'var(--ui-trilho)' } : { fill: 'none' })}
        {...(a as object)}
        {...(typeof x.p.fill === 'string' && amostras.has(x.p.fill.toLowerCase()) ? { fill: x.p.fill, stroke: 'var(--borda2)' } : {})}
        {...clicar}
        // O traço contínuo se risca na chegada.
        {...(aberta && a.strokeDasharray === undefined ? { pathLength: 1, className: cn('c5-ui-risca', 'className' in clicar && 'c5-ui-clicavel') } : {})}
        {...(x.p.arrow ? { markerEnd: `url(#${id}-${(PONTAS as readonly string[]).includes(cor) ? cor : 'faint'})` } : {})}
      >{x.f.length > 0 && x.f.map(no)}</F>
    )
  }
  return (
    // No celular o desenho largo rola para o lado, em vez de encolher o texto até sumir.
    <div className="c5-ui-moldura">
    <svg ref={ref} className="c5-ui-desenho" viewBox={caixa.join(' ')} style={{ minWidth: caixa[2] > 440 ? Math.round(Math.min(caixa[2], 680) * 0.95) : undefined, maxHeight: 560 }} role={n.f.some((x) => temClique(x)) ? 'group' : 'img'} aria-label={alt || 'Desenho'}>
      {temPonta(n.f) && <defs>{PONTAS.map((c) => <marker key={c} id={`${id}-${c}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1 1.5 8 5 1 8.5" fill="none" stroke={tinta(c)} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></marker>)}</defs>}
      {n.f.map(no)}
    </svg>
    </div>
  )
}
const temClique = (x: Peca): boolean => 't' in x && (typeof x.p.aoClicar === 'function' || x.f.some(temClique))
const temPonta = (f: readonly Peca[]): boolean => f.some((x) => 't' in x && (Boolean(x.p.arrow) || temPonta(x.f)))
