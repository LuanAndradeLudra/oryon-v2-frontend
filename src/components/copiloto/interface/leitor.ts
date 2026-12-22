// O leitor por item. Uma lista de dados escrita pelo modelo é lida um item por vez, e o item, um campo por vez. Dois motivos,
// o mesmo mecanismo:
//  - o erro de um campo fica nele: antes, um `[F1]` fora das aspas descartava a lista inteira, e a peça sumia da resposta;
//  - o que já fechou pode ser desenhado enquanto o resto chega.
//
// O resultado são os mesmos nós que o acorn daria, e passa pela mesma lista de construções permitidas. O que não é código vira
// texto: aqui nada é descartado. O mesmo arquivo vive no agent-server e no app (ver `compilador.ts`).

import type { NoJs } from './compilador'
import { numeroDoTexto } from './normalizar'

/** Uma expressão curta em nó, ou nulo se não valer (não se lê, ou usa o que não pode). */
export type LerExpressao = (fonte: string) => NoJs | null
export interface Lido { no: NoJs; /** Itens da lista; ao vivo, o último pode estar pela metade, com os campos que já fecharam. */ itens: number; /** Falso: a fonte acabou antes. */ inteiro: boolean; reparos: number; /** Onde a leitura parou, em `fonte`. */ fim: number }

