// A aparência que o modelo escolhe para as peças pequenas: sempre pelos nomes da casa, nunca um valor solto de CSS. O que não
// está na lista é ignorado, e a peça fica como nasceu.

import type { CSSProperties } from 'react'

type Props = Record<string, unknown>
/** Cor de traço, de texto e de ícone. */
const TINTA: Readonly<Record<string, string>> = {
  teal: 'var(--ui-d1)', violet: 'var(--ui-d2)', amber: 'var(--ui-d3)', blue: 'var(--ui-d4)', pink: 'var(--ui-d5)',
  green: 'var(--ok)', orange: 'var(--warn)', red: 'var(--danger)', text: 'var(--tx)', muted: 'var(--tx2)', faint: 'var(--tx3)', line: 'var(--borda2)', track: 'var(--ui-trilho)',
  surface: 'var(--ui-superficie)', white: 'var(--ui-sobre)', none: 'none', transparent: 'transparent', current: 'currentColor', currentColor: 'currentColor',
}
/** Cor de preenchimento: mais funda, para o texto branco em cima ter contraste nos dois temas. */
const FUNDO: Readonly<Record<string, string>> = { ...TINTA, teal: 'var(--ui-f1)', violet: 'var(--ui-f2)', amber: 'var(--ui-f3)', blue: 'var(--ui-f4)', pink: 'var(--ui-f5)', green: 'var(--ui-f6)', orange: 'var(--ui-f3)', muted: 'var(--ui-f8)', faint: 'var(--ui-f8)', red: 'var(--ui-f7)', white: 'var(--ui-celula)' }
const CHEIAS = new Set(['teal', 'violet', 'amber', 'blue', 'pink', 'green', 'orange', 'red', 'muted', 'faint'])
const da = (mapa: Readonly<Record<string, string>>, v: unknown): string | undefined => (typeof v === 'string' && Object.hasOwn(mapa, v) ? mapa[v] : undefined)
export const tinta = (v: unknown): string | undefined => da(TINTA, v)
/** A cor de uma letra. O branco só se lê sobre cor cheia, e lá `--tx` já é branco; a cor de fundo ou de linha não serve para ler. */
const SO_DE_FORMA = new Set(['white', 'surface', 'track', 'line', 'none', 'transparent'])
export const tintaDeLetra = (v: unknown): string | undefined => (SO_DE_FORMA.has(String(v)) ? 'var(--tx)' : tinta(v))
export const fundo = (v: unknown): string | undefined => da(FUNDO, v)

const n = (v: unknown): number | null => { const x = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof x === 'number' && Number.isFinite(x) ? x : null }
const entre = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))
/** A medida da casa mais perto da pedida (a escala do `interface.css`). */
const daEscala = (x: number, escala: readonly number[]): number => escala.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a))
const ESPACOS = [0, 2, 4, 8, 12, 16, 24] as const
/** Espaço em passos de 4 px, como no Tailwind. */
const passo = (v: unknown): number | undefined => { const x = n(v); return x === null ? undefined : daEscala(entre(x, 0, 16) * 4, ESPACOS) }
const RAIOS = [0, 8, 16, 999] as const
const RAIO: Readonly<Record<string, number>> = { none: 0, sm: 8, md: 8, lg: 16, xl: 16, '2xl': 16, full: 999 }
const raio = (v: unknown): number | undefined => (typeof v === 'string' && Object.hasOwn(RAIO, v) ? RAIO[v] : n(v) === null ? undefined : daEscala(entre(n(v)!, 0, 999), RAIOS))
/** Medida: número em px ou porcentagem. */
export const medida = (v: unknown, max = 900): string | undefined => {
  if (typeof v === 'string' && /^\d{1,3}(?:\.\d+)?%$/.test(v.trim())) return v.trim()
  const x = n(typeof v === 'string' ? v.replace(/px$/, '') : v)
  return x === null ? undefined : `${entre(x, 0, max)}px`
}
const ALINHAR: Readonly<Record<string, string>> = { start: 'flex-start', left: 'flex-start', center: 'center', end: 'flex-end', right: 'flex-end', stretch: 'stretch', baseline: 'baseline', between: 'space-between', around: 'space-around' }

/** Só a propriedade que veio: a caixa sem nenhuma segue sendo o painel de sempre. */
export const temAparencia = (p: Props): boolean => ['background', 'padding', 'gap', 'radius', 'border', 'direction', 'align', 'justify', 'columns', 'height', 'minHeight', 'color', 'wrap', 'flex', 'width', 'span'].some((k) => p[k] !== undefined)

