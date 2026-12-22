// O motor da interface: faz as contas e monta as peças. O mesmo arquivo vive no agent-server e no app (ver `compilador.ts`).
//
// O código do modelo NUNCA é executado. Um interpretador próprio anda pela árvore do acorn e só conhece números, textos, listas
// e objetos simples, uma lista fechada de funções e o estado da resposta. Nada alcança a página, a rede ou o protótipo de um
// objeto. O orçamento de passos vale para cada montagem: a conta que não acaba para nele, e só a peça dela fica sem valor.

import { CAMPOS_LIDOS, CONTRATOS, mesmoPapel } from './contrato'
import { normalizar, pecaDaSobra } from './normalizar'
import { filhosDe, FUNCOES_DE_CONTA, GLOBAIS, type Compilada, type NoDaFonte, type NoJs, type ValorDaProp } from './compilador'

/** A peça montada: o que `h(…)` e `md(…)` devolvem. `i`: o elemento, na ordem em que abre no texto (só os que não vêm de uma lista). */
export type Peca = { t: string | null; p: Record<string, unknown>; f: Peca[]; i?: number; vem?: true } | { m: string }
type Escopo = Map<string, unknown>
class NaoSei extends Error {}
/** O que não deu para calcular. No servidor vai para as palavras; na tela, a peça mostra um traço. */
export const SEM_CONTA = '(calculado na tela)'
const MAX_DE_PASSOS = 60_000
const MAX_DA_LISTA = 500
const MAX_DO_RESULTADO = 2_000
const MAX_DO_TEXTO = 4_000

/** As propriedades que a pessoa lê. */
const LIDAS: ReadonlySet<string> = new Set([...CAMPOS_LIDOS, 'alt', 'texto'])
const FUNCOES_DE_MATH: ReadonlySet<string> = new Set(['abs', 'ceil', 'floor', 'max', 'min', 'pow', 'round', 'sign', 'sqrt', 'trunc', 'sin', 'cos', 'tan', 'atan2', 'hypot'])
const DE_LISTA: ReadonlySet<string> = new Set(['map', 'filter', 'reduce', 'slice', 'join', 'includes', 'indexOf', 'find', 'findIndex', 'some', 'every', 'concat', 'flat', 'flatMap', 'at', 'lastIndexOf'])
const DE_TEXTO: ReadonlySet<string> = new Set(['toUpperCase', 'toLowerCase', 'slice', 'includes', 'trim', 'startsWith', 'endsWith', 'split', 'replace', 'padStart'])

const F = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const F1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
/** O tempo como a pessoa fala: 1014 segundos são "16 min 54 s". */
export function tempoEscrito(segundos: number): string {
  const s = Math.round(Math.abs(segundos))
  const partes = s < 60 ? [[s, 's']] : s < 3600 ? [[Math.floor(s / 60), 'min'], [s % 60, 's']] : [[Math.floor(s / 3600), 'h'], [Math.round((s % 3600) / 60), 'min']]
  return `${segundos < 0 ? '−' : ''}${partes.filter(([n], i) => i === 0 || n).map(([n, u]) => `${n} ${u}`).join(' ')}`
}
export function numeroEscrito(v: number, formato?: unknown): string {
  if (formato === 'segundos') return tempoEscrito(v)
  if (formato === 'porcento') return `${F1.format(v)}%`
  if (formato === 'reais') return `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: v % 1 ? 2 : 0 })}`
  return formato === 'minutos' ? `${F1.format(v)} min` : F.format(v)
}

/** O estado da resposta, na ordem dos `useState`, e quem avisa que ele mudou. */
export interface EstadoDaInterface { valores: unknown[]; aoMudar?: (valores: unknown[]) => void }

/** Uma avaliação: os nomes declarados e o orçamento de passos. */
class Avaliador {
  private passos = 0
  private ordem = 0
  readonly raiz: Escopo = new Map()
  private readonly estado: EstadoDaInterface
  constructor(estado: EstadoDaInterface) { this.estado = estado }

