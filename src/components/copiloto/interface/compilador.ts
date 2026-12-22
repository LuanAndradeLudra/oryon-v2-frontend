// A resposta em interface (docs/ui-generativa/ARQUITETURA-OPENAI.md): Markdown + componentes em JSX + blocos `---js … ---`
// viram uma árvore, que o motor monta (`motor.ts`). O mesmo arquivo vive no agent-server (`src/copiloto/gateway/interface/`) e no app
// (`src/components/copiloto/interface/`): mudou num, muda no outro. O servidor confere os números; a tela desenha.
//
// Tolerante: vale para o texto cortado em qualquer ponto. A tag aberta é fechada, e o que está pela metade espera. O que não
// passa na validação sai, com um aviso, e o resto da resposta fica.

import { parse, type Node } from 'acorn'
import { CONTRATOS, PROPS_DO_CONTRATO } from './contrato'
import { lerDados, textosSoltos } from './leitor'

// As peças pequenas: a caixa, o texto e o ícone com tamanho, cor e posição, e as formas do SVG. É o que deixa cada resposta ter
// um desenho próprio; os componentes de dado são atalhos.
const NO_ARRANJO = ['flex', 'width', 'span'] as const
const DA_CAIXA = ['gap', 'padding', 'background', 'color', 'radius', 'border', 'direction', 'align', 'justify', 'wrap', 'columns', 'height', 'minHeight', ...NO_ARRANJO] as const
const DO_TRACO = ['fill', 'stroke', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin', 'strokeDasharray', 'opacity', 'transform'] as const
const DO_TEXTO_SVG = ['x', 'y', 'dx', 'dy', 'textAnchor', 'dominantBaseline', 'fontSize', 'fontWeight'] as const
/** Medida e aparência: não são dado da conta, e ninguém as lê como número. */
export const GEOMETRIA: ReadonlySet<string> = new Set([
  ...DA_CAIXA, ...DO_TRACO, ...DO_TEXTO_SVG, 'size', 'weight', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'viewBox', 'arrow', 'name',
])

/** Os componentes e as propriedades que existem. Fora daqui, a tag some e os filhos ficam. */
export const CATALOGO: Readonly<Record<string, readonly string[]>> = {
  box: ['titulo', 'sub', 'fonte', 'aoClicar', ...DA_CAIXA], row: [...DA_CAIXA], col: [...DA_CAIXA], divider: [], more: ['titulo'],
  title: [], text: ['tom', 'size', 'weight', 'color', 'align', ...NO_ARRANJO, ...DO_TRACO, ...DO_TEXTO_SVG], badge: ['tom'],
  icon: ['name', 'size', 'color'],
  svg: ['viewBox', 'alt', 'width', 'height', 'fonte'], g: ['aoClicar', ...DO_TRACO],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'aoClicar', ...DO_TRACO], circle: ['cx', 'cy', 'r', 'aoClicar', ...DO_TRACO], ellipse: ['cx', 'cy', 'rx', 'ry', ...DO_TRACO],
  path: ['d', 'arrow', ...DO_TRACO], polyline: ['points', 'arrow', ...DO_TRACO], polygon: ['points', ...DO_TRACO],
  // As peças de dado: `contrato.ts`. A `line` sem `dados` é o traço dentro de um `<svg>`.
  ...PROPS_DO_CONTRATO,
  line: [...PROPS_DO_CONTRATO.line, 'x1', 'y1', 'x2', 'y2', 'arrow', ...DO_TRACO], message: [],
  slider: ['rotulo', 'valor', 'aoMudar', 'min', 'max', 'passo', 'sufixo'], choice: ['rotulo', 'valor', 'aoMudar', 'opcoes'],
  checkbox: ['rotulo', 'detalhe', 'valor', 'aoMudar'], button: ['aoClicar', 'pedido', 'abrir', 'fonte', 'acao'],
  // Só a tela escreve esta: o lugar de um bloco ou de um artefato no meio da resposta.
  cerca: ['n'],
  // O desenho livre (`desenhos/guia.ts` no agent-server): HTML, SVG e script escritos pelo modelo, que a tela roda numa caixa
  // isolada. O conteúdo é lido cru, até `</desenho>`: não é JSX, e nada dentro dele é componente.
  desenho: ['titulo', 'codigo'],
}
/** O desenho passa disto: o resto fica de fora, e o fecho, se veio, vale. */
export const MAX_DO_DESENHO = 30_000
const FECHO_DO_DESENHO = /<\/desenho\s*>/i
/** O lugar do que ainda está chegando, no fim do texto cortado. `de`: o componente, quando o nome dele já chegou. */
export const MONTANDO = 'montando'

/** O que existe para o código do modelo, além do que ele declara. */
export const GLOBAIS: ReadonlySet<string> = new Set([
  'Math', 'Number', 'String', 'Array', 'Boolean', 'Object', 'undefined', 'NaN', 'Infinity', 'isNaN', 'parseInt', 'parseFloat', 'useState', 'h', 'md',
])
/**
 * As funções da calculadora (`calcular`) que valem também numa conta do texto (`{parte(9, 26)}%`): o modelo usa os mesmos nomes
 * nos dois lugares (bancada de 22/12: a conta ficava crua na tela). Não são nomes reservados: a resposta pode declarar `media`.
 */
