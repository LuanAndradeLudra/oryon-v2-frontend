// ─── Peças desenhadas do Copiloto (visual v5) ────────────────────────────────
//
// A marca é o anel da Oryon com o satélite: parado; gira trabalhando; para no topo em âmbar quando a
// vez é da pessoa; vermelha quando algo falhou. É o único elemento animado da tela. Junto ficam a escada
// de autonomia (quartos de órbita), o anel da franquia (o satélite anda até o consumo) e a minilinha.

import { useId } from 'react'

export type EstadoDaMarca = 'parado' | 'vivo' | 'espera' | 'erro' | 'lento'

export function Marca({ estado = 'parado', tamanho = 18, degrade = false }: { estado?: EstadoDaMarca; tamanho?: number; degrade?: boolean }) {
  const idDoDegrade = `c5-marca-${useId().replace(/:/g, '')}`
  const erro = estado === 'erro'
  const sat = estado === 'espera' ? 'var(--warn)' : erro ? 'var(--danger)' : 'var(--brand)'
  // Com `degrade` (só a marca do topo da barra) o anel e o centro levam o gradiente teal; em erro, sempre o vermelho.
  const cor = erro ? 'var(--danger)' : degrade ? `url(#${idDoDegrade})` : 'currentColor'
  return (
    <svg className={`c5-marca c5-m-${estado}`} viewBox="0 0 24 24" width={tamanho} height={tamanho} aria-hidden="true" style={{ flexShrink: 0, color: erro ? 'var(--danger)' : 'var(--tx)' }}>
      {degrade && !erro && (
        <defs>
          <linearGradient id={idDoDegrade} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--brand)' }} />
            <stop offset="1" style={{ stopColor: 'var(--c5-marca-fim)' }} />
          </linearGradient>
        </defs>
      )}
      <g className="c5-gira">
        <path d="M19.52 9.26A8 8 0 1 1 14.74 4.48" fill="none" stroke={cor} strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="17.66" cy="6.34" r="2.1" style={{ fill: sat }} />
      </g>
      <circle cx="12" cy="12" r="2.3" style={{ fill: cor }} />
    </svg>
  )
}

const ARCOS = ['M13.39 4.12A8 8 0 0 1 19.88 10.61', 'M19.88 13.39A8 8 0 0 1 13.39 19.88', 'M10.61 19.88A8 8 0 0 1 4.12 13.39', 'M4.12 10.61A8 8 0 0 1 10.61 4.12']

/** Escada de autonomia: quartos preenchidos (0 a 3); o 4º, tracejado, nunca se preenche. */
export function Autonomia({ n, tamanho = 18 }: { n: number; tamanho?: number }) {
  return (
    <svg className="c5-ic" viewBox="0 0 24 24" aria-hidden="true" style={{ width: tamanho, height: tamanho }}>
      {ARCOS.map((d, i) => (i === 3
        ? <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1.2 2.6" opacity=".5" />
        : i < n
          ? <path key={i} d={d} fill="none" style={{ stroke: 'var(--sat, var(--brand))' }} strokeWidth="2.4" strokeLinecap="round" />
          : <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity=".3" />))}
      {n === 0
        ? <circle cx="12" cy="12" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        : <circle cx="12" cy="12" r="2.3" fill="currentColor" />}
    </svg>
  )
}

/** Anel da franquia: a órbita do mês, com o satélite na ponta do consumo. */
export function AnelFranquia({ pct, tamanho = 18 }: { pct: number; tamanho?: number }) {
  const p = Math.max(0, Math.min(100, pct))
  const r = 7, c = 2 * Math.PI * r, a = (p / 100) * 2 * Math.PI
  const x = 9 + r * Math.sin(a), y = 9 - r * Math.cos(a)
  const cor = p >= 100 ? 'var(--danger)' : p >= 80 ? 'var(--warn)' : 'var(--tx2)'
  return (
    <svg viewBox="0 0 18 18" width={tamanho} height={tamanho} aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="9" cy="9" r={r} fill="none" style={{ stroke: 'var(--borda2)' }} strokeWidth="1.8" />
      <circle cx="9" cy="9" r={r} fill="none" style={{ stroke: cor, transition: 'stroke-dashoffset .6s var(--saida)' }} strokeWidth="1.8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} transform="rotate(-90 9 9)" />
      <circle cx={x.toFixed(2)} cy={y.toFixed(2)} r="2.2" style={{ fill: 'var(--brand)' }} />
    </svg>
  )
}

export function Minilinha({ pontos }: { pontos: number[] }) {
  if (pontos.length < 2) return null
  const max = Math.max(...pontos), min = Math.min(...pontos)
  const p = pontos.map((v, i) => `${(i / (pontos.length - 1)) * 54 + 1},${17 - ((v - min) / (max - min || 1)) * 14}`).join(' ')
  return <svg viewBox="0 0 56 18" aria-hidden="true"><polyline points={p} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

export const IconeLapis = () => (
  <svg className="c5-ic c5-ic-16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></svg>
)
export const IconeRamo = () => (
  <svg className="c5-ic c5-ic-16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="7" r="2" /><path d="M6 7v10" /><path d="M18 9c0 5-6 4-11.5 8.5" /></svg>
)
export const IconeTresPontos = () => (
  <svg className="c5-ic c5-ic-14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" fill="currentColor" /><circle cx="12" cy="12" r="1.7" fill="currentColor" /><circle cx="19" cy="12" r="1.7" fill="currentColor" /></svg>
)
export const IconeParar = () => (
  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><rect x="2" y="2" width="8" height="8" rx="1.5" fill="currentColor" /></svg>
)