  /** O clique e o controle: um orçamento novo, e o que falhar não derruba a tela. */
  private acao(f: (...a: unknown[]) => unknown): (...a: unknown[]) => unknown {
    return (...a) => { this.passos = 0; try { return f(...a) } catch { return undefined } }
  }
  private useState(inicio: unknown): unknown[] {
    const i = this.ordem++
    const { valores } = this.estado
    if (!(i in valores)) valores[i] = typeof inicio === 'function' ? (inicio as () => unknown)() : inicio
    return [valores[i], (v: unknown) => {
      const novo = typeof v === 'function' ? (v as (x: unknown) => unknown)(valores[i]) : v
      if (typeof novo === 'function') return
      valores[i] = novo
      this.estado.aoMudar?.(valores)
    }]
  }
  /** As funções que saem para a tela (`aoMudar`, `aoClicar`), cada uma protegida. */
  paraATela(v: unknown, nome = ''): unknown { return typeof v !== 'function' ? v : nome === 'conta' ? this.soConta(v as () => unknown) : this.acao(v as () => unknown) }
  /** A função que só calcula (a `conta` do simulador): devolve o número, e o que não der certo é nulo. */
  private soConta(f: (...a: unknown[]) => unknown): (...a: unknown[]) => number | null {
    return (...a) => { this.passos = 0; try { const v = f(...a); return typeof v === 'number' && Number.isFinite(v) ? v : null } catch { return null } }
  }

  declarar(programa: NoJs): void {
    for (const n of programa.body as NoJs[]) this.instrucao(n, this.raiz)
  }

  avaliar(n: NoJs, e: Escopo = this.raiz): unknown {
    this.passos += 1
    if (this.passos > MAX_DE_PASSOS) throw new NaoSei('passos')
    switch (n.type) {
      case 'Literal': return n.value
      case 'ParenthesizedExpression': case 'ChainExpression': return this.avaliar(n.expression, e)
      case 'Identifier': return this.nome(n.name, e)
      case 'TemplateLiteral': return n.quasis.map((q: NoJs, i: number) => `${q.value.cooked ?? ''}${i < n.expressions.length ? this.noTexto(this.avaliar(n.expressions[i], e)) : ''}`).join('').slice(0, MAX_DO_TEXTO)
      case 'ArrayExpression': return n.elements.flatMap((x: NoJs | null) => {
        if (!x) return [undefined]
        if (x.type !== 'SpreadElement') return [this.avaliar(x, e)]
        const v = this.avaliar(x.argument, e)
        if (!Array.isArray(v)) throw new NaoSei('spread')
        return v
      }).slice(0, MAX_DA_LISTA)
      case 'ObjectExpression': return this.objeto(n, e)
      case 'UnaryExpression': {
        const v = this.avaliar(n.argument, e)
        if (n.operator === '-') return -this.numero(v)
        if (n.operator === '+') return Number(v)
        if (n.operator === '!') return !v
        throw new NaoSei(n.operator)
      }
      case 'BinaryExpression': return this.conta(n.operator, this.avaliar(n.left, e), this.avaliar(n.right, e))
      case 'LogicalExpression': {
        const a = this.avaliar(n.left, e)
        if (n.operator === '&&') return a ? this.avaliar(n.right, e) : a
        if (n.operator === '||') return a || this.avaliar(n.right, e)
        return a ?? this.avaliar(n.right, e)
      }
      case 'ConditionalExpression': return this.avaliar(n.test, e) ? this.avaliar(n.consequent, e) : this.avaliar(n.alternate, e)
      case 'ArrowFunctionExpression': case 'FunctionExpression': return this.funcao(n, e)
      case 'MemberExpression':
        if (n.object.type === 'Identifier' && n.object.name === 'Math' && !n.computed && n.property.name === 'PI' && !e.has('Math')) return Math.PI
        return this.membro(this.avaliar(n.object, e), n.computed ? this.avaliar(n.property, e) : n.property.name, Boolean(n.optional))
      case 'CallExpression': return this.chamada(n, e)
      default: throw new NaoSei(n.type)
    }
  }

