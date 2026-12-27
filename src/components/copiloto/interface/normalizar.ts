// O que o modelo mandou, no formato do contrato. Quem escreve é uma IA, de uma vez só: troca o nome de um campo, põe a unidade no
// lugar do número, cita a fonte dentro do texto. Aqui cada valor vai para o campo certo, e o que não tem lugar vai para o apoio
// do item. A regra é uma: nenhum texto e nenhum número some. A tela recebe só o que o contrato promete.
//
// O mesmo arquivo vive no agent-server e no app (ver `compilador.ts`).

import { apoioDe, campoDe, CONTRATOS, nomeDe, type Campo, type Campos } from './contrato'

type Objeto = Record<string, unknown>
/** Uma peça montada, na forma do motor. */
type PecaMontada = { t: string | null; p: Objeto; f: PecaMontada[]; i?: number } | { m: string }

const ehObjeto = (v: unknown): v is Objeto => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const CITACAO = /\s{0,4}\[\s*(F\d{1,3})\s*\]/g
export const semCitacao = (t: string): string => t.replace(CITACAO, '')
const citadaEm = (t: string): string | null => /\[\s*(F\d{1,3})\s*\]/.exec(t)?.[1] ?? null

const FORMATOS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:porcento|porcentagem|percent(?:ual|age)?|pct|%|taxa)$/i, 'porcento'], [/^(?:reais|real|moeda|dinheiro|brl|currency|r\$|valor)$/i, 'reais'],
  [/^(?:segundos?|tempo|dura[cç][aã]o|seconds?|s)$/i, 'segundos'], [/^(?:minutos?|min|minutes?)$/i, 'minutos'],
]
const ESCOLHAS: Readonly<Record<string, string>> = {
  success: 'bom', positivo: 'bom', positive: 'bom', green: 'bom', verde: 'bom', ok: 'bom', warning: 'atencao', 'atenção': 'atencao', alerta: 'atencao', amber: 'atencao', amarelo: 'atencao', neutral: 'fraco', neutro: 'fraco',
  danger: 'ruim', error: 'ruim', negativo: 'ruim', negative: 'ruim', red: 'ruim', vermelho: 'ruim', higher: 'maior', lower: 'menor', won: 'ganho', lost: 'perda', perdido: 'perda', review: 'rever', revisar: 'rever',
}
/** O passo feito ou por fazer, como o modelo costuma escrever (`feito: true`, "done", "falta"). Só vale na peça que tem esses estados. */
const ESTADOS: Readonly<Record<string, string>> = {
  true: 'feito', sim: 'feito', ok: 'feito', done: 'feito', completed: 'feito', complete: 'feito', pronto: 'feito', pronta: 'feito', concluido: 'feito', 'concluído': 'feito', concluida: 'feito', 'concluída': 'feito', completo: 'feito',
  false: 'pendente', nao: 'pendente', 'não': 'pendente', falta: 'pendente', faltando: 'pendente', pending: 'pendente', todo: 'pendente', aberto: 'pendente', 'a fazer': 'pendente',
}

