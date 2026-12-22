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

// ─── A foto para o Dashboard ─────────────────────────────────────────────────

/** A unidade da ponte, pelo formato da peça. */
const UNIDADE: Readonly<Record<string, string>> = { reais: 'currency', porcento: 'percent', segundos: 'seconds' }
const unidadeDe = (f: unknown): string => (typeof f === 'string' && UNIDADE[f]) || 'count'
/** Um valor dentro do `<script>`: JSON, sem como fechar a etiqueta. */
const js = (v: unknown): string => JSON.stringify(v).replace(/</g, '\\u003c')
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const dataCurta = (d: Date): string => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' })

/**
 * A peça como painel do Dashboard: uma foto com data. Os dados vão congelados no código, e o kit da tela escrita os desenha
 * como desenha o que lê na hora (o tema e o tamanho acompanham). O rodapé diz que não atualiza: o Dashboard é de números lidos
 * na hora, e esta é a exceção que a pessoa escolheu (decisão de 22/12/2026). Nulo: a peça não tem o que fotografar.
 */
export function codigoDaFoto(n: Peca, agora = new Date()): string | null {
  if ('m' in n || !n.t || !Object.hasOwn(CONTRATOS, n.t)) return null
  const p = n.p
  const titulo = typeof p.titulo === 'string' ? p.titulo : ''
  const rodape = [typeof p.sub === 'string' && p.sub.trim(), `foto de ${dataCurta(agora)}, não atualiza`].filter(Boolean).join(' · ')
  const lista = (v: unknown): Objeto[] => (Array.isArray(v) ? v.filter(ehObjeto) : [])
  const um = (desenho: string, dados: unknown, opcoes: Objeto) => ({ desenho, dados, opcoes: { ...opcoes, fonte: rodape } })
  let pecas: Array<ReturnType<typeof um>>
  if (n.t === 'numbers' || n.t === 'stat') {
    const itens = n.t === 'stat' ? [p] : lista(p.dados)
    pecas = itens.filter((x) => numero(x.valor) !== null).map((x) => um('numero', { valor: x.valor, anterior: numero(x.antes), unidade: unidadeDe(x.formato ?? p.formato) }, { titulo: String(x.rotulo ?? ''), comparadoCom: typeof p.comparado === 'string' ? p.comparado : undefined, ...(numero(x.antes) === null ? { semComparacao: true } : {}), ...(x.melhor === 'menor' ? { sentido: 'menor_melhor' } : {}) }))
  } else if (n.t === 'goal' && numero(p.valor) !== null && numero(p.meta) !== null) {
    pecas = [um('meta', { valor: p.valor, unidade: unidadeDe(p.formato) }, { titulo: String(p.rotulo ?? titulo), alvo: p.meta })]
  } else if (n.t === 'bars' || n.t === 'funnel' || n.t === 'stages' || n.t === 'donut') {
    const itens = lista(p.dados).map((x) => ({ rotulo: String(x.rotulo ?? x.nome ?? ''), valor: numero(x.valor) })).filter((x) => x.valor !== null)
    pecas = itens.length ? [um(n.t === 'donut' ? 'rosca' : 'barras', { itens, unidade: unidadeDe(p.formato) }, { titulo })] : []
  } else if (n.t === 'line') {
    const itens = lista(p.dados)
    const pontos = itens.map((x) => ({ x: String(x.rotulo ?? ''), y: numero(x.valor) }))
    const anterior = itens.some((x) => numero(x.antes) !== null) ? itens.map((x) => ({ x: String(x.rotulo ?? ''), y: numero(x.antes) })) : undefined
    pecas = pontos.some((x) => x.y !== null) ? [um('linha', { pontos, unidade: unidadeDe(p.formato), ...(anterior ? { anterior } : {}) }, { titulo })] : []
  } else pecas = []
  if (!pecas.length) {
    const t = tabelaDaPeca(n)
    if (!t || !t.linhas.length) return null
    const tipos = t.colunas.map((_, k) => (t.linhas.every((l) => typeof l[k] === 'number' || l[k] === '') ? 'numero' : 'texto'))
    pecas = [um('tabela', { colunas: t.colunas.map((c, k) => ({ id: `c${k}`, rotulo: c || ' ', tipo: tipos[k] })), linhas: t.linhas }, { titulo })]
  }
  const largura = pecas.length > 1 ? 12 / Math.min(pecas.length, 4) : 12
  return [
    `<div class="grade">${pecas.map((_, i) => `<div class="cartao col-${largura}" id="c${i}"></div>`).join('')}</div>`,
    '<script>',
    ...pecas.map((x, i) => `oryon.ui.${x.desenho}(document.getElementById("c${i}"), ${js(x.dados)}, ${js(x.opcoes)})`),
    '</script>',
  ].join('\n')
}