  private nome(nome: string, e: Escopo): unknown {
    if (e.has(nome)) return e.get(nome)
    if (this.raiz.has(nome)) return this.raiz.get(nome)
    if (nome === 'undefined') return undefined
    if (nome === 'NaN') return NaN
    if (nome === 'Infinity') return Infinity
    throw new NaoSei(nome)
  }
  private numero(v: unknown): number {
    if (typeof v !== 'number') throw new NaoSei('número')
    return v
  }
  private texto(v: unknown): string {
    if (v === null || v === undefined || typeof v === 'boolean') return ''
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
    if (typeof v === 'string') return v
    throw new NaoSei('texto')
  }
  /**
   * A fração dentro de um modelo de texto. No que a pessoa lê, sai em português ("12,5"); no resto pode ser medida ou caminho de
   * desenho (`${x}%`, `M ${x} ${y}`), que só valem com ponto. O inteiro fica como está: pode ser um ano.
   */
  private noTexto(v: unknown): string {
    if (typeof v !== 'number' || !Number.isFinite(v) || Number.isInteger(v)) return this.texto(v)
    return this.lendo ? numeroEscrito(v) : String(Math.round(v * 100) / 100)
  }
  private lendo = false
  /** Avalia o valor de uma propriedade, sabendo se é texto para a pessoa ler. */
  daProp(nome: string, n: NoJs, e: Escopo = this.raiz): unknown {
    const antes = this.lendo
    this.lendo = LIDAS.has(nome)
    try { return this.avaliar(n, e) } finally { this.lendo = antes }
  }
  private objeto(n: NoJs, e: Escopo): Record<string, unknown> {
    const o: Record<string, unknown> = {}
    for (const p of (n.properties as NoJs[]).slice(0, 60)) {
      if (p.type === 'SpreadElement') {
        const v = this.avaliar(p.argument, e)
        if (v && typeof v === 'object') Object.assign(o, v)
        continue
      }
      const k = String(p.computed ? this.texto(this.avaliar(p.key, e)) : p.key.name ?? p.key.value)
      o[k] = this.daProp(k, p.value, e)
    }
    return o
  }
  private conta(op: string, a: unknown, b: unknown): unknown {
    switch (op) {
      case '===': case '==': return a === b
      case '!==': case '!=': return a !== b
      case '+': return typeof a === 'string' || typeof b === 'string' ? `${this.texto(a)}${this.texto(b)}`.slice(0, MAX_DO_TEXTO) : this.numero(a) + this.numero(b)
      case '-': return this.numero(a) - this.numero(b)
      case '*': return this.numero(a) * this.numero(b)
      case '/': return this.numero(a) / this.numero(b)
      case '%': return this.numero(a) % this.numero(b)
      case '**': return this.numero(a) ** this.numero(b)
      case '<': return this.numero(a) < this.numero(b)
      case '>': return this.numero(a) > this.numero(b)
      case '<=': return this.numero(a) <= this.numero(b)
      case '>=': return this.numero(a) >= this.numero(b)
      default: throw new NaoSei(op)
    }
  }
  private membro(o: unknown, k: unknown, opcional = false): unknown {
    if (o === null || o === undefined) { if (opcional) return undefined; throw new NaoSei('nulo') }
    if (Array.isArray(o)) return k === 'length' ? o.length : typeof k === 'number' ? o[k] : this.desisto(k)
    if (typeof o === 'string') return k === 'length' ? o.length : typeof k === 'number' ? o[k] : this.desisto(k)
    // Só o que o próprio objeto tem: nada do protótipo.
    if (typeof o === 'object' && (typeof k === 'string' || typeof k === 'number')) {
      if (Object.hasOwn(o, k)) return (o as Record<string, unknown>)[k]
      // O dado escreveu `label`, e a conta pede `rotulo`: é o mesmo papel.
      const outro = typeof k === 'string' ? mesmoPapel(k, (c) => Object.hasOwn(o, c)) : null
      return outro === null ? undefined : (o as Record<string, unknown>)[outro]
    }
    return this.desisto(k)
  }
  /** Uma lista que dobra a cada conta, ou um texto sem fim, para aqui. */
  private cabe(v: unknown): unknown {
    if ((Array.isArray(v) && v.length > MAX_DO_RESULTADO) || (typeof v === 'string' && v.length > MAX_DO_TEXTO)) throw new NaoSei('tamanho')
    return v
  }
  private desisto(k: unknown): never { throw new NaoSei(String(k).slice(0, 30)) }

