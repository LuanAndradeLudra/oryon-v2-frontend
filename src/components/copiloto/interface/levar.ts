// A peça que vira trabalho (onda 5): a tabela dela, para colar numa planilha ou baixar. As colunas saem do contrato
// (`contrato.ts`): os campos que a pessoa lê, na ordem em que a peça os declara. Peça nova ganha a tabela sozinha.

import { CONTRATOS, type Campo, type Campos } from './contrato'
import type { Peca } from './motor'

export interface TabelaDaPeca { colunas: string[]; linhas: Array<Array<string | number>> }
type Objeto = Record<string, unknown>

/** O nome da coluna que a pessoa reconhece. O que não está aqui vira o próprio nome do campo. */
const NOMES: Readonly<Record<string, string>> = {
  rotulo: 'Item', nome: 'Nome', titulo: 'Título', dia: 'Dia', quando: 'Quando', valor: 'Valor', antes: 'Antes', meta: 'Meta', detalhe: 'Detalhe',
  nota: 'Nota', significa: 'O que significa', fazer: 'O que fazer', parado: 'Parado', estado: 'Estado', resumo: 'Resumo', pros: 'A favor',
  contras: 'Contra', turnos: 'Turnos', hora: 'Horário', quem: 'Quem', ganho: 'Ganho', uso: 'Uso', cor: 'Cor', parte: 'Parte', numero: 'Número',
}
const ehObjeto = (v: unknown): v is Objeto => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const LEGIVEIS = new Set(['texto', 'dado', 'escolha', 'cor', 'lista', 'objeto'])

/** Um valor numa célula: número fica número (a planilha soma); lista e objeto viram texto. */
function celula(v: unknown, c: Campo): string | number {
  if (v === undefined || v === null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? v : ''
  if (typeof v === 'string' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return v.map((x) => (ehObjeto(x) && c.de ? Object.keys(c.de).map((k) => celula(x[k], c.de![k])).filter((y) => y !== '').join(' ') : String(celula(x, { tipo: 'texto' })))).filter(Boolean).join('; ')
  return ehObjeto(v) && c.de ? Object.keys(c.de).map((k) => celula(v[k], c.de![k])).filter((y) => y !== '').join(' ') : ''
}

/** As colunas que têm algum valor nos itens, na ordem do contrato. */
function daLista(itens: readonly Objeto[], campos: Campos): TabelaDaPeca {
  const chaves = Object.keys(campos).filter((k) => LEGIVEIS.has(campos[k].tipo) && itens.some((x) => x[k] !== undefined && x[k] !== null && x[k] !== ''))
  return { colunas: chaves.map((k) => NOMES[k] ?? k), linhas: itens.map((x) => chaves.map((k) => celula(x[k], campos[k]))) }
}

/** A tabela da peça de dado. Nulo: a peça não tem linhas (um texto, uma caixa, uma mensagem). */
export function tabelaDaPeca(n: Peca): TabelaDaPeca | null {
  if ('m' in n || !n.t || !Object.hasOwn(CONTRATOS, n.t)) return null
  const p = n.p
  const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
  if (n.t === 'heatmap') {
    const colunas = lista(p.colunas).map(String)
    return colunas.length ? { colunas: ['', ...colunas], linhas: lista(p.linhas).map((l, i) => [String(l), ...colunas.map((_, j) => { const x = lista(lista(p.valores)[i])[j]; return typeof x === 'number' ? x : '' })]) } : null
  }
  if (n.t === 'table') return { colunas: lista(p.colunas).map(String), linhas: lista(p.linhas).map((l) => (Array.isArray(l) ? l : ehObjeto(l) ? Object.values(l) : [l]).map((x) => (typeof x === 'number' ? x : x === null || x === undefined ? '' : String(x)))) }
  if (n.t === 'matrix') return { colunas: ['', ...lista(p.opcoes).map(String)], linhas: lista(p.linhas).filter(ehObjeto).map((l) => [String(l.rotulo ?? ''), ...lista(l.valores).map((v) => (Array.isArray(v) ? v.join(' ') : String(v ?? '')))]) }
  if (n.t === 'stat' || n.t === 'goal') return { colunas: ['Item', 'Valor', ...(n.t === 'goal' ? ['Meta'] : [])], linhas: [[String(p.rotulo ?? p.titulo ?? ''), typeof p.valor === 'number' ? p.valor : '', ...(n.t === 'goal' ? [typeof p.meta === 'number' ? p.meta : ''] : [])]] }
  const contrato = CONTRATOS[n.t]
  const chave = contrato.lista
  const de = chave ? contrato.props[chave]?.de : undefined
  if (!chave || !de) return null
  const itens = lista(p[chave]).filter(ehObjeto)
  return itens.length ? daLista(itens, de) : null
}

/** Para colar numa planilha: tabulação entre as colunas. */
export const emTsv = (t: TabelaDaPeca): string => [t.colunas, ...t.linhas].map((l) => l.map((x) => String(x).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n')

/** O arquivo para o Excel em português: ponto e vírgula, vírgula decimal e a marca de UTF-8 (os acentos abrem certos). */
export function emCsv(t: TabelaDaPeca): string {
  const esc = (x: string | number): string => {
    const s = typeof x === 'number' ? String(x).replace('.', ',') : x
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return `\uFEFF${[t.colunas, ...t.linhas].map((l) => l.map(esc).join(';')).join('\r\n')}`
}

/** "Custo parado por modelo" → "custo-parado-por-modelo". */
export const nomeDoArquivo = (titulo: string, extensao: string): string =>
  `${titulo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48).replace(/-+$/, '') || 'peca'}.${extensao}`