const no = (type: string, campos: Record<string, unknown>): NoJs => ({ type, start: 0, end: 0, ...campos }) as NoJs
const literal = (value: string | number | boolean | null): NoJs => no('Literal', { value, raw: JSON.stringify(value) })
const NOME = /^[\p{L}_$][\p{L}\p{N}_$-]*/u
const CITACAO = /\[\s*(F\d{1,3})\s*\]/g
/** O começo de outro campo ou de outro item: onde a aspa que não fechou tem de parar. */
const PROXIMO = /["'“”]?\s*,?\s*(?:\r?\n|$)|["'”]\s*[,}\]]/

/** Quantas listas e objetos um dentro do outro. Uma peça usa três; o que passa disso é texto torto. */
const MAX_DE_NIVEIS = 24
/** Quanto do que já foi lido se olha para trás, para achar a vírgula que faltou. */
const ATRAS = 80

class Leitor {
  private nivel = 0
  i = 0
  reparos = 0
  aberto = false
  private readonly s: string
  private readonly ler: LerExpressao
  /** O texto acabou: o que ficou aberto fecha onde está, em vez de esperar. */
  private readonly acabou: boolean
  constructor(s: string, ler: LerExpressao, acabou: boolean) { this.s = s; this.ler = ler; this.acabou = acabou }
  /** A fonte terminou no meio: espera o resto, ou fecha aqui. */
  private parar(): void { if (!this.acabou) this.aberto = true }

  private pular(): void {
    for (;;) {
      while (/\s/.test(this.s[this.i] ?? '')) this.i += 1
      if (this.s.startsWith('//', this.i)) { const f = this.s.indexOf('\n', this.i); this.i = f < 0 ? this.s.length : f } else if (this.s.startsWith('/*', this.i)) { const f = this.s.indexOf('*/', this.i); this.i = f < 0 ? this.s.length : f + 2 } else return
    }
  }
  private get fim(): boolean { return this.i >= this.s.length }
  /** O campo que o objeto abre aqui (`{ nome:`): diferencia o objeto da conta entre chaves (`{60 - 28}`). */
  private abreObjeto(k = this.i): boolean { return /^\{\s*(?:\}|\.\.\.|["'][^"'\n]{1,60}["']\s*:|[\p{L}_$][\p{L}\p{N}_$-]*\s*[:,}])/u.test(this.s.slice(k, k + 90)) }

  valor(): NoJs | null {
    this.pular()
    if (this.fim) { this.parar(); return null }
    const lista = this.s[this.i] === '['
    if (!lista && !(this.s[this.i] === '{' && this.abreObjeto())) return this.solto()
    if (this.nivel >= MAX_DE_NIVEIS) { this.i += 1; this.reparos += 1; return null }
    this.nivel += 1
    const v = lista ? this.lista() : this.objeto()
    this.nivel -= 1
    return v
  }

  lista(): NoJs {
    const elements: NoJs[] = []
    this.i += 1
    for (;;) {
      this.pular()
      if (this.fim) { this.parar(); break }
      const c = this.s[this.i]
      if (c === ']') { this.i += 1; break }
      if (c === ',') { this.i += 1; continue }
      // Um fecho de objeto a mais: segue a lista.
      if (c === '}') { this.i += 1; this.reparos += 1; continue }
      if (this.s.startsWith('...', this.i)) {
        this.i += 3
        const v = this.solto()
        if (v) elements.push(no('SpreadElement', { argument: v }))
        continue
      }
      const antes = this.i
      const v = this.valor()
      // O item que ainda chega já vale pelo que fechou (o nome antes do número), mas só na lista de fora: dentro dele, um
      // turno pela metade diria "sem turno".
      if (this.aberto) { if (this.nivel === 1 && v?.type === 'ObjectExpression' && v.properties.length) elements.push(v); break }
      if (v) elements.push(v)
      // Sempre anda: o caractere que ninguém quis não prende o laço.
      if (this.i === antes) this.i += 1
      this.citacaoSolta(v)
    }
    return no('ArrayExpression', { elements })
  }

  /** `{…} [F1]`: a citação depois do item é do item. */
  private citacaoSolta(v: NoJs | null): void {
    const m = /^\s*((?:\[\s*F\d{1,3}\s*\]\s*)+)/.exec(this.s.slice(this.i, this.i + 40))
    if (!m) return
    this.i += m[0].length
    this.reparos += 1
    const f = /F\d{1,3}/.exec(m[1])
    if (f && v?.type === 'ObjectExpression') this.comFonte(v, f[0])
  }
  private comFonte(v: NoJs, f: string): void {
    if (!v.properties.some((p: NoJs) => p.key?.name === 'fonte')) v.properties.push(this.campo('fonte', literal(f)))
  }
  private campo(nome: string, value: NoJs): NoJs { return no('Property', { key: no('Identifier', { name: nome }), value, kind: 'init', computed: false, method: false, shorthand: false }) }

  objeto(): NoJs {
    const properties: NoJs[] = []
    const out = no('ObjectExpression', { properties })
    this.i += 1
    for (;;) {
      this.pular()
      if (this.fim) { this.parar(); break }
      const c = this.s[this.i]
      if (c === '}') { this.i += 1; break }
      if (c === ',') { this.i += 1; continue }
      // O item seguinte começou, ou a lista acabou, sem a chave de fecho.
      if (c === ']' || (c === '{' && this.abreObjeto())) { this.reparos += 1; break }
      if (this.s.startsWith('...', this.i)) {
        this.i += 3
        const v = this.solto()
        if (v) properties.push(no('SpreadElement', { argument: v }))
        continue
      }
      const m = /^(["'])([^"'\n]{1,60})\1\s*:/.exec(this.s.slice(this.i, this.i + 70)) ?? /^()([\p{L}_$][\p{L}\p{N}_$-]*)\s*:/u.exec(this.s.slice(this.i, this.i + 70))
      if (m) {
        this.i += m[0].length
        const v = this.valor()
        // A lista dentro do item ainda chega: valem os itens dela que já fecharam.
        if (this.aberto) { if (v && (v.type !== 'ArrayExpression' || v.elements.length)) properties.push(this.campo(m[2], v)); break }
        if (v) properties.push(this.campo(m[2], v))
        const f = /^\s*\[\s*(F\d{1,3})\s*\]/.exec(this.s.slice(this.i, this.i + 20))
        if (f) { this.i += f[0].length; this.reparos += 1; this.comFonte(out, f[1]) }
        if (this.fonteDoValor) { this.comFonte(out, this.fonteDoValor); this.fonteDoValor = null }
        if (this.formatoDoValor && m[2] === 'valor' && !/\bformato\s*:/.test(this.s.slice(this.i, this.i + 40)) && !properties.some((p) => p.key?.name === 'formato')) properties.push(this.campo('formato', literal(this.formatoDoValor)))
        this.formatoDoValor = null
        continue
      }
      // `{ rotulo, valor }`: o nome é o valor. O que não é nome nem campo é um pedaço solto.
      const nome = NOME.exec(this.s.slice(this.i, this.i + 60))?.[0]
      const v = this.solto()
      if (this.aberto) break
      if (nome && v?.type === 'Identifier') properties.push(this.campo(nome, v))
      else if (v) { this.reparos += 1; if (v.type === 'Literal' && typeof v.value === 'string') properties.push(this.campo('detalhe', v)) }
      if (this.fonteDoValor) { this.comFonte(out, this.fonteDoValor); this.fonteDoValor = null }
    }
    return out
  }
  private fonteDoValor: string | null = null
  private formatoDoValor: string | null = null

  /** Um valor que não é lista nem objeto: até a vírgula ou o fecho de fora, respeitando textos e parênteses. */
  private solto(): NoJs | null {
    const { s } = this
    const inicio = this.i
    let n = 0
    let k = inicio
    let ternario = false
    for (; k < s.length; k += 1) {
      const c = s[k]
      if (c === '?') ternario = true
      // `rotulo: "Pix" valor: 30`: faltou a vírgula, e o próximo campo já começou.
      if (n === 0 && !ternario && k > inicio && /\s/.test(s[k - 1]) && /[\p{L}_$]/u.test(c) && /["'`\d\])}]\s*$/.test(s.slice(Math.max(inicio, k - ATRAS), k)) && /^[\p{L}_$][\p{L}\p{N}_$]*\s*:/u.test(s.slice(k, k + 60))) break
      if (c === '"' || c === "'" || c === '`') {
        // Um apóstrofo no meio de uma palavra solta não abre texto.
        if (c === "'" && /\p{L}/u.test(s[k - 1] ?? '') && /\p{L}/u.test(s[k + 1] ?? '')) continue
        const f = this.fechaTexto(k)
        if (f.fim < 0) { this.i = s.length; if (!this.acabou) { this.aberto = true; return null } return literal(s.slice(k + 1).replace(/\\(["'])/g, '$1').trim()) }
        if (f.torto) {
          // A aspa não fechou: o texto vai até onde o próximo campo começa.
          this.i = f.fim
          this.reparos += 1
          return literal(s.slice(k + 1, f.ate).replace(/\\(["'])/g, '$1').trim())
        }
        k = f.fim
        continue
      }
      if (c === '(' || c === '[' || c === '{') {
        // `"texto" {nome:`: faltou a vírgula e o fecho. A conta que começa com chave (`{60 - 28}`) segue.
        if (c === '{' && n === 0 && k > inicio && this.abreObjeto(k) && /["'\d\]\p{L}]\s*$/u.test(s.slice(Math.max(inicio, k - ATRAS), k)) && !/(?:=>|return)\s*$/.test(s.slice(Math.max(inicio, k - ATRAS), k))) break
        n += 1
      } else if (c === ')' || c === ']' || c === '}') { if (n === 0) break; n -= 1 } else if (c === ',' && n === 0) {
        // `valor: 1.234,50`: a vírgula é do número em português.
        const depois = /^,\d{1,2}(?=\s*[,}\]%\n])/.exec(s.slice(k, k + 6))
        if (depois && /(?:^|[^\d.])\d{1,3}(?:\.\d{3})*$/.test(s.slice(inicio, k)) && !/["'`]/.test(s.slice(inicio, k))) { k += depois[0].length - 1; continue }
        break
      }
    }
    if (k >= s.length && !this.acabou) {
      this.aberto = true
      this.i = k
      // O texto entre aspas que já fechou está inteiro; o número, não ("12" ainda pode virar "120").
      const t = s.slice(inicio, k).trim()
      return /^(["'])(?:(?!\1)[^\\]|\\.)*\1$/s.test(t) ? literal(t.slice(1, -1).replace(/\\(["'])/g, '$1')) : null
    }
    this.i = k
    return this.entender(s.slice(inicio, k).trim())
  }

  /** Onde o texto aberto em `k` fecha. `torto`: não fechou na linha dele. -1: a fonte acabou antes. */
  private fechaTexto(k: number): { fim: number; ate: number; torto: boolean } {
    const { s } = this
    const c = s[k]
    for (let j = k + 1; j < s.length; j += 1) {
      if (s[j] === '\\') { j += 1; continue }
      if (s[j] === c) {
        // Aspa no meio do texto (`"o "melhor" dia"`): fecha só onde o valor pode acabar.
        if (c !== '`' && !/^\s*(?:[,}\]):;+*/%<>=!?&|.-]|\[\s*F\d|$|\r?\n|[\p{L}_$][\p{L}\p{N}_$]*\s*:\s*["'\d[{tfn-])/u.test(s.slice(j + 1, j + 60)) && /["'][^"'\n]*["']\s*[,}\]]/.test(s.slice(j + 1, j + 160))) continue
        return { fim: j, ate: j, torto: false }
      }
      if (c !== '`' && s[j] === '\n') {
        const m = PROXIMO.exec(s.slice(k + 1, j + 1))
        const ate = m ? k + 1 + m.index : j
        return { fim: j, ate, torto: true }
      }
    }
    return { fim: -1, ate: -1, torto: false }
  }

  /** O pedaço de código em nó. Se não valer, tira o que sobra (citação, unidade) e tenta de novo; por último, é texto. */
  private entender(fonte: string): NoJs | null {
    if (!fonte) return null
    const direto = this.ler(fonte)
    if (direto) return direto
    this.reparos += 1
    let t = fonte
    const f = [...t.matchAll(CITACAO)].at(-1)
    if (f) {
      this.fonteDoValor = f[1]
      t = t.replace(CITACAO, '').trim()
      const semCita = t ? this.ler(t) : null
      if (semCita) return semCita
    }
    // `{60 - 28}` dentro de um dado: a chave do JSX no lugar do parêntese.
    const chave = /^\{([^{}]*)\}$/.exec(t)
    const conta = chave && this.ler(chave[1].trim())
    if (conta) return conta
    // "R$ 3.000", "73%" e "1.234,50" sem aspas: o número, com a unidade que ele dizia.
    const n = numeroDoTexto(t)
    if (n) { this.formatoDoValor = n.formato ?? null; return literal(n.valor) }
    // Um texto entre aspas com sobra ("a" b): fica o que está dentro e o que sobrou.
    return literal(t.replace(/^["'`]|["'`]$/g, '').replace(/\\(["'])/g, '$1').trim())
  }
}

/** Lê uma lista ou um objeto a partir do primeiro caractere. Nulo: não é nenhum dos dois. */
export function lerDados(fonte: string, ler: LerExpressao, acabou = true): Lido | null {
  const s = fonte.trimStart()
  if (s[0] !== '[' && s[0] !== '{') return null
  const l = new Leitor(s, ler, acabou)
  const v = l.valor()
  if (!v) return null
  return { no: v, itens: v.type === 'ArrayExpression' ? v.elements.length : 1, inteiro: !l.aberto, reparos: l.reparos, fim: fonte.length - s.length + l.i }
}

/** Todo texto escrito num pedaço de código que não deu para ler, para ele não sumir. */
export function textosSoltos(fonte: string): string[] {
  return [...fonte.matchAll(/"((?:[^"\\\n]|\\.){2,400})"|'((?:[^'\\\n]|\\.){2,400})'/g)].map((m) => (m[1] ?? m[2]).replace(/\\(["'])/g, '$1').trim()).filter((t) => /\p{L}{2}/u.test(t))
}