  private ligar(p: NoJs, v: unknown, e: Escopo): void {
    if (p.type === 'Identifier') { e.set(p.name, v); return }
    if (p.type === 'AssignmentPattern') { this.ligar(p.left, v === undefined ? this.avaliar(p.right, e) : v, e); return }
    if (p.type === 'ArrayPattern') {
      if (!Array.isArray(v)) throw new NaoSei('lista')
      p.elements.forEach((x: NoJs | null, i: number) => { if (x) this.ligar(x.type === 'RestElement' ? x.argument : x, x.type === 'RestElement' ? v.slice(i) : v[i], e) })
      return
    }
    if (p.type === 'ObjectPattern') {
      for (const x of p.properties as NoJs[]) {
        if (x.type === 'RestElement' || x.computed) throw new NaoSei('resto')
        this.ligar(x.value, this.membro(v, x.key.name ?? x.key.value), e)
      }
      return
    }
    throw new NaoSei(p.type)
  }
  private funcao(n: NoJs, fora: Escopo): (...a: unknown[]) => unknown {
    return (...args) => {
      const e: Escopo = new Map(fora)
      n.params.forEach((p: NoJs, i: number) => this.ligar(p.type === 'RestElement' ? p.argument : p, p.type === 'RestElement' ? args.slice(i) : args[i], e))
      if (n.body.type !== 'BlockStatement') return this.avaliar(n.body, e)
      const r = this.bloco(n.body.body, e)
      return r ? r.v : undefined
    }
  }
  private bloco(corpo: NoJs[], e: Escopo): { v: unknown } | null {
    for (const x of corpo) {
      const r = this.instrucao(x, e)
      if (r) return r
    }
    return null
  }
  /** Devolve o `return`, se houve. Atribuição (`x = 1`) não existe aqui: o que muda é o estado. */
  private instrucao(n: NoJs, e: Escopo): { v: unknown } | null {
    if (n.type === 'ReturnStatement') return { v: n.argument ? this.avaliar(n.argument, e) : undefined }
    if (n.type === 'IfStatement') {
      const ramo = this.avaliar(n.test, e) ? n.consequent : n.alternate
      return ramo ? this.bloco(ramo.type === 'BlockStatement' ? ramo.body : [ramo], ramo.type === 'BlockStatement' ? new Map(e) : e) : null
    }
    if (n.type === 'FunctionDeclaration') { e.set(n.id.name, this.funcao(n, e)); return null }
    if (n.type === 'EmptyStatement') return null
    if (n.type === 'ExpressionStatement') { this.avaliar(n.expression, e); return null }
    if (n.type !== 'VariableDeclaration') throw new NaoSei(n.type)
    for (const d of n.declarations as NoJs[]) {
      // Um nome que não deu para calcular não derruba os outros: só quem o usa fica sem valor.
      try { this.ligar(d.id, d.init ? this.avaliar(d.init, e) : undefined, e) } catch (x) { if (!(x instanceof NaoSei)) throw x }
    }
    return null
  }
  /** As funções da calculadora, com o mesmo sentido de `calcular`: porcentagem e "vezes" com uma casa. */
  private contaDaCalculadora(nome: string, a: unknown[]): number {
    const lista = (): number[] => (a.length === 1 && Array.isArray(a[0]) ? a[0] : a).map((x) => this.numero(x))
    const dividir = (x: number, y: number): number => { if (!y) throw new NaoSei('divisão por zero'); return x / y }
    const umaCasa = (x: number): number => Math.round(x * 10) / 10
    const xs = nome === 'arred' || nome === 'variacao' || nome === 'parte' || nome === 'vezes' ? [] : lista()
    if (nome !== 'arred' && nome !== 'variacao' && nome !== 'parte' && nome !== 'vezes' && !xs.length) throw new NaoSei(nome)
    switch (nome) {
      case 'soma': return xs.reduce((s, x) => s + x, 0)
      case 'media': return xs.reduce((s, x) => s + x, 0) / xs.length
      case 'mediana': { const o = [...xs].sort((x, y) => x - y); const m = Math.floor(o.length / 2); return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2 }
      case 'min': return Math.min(...xs)
      case 'max': return Math.max(...xs)
      case 'arred': { const casas = a.length > 1 ? this.numero(a[1]) : 0; if (!Number.isInteger(casas) || casas < 0 || casas > 6) throw new NaoSei('arred'); return Math.round(this.numero(a[0]) * 10 ** casas) / 10 ** casas }
      case 'variacao': return umaCasa(dividir(this.numero(a[1]) - this.numero(a[0]), Math.abs(this.numero(a[0]))) * 100)
      case 'parte': return umaCasa(dividir(this.numero(a[0]), this.numero(a[1])) * 100)
      case 'vezes': return umaCasa(dividir(this.numero(a[0]), this.numero(a[1])))
      default: throw new NaoSei(nome)
    }
  }
  private chamada(n: NoJs, e: Escopo): unknown {
    const args = (): unknown[] => (n.arguments as NoJs[]).flatMap((a) => {
      if (a.type !== 'SpreadElement') return [this.avaliar(a, e)]
      const v = this.avaliar(a.argument, e)
      if (!Array.isArray(v)) throw new NaoSei('spread')
      return v
    })
    const c = n.callee as NoJs
    if (c.type === 'Identifier' && FUNCOES_DE_CONTA.has(c.name) && !e.has(c.name) && !this.raiz.has(c.name)) return this.contaDaCalculadora(c.name, args())
    if (c.type === 'Identifier' && GLOBAIS.has(c.name) && !e.has(c.name)) {
      const antes = this.lendo
      if (c.name === 'md') this.lendo = true
      let a: unknown[]
      try { a = args() } finally { this.lendo = antes }
      if (c.name === 'useState') return this.useState(a[0])
      if (c.name === 'h') return { t: a[0] ?? null, p: Object.fromEntries(Object.entries((a[1] ?? {}) as object).map(([k, v]) => [k, this.paraATela(v, k)])), f: pecasDe(a[2]) }
      if (c.name === 'md') return { m: (Array.isArray(a[0]) ? a[0] : []).map((x) => (typeof x === 'number' ? numeroEscrito(x) : this.texto(x))).join('') }
      if (c.name === 'Number' || c.name === 'parseFloat') return Number(a[0])
      if (c.name === 'parseInt') return Math.trunc(Number(a[0]))
      if (c.name === 'String') return this.texto(a[0])
      if (c.name === 'Boolean') return Boolean(a[0])
      throw new NaoSei(c.name)
    }
    if (c.type === 'MemberExpression' && !c.computed) {
      const m = c.property.name as string
      if (c.object.type === 'Identifier' && !e.has(c.object.name)) {
        if (c.object.name === 'Math' && FUNCOES_DE_MATH.has(m)) return (Math[m as 'max'] as (...x: number[]) => number)(...args().map((x) => this.numero(x)))
        if (c.object.name === 'Math' && m in Math) throw new NaoSei(m)
        if (c.object.name === 'Array' && m === 'from') {
          const [de, f] = args()
          const n = Array.isArray(de) ? de : Array.from({ length: Math.min(MAX_DA_LISTA, Math.max(0, Number((de as { length?: number })?.length ?? 0) || 0)) })
          return typeof f === 'function' ? n.map((x, i) => (f as (x: unknown, i: number) => unknown)(x, i)) : n
        }
        if (c.object.name === 'Object' && (m === 'keys' || m === 'values' || m === 'entries')) {
          const o = args()[0]
          if (!o || typeof o !== 'object') throw new NaoSei(m)
          return Object[m](o as object)
        }
      }
      const o = this.avaliar(c.object, e)
      // Ordenar e inverter valem sobre uma cópia: a lista declarada não muda.
      if (Array.isArray(o) && (m === 'sort' || m === 'toSorted')) { const f = args()[0] as ((a: unknown, b: unknown) => number) | undefined; return [...o].sort(f) }
      if (Array.isArray(o) && (m === 'reverse' || m === 'toReversed')) return [...o].reverse()
      if ((Array.isArray(o) && DE_LISTA.has(m)) || (typeof o === 'string' && DE_TEXTO.has(m))) {
        const a = args()
        if (m === 'padStart') a[0] = Math.min(40, Number(a[0]) || 0)
        return this.cabe((o as unknown as Record<string, (...x: unknown[]) => unknown>)[m](...a))
      }
      if (typeof o === 'number' && m === 'toFixed') return o.toFixed(Math.min(4, Math.max(0, Number(args()[0] ?? 0))))
      if (typeof o === 'number' && m === 'toLocaleString') return F.format(o)
      const f = this.membro(o, m, Boolean(c.optional))
      if (typeof f === 'function') return (f as (...x: unknown[]) => unknown)(...args())
      throw new NaoSei(m)
    }
    const f = this.avaliar(c, e)
    if (typeof f !== 'function') throw new NaoSei('função')
    return (f as (...x: unknown[]) => unknown)(...args())
  }
}