/** "R$ 5.380", "73%" e "1.204" como número, com o formato que o texto dizia. Nulo: tem mais do que um número ("5 a 10", "16 min 54 s"). */
export function numeroDoTexto(t: string): { valor: number; formato?: string } | null {
  const m = /^\s*([-−+])?\s*(R\$)?\s*([-−])?\s*(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(%)?\s*$/.exec(t)
  if (!m) return null
  const pt = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(m[4]) || m[4].includes(',')
  const n = Number(pt ? m[4].replace(/\./g, '').replace(',', '.') : m[4])
  if (!Number.isFinite(n)) return null
  return { valor: (m[1] && m[1] !== '+') || m[3] ? -n : n, ...(m[2] ? { formato: 'reais' } : m[5] ? { formato: 'porcento' } : {}) }
}

/** O valor de um controle com a unidade: "R$" vem antes, e a palavra ganha espaço ("412R$" → R$ 412; "30dias" → 30 dias). */
export function comUnidade(escrever: (formato: unknown) => string, formato: unknown, sufixo: unknown): string {
  const s = typeof sufixo === 'string' ? sufixo.trim() : ''
  if (/^R\$$/i.test(s)) return escrever('reais')
  // A unidade que o formato já escreveu não se repete.
  const n = escrever(formato)
  return !s || n.endsWith(s) ? n : `${n}${/^\p{L}/u.test(s) ? ' ' : ''}${s}`
}

const emTexto = (v: unknown): string => (typeof v === 'string' ? semCitacao(v).trim() : typeof v === 'number' ? (Number.isFinite(v) ? String(v).replace('.', ',') : '') : Array.isArray(v) ? v.map(emTexto).filter(Boolean).join(', ') : ehObjeto(v) ? Object.values(v).map(emTexto).filter(Boolean).join(', ') : '')
/** "ticketMedio" → "ticket medio": o nome de um campo que a peça não conhece vira o rótulo do valor. */
const nomeEscrito = (k: string): string => k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
/** O que é do código, e não da pessoa. */
const INTERNOS = new Set(['key', 'id', 'i', 'index', 'color', 'cor', 'size', 'width', 'height', 'classname', 'style', 'fonte', 'source', 'type', 'tipo', 'variant'])

function converter(v: unknown, c: Campo): unknown {
  if (v === undefined || typeof v === 'function') return c.tipo === 'funcao' ? v : undefined
  switch (c.tipo) {
    case 'texto': case 'pedido': return typeof v === 'number' ? (Number.isFinite(v) ? v : undefined) : typeof v === 'boolean' || v === null ? undefined : emTexto(v) || undefined
    case 'dado': case 'medida': {
      if (v === null || typeof v === 'number') return v === null || Number.isFinite(v) ? v : null
      if (typeof v !== 'string') return Array.isArray(v) || ehObjeto(v) ? emTexto(v) || undefined : undefined
      return numeroDoTexto(semCitacao(v))?.valor ?? (semCitacao(v).trim() || undefined)
    }
    case 'formato': return typeof v === 'string' ? FORMATOS.find(([re]) => re.test(v.trim()))?.[1] : undefined
    case 'sim': return v === true || (typeof v === 'string' && /^(?:true|sim|yes|1)$/i.test(v.trim())) || (v === false ? false : undefined)
    case 'escolha': {
      const t = String(v).trim().toLowerCase()
      return c.opcoes!.includes(t) ? t : [ESCOLHAS[t], ESTADOS[t]].find((x) => x !== undefined && c.opcoes!.includes(x))
    }
    case 'fonte': return /F\d{1,3}/.exec(String(v))?.[0]
    case 'lista': return c.de ? itensDe(v, c.de) : soltosDe(v, c.solta!)
    case 'objeto': return c.de ? (ehObjeto(v) ? itemDe(v, c.de) : typeof v === 'string' && v.trim() ? itemDe({ [nomeDe(c.de) ?? 'titulo']: v }, c.de) : undefined) : ehObjeto(v) ? v : undefined
    default: return v ?? undefined
  }
}
function soltosDe(v: unknown, tipo: NonNullable<Campo['solta']>): unknown[] {
  const xs: unknown[] = Array.isArray(v) ? v.map((x: unknown) => (typeof x === 'number' && !Number.isFinite(x) ? null : x)) : typeof v === 'number' && !Number.isFinite(v) ? [] : v === undefined || v === null ? [] : typeof v === 'string' && tipo === 'texto' ? [v] : ehObjeto(v) ? Object.values(v) : [v]
  if (tipo === 'texto') return xs.map(emTexto).filter(Boolean)
  if (tipo === 'dado') return xs.map((x) => (typeof x === 'string' ? numeroDoTexto(semCitacao(x))?.valor ?? null : x))
  return xs.map((l) => (Array.isArray(l) ? l : ehObjeto(l) ? Object.values(l) : [l]).map((x) => (typeof x === 'string' ? semCitacao(x).trim() : ehObjeto(x) || Array.isArray(x) ? (Array.isArray(x) ? x : emTexto(x)) : x)))
}

/** Os itens de uma lista, venha ela como lista, como `{ Seg: 12, Ter: 9 }`, como textos soltos ou como um item só. */
function itensDe(v: unknown, campos: Campos): Objeto[] {
  const nome = nomeDe(campos) ?? Object.keys(campos)[0]
  const valor = ['valor', 'parte'].find((c) => Object.hasOwn(campos, c))
  if (ehObjeto(v)) {
    const conhecidos = Object.keys(v).filter((k) => campoDe(k, campos)).length
    if (conhecidos >= Math.min(2, Object.keys(v).length)) return [itemDe(v, campos)]
    return Object.entries(v).map(([k, x]) => (ehObjeto(x) ? itemDe({ [nome]: k, ...x }, campos) : itemDe({ [nome]: k, [valor && typeof x === 'number' ? valor : apoioDe(campos) ?? nome]: x }, campos)))
  }
  if (!Array.isArray(v)) return typeof v === 'string' && v.trim() ? [itemDe({ [nome]: v }, campos)] : []
  return v.flatMap((x) => {
    if (ehObjeto(x)) return [itemDe(x, campos)]
    if (Array.isArray(x)) return x.length ? [itemDe({ [nome]: x[0], ...(x.length > 1 ? { [valor && x[1] !== null && typeof x[1] !== 'object' ? valor : apoioDe(campos) ?? nome]: x[1] } : {}), ...(x.length > 2 ? { detalhe: x.slice(2) } : {}) }, campos)] : []
    return x === null || x === undefined || x === '' || typeof x === 'boolean' ? [] : [itemDe({ [nome]: x }, campos)]
  }).filter((x) => Object.keys(x).length > 0)
}

function itemDe(o: Objeto, campos: Campos): Objeto {
  const out: Objeto = {}
  const sobra: string[] = []
  let fonte: string | null = null
  const por = (k: string, v: unknown): void => {
    const c = campos[k]
    const x = converter(v, c)
    if (x === undefined || (x === '' && c.tipo === 'texto')) {
      // A cor, o tom ou o formato que a casa não tem não é conteúdo; o texto que caiu no campo errado é.
      if (typeof v === 'string' && !['escolha', 'formato', 'icone', 'tela', 'id', 'fonte', 'cor'].includes(c.tipo) && /\p{L}{3}/u.test(v)) sobra.push(emTexto(v))
      return
    }
    out[k] = x
    if ((c.tipo === 'dado') && typeof v === 'string' && Object.hasOwn(campos, 'formato') && out.formato === undefined && o.formato === undefined) {
      const f = numeroDoTexto(semCitacao(v))?.formato
      if (f) out.formato = f
    }
  }
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string') fonte ??= citadaEm(v)
    if (Object.hasOwn(campos, k)) { por(k, v); continue }
    const c = campoDe(k, campos)
    if (c && !Object.hasOwn(o, c) && out[c] === undefined) { por(c, v); continue }
    if (INTERNOS.has(k.toLowerCase())) { fonte ??= /F\d{1,3}/.exec(String(v))?.[0] ?? null; continue }
    const t = typeof v === 'number' ? `${nomeEscrito(k)}: ${emTexto(v)}` : emTexto(v)
    if (t && (typeof v === 'number' || /[\p{L}\p{N}]/u.test(t))) sobra.push(t)
  }
  if (fonte && Object.hasOwn(campos, 'fonte')) out.fonte ??= fonte
  if (sobra.length) {
    const a = apoioDe(campos) ?? nomeDe(campos)
    if (a) out[a] = [emTexto(out[a]), ...sobra].filter(Boolean).join(' · ')
  }
  return out
}