export const FUNCOES_DE_CONTA: ReadonlySet<string> = new Set(['soma', 'media', 'mediana', 'min', 'max', 'arred', 'variacao', 'parte', 'vezes'])
/** A conta escrita à brasileira (× ÷, 3.200 de milhar, 0,85 de decimal), sem texto entre aspas, vira conta de código. */
export function contaABrasileira(fonte: string): string | null {
  if (/["'`]/.test(fonte) || !/[×÷]|\d,\d|\d\.\d{3}(?!\d)/.test(fonte)) return null
  const t = fonte.replace(/×/g, '*').replace(/÷/g, '/').replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2')
  return t !== fonte ? t : null
}
const PROIBIDOS = /^(?:constructor|__proto__|prototype|__defineGetter__|__defineSetter__|__lookupGetter__|__lookupSetter__|caller|callee|arguments)$/
/** Só o que está aqui passa: construção nova da linguagem nasce proibida. */
const PERMITIDOS: ReadonlySet<string> = new Set([
  'Program', 'ExpressionStatement', 'VariableDeclaration', 'VariableDeclarator', 'FunctionDeclaration', 'BlockStatement', 'ReturnStatement', 'IfStatement', 'EmptyStatement',
  'Identifier', 'Literal', 'TemplateLiteral', 'TemplateElement', 'ArrayExpression', 'ObjectExpression', 'Property', 'SpreadElement', 'MemberExpression', 'ChainExpression',
  'CallExpression', 'ArrowFunctionExpression', 'FunctionExpression', 'UnaryExpression', 'BinaryExpression', 'LogicalExpression', 'ConditionalExpression', 'AssignmentExpression', 'UpdateExpression',
  'ArrayPattern', 'ObjectPattern', 'AssignmentPattern', 'RestElement', 'ParenthesizedExpression',
])

export const MAX_DO_TEXTO = 60_000
/** Uma expressão não passa disto: a chave que nunca fecha não faz a leitura andar o texto inteiro a cada vez. */
const MAX_DA_EXPRESSAO = 12_000
const MAX_DE_NIVEIS = 24

// Os nós do acorn, sem o tipo exato de cada um: a árvore é andada por nome de campo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type NoJs = Node & Record<string, any>

export type ValorDaProp = string | true | NoJs
/** `vem`: a peça de dado ainda chega; as propriedades são as que já fecharam, e a lista, os itens que já fecharam. */
export interface Elemento { i: number; nome: string | null; props: Record<string, ValorDaProp>; filhos: NoDaFonte[]; vem?: true }
/** A resposta como ela foi escrita, para a conferência e para as palavras. `lista`: `{itens.map(…)}`, já sem JSX. `sobra`: um dado declarado que nada usou. */
export type NoDaFonte = { texto: Array<string | NoJs> } | { lista: NoJs } | { js: NoJs } | { sobra: NoJs } | Elemento

export interface Compilada {
  avisos: string[]
  /** Falso: ainda há tag, chave ou bloco aberto. */
  completo: boolean
  arvore: NoDaFonte[]
  usados: string[]
}

export const filhosDe = (n: NoJs): NoJs[] => Object.entries(n).flatMap(([k, v]) => (k === 'type' || k === 'start' || k === 'end' ? [] : Array.isArray(v) ? v : [v])).filter((x) => x && typeof x === 'object' && typeof x.type === 'string')

const nomesDoPadrao = (p: NoJs | null): string[] => {
  if (!p) return []
  if (p.type === 'Identifier') return [p.name]
  if (p.type === 'ArrayPattern') return p.elements.flatMap(nomesDoPadrao)
  if (p.type === 'ObjectPattern') return p.properties.flatMap((x: NoJs) => nomesDoPadrao(x.type === 'RestElement' ? x.argument : x.value))
  if (p.type === 'AssignmentPattern') return nomesDoPadrao(p.left)
  return p.type === 'RestElement' ? nomesDoPadrao(p.argument) : []
}
const declaradosEm = (corpo: NoJs[]): string[] => corpo.flatMap((s) => (s.type === 'VariableDeclaration' ? s.declarations.flatMap((d: NoJs) => nomesDoPadrao(d.id)) : s.type === 'FunctionDeclaration' ? [s.id.name] : []))
/** Um campo proibido tirado por desestruturação (`({ constructor: c }) => c`). */
const campoProibido = (p: NoJs | null): boolean => {
  if (!p) return false
  if (p.type === 'ObjectPattern') return p.properties.some((x: NoJs) => x.type !== 'RestElement' && (x.computed || PROIBIDOS.test(String(x.key.name ?? x.key.value)) || campoProibido(x.value)))
  if (p.type === 'ArrayPattern') return p.elements.some(campoProibido)
  return p.type === 'AssignmentPattern' && campoProibido(p.left)
}
/** Os valores padrão dentro de um padrão (`([a = 1]) =>`): são código, e também se conferem. */
const padroesDe = (p: NoJs | null): NoJs[] => {
  if (!p) return []
  if (p.type === 'AssignmentPattern') return [p.right, ...padroesDe(p.left)]
  if (p.type === 'ArrayPattern') return p.elements.flatMap(padroesDe)
  if (p.type === 'ObjectPattern') return p.properties.flatMap((x: NoJs) => (x.type === 'RestElement' ? [] : padroesDe(x.value)))
  return []
}

/**
 * A conta escrita dentro de um texto (`"19 de 20 ({Math.round(19 / 20 * 100)}%)"`), o engano do modelo na bateria de 21/12:
 * vira um modelo de texto. Nulo: não há conta, e o texto fica como está (`{{1}}`, `{contato.nome}`).
 */
function comConta(t: string, nomes: ReadonlySet<string>): NoJs | null {
  if (!t.includes('{')) return null
  const quasis: NoJs[] = []
  const expressions: NoJs[] = []
  let solto = ''
  const soltar = (): void => { quasis.push({ type: 'TemplateElement', start: 0, end: 0, value: { raw: solto, cooked: solto } } as NoJs); solto = '' }
  for (let i = 0; i < t.length; i += 1) {
    const f = t[i] === '{' && t[i + 1] !== '{' && t[i - 1] !== '{' ? fimDaChave(t, i) : -1
    let conta: NoJs | null = null
    if (f > i + 1) {
      try { conta = (parse(`(${t.slice(i + 1, f)}\n)`, { ecmaVersion: 2022 }) as NoJs).body[0]?.expression ?? null } catch { conta = null }
      if (conta && recusa(conta, nomes)) conta = null
    }
    if (!conta) { solto += t[i]; continue }
    soltar()
    expressions.push(conta)
    i = f
  }
  if (!expressions.length) return null
  soltar()
  return { type: 'TemplateLiteral', start: 0, end: 0, quasis, expressions } as NoJs
}

/** O motivo da recusa, ou nulo. Só construções da lista e só nomes que existem. De passagem, resolve a conta dentro de um texto. */
function recusa(n: NoJs, nomes: ReadonlySet<string>): string | null {
  if (!PERMITIDOS.has(n.type)) return `não vale ${n.type}`
  if (n.async || n.generator) return 'função assíncrona'
  if (n.type === 'Literal') {
    if (n.regex || n.bigint) return 'não vale expressão regular'
    if (typeof n.value !== 'string') return null
    if (PROIBIDOS.test(n.value)) return 'nome proibido'
    const conta = comConta(n.value, nomes)
    if (conta) Object.assign(n, conta)
    return null
  }
  if (n.type === 'TemplateElement') return null
  if (n.type === 'Identifier') return (nomes.has(n.name) || FUNCOES_DE_CONTA.has(n.name)) && !PROIBIDOS.test(n.name) ? null : `nome desconhecido: ${String(n.name).slice(0, 40)}`
  if (n.type === 'MemberExpression') {
    if (!n.computed && (n.property.type !== 'Identifier' || PROIBIDOS.test(n.property.name))) return 'nome proibido'
    return recusa(n.object, nomes) ?? (n.computed ? recusa(n.property, nomes) : null)
  }
  if (n.type === 'Property') {
    if (n.computed ? false : PROIBIDOS.test(String(n.key.name ?? n.key.value))) return 'nome proibido'
    return (n.computed ? recusa(n.key, nomes) : null) ?? recusa(n.value, nomes)
  }
  if ((n.params ?? []).some(campoProibido) || (n.type === 'VariableDeclarator' && campoProibido(n.id))) return 'nome proibido'
  const partes: NoJs[] = []
  let dentro = nomes
  if (n.params) {
    dentro = new Set([...nomes, ...n.params.flatMap(nomesDoPadrao)])
    partes.push(...n.params.flatMap(padroesDe), n.body)
  } else if (n.type === 'Program' || n.type === 'BlockStatement') {
    dentro = new Set([...nomes, ...declaradosEm(n.body)])
    partes.push(...n.body)
  } else if (n.type === 'VariableDeclarator') partes.push(...padroesDe(n.id), ...(n.init ? [n.init] : []))
  else partes.push(...filhosDe(n))
  for (const f of partes) {
    const r = recusa(f, dentro)
    if (r) return r
  }
  return null
}

/** `stroke-width`, `onClick` e afins: o nome que o modelo traz do HTML ou do React. */
const APELIDOS: Readonly<Record<string, string>> = { onClick: 'aoClicar', onChange: 'aoMudar', bg: 'background', title: 'titulo', subtitle: 'sub', label: 'alt' }
const nomeDaProp = (a: string, props: readonly string[] | null): string => {
  const c = a.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())
  return props && !props.includes(c) && APELIDOS[c] && props.includes(APELIDOS[c]) ? APELIDOS[c] : c
}
/** Classe, estilo e afins: texto que ninguém lê. */
const DE_APARENCIA = /class|style|estilo|^(?:id|key|ref|role|variant|on[A-Z]|data-|aria-)/
const literal = (s: string): string => JSON.stringify(s).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
/** O texto entre tags: a quebra de linha da indentação não é conteúdo. */
const limpar = (t: string): string => (t.trim() ? t.replace(/\n[ \t]+/g, '\n').replace(/^\s*\n+|\n+\s*$/g, '') : '')

/** Onde a chave aberta em `i` fecha, respeitando textos e modelos. -1: não fechou. */
function fimDaChave(s: string, i: number): number {
  const limite = Math.min(s.length, i + MAX_DA_EXPRESSAO)
  let n = 0
  for (let k = i; k < limite; k += 1) {
    const c = s[k]
    if (c === '"' || c === "'" || c === '`') {
      const inicio = k
      for (k += 1; k < limite && s[k] !== c; k += 1) {
        if (s[k] === '\\') k += 1
        else if (c === '`' && s[k] === '$' && s[k + 1] === '{') {
          const f = fimDaChave(s, k + 1)
          if (f < 0) return -1
          k = f
        } else if (c !== '`' && s[k] === '\n') { k = inicio; break } // aspa solta num texto entre tags
      }
      if (k >= limite) return -1
    } else if (c === '{') n += 1
    else if (c === '}' && --n === 0) return k
  }
  return -1
}

/** O começo de uma tag dentro do código: `<text …` depois de `=>`, `(`, `?`… e não `a < b`. */
const ANTES_DE_TAG = /(?:^|[([{,;:?&|=>]|\breturn)\s*$/
/** Também a lista que começa pela chave: `{itens.map((x) => <row …`, e o componente entre chaves (`{<bars …/>}`). */
const COMECO_DE_COMPONENTE = new RegExp(`^[ \\t]*(?:(?:\\{(?:[^\\n]*(?:=>|\\?|&&))?[ \\t(]*)?<(?:${Object.keys(CATALOGO).filter((c) => c !== 'cerca').join('|')})(?=[\\s/>])|---js[ \\t]*$)`, 'm')
const CERCA = /^ {0,3}(`{3,})/

const CERCA_COM_NOME = /^ {0,3}(`{3,})[ \t]*(---js|jsx|tsx|js|javascript|mdx|html|xml|react)?[ \t]*$/i
const COMECO_NA_LINHA = new RegExp(COMECO_DE_COMPONENTE.source)

/**
 * O modelo às vezes embrulha o desenho numa cerca de código ("```jsx", "```---js"), e a pessoa via o código no lugar do
 * desenho (testes de 21/12). A cerca que só embrulha componentes sai; a de código, de artefato e de bloco fica.
 *
 * Também escreve os dados numa cerca ("```js" com `const dados = …`) e o componente que os usa logo depois: ela vira o bloco
 * `---js`. Sem componente depois, é código de verdade; com o texto ainda chegando ali, espera em vez de piscar o código.
 */
export function semCercaEmVolta(texto: string): string {
  if (!texto.includes('```')) return texto
  const linhas = texto.split('\n')
  const saida: string[] = []
  /** O tamanho da cerca aberta, se ela é código de verdade ou só embrulho, e se um `---js` espera o `---`. */
  let codigo = 0, embrulho = 0, noJs = false
  const ultimoComponente = linhas.reduce((u, l, k) => (COMECO_NA_LINHA.test(l) ? k : u), -1)
  /** A cerca aberta em `k` guarda os dados de um componente que vem depois dela? */
  const deDados = (k: number, crases: number): boolean => {
    if (!/^\s*(?:(?:const|let|function)\s|\/\/)/.test(linhas.slice(k + 1, k + 4).find((x) => x.trim()) ?? '')) return false
    let f = k + 1
    while (f < linhas.length && (CERCA.exec(linhas[f])?.[1].length ?? 0) < crases) f += 1
    if (f >= linhas.length || ultimoComponente > f) return true
    return linhas.length - f < 6 && /^\s*(?:<[a-z]*)?$/.test(linhas.slice(f + 1).join('\n'))
  }
  linhas.forEach((l, k) => {
    const crases = CERCA.exec(l)?.[1].length ?? 0
    if (codigo) { if (crases >= codigo) codigo = 0; saida.push(l); return }
    if (!crases) {
      if (/^---js[ \t]*$/.test(l)) noJs = true
      else if (/^---[ \t]*$/.test(l)) noJs = false
      saida.push(l)
      return
    }
    const m = CERCA_COM_NOME.exec(l)
    if (embrulho && m && !m[2] && crases >= embrulho) {
      // Fechou a cerca sem fechar o código: o `---` que falta entra no lugar dela.
      if (noJs) saida.push('---')
      embrulho = 0
      noJs = false
      return
    }
    const seguinte = linhas.slice(k + 1, k + 4).find((x) => x.trim()) ?? ''
    if (m?.[2]?.toLowerCase() === '---js') { embrulho = crases; noJs = true; saida.push('---js') }
    else if (m && COMECO_NA_LINHA.test(seguinte)) embrulho = crases
    else if (m && /^(?:jsx?|tsx|javascript)$/i.test(m[2] ?? '') && deDados(k, crases)) { embrulho = crases; noJs = true; saida.push('---js') }
    else { codigo = crases; saida.push(l) }
  })
  return saida.join('\n')
}

/** Há interface neste texto? O que está dentro de uma cerca de código ou de artefato não conta. */
export function temInterface(texto: string): boolean {
  if (COMECO_DE_COMPONENTE.test(texto) && COMECO_DE_COMPONENTE.test(semAsCercas(texto))) return true
  const limpo = semCercaEmVolta(texto)
  return limpo !== texto && COMECO_DE_COMPONENTE.test(semAsCercas(limpo))
}
function semAsCercas(texto: string): string {
  let aberta = 0
  return texto.split('\n').map((l) => {
    const m = CERCA.exec(l)
    if (!m) return aberta ? '' : l
    if (!aberta) aberta = m[1].length
    else if (m[1].length >= aberta) aberta = 0
    return ''
  }).join('\n')
}

/** `aoVivo`: o texto ainda chega, e o que está aberto espera. Sem isso, o que ficou aberto fecha onde parou. */
export function compilar(entrada: string, { aoVivo = false }: { aoVivo?: boolean } = {}): Compilada {
  const s = semCercaEmVolta(String(entrada ?? '').slice(0, MAX_DO_TEXTO).replace(/\r\n?/g, '\n'))
  const avisos = new Set<string>()
  const nomes = new Set(GLOBAIS)
  const usados = new Set<string>()
  const arvore: NoDaFonte[] = []
  let completo = true
  let contador = 0
  const chegando = (t: string, i: number): Elemento => {
    const nome = t[i] === '<' ? /^<([a-z]+)/.exec(t.slice(i, i + 30))?.[1] : undefined
    return { i: -1, nome: MONTANDO, props: nome && Object.hasOwn(CATALOGO, nome) ? { de: nome } : {}, filhos: [] }
  }

  /**
   * Lê um elemento de `t` a partir de `<`. `cru`: ele está dentro de um código (`itens.map((i) => <text/>)`), e quem valida é a
   * expressão inteira. Nulo: a tag ainda não fechou o `>`.
   */
  const elemento = (t: string, i: number, cru: boolean, nivel: number): { cod: string; fim: number; no: Elemento } | null => {
    const m = /^<([A-Za-z][\w.]*)/.exec(t.slice(i, i + 60))
    // O nome ainda pode estar chegando ("<b" de "<box").
    if (!m || nivel > MAX_DE_NIVEIS || i + m[0].length >= t.length) return null
    const nome = Object.hasOwn(CATALOGO, m[1]) ? m[1] : m[1].toLowerCase()
    const props = Object.hasOwn(CATALOGO, nome) ? CATALOGO[nome] : null
    if (!props) avisos.add(`componente desconhecido: ${nome.slice(0, 40)}`)
    // A ordem em que o elemento abre: a mesma no servidor e na tela, e a mesma a cada pedaço que chega.
    const no: Elemento = { i: nome === 'cerca' ? -1 : contador++, nome: props ? nome : null, props: {}, filhos: [] }
    const cods: string[] = []
    const semLugar: string[] = []
    let k = i + m[0].length
    let sozinho = false
    /** A tag ainda não fechou. A peça de dado já existe, com o que se sabe dela; as outras esperam. A `line` pode ser um traço. */
    const aberta = (): { cod: string; fim: number; no: Elemento } | null => {
      if (!aoVivo || cru || !Object.hasOwn(CONTRATOS, nome) || (nome === 'line' && !['titulo', 'sub', 'formato', 'fonte', 'dados'].some((p) => Object.hasOwn(no.props, p)))) return null
      completo = false
      usados.add(nome)
      no.vem = true
      return { cod: 'null', fim: t.length, no }
    }
    for (;;) {
      while (/\s/.test(t[k] ?? '')) k += 1
      // A resposta cortada no meio da tag ainda mostra o que a tag já disse.
      if (k >= t.length) { if (aoVivo || !Object.keys(no.props).length) return aberta(); sozinho = true; break }
      if (t[k] === '/' && t[k + 1] === '>') { sozinho = true; k += 2; break }
      if (t[k] === '>') { k += 1; break }
      const a = /^[A-Za-z_][\w-]*/.exec(t.slice(k, k + 60))?.[0]
      if (!a) { k += 1; continue }
      k += a.length
      if (k >= t.length) return aberta()
      let cod: string | null = 'true'
      let valor: ValorDaProp = true
      if (t[k] === '=') {
        k += 1
        if (k >= t.length) return aberta()
        if (t[k] === '"' || t[k] === "'") {
          const f = t.indexOf(t[k], k + 1)
          if (f < 0) return aberta()
          const escrito = t.slice(k + 1, f)
          valor = comConta(escrito, nomes) ?? escrito
          cod = literal(escrito)
          k = f + 1
        } else if (t[k] === '{') {
          const f = fimDaChave(t, k)
          const p = props && nomeDaProp(a, props)
          const daLista = !cru && p ? CONTRATOS[nome]?.props[p]?.tipo === 'lista' : false
          if (f < 0) {
            // A lista ainda chega, ou uma aspa que não fechou escondeu o fim dela: o que já deu para ler vale.
            const x = daLista ? dados(t.slice(k + 1), !aoVivo) : null
            const { lista, aoVivo: minimo = 0 } = CONTRATOS[nome] ?? {}
            if (!x || (!x.inteiro && (p !== lista || !minimo || x.itens < minimo))) return aberta()
            no.props[p!] = x.no
            cods.push(`${p}:[]`)
            const fecho = x.inteiro ? /^\s*\}/.exec(t.slice(k + 1 + x.fim)) : null
            if (!x.inteiro) return aberta()
            k += 1 + x.fim + (fecho?.[0].length ?? 0)
            continue
          }
          const dentro = t.slice(k + 1, f)
          const e = expressao(dentro, `${nome}.${a}`, { cru, nivel, calado: daLista })
          cod = e?.cod ?? null
          if (e?.no) valor = e.no
          else if (daLista) {
            // Uma chave a mais engana quem só conta chaves: primeiro vale onde a lista de fato fecha.
            const inteira = dados(t.slice(k + 1), false)
            const fecho = inteira?.inteiro ? /^\s*\}/.exec(t.slice(k + 1 + inteira.fim)) : null
            if (inteira && fecho) { no.props[p!] = inteira.no; cods.push(`${p}:[]`); avisos.add(`${nome}.${a}: reparada`); k += 1 + inteira.fim + fecho[0].length; continue }
            const x = dados(dentro, true)
            const textos = x ? [] : textosSoltos(dentro)
            if (x) { valor = x.no; cod = '[]'; avisos.add(`${nome}.${a}: reparada`) } else if (textos.length) { valor = emLista(textos); cod = '[]'; avisos.add(`${nome}.${a}: só os textos`) } else avisos.add(`${nome}.${a}: não deu para ler`)
          }
          k = f + 1
        }
      }
      if (cod === null || !props || a === 'key') continue
      const p = nomeDaProp(a, props)
      if (!props.includes(p)) {
        // A frase numa propriedade que a peça não tem ainda é conteúdo: vai para o subtítulo.
        if (Object.hasOwn(CONTRATOS, nome) && typeof valor === 'string' && /\S\s+\S/.test(valor) && !DE_APARENCIA.test(a)) semLugar.push(valor)
        avisos.add(`propriedade ignorada: ${nome}.${a}`)
        continue
      }
      cods.push(`${p}:${cod}`)
      no.props[p] = valor
    }
    if (props) usados.add(nome)
    // O desenho: o que vem até o fecho é código para a caixa, e não texto nem componente. Ao vivo, o que já chegou espera ali.
    if (nome === 'desenho' && !sozinho && !cru) {
      const resto = t.slice(k)
      const f = FECHO_DO_DESENHO.exec(resto)
      const codigo = (f ? resto.slice(0, f.index) : resto).replace(/^\s*\n/, '').trimEnd().slice(0, MAX_DO_DESENHO)
      no.props.codigo = codigo
      cods.push(`codigo:${literal(codigo)}`)
      if (!f) { completo = false; if (aoVivo) no.vem = true }
      return { cod: `h("desenho",{${cods.join(',')}},[])`, fim: f ? k + f.index + f[0].length : t.length, no }
    }
    if (semLugar.length && props?.includes('sub') && (no.props.sub === undefined || typeof no.props.sub === 'string')) {
      const sub = [no.props.sub, ...semLugar].filter(Boolean).join(' · ')
      cods.push(`sub:${literal(sub)}`)
      no.props.sub = sub
    }
    const filhos: string[] = []
    const montar = (fim: number) => ({ cod: `h(${props ? literal(nome) : 'null'},{${cods.join(',')}},[${filhos.join(',')}])`, fim, no })
    if (sozinho) return montar(k)
    let de = k
    const texto = (ate: number): void => {
      const x = markdown(limpar(t.slice(de, ate)), { cru, nivel })
      if (!x) return
      filhos.push(x.cod)
      no.filhos.push({ texto: x.partes })
    }
    while (k < t.length) {
      if (t.startsWith('</', k)) {
        const f = t.indexOf('>', k)
        texto(k)
        if (f < 0) { completo = false; return montar(t.length) }
        // Fechou uma tag de fora: esta fecha junto, sem consumir.
        if (t.slice(k + 2, f).trim().toLowerCase() !== nome.toLowerCase()) { avisos.add(`tag não fechada: ${nome.slice(0, 40)}`); return montar(k) }
        return montar(f + 1)
      }
      if (t[k] === '<' && /[A-Za-z]/.test(t[k + 1] ?? '')) {
        texto(k)
        const r = elemento(t, k, cru, nivel + 1)
        if (!r) { completo = false; no.filhos.push(chegando(t, k)); return montar(t.length) }
        filhos.push(r.cod)
        no.filhos.push(r.no)
        k = de = r.fim
        continue
      }
      if (t[k] === '<' && k + 1 >= t.length) { completo = false; texto(k); return montar(t.length) }
      if (t[k] === '{') {
        const f = fimDaChave(t, k)
        if (f < 0) { completo = false; texto(k); no.filhos.push(chegando(t, k)); return montar(t.length) }
        const dentro = t.slice(k + 1, f)
        const comentario = /^\s*\/\*/.test(dentro)
        // Lista de componentes é filho; o valor simples fica no texto em volta.
        if (comentario || /<[A-Za-z]/.test(dentro)) {
          texto(k)
          const e = comentario ? null : expressao(dentro, `${nome}: lista`, { cru, nivel })
          if (e) { filhos.push(e.cod); if (e.no) no.filhos.push({ lista: e.no }) }
          de = f + 1
        }
        k = f + 1
        continue
      }
      k += 1
    }
    completo = false
    texto(t.length)
    return montar(t.length)
  }

  /** O código com cada tag trocada por `h(…)`. Nulo: há uma tag que não deu para ler. */
  const semTags = (fonte: string, nivel: number): string | null => {
    if (!/<[A-Za-z]/.test(fonte)) return fonte
    let out = ''
    for (let k = 0; k < fonte.length;) {
      const c = fonte[k]
      if (c === '"' || c === "'" || c === '`') {
        let f = k + 1
        while (f < fonte.length && fonte[f] !== c) f += fonte[f] === '\\' ? 2 : 1
        out += fonte.slice(k, f + 1)
        k = f + 1
      } else if (c === '<' && /[A-Za-z]/.test(fonte[k + 1] ?? '') && ANTES_DE_TAG.test(out)) {
        const antes = completo
        const r = elemento(fonte, k, true, nivel + 1)
        if (!r || completo !== antes) { completo = antes; return null }
        out += r.cod
        k = r.fim
      } else { out += c; k += 1 }
    }
    return out
  }

  /** Uma expressão entre chaves, em código. Nula: não vale (e o motivo vai nos avisos). */
  function expressao(fonte: string, onde: string, { cru = false, calado = false, reparo = false, nivel = 0 } = {}): { cod: string; no: NoJs | null } | null {
    const avisar = (m: string): null => { if (!calado) avisos.add(`${onde}: ${m}`); return null }
    const cod = semTags(fonte, nivel)
    if (cod === null) return avisar('tag dentro do código')
    if (cru) return { cod: `(${cod})`, no: null }
    try {
      const raiz = (parse(`(${cod}\n)`, { ecmaVersion: 2022 }) as NoJs).body[0]?.expression as NoJs | undefined
      if (!raiz) return avisar('vazio')
      const m = recusa(raiz, nomes)
      if (!m) return { cod: `(${cod})`, no: raiz }
      const br = reparo ? null : contaABrasileira(fonte)
      return br ? expressao(br, onde, { calado, reparo: true, nivel }) ?? avisar(m) : avisar(m)
    } catch (e) {
      // Chave de JSX dentro de um dado (`valor:{60 - 28}`), o engano mais comum: tenta uma vez como conta. Depois, a conta à brasileira.
      const outro = reparo ? fonte : (contaABrasileira(fonte) ?? fonte.replace(/:\s*\{([^{}:,"'`]+)\}/g, ':($1)'))
      return outro !== fonte ? expressao(outro, onde, { calado, reparo: true, nivel }) : avisar(e instanceof Error ? e.message.slice(0, 80) : 'erro')
    }
  }

  /** Os dados de uma peça, item por item (`leitor.ts`). O resultado passa pela mesma lista de construções permitidas. */
  function dados(fonte: string, acabou: boolean): ReturnType<typeof lerDados> {
    const x = lerDados(fonte, (t) => expressao(t, '', { calado: true })?.no ?? null, acabou)
    return x && !recusa(x.no, nomes) ? x : null
  }

  /** Texto Markdown com `{conta}` no meio. A chave que não é código (a variável `{{1}}` de um modelo) fica como texto. */
  function markdown(t: string, { cru = false, nivel = 0, fim = false } = {}): { cod: string; partes: Array<string | NoJs> } | null {
    const cods: string[] = []
    const partes: Array<string | NoJs> = []
    let solto = ''
    const soltar = (): void => { if (solto) { cods.push(literal(solto)); partes.push(solto) } solto = '' }
    for (let i = 0; i < t.length;) {
      if (t[i] !== '{') { solto += t[i]; i += 1; continue }
      const f = t[i + 1] === '{' ? t.indexOf('}}', i) + 1 : fimDaChave(t, i)
      if (f <= 0) {
        // A chave aberta no fim do texto que ainda chega espera; no meio dele, é só um caractere.
        if (fim && t[i + 1] !== '{' && t.length - i < 200) { completo = false; break }
        solto += t[i]
        i += 1
        continue
      }
      const e = t[i + 1] === '{' ? null : expressao(t.slice(i + 1, f), 'texto', { cru, calado: true, nivel })
      if (e) {
        soltar()
        cods.push(e.cod)
        if (e.no) partes.push(e.no)
      } else solto += t.slice(i, f + 1)
      i = f + 1
    }
    if (solto.trim() || cods.length) soltar()
    return cods.length ? { cod: `md([${cods.join(',')}])`, partes } : null
  }

  const soltarTexto = (de: number, ate: number, fim = false): void => {
    const x = markdown(s.slice(de, ate).replace(/^\n+|\n+$/g, ''), { fim })
    if (x) arvore.push({ texto: x.partes })
  }
  const porBloco = (fonte: string): void => {
    try {
      const cod = semTags(fonte, 0)
      if (cod === null) { avisos.add('js: tag dentro do código'); return }
      const raiz = parse(cod, { ecmaVersion: 2022 }) as NoJs
      const m = raiz.body.some((n: NoJs) => !['VariableDeclaration', 'FunctionDeclaration', 'EmptyStatement'].includes(n.type)) ? 'só declarações' : recusa(raiz, nomes)
      if (m) { porPartes(fonte, m); return }
      const novos = declaradosEm(raiz.body)
      // Declarar de novo o mesmo nome trocaria o valor de quem já o usou.
      if (novos.some((n) => nomes.has(n))) { avisos.add('js: nome repetido'); return }
      novos.forEach((n) => nomes.add(n))
      arvore.push({ js: raiz })
    } catch (e) { porPartes(fonte, e instanceof Error ? e.message.slice(0, 80) : 'erro') }
  }
  /** Uma declaração com erro não leva as outras: cada uma é lida sozinha, e a de dados, item por item. */
  const porPartes = (fonte: string, motivo: string): void => {
    avisos.add(`js: ${motivo}`)
    const inicios = [...fonte.matchAll(/^[ \t]*(?:const|let|var|function)\s/gm)].map((m) => m.index)
    if (!inicios.length) return
    for (const [k, i] of inicios.entries()) {
      const parte = fonte.slice(i, inicios[k + 1] ?? fonte.length).trim()
      const m = /^(?:const|let|var)\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*=\s*/u.exec(parte)
      let no: NoJs | null = null
      try { no = parse(parte, { ecmaVersion: 2022 }) as NoJs; if (recusa(no, nomes)) no = null } catch { no = null }
      if (!no && m) {
        const x = dados(parte.slice(m[0].length), true)
        if (x) no = { type: 'Program', start: 0, end: 0, body: [{ type: 'VariableDeclaration', start: 0, end: 0, kind: 'const', declarations: [{ type: 'VariableDeclarator', start: 0, end: 0, id: { type: 'Identifier', start: 0, end: 0, name: m[1] }, init: x.no }] }] } as NoJs
      }
      if (!no) continue
      const novos = declaradosEm(no.body)
      if (novos.some((n) => nomes.has(n))) continue
      novos.forEach((n) => nomes.add(n))
      arvore.push({ js: no })
    }
  }

  let i = 0
  let de = 0
  let cerca = 0
  while (i < s.length) {
    // Aqui `i` é sempre um começo de linha.
    const quebra = s.indexOf('\n', i)
    const fimDaLinha = quebra < 0 ? s.length : quebra
    const linha = s.slice(i, fimDaLinha)
    const crases = CERCA.exec(linha)?.[1].length ?? 0
    if (cerca || crases) {
      // Cerca de código: texto puro, sem componente dentro.
      if (!cerca) cerca = crases
      else if (crases >= cerca) cerca = 0
    } else if (/^---js[ \t]*$/.test(linha)) {
      soltarTexto(de, i)
      const f = quebra < 0 ? null : /^---[ \t]*$/m.exec(s.slice(quebra + 1))
      if (!f && !aoVivo) {
        // O bloco que nunca fechou vai até a primeira peça, ou até o fim.
        const resto = quebra < 0 ? '' : s.slice(quebra + 1)
        const ate = [...resto.matchAll(/^[ \t]*<[a-z]/gm)][0]?.index ?? resto.length
        porBloco(resto.slice(0, ate))
        i = de = s.length - resto.length + ate
        continue
      }
      if (!f) { completo = false; arvore.push(chegando(s, i)); i = de = s.length; break }
      porBloco(s.slice(quebra + 1, quebra + 1 + f.index))
      i = de = Math.min(s.length, quebra + 1 + f.index + f[0].length)
      if (s[i] === '\n') { i += 1; de = i }
      continue
    } else if (/^\s*\{(?!\{)/.test(linha)) {
      // Uma lista de componentes solta no texto. Sem componente dentro, é uma conta no meio da frase.
      const abre = s.indexOf('{', i)
      const f = fimDaChave(s, abre)
      const dentro = f < 0 ? '' : s.slice(abre + 1, f)
      const e = /<[A-Za-z]/.test(dentro) ? expressao(dentro, 'lista') : null
      if (e?.no) {
        soltarTexto(de, i)
        arvore.push({ lista: e.no })
        i = de = f + 1
        if (s[i] === '\n') { i += 1; de = i }
        continue
      }
      // Ainda chega: espera, em vez de mostrar o código.
      if (f < 0 && COMECO_DE_COMPONENTE.test(s.slice(i))) { soltarTexto(de, i); completo = false; arvore.push(chegando(s, i)); i = de = s.length; break }
    } else if (/^\s*<[A-Za-z]/.test(linha)) {
      soltarTexto(de, i)
      const r = elemento(s, s.indexOf('<', i), false, 0)
      if (!r) { completo = false; arvore.push(chegando(s, s.indexOf('<', i))); i = de = s.length; break }
      arvore.push(r.no)
      i = de = r.fim
      // O que vem colado na mesma linha é texto da linha seguinte.
      if (s[i] === '\n') { i += 1; de = i }
      continue
    } else if (/^\s*<\/[A-Za-z]+>/.test(linha)) {
      soltarTexto(de, i)
      i = de = s.indexOf('>', i) + 1 // fechamento que sobrou
      if (s[i] === '\n') { i += 1; de = i }
      continue
    }
    i = fimDaLinha + 1
  }
  if (de < s.length) {
    // O último pedaço pode ser uma tag ou um bloco começando: espera em vez de piscar na tela.
    const resto = /(?:^|\n)[ \t]*(?:<\/?[A-Za-z]*|-{1,3}j?s?)$/.exec(s.slice(de))
    if (resto) completo = false
    soltarTexto(de, resto ? de + resto.index : s.length, true)
  }
  return { avisos: [...avisos], completo, arvore: aoVivo ? arvore : comSobras(arvore), usados: [...usados] }
}

const emLista = (textos: readonly string[]): NoJs => ({ type: 'ArrayExpression', start: 0, end: 0, elements: textos.map((value) => ({ type: 'Literal', start: 0, end: 0, value, raw: JSON.stringify(value) })) }) as unknown as NoJs

const nomesUsados = (n: NoJs): string[] => (n.type === 'Identifier' ? [n.name]
  : n.type === 'VariableDeclarator' ? (n.init ? nomesUsados(n.init) : [])
  : n.type === 'Property' ? [...(n.computed ? nomesUsados(n.key) : []), ...nomesUsados(n.value)]
  : n.type === 'MemberExpression' ? [...nomesUsados(n.object), ...(n.computed ? nomesUsados(n.property) : [])]
  : filhosDe(n).flatMap(nomesUsados))
/**
 * O dado que a resposta declarou e nunca usou ("const frentes = […]", sem peça que o mostre) também foi escrito para a pessoa:
 * um plano de 90 dias se perdeu assim. Ele entra no lugar onde foi declarado, e a forma dele escolhe a peça (`normalizar.ts`).
 */
function comSobras(arvore: readonly NoDaFonte[]): NoDaFonte[] {
  const usados = new Set<string>()
  const ver = (n: NoDaFonte): void => {
    if ('js' in n) nomesUsados(n.js).forEach((x) => usados.add(x))
    else if ('lista' in n) nomesUsados(n.lista).forEach((x) => usados.add(x))
    else if ('texto' in n) n.texto.forEach((x) => { if (typeof x !== 'string') nomesUsados(x).forEach((y) => usados.add(y)) })
    else if (!('sobra' in n)) { Object.values(n.props).forEach((v) => { if (typeof v === 'object') nomesUsados(v).forEach((x) => usados.add(x)) }); n.filhos.forEach(ver) }
  }
  arvore.forEach(ver)
  return arvore.flatMap((n): NoDaFonte[] => {
    if (!('js' in n)) return [n]
    const sobras = (n.js.body as NoJs[]).flatMap((d) => (d.type === 'VariableDeclaration' ? d.declarations as NoJs[] : [])).filter((d) => d.id?.type === 'Identifier' && d.init?.type === 'ArrayExpression' && !usados.has(d.id.name))
    return [n, ...sobras.map((d) => ({ sobra: d.init as NoJs }))]
  })
}