const pecasDe = (v: unknown): Peca[] => (Array.isArray(v) ? (v as unknown[]).flat(4) : [v]).flatMap((x): Peca[] => {
  if (x === null || x === undefined || typeof x === 'boolean' || typeof x === 'function') return []
  if (typeof x === 'object') return 't' in x || 'm' in x ? [x as Peca] : []
  return [{ m: typeof x === 'number' ? numeroEscrito(x) : String(x) }]
})

const identificadores = (n: NoJs): string[] => (n.type === 'Identifier' ? [n.name as string] : filhosDe(n).flatMap(identificadores))

/** A resposta montada, com as contas feitas no estado de agora. */
export interface Montada { pecas: Peca[]; valorDe: (v: ValorDaProp | undefined, nome?: string) => unknown }
export function montar(c: Pick<Compilada, 'arvore'>, estado: EstadoDaInterface = { valores: [] }): Montada {
  const a = new Avaliador(estado)
  const tentar = <T>(f: () => T, senao: T): T => { try { return f() } catch { return senao } }
  const valorDe = (v: ValorDaProp | undefined, nome = ''): unknown => (v === undefined || v === true || typeof v === 'string' ? v : tentar(() => a.paraATela(a.daProp(nome, v), nome), undefined))
  /** A conta no texto logo depois de "R$" é dinheiro: "R$ {290 * 0.15 * 11}" sai "R$ 478,50", e não "R$ 478,5". */
  const daParte = (x: string | NoJs, antes?: string | NoJs): string => {
    if (typeof x === 'string') return x
    return tentar(() => {
      const v = a.daProp('texto', x)
      if (typeof v === 'number' && typeof antes === 'string' && /R\$\s?$/.test(antes)) return numeroEscrito(v, 'reais').replace(/^R\$\s/, '')
      return typeof v === 'number' ? numeroEscrito(v) : v === null || v === undefined || typeof v === 'boolean' ? '' : typeof v === 'string' ? v : SEM_CONTA
    }, SEM_CONTA)
  }
  const peca = (n: NoDaFonte): Peca[] => {
    if ('js' in n) { tentar(() => a.declarar(n.js), undefined); return [] }
    if ('texto' in n) return [{ m: n.texto.map((x, i) => daParte(x, n.texto[i - 1])).join('') }]
    if ('lista' in n) return tentar(() => pecasDe(a.avaliar(n.lista)), [])
    if ('sobra' in n) { const x = pecaDaSobra(tentar(() => a.avaliar(n.sobra), null)); return x ? [{ ...x, f: [] }] : [] }
    const p = Object.fromEntries(Object.entries(n.props).map(([k, v]) => [k, valorDe(v, k)]))
    // A conta sobre os dados não fechou (`dados={itens.map(…)}` com um campo torto): valem os dados como foram declarados.
    const l = n.nome ? CONTRATOS[n.nome]?.lista : undefined
    if (l && n.props[l] !== undefined && typeof n.props[l] === 'object' && (p[l] === undefined || (Array.isArray(p[l]) && !p[l].length))) {
      const cru = identificadores(n.props[l] as NoJs).map((x) => a.raiz.get(x)).find((x) => Array.isArray(x) && x.length > 0)
      if (cru) p[l] = cru
    }
    return [{ t: n.nome, p, f: n.filhos.flatMap(peca), i: n.i, ...(n.vem ? { vem: true as const } : {}) }]
  }
  return { pecas: normalizar(c.arvore.flatMap(peca)), valorDe }
}
