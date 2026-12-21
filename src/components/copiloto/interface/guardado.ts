// O que a pessoa mexeu numa resposta (controles e listas de marcar) volta quando ela recarrega ou reabre a conversa.
//
// Fica só neste navegador, por pessoa e por conversa, e sai no logout e quando a conversa é apagada. Só guarda número,
// sim ou não e opção curta: texto da resposta (que pode citar um paciente) não fica fora do servidor.

import { aoSairDaSessao } from '@/lib/limpezaDaSessao'

const PREFIXO = 'copiloto:interface:'
/** As respostas mexidas que ficam; passou disto, sai a mais antiga. */
export const MAX_GUARDADAS = 200
const MAIOR_OPCAO = 60
const MAX_DA_LISTA = 60

export interface EstadoGuardado { valores: unknown[]; marcas: Record<string, boolean> }

const simples = (v: unknown): boolean => v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= MAIOR_OPCAO)
const guardavel = (v: unknown): boolean => simples(v) || (Array.isArray(v) && v.length <= MAX_DA_LISTA && v.every(simples))

const chaves = (comeco: string): string[] => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.startsWith(comeco))

/** `pessoa` é `empresa:usuário`. Sem pessoa ou sem conversa, nada é guardado. */
export const guardaDaConversa = (pessoa: string | null, conversaId: string | null): string | undefined => (pessoa && conversaId ? `${pessoa}|${conversaId}|` : undefined)

export function lerGuardado(chave: string | undefined): EstadoGuardado {
  const vazio: EstadoGuardado = { valores: [], marcas: {} }
  if (!chave) return vazio
  try {
    const g = JSON.parse(localStorage.getItem(PREFIXO + chave) ?? 'null') as Partial<EstadoGuardado> | null
    if (!g || typeof g !== 'object') return vazio
    return {
      valores: Array.isArray(g.valores) && g.valores.every(guardavel) ? g.valores : [],
      marcas: g.marcas && typeof g.marcas === 'object' ? Object.fromEntries(Object.entries(g.marcas).filter(([, v]) => typeof v === 'boolean')) : {},
    }
  } catch {
    return vazio
  }
}

export function guardar(chave: string | undefined, e: EstadoGuardado): void {
  if (!chave) return
  try {
    // Um valor que não se guarda derruba os outros junto: a resposta voltaria pela metade.
    const valores = e.valores.every(guardavel) ? e.valores : []
    if (localStorage.getItem(PREFIXO + chave) === null) abrirEspaco()
    localStorage.setItem(PREFIXO + chave, JSON.stringify({ em: Date.now(), valores, marcas: e.marcas }))
  } catch {
    // sem armazenamento ou cheio: só não guarda
  }
}

function abrirEspaco(): void {
  const todas = chaves(PREFIXO)
  if (todas.length < MAX_GUARDADAS) return
  const em = (k: string): number => { try { return Number((JSON.parse(localStorage.getItem(k) ?? '{}') as { em?: unknown }).em) || 0 } catch { return 0 } }
  const datas = new Map(todas.map((k) => [k, em(k)]))
  todas.sort((a, b) => datas.get(a)! - datas.get(b)!).slice(0, todas.length - MAX_GUARDADAS + 1).forEach((k) => localStorage.removeItem(k))
}

/** Sem conversa: tudo (logout). */
export function apagarGuardados(conversaId?: string): void {
  try {
    chaves(PREFIXO).filter((k) => !conversaId || k.includes(`|${conversaId}|`)).forEach((k) => localStorage.removeItem(k))
  } catch {
    // sem armazenamento: não há o que apagar
  }
}
aoSairDaSessao(() => apagarGuardados())
