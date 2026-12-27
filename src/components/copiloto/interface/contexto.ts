// O que as peças da interface recebem de quem as mostra, e o número como a pessoa lê.

import { createContext, type ReactNode } from 'react'
import { tempoEscrito, type Peca } from './motor'

export interface ContextoDaInterface {
  /** Manda um pedido novo ao Copiloto. Sem ela (a conversa encerrou, há decisão aberta), os botões de pedido esperam. */
  pedir?: (pedido: string) => void
  /** Os números que não estão nas leituras, por elemento. */
  semFonte: ReadonlyMap<number, readonly string[]>
  /** Os blocos, artefatos e desenhos no meio da resposta. */
  cercas: readonly ReactNode[]
  /** O texto ainda chega: o que falta aparece como um esqueleto. */
  aoVivo?: boolean
  /** As caixas de marcar que o código da resposta não controla: a chave de cada uma, e o que a pessoa marcou. */
  caixas: ReadonlyMap<Peca, string>
  marcas: Readonly<Record<string, boolean>>
  marcar: (chave: string, v: boolean) => void
}
export const DaInterface = createContext<ContextoDaInterface>({ semFonte: new Map(), cercas: [], caixas: new Map(), marcas: {}, marcar: () => undefined })
/** A peça em volta ainda chega: os itens entram um a um, e o que depende do conjunto (o detalhe aberto, a dica) espera. */
export const Vindo = createContext(false)

/** O número, ou nulo quando não há. Aceita o número escrito como texto. */
export const num = (v: unknown): number | null => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null }

export const F1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const EM_REAIS = (casas: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas })
const REAIS = EM_REAIS(0)
const REAIS_E_CENTAVOS = EM_REAIS(2)
export const SEM_DADO = 'sem dado'
export function fmt(v: unknown, formato?: unknown): string {
  const n = num(v)
  if (n === null) return typeof v === 'string' && v ? v : SEM_DADO
  if (formato === 'segundos') return tempoEscrito(n)
  if (formato === 'porcento') return `${F1.format(n)}%`
  if (formato === 'reais') return (Math.abs(n) < 1000 && n % 1 ? REAIS_E_CENTAVOS : REAIS).format(n)
  return formato === 'minutos' ? `${F1.format(n)} min` : F1.format(n)
}
