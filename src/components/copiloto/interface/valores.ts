// O que os componentes da resposta usam para ler as propriedades: quem escreve é o modelo, e tudo pode faltar ou vir torto.

import type { CSSProperties } from 'react'
import { fmt } from './contexto'
import { telaDoBotao, type TelaDoBotao } from './contrato'

export type Props = Record<string, unknown>
export const css = (o: Record<string, string>) => o as CSSProperties
export const objetos = (v: unknown): Props[] => (Array.isArray(v) ? v.filter((x): x is Props => Boolean(x) && typeof x === 'object' && !Array.isArray(x)) : [])
export const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
/** O texto de uma propriedade. A citação `[F1]` sai: a peça já tem o selo da fonte. */
export const str = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s*\[F\d{1,3}\]/g, '') : typeof v === 'number' ? fmt(v) : '')
export const funcao = (v: unknown): ((x?: unknown) => void) | undefined => (typeof v === 'function' ? (v as (x?: unknown) => void) : undefined)

const TOM: Record<string, string> = { bom: 'c5-ui-bom', atencao: 'c5-ui-atencao', ruim: 'c5-ui-ruim', fraco: 'c5-ui-fraco' }
export const tom = (t: unknown) => (typeof t === 'string' && Object.hasOwn(TOM, t) ? TOM[t] : undefined)
/** O número já está escrito num destes textos: mostrar de novo ao lado só repete ("93" embaixo de "Pico de 93 pedidos"). */
export const jaDito = (v: unknown, formato: unknown, ...textos: unknown[]): boolean => { const n = fmt(v, formato); return typeof v === 'number' && textos.some((t) => new RegExp(`(?:^|[^\\d.,])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d]|[.,]\\d)`).test(str(t))) }
export const cor = (i: number) => `var(--ui-d${(i % 5) + 1})`
/** Um número para o texto: a chave guardada no navegador não leva o que está escrito. */
export const resumo = (t: string): string => { let h = 5381; for (let i = 0; i < t.length; i += 1) h = (h * 33 + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36) }

/** A rota e o nome de cada tela que `abrir` alcança (a lista é a do contrato: tela nova lá pede a rota aqui). Fora dela, não vira botão. */
const TELAS: Readonly<Record<TelaDoBotao, { rota: string; nome: string }>> = {
  inicio: { rota: '/home', nome: 'Início' }, dashboard: { rota: '/dashboard', nome: 'Dashboard' }, conversas: { rota: '/conversations', nome: 'Conversas' },
  contatos: { rota: '/contacts', nome: 'Contatos' }, funis: { rota: '/pipelines', nome: 'Funis' }, campanhas: { rota: '/campaigns', nome: 'Campanhas' },
  planos: { rota: '/planos', nome: 'Planos' }, agentes: { rota: '/agents', nome: 'Agentes' }, equipe: { rota: '/team', nome: 'Equipe' },
  automacoes: { rota: '/automations', nome: 'Automações' }, configuracoes: { rota: '/settings', nome: 'Configurações' }, suporte: { rota: '/support', nome: 'Suporte' },
}
/** "funis" → "Abrir Funis": o botão diz para onde vai. */
export const abrirTela = (v: unknown): string => { const t = telaDoBotao(str(v)); return t ? `Abrir ${TELAS[t].nome}` : 'Abrir' }
export const telaDe = (v: unknown): string | null => { const t = telaDoBotao(str(v)); return t ? TELAS[t].rota : null }
const MAX_DO_ROTULO = 44
const SOLTAS = /\s+(?:de|do|da|dos|das|para|pra|com|e|ou|o|a|os|as|em|no|na|nos|nas|um|uma|por|que)$/i
/**
 * O botão diz o que vai acontecer: a primeira parte do pedido que ele manda ("Liste os negócios parados em Visita feita"), e
 * não "Pedir". O pedido inteiro fica na dica do botão.
 */
export function rotuloDoPedido(pedido: string): string {
  const t = pedido.replace(/\s+/g, ' ').trim()
  const oracao = t.split(/[,.;:(—–]|\s+(?:para que|porque|pois)\s+/)[0].trim()
  if (oracao.length <= MAX_DO_ROTULO) return oracao.replace(SOLTAS, '')
  let curto = oracao.slice(0, MAX_DO_ROTULO + 1).replace(/\s+\S*$/, '')
  for (let antes = ''; antes !== curto;) { antes = curto; curto = curto.replace(SOLTAS, '') }
  return curto
}
/**
 * O rótulo do botão da fonte, feito aqui e nunca pelo modelo (L5): o nome da leitura, cortado como o do pedido. O período e
 * o filtro que a tela não aplica vão na dica.
 */
export function rotuloDaFonte(rotulo: string): string {
  const r = `Abrir ${rotulo.replace(/\s+/g, ' ').trim()}`
  return r.length <= MAX_DO_ROTULO ? r : r.slice(0, MAX_DO_ROTULO + 1).replace(/\s+\S*$/, '').replace(SOLTAS, '')
}
/** "Horário das 7h às 13h" → 6. Nulo: não dá para saber. */
export function horasDe(v: unknown): number | null {
  const m = /(\d{1,2})(?:h|:)?(\d{2})?\s*(?:às|as|a|-|–|até)\s*(\d{1,2})(?:h|:)?(\d{2})?/i.exec(str(v))
  if (!m) return null
  const h = Number(m[3]) + Number(m[4] ?? 0) / 60 - Number(m[1]) - Number(m[2] ?? 0) / 60
  return h > 0 && h <= 24 ? h : null
}
/** Os minutos do dia em "09:30", "9h30" ou "9h". Nulo: não é hora. */
export function minutosDe(v: unknown): number | null {
  const m = /^\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?\b/i.exec(str(v))
  const t = m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null
  return t !== null && t < 1440 ? t : null
}
/** "#5C8360" ou "#fff", em seis dígitos. A transparência sai: a amostra é a cor cheia. Nulo: não é cor. */
export function corDe(v: unknown): string | null {
  const m = /^#([\da-f]{3,8})$/i.exec(String(v ?? '').trim())
  if (!m || m[1].length === 5 || m[1].length === 7) return null
  const h = m[1].toLowerCase()
  return `#${h.length <= 4 ? [...h.slice(0, 3)].map((x) => x + x).join('') : h.slice(0, 6)}`
}
