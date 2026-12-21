// A interface em palavras: o que a conferência, a recapitulação, o "Copiar" e o leitor de tela leem no lugar do código. O
// mesmo arquivo vive no agent-server e no app (ver `compilador.ts`).

import { compilar, GEOMETRIA, MONTANDO, type Compilada } from './compilador'
import { montar, numeroEscrito, SEM_CONTA, type Peca } from './motor'

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? numeroEscrito(v) : '')
const objetos = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object') : [])
const valor = (v: unknown, f?: unknown): string => (typeof v === 'number' && Number.isFinite(v) ? numeroEscrito(v, f) : str(v) || (v === null ? 'sem dado' : SEM_CONTA))
const juntar = (...x: Array<string | false | undefined>): string => x.filter(Boolean).join(' · ')

/** `cercas`: o texto de cada bloco no lugar dele (`<cerca n={0}/>`). */
function linhasDe(n: Peca, cercas: readonly string[]): string[] {
  if ('m' in n) return n.m.trim() ? [n.m.trim()] : []
  const p = n.p
  const dentro = (): string[] => n.f.flatMap((x) => linhasDe(x, cercas))
  const cita = typeof p.fonte === 'string' && /^F\d{1,3}$/.test(p.fonte) ? ` [${p.fonte}]` : ''
  const itens = (f: (x: Record<string, unknown>) => string): string[] => objetos(p.dados).map((x) => `- ${f(x)}`)
  const f = p.formato
  switch (n.t) {
    // O título em negrito é o que leva a análise ao segundo conferente (`precisaDoConferente`), como a tabela levava.
    case 'box': return [...(p.titulo ? [`**${str(p.titulo)}${p.sub ? ` (${str(p.sub)})` : ''}**${cita}`] : []), ...dentro()]
    case 'more': return [`**${str(p.titulo) || 'Ver mais'}**`, ...dentro()]
    case 'title': return [`**${dentro().join(' ')}**`]
    case 'text': case 'badge': return [dentro().join(' ')].filter(Boolean)
    case 'message': return ['Mensagem:', ...dentro().map((l) => `> ${l.replace(/\n/g, '\n> ')}`)]
    case 'stat': return [`- ${str(p.rotulo) || 'Valor'}: ${valor(p.valor, f)}${p.detalhe ? ` (${str(p.detalhe)})` : ''}${cita}`]
    case 'goal': return [`- ${valor(p.valor, f)}; ${str(p.rotulo) || 'meta'}: ${valor(p.meta, f)}${cita}`]
    case 'bars': case 'donut': case 'funnel': return [...itens((x) => `${str(x.rotulo)}: ${valor(x.valor, f)}${x.detalhe ? ` (${str(x.detalhe)})` : ''}`), ...(cita ? [cita.trim()] : [])]
    case 'line': return [...itens((x) => `${str(x.rotulo)}: ${valor(x.valor, f)}${x.antes === undefined || x.antes === null ? '' : ` (antes: ${valor(x.antes, f)})`}`), ...(cita ? [cita.trim()] : [])]
    case 'heatmap': {
      const colunas = Array.isArray(p.colunas) ? p.colunas : []
      const valores = Array.isArray(p.valores) ? p.valores : []
      return (Array.isArray(p.linhas) ? p.linhas : []).map((l, i) => `- ${str(l)}: ${colunas.map((c, j) => `${str(c)} ${valor(Array.isArray(valores[i]) ? valores[i][j] : undefined, f)}`).join(', ')}`)
    }
    case 'table': {
      const linha = (l: unknown): string => `| ${(Array.isArray(l) ? l : Object.values(l && typeof l === 'object' ? l : {})).map((x) => str(x)).join(' | ')} |`
      const colunas = Array.isArray(p.colunas) ? p.colunas : []
      return [[linha(colunas), `|${colunas.map(() => '---').join('|')}|`, ...(Array.isArray(p.linhas) ? p.linhas : []).map(linha)].join('\n'), ...(cita ? [cita.trim()] : [])]
    }
    case 'matrix': {
      const opcoes = Array.isArray(p.opcoes) ? p.opcoes.map(str) : []
      return [
        ...objetos(p.linhas).map((l) => `- ${str(l.rotulo)}: ${opcoes.map((o, k) => { const v = Array.isArray(l.valores) ? l.valores[k] : undefined; return `${o} ${str(Array.isArray(v) ? v[1] ?? v[0] : v)}` }).join('; ')}`),
        ...(typeof p.recomendada === 'number' && opcoes[p.recomendada] ? [`Recomendo: ${opcoes[p.recomendada]}`] : []),
      ]
    }
    case 'steps': return objetos(p.dados).map((x, i) => `${i + 1}. ${juntar(str(x.quando), str(x.titulo), str(x.detalhe), str(x.ganho))}`)
    case 'calendar': return itens((x) => `dia ${str(x.dia)}: ${str(x.rotulo)}`)
    case 'people': return itens((x) => juntar(`${str(x.nome)}${x.valor === undefined ? '' : `: ${valor(x.valor, f)}`}`, str(x.detalhe)))
    case 'slider': return [`- ${str(p.rotulo)}: ${valor(p.valor)}${str(p.sufixo)} (a pessoa pode mudar)`]
    case 'choice': return [`- ${str(p.rotulo) || 'Opções'}: ${(Array.isArray(p.opcoes) ? p.opcoes : []).map((o) => str(o && typeof o === 'object' ? (o as Record<string, unknown>).rotulo : o)).join(', ')}`]
    case 'checkbox': return [`- [ ] ${str(p.rotulo)}${p.detalhe ? ` (${str(p.detalhe)})` : ''}`]
    case 'button': return typeof p.pedido === 'string' ? [`- Posso fazer: ${dentro().join(' ') || p.pedido}`] : []
    case 'cerca': return typeof p.n === 'number' && cercas[p.n] ? [cercas[p.n]] : []
    case 'divider': case 'icon': case MONTANDO: return []
    case 'svg': return [`(Desenho${p.alt ? `: ${str(p.alt)}` : ''})`, ...(n.f.length ? [dentro().join(' · ')] : []), ...(cita ? [cita.trim()] : [])].filter(Boolean)
    default: return dentro()
  }
}

/** A resposta em palavras, com as contas feitas. */
export function emPalavras(c: Compilada, cercas: readonly string[] = []): string {
  return montar(c).pecas.map((p) => linhasDe(p, cercas).join('\n')).filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim()
}
export const textoDaInterface = (texto: string, cercas?: readonly string[]): string => emPalavras(compilar(texto), cercas)
/** O lugar de um bloco no meio do texto. */
export const lugarDaCerca = (n: number): string => `\n<cerca n={${n}}/>\n`

/** Os números que a interface mostra depois das contas: o texto em volta pode repeti-los. */
export function valoresMostrados(pecas: readonly Peca[]): number[] {
  const out: number[] = []
  const ver = (v: unknown, nivel: number): void => {
    if (typeof v === 'number' && Number.isFinite(v)) out.push(v)
    else if (v && typeof v === 'object' && nivel < 6) Object.values(v).forEach((x) => ver(x, nivel + 1))
  }
  pecas.forEach((p) => { if ('t' in p) { ver(Object.fromEntries(Object.entries(p.p).filter(([k]) => !GEOMETRIA.has(k))), 0); out.push(...valoresMostrados(p.f)) } })
  return out
}
