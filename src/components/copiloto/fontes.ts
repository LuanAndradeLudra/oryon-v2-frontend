// ─── De onde veio o número: o selo [F3] (onda 5, §6) ─────────────────────────
//
// O gateway numera as fontes do turno (F1, F2…) e o modelo cita `[F3]` ao lado do número. O evento
// `conferencia` traz, em cada fonte, o `codigo`, a `tela` do app, os `filtros` e o `periodo`. O selo abre a tela
// com os filtros na URL. Tela que ainda não lê a URL abre sem filtro, e o selo diz "filtre por …".
// Tudo aqui é texto de fora do gateway: valida a rota e tira caractere invisível e de direção.

import type { FonteDaConferencia } from './estado'

/** Controle e direção de texto (U+202A–202E, U+2066–2069 e as marcas de direção), que não se desenham. */
const INVISIVEL = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g
export const limpo = (v: string, max = 160) => v.replace(INVISIVEL, '').slice(0, max)

/** Rota do próprio app: começa em "/", sem "//", sem esquema, sem "?" nem "#" (os filtros vão à parte). */
const ROTA = /^\/[a-z0-9][a-z0-9/_-]{0,80}$/i
const MAIS_FILTROS = 12

/**
 * O que cada tela do app já lê da URL (levantado no código das páginas em 15/12/2026). Fora daqui, a tela abre
 * sem filtro. Fazer as outras lerem é da sessão de UI (onda 5, §11).
 */
export const FILTROS_QUE_A_TELA_LE: Record<string, readonly string[]> = {
  '/pipelines': ['q', 'periodo', 'resp', 'lente', 'fechados', 'previsao', 'ordem', 'multi', 'tab'],
  '/dashboard': ['aba'],
  '/campaigns': ['tab', 'report'],
  '/contacts': ['view'],
}

export interface FonteComTela {
  codigo: string
  rotulo: string
  periodo: string | null
  tela: string
  filtros: Record<string, string>
}

const CODIGO = /^F\d{1,3}$/

export function lerFiltros(v: unknown): Record<string, string> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return {}
  return Object.fromEntries(Object.entries(v as Record<string, unknown>)
    .filter(([k, x]) => /^[A-Za-z][\w-]{0,31}$/.test(k) && typeof x === 'string')
    .slice(0, MAIS_FILTROS)
    .map(([k, x]) => [k, limpo(x as string, 120)]))
}

const dia = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}` : '')
/** O período como o contrato do backend o manda (`{ de, ate }`) ou já em texto ("1 a 30/11"). */
export function lerPeriodo(v: unknown): string | null {
  if (typeof v === 'string') return limpo(v, 60) || null
  if (v === null || typeof v !== 'object') return null
  const { de, ate } = v as Record<string, unknown>
  const a = dia(de)
  const b = dia(ate)
  return a && b ? `${a} a ${b}` : a || b || null
}

/** As fontes do turno que têm código e tela, por código ("F3"). */
export function fontesPorCodigo(fontes: FonteDaConferencia[] | undefined): Record<string, FonteComTela> {
  const mapa: Record<string, FonteComTela> = {}
  for (const f of fontes ?? []) {
    if (f.codigo && CODIGO.test(f.codigo) && f.tela && ROTA.test(f.tela)) {
      mapa[f.codigo] = { codigo: f.codigo, rotulo: f.rotulo, periodo: f.periodo, tela: f.tela, filtros: f.filtros ?? {} }
    }
  }
  return mapa
}

/** O endereço do selo e o que a tela não vai aplicar. */
export function destinoDaFonte(f: FonteComTela): { href: string; semFiltro: string[] } {
  const le = FILTROS_QUE_A_TELA_LE[f.tela] ?? []
  const entradas = Object.entries(f.filtros)
  const aplicados = entradas.filter(([k]) => le.includes(k))
  const q = new URLSearchParams(aplicados)
  return { href: q.size ? `${f.tela}?${q.toString()}` : f.tela, semFiltro: entradas.filter(([k]) => !le.includes(k)).map(([, v]) => v) }
}

/** Os códigos que a conferência do turno trouxe ("F1", "F2"…); nulo: a conferência ainda não chegou. */
export function codigosDasFontes(fontes: FonteDaConferencia[] | undefined): ReadonlySet<string> | null {
  return fontes ? new Set(fontes.flatMap((f) => (f.codigo && CODIGO.test(f.codigo) ? [`F${Number(f.codigo.slice(1))}`] : []))) : null
}