/**
 * "11%" com "11 de 14 clientes" ao lado, ou "61%" com "de 742 entregas, cerca de 8%": o número está certo, e a unidade não.
 * O próprio item se contradiz, e diz qual é a conta.
 */
function semUnidadeErrada(x: Objeto, formato: unknown): Objeto {
  if ((x.formato ?? formato) !== 'porcento' || typeof x.valor !== 'number') return x
  const v = x.valor
  const t = `${emTexto(x.detalhe)} ${emTexto(x.nota)} ${emTexto(x.rotulo)}`
  const m = /(\d[\d.]*)\s+(?:de|em cada)\s+(\d[\d.]*)/.exec(t)
  if (m) {
    const [a, b] = [Number(m[1].replace(/\./g, '')), Number(m[2].replace(/\./g, ''))]
    if (a === v && b > a && Math.abs((a / b) * 100 - a) > 1) return { ...x, formato: 'numero' }
  }
  // O total ("de 742") e a porcentagem certa ("8%") estão no texto: o valor é a contagem.
  const totais = [...t.matchAll(/\bde\s+(\d[\d.]*)/g)].map((y) => Number(y[1].replace(/\./g, ''))).filter((n) => n > v)
  const pcts = [...t.matchAll(/(\d+(?:,\d+)?)\s?%/g)].map((y) => Number(y[1].replace(',', '.'))).filter((p) => Math.abs(p - v) > 1)
  return totais.some((n) => pcts.some((p) => Math.abs((v / n) * 100 - p) <= 1)) ? { ...x, formato: 'numero' } : x
}