export function estiloDaCaixa(p: Props, naLinha: boolean): CSSProperties {
  const colunas = n(p.columns)
  const cor = fundo(p.background)
  const linha = p.direction ? p.direction === 'row' : naLinha
  // Uma faixa (a barra de progresso) não tem respiro por dentro: comeria a altura dela.
  const faixa = n(p.height) !== null && n(p.height)! <= 32
  const e: CSSProperties = {
    ...(colunas ? { display: 'grid', '--ui-colunas': String(entre(Math.round(colunas), 1, 12)) } as CSSProperties : { display: 'flex', flexDirection: linha ? 'row' : 'column' }),
    gap: passo(p.gap) ?? (linha ? 16 : 8),
    padding: passo(p.padding) ?? (cor && p.background !== 'transparent' && p.background !== 'none' && !faixa ? 16 : 0),
    background: cor,
    color: tintaDeLetra(p.color) ?? (CHEIAS.has(String(p.background)) ? 'var(--ui-sobre)' : undefined),
    borderRadius: raio(p.radius) ?? (cor || p.border ? 16 : undefined),
    border: p.border ? `1px solid ${tinta(p.border) ?? 'var(--borda2)'}` : undefined,
    alignItems: da(ALINHAR, p.align) ?? (linha && !colunas ? 'center' : undefined),
    justifyContent: da(ALINHAR, p.justify),
    textAlign: p.align === 'center' && !linha ? 'center' : undefined,
    flexWrap: linha && !colunas ? (p.wrap === false || p.wrap === 'false' ? 'nowrap' : 'wrap') : undefined,
    height: medida(p.height, 600), minHeight: medida(p.minHeight, 600),
  }
  return Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined))
}
export const emFundoCheio = (p: Props): boolean => CHEIAS.has(String(p.background))

/** O lugar da peça dentro da caixa de fora: vai no embrulho dela. */
export function lugarDe(p: Props): CSSProperties | undefined {
  const flex = n(p.flex)
  const span = n(p.span)
  const width = medida(p.width)
  if (flex === null && span === null && !width) return undefined
  return { ...(flex === null ? {} : { flexGrow: Math.max(0, flex), flexShrink: 1, flexBasis: '0px' }), ...(span === null ? {} : { gridColumn: `span ${entre(Math.round(span), 1, 12)}` }), ...(width ? { width, flexShrink: width.endsWith('%') ? 1 : 0, maxWidth: '100%' } : {}) }
}

const TAMANHO: Readonly<Record<string, [number, number]>> = { xs: [12, 1.4], sm: [12, 1.4], md: [14, 1.5], base: [14, 1.5], lg: [20, 1.3], xl: [20, 1.3], '2xl': [32, 1.15], '3xl': [32, 1.15], '4xl': [32, 1.15], '5xl': [32, 1.15] }
const PESO: Readonly<Record<string, number>> = { normal: 400, regular: 400, medium: 500, semibold: 600, bold: 600 }
export function estiloDoTexto(p: Props): CSSProperties | undefined {
  const t = typeof p.size === 'string' && Object.hasOwn(TAMANHO, p.size) ? TAMANHO[p.size] : null
  const e: CSSProperties = {
    ...(t ? { fontSize: t[0], lineHeight: t[1], ...(t[0] >= 32 ? { letterSpacing: '-.03em' } : {}) } : {}),
    ...(typeof p.weight === 'string' && Object.hasOwn(PESO, p.weight) ? { fontWeight: PESO[p.weight] } : {}),
    ...(tintaDeLetra(p.color) ? { color: tintaDeLetra(p.color) } : {}),
    ...(p.align === 'center' || p.align === 'right' || p.align === 'left' ? { textAlign: p.align } : {}),
  }
  return Object.keys(e).length ? e : undefined
}

// ─── SVG ─────────────────────────────────────────────────────────────────────
const NUMEROS = ['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'dx', 'dy', 'width', 'height', 'strokeWidth', 'opacity', 'fontSize'] as const
const ESCOLHAS: Readonly<Record<string, RegExp>> = {
  textAnchor: /^(?:start|middle|end)$/, dominantBaseline: /^(?:middle|central|auto|hanging)$/, strokeLinecap: /^(?:round|butt|square)$/, strokeLinejoin: /^(?:round|bevel|miter)$/,
  strokeDasharray: /^[\d.,\s]{1,40}$/, transform: /^(?:(?:translate|rotate|scale)\([-\d.,\s]+\)\s*)+$/, d: /^[\sMmLlHhVvCcSsQqTtAaZz\d.,eE+-]*$/, points: /^[\s\d.,eE+-]*$/,
}
/** Os atributos de um elemento do desenho, só os que existem e com a forma certa. */
export function atributosDoSvg(p: Props): Record<string, string | number> {
  const a: Record<string, string | number> = {}
  for (const k of NUMEROS) { const v = n(p[k]); if (v !== null) a[k] = v }
  for (const [k, re] of Object.entries(ESCOLHAS)) if (typeof p[k] === 'string' && re.test(p[k] as string)) a[k] = p[k] as string
  if (n(p.strokeDasharray) !== null) a.strokeDasharray = n(p.strokeDasharray)!
  const peso = typeof p.fontWeight === 'string' ? PESO[p.fontWeight] : n(p.fontWeight)
  if (peso) a.fontWeight = Math.min(600, peso)
  const f = fundo(p.fill)
  const s = tinta(p.stroke)
  if (f) a.fill = f
  if (s) a.stroke = s
  return a
}
export const caixaDoDesenho = (v: unknown): [number, number, number, number] | null => {
  const x = typeof v === 'string' ? v.trim().split(/[\s,]+/).map(Number) : []
  return x.length === 4 && x.every(Number.isFinite) && x[2] > 0 && x[3] > 0 ? (x as [number, number, number, number]) : null
}