function normalizada(t: string, p: Objeto): Objeto {
  const { props } = CONTRATOS[t]
  const out: Objeto = {}
  let fonte: string | null = null
  for (const [k, v] of Object.entries(p)) {
    if (typeof v === 'string') fonte ??= citadaEm(v)
    out[k] = Object.hasOwn(props, k) ? converter(v, props[k]) : v
    if (out[k] === undefined) delete out[k]
    if (props[k]?.tipo === 'dado' && typeof v === 'string' && props.formato && p.formato === undefined) { const f = numeroDoTexto(semCitacao(v))?.formato; if (f) out.formato = f }
  }
  if (fonte) out.fonte ??= fonte
  // "Custo parado, em reais": a unidade dita no nome da peça vale para os números dela.
  if (props.formato && out.formato === undefined && /\bem reais\b|\(R\$\)/i.test(`${emTexto(out.titulo)} ${emTexto(out.sub)}`)) out.formato = 'reais'
  for (const [k, c] of Object.entries(props)) {
    if (c.tipo !== 'lista' || !c.de || !Array.isArray(out[k])) continue
    const itens = (out[k] as Objeto[]).map((x) => semUnidadeErrada(x, out.formato))
    // A unidade escrita em todos os itens é a da peça inteira.
    const crus = Array.isArray(p[k]) ? (p[k] as unknown[]).filter(ehObjeto) : []
    if (props.formato && out.formato === undefined && crus.length) {
      const fs = new Set(crus.map((x) => converter(x.formato ?? x.format ?? x.unidade, props.formato)))
      if (fs.size === 1) { const [f] = fs; if (f) out.formato = f }
    }
    out[k] = itens
  }
  return out
}

/** As peças no formato do contrato. As pequenas (caixa, texto, desenho) passam como vieram. */
export function normalizar<P extends PecaMontada>(pecas: readonly P[]): P[] {
  return pecas.map((n) => {
    if ('m' in n) return n
    // A mensagem é o que o cliente vai receber: a marca da fonte é de dentro.
    if (n.t === 'message') return { ...n, f: n.f.map((x) => ('m' in x ? { m: semCitacao(x.m) } : x)) }
    const desenho = n.t === 'line' && !Object.hasOwn(n.p, 'dados')
    const p = n.t && Object.hasOwn(CONTRATOS, n.t) && !desenho ? normalizada(n.t, n.p) : n.p
    return { ...n, p, f: normalizar(n.f) }
  })
}

/** A peça para um dado que a resposta declarou e não usou: pela forma dele. Nulo: é auxiliar (nomes de dias, uma lista de cores). */
export function pecaDaSobra(v: unknown): { t: string; p: Objeto } | null {
  if (!Array.isArray(v) || !v.length) return null
  if (v.every(ehObjeto)) {
    const xs = v as Objeto[]
    const texto = (x: Objeto) => Object.values(x).some((y) => typeof y === 'string' && /\p{L}{3}/u.test(y))
    if (!xs.some(texto)) return null
    const comNumero = xs.every((x) => ['valor', 'value', 'total'].some((k) => typeof x[k] === 'number'))
    return { t: comNumero ? 'bars' : 'steps', p: { dados: xs } }
  }
  const frases = v.filter((x): x is string => typeof x === 'string' && x.trim().length > 14)
  return frases.length === v.length ? { t: 'steps', p: { dados: frases.map((titulo) => ({ titulo })) } } : null
}
