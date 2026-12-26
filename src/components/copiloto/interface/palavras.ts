// A interface em palavras: o que a conferência, a recapitulação, o "Copiar" e o leitor de tela leem no lugar do código. O
// mesmo arquivo vive no agent-server e no app (ver `compilador.ts`).

import { compilar, GEOMETRIA, MONTANDO, type Compilada } from './compilador'
import { CONTRATOS, tipoDoBotao, type Campos } from './contrato'
import { comUnidade } from './normalizar'
import { montar, numeroEscrito, SEM_CONTA, type Peca } from './motor'

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? numeroEscrito(v) : '')
const objetos = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object') : [])
const valor = (v: unknown, f?: unknown): string => (typeof v === 'number' && Number.isFinite(v) ? numeroEscrito(v, f) : str(v) || (v === null ? 'sem dado' : SEM_CONTA))
const juntar = (...x: Array<string | false | undefined>): string => x.filter(Boolean).join(' · ')

/** Todo texto que o contrato da peça manda mostrar, na ordem em que foi escrito. */
/**
 * A queda entre etapas, quando é a mesma turma passando de uma para a outra (três ou mais etapas e os números só descem): conta
 * da tela, e não algo que o modelo escreve (a auditoria de 22/12 achou "parado 880" na etapa em que eram 208). Funil de quem
 * está em cada etapa agora sobe e desce, e não tem queda. Um item por etapa; nulo na primeira e onde não caiu.
 */
export function quedasDasEtapas(dados: unknown): Array<{ menos: number; porcento: number } | null> {
  const v = objetos(dados).map((x) => (typeof x.valor === 'number' && Number.isFinite(x.valor) ? x.valor : null))
  const turma = v.length >= 3 && v[0] !== null && v[0] > 0 && v.every((x, i) => x !== null && (i === 0 || x <= v[i - 1]!))
  return v.map((x, i) => (turma && i > 0 && v[i - 1]! > x! ? { menos: v[i - 1]! - x!, porcento: Math.round(((v[i - 1]! - x!) / v[i - 1]!) * 100) } : null))
}
/** `parado` é tempo: "24 dias", "1h30", "uma semana". Número sem tempo ("880", "650 saíram antes") é contagem e repetia a queda
 *  que a tela já calcula. */
const TEMPO = /\d\s*(?:min(?:utos?)?|h(?:oras?)?|dias?|semanas?|m[eê]s|meses|anos?)(?![\p{L}])/iu
export const paradoDaEtapa = (x: Record<string, unknown>): string | null => {
  const t = String(x.parado ?? '').trim()
  return /\p{L}/u.test(t) && (!/\d/.test(t) || TEMPO.test(t)) ? t : null
}
/** Os nomes das duas linhas, quando a pontilhada não é o mesmo dado em outra data ("Saídas" e "Entradas"). */
export const seriesDaLinha = (p: Record<string, unknown>): [string, string] | null => {
  const s = Array.isArray(p.series) ? p.series.map((x) => (typeof x === 'string' ? x.trim() : '')) : []
  return s.length >= 2 && s[0] && s[1] ? [s[0], s[1]] : null
}

export function textosDaPeca(p: Record<string, unknown>, campos: Campos): string[] {
  return Object.entries(campos).flatMap(([k, c]): string[] => {
    const v = p[k]
    if (v === undefined || v === null) return []
    if (c.tipo === 'texto') return typeof v === 'string' ? [v] : []
    if (c.solta && Array.isArray(v)) return (v as unknown[]).flat().filter((x): x is string => typeof x === 'string' && /\p{L}/u.test(x))
    if (c.de && c.tipo === 'lista' && Array.isArray(v)) return (v as Array<Record<string, unknown>>).flatMap((x) => textosDaPeca(x, c.de!))
    return c.de && typeof v === 'object' ? textosDaPeca(v as Record<string, unknown>, c.de) : []
  })
}
/** As linhas da peça, com o que elas deixaram de dizer no fim: a versão em palavras também não perde nada. */
function linhasDe(n: Peca, cercas: readonly string[]): string[] {
  const linhas = asLinhasDe(n, cercas)
  if ('m' in n || !n.t || !Object.hasOwn(CONTRATOS, n.t)) return linhas
  const dito = linhas.join('\n')
  const falta = [...new Set(textosDaPeca(n.p, CONTRATOS[n.t].props))].filter((t) => t.trim() && !dito.includes(t.trim()))
  const titulo = typeof n.p.titulo === 'string' && falta.includes(n.p.titulo) ? n.p.titulo : null
  return [...(titulo ? [`**${titulo}**`] : []), ...linhas, ...falta.filter((t) => t !== titulo).map((t) => `- ${t}`)]
}
/** `cercas`: o texto de cada bloco no lugar dele (`<cerca n={0}/>`). */
function asLinhasDe(n: Peca, cercas: readonly string[]): string[] {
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
    case 'numbers': return [...itens((x) => `${str(x.rotulo)}: ${valor(x.valor, x.formato)}${x.antes === undefined || x.antes === null ? '' : ` (${str(p.comparado) || 'comparado com'}: ${valor(x.antes, x.formato)})`}${x.meta === undefined || x.meta === null ? '' : ` (meta: ${valor(x.meta, x.formato)})`}${x.detalhe ? `. ${str(x.detalhe)}` : ''}`), ...(cita ? [cita.trim()] : [])]
    case 'stages': { const qs = quedasDasEtapas(p.dados); return [...objetos(p.dados).map((x, i) => `- ${juntar(`${str(x.nome)}${x.valor === undefined ? '' : `: ${valor(x.valor)}`}`, str(x.estado), qs[i] ? `${valor(qs[i]!.menos)} a menos que a anterior (${qs[i]!.porcento}%)` : undefined, paradoDaEtapa(x) ? `parado ${paradoDaEtapa(x)}` : undefined, str(x.significa), str(x.fazer))}`), ...(cita ? [cita.trim()] : [])] }
    case 'flow': return objetos(p.dados).map((x, i) => {
      const d = x.desvio && typeof x.desvio === 'object' ? (x.desvio as Record<string, unknown>) : null
      return `${i + 1}. ${juntar(str(x.titulo), str(x.detalhe))}${d ? ` Se ${str(d.quando) || 'sim'}: ${juntar(str(d.titulo), str(d.detalhe))}.` : ''}`
    })
    case 'timeline': return [...itens((x) => juntar(str(x.quando), str(x.titulo), x.valor !== undefined && valor(x.valor, x.formato), str(x.detalhe))), ...(cita ? [cita.trim()] : [])]
    case 'schedule': return itens((x) => `${str(x.dia)}: ${objetos(x.turnos).map((t) => `${str(t.hora)} ${(Array.isArray(t.quem) ? t.quem : [t.quem]).map(str).filter(Boolean).join(' e ') || 'ninguém'}`).join('; ')}`)
    case 'compare': return objetos(p.opcoes).map((x, i) => `- ${str(x.titulo)}${i === p.escolhida ? ' (recomendo)' : ''}: ${juntar(str(x.resumo), ...[x.pros, x.contras].map((l, k) => Array.isArray(l) && l.length > 0 && `${k ? 'contra' : 'a favor'}: ${l.map(str).join(', ')}`))}`)
    case 'simulator': {
      const campos = objetos(p.campos)
      const v = typeof p.conta === 'function' ? (p.conta as (x: object) => unknown)(Object.fromEntries(campos.map((x) => [str(x.id), x.valor]))) : null
      return [...campos.map((x) => `- ${str(x.rotulo)}: ${comUnidade((q) => valor(x.valor, q), x.formato, x.sufixo)} (${x.suposto === true ? 'suposição; ' : ''}a pessoa pode mudar)`), `- ${str(p.rotulo) || 'Resultado'}: ${valor(v, f)}${p.meta === undefined ? '' : `; meta: ${valor(p.meta, f)}`}${cita}`]
    }
    case 'bars': case 'donut': case 'funnel': return [...itens((x) => `${str(x.rotulo)}: ${valor(x.valor, f)}${x.detalhe ? ` (${str(x.detalhe)})` : ''}`), ...(cita ? [cita.trim()] : [])]
    case 'line': { const ss = seriesDaLinha(p); return [...itens((x) => `${str(x.rotulo)}: ${ss ? `${ss[0]} ` : ''}${valor(x.valor, f)}${x.antes === undefined || x.antes === null ? '' : ss ? `, ${ss[1]} ${valor(x.antes, f)}` : ` (antes: ${valor(x.antes, f)})`}`), ...(cita ? [cita.trim()] : [])] }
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
    case 'steps': return objetos(p.dados).map((x, i) => `${i + 1}. ${juntar(str(x.quando), str(x.titulo), str(x.detalhe), str(x.ganho), x.estado === 'feito' ? 'feito' : x.estado === 'pendente' ? 'falta' : undefined)}`)
    case 'calendar': return itens((x) => `dia ${str(x.dia)}: ${str(x.rotulo)}`)
    case 'people': return itens((x) => juntar(`${str(x.nome)}${x.valor === undefined ? '' : `: ${valor(x.valor, f)}`}`, str(x.detalhe)))
    case 'palette': return [...itens((x) => juntar(str(x.cor), str(x.nome), str(x.uso), typeof x.parte === 'number' && `${valor(x.parte, 'porcento')} da tela`)), ...objetos(p.fontes).map((x) => `- Fonte ${juntar(str(x.nome), str(x.uso))}`), ...(cita ? [cita.trim()] : [])]
    case 'shots': {
      const ds = objetos(p.dados)
      return ds.length ? ds.map((x) => `- ${juntar(str(x.legenda), `${str(x.arquivo) || str(p.arquivo)}${typeof x.versao === 'number' ? ` (versão ${x.versao})` : ''}`, str(x.detalhe))}`) : str(p.arquivo) ? [`- Antes e depois de ${str(p.arquivo)}`] : []
    }
    case 'record': return [
      juntar(str(p.nome), str(p.detalhe), p.exemplo === true && 'exemplo'),
      ...(Array.isArray(p.selos) && p.selos.length ? [`- ${p.selos.map(str).filter(Boolean).join(', ')}`] : []),
      ...itens((x) => `${str(x.rotulo)}: ${valor(x.valor, x.formato)}${x.detalhe ? ` (${str(x.detalhe)})` : ''}`),
      ...(cita ? [cita.trim()] : []),
    ].filter(Boolean)
    case 'slider': return [`- ${str(p.rotulo)}: ${comUnidade((q) => valor(p.valor, q), undefined, p.sufixo)} (a pessoa pode mudar)`]
    case 'choice': return [`- ${str(p.rotulo) || 'Opções'}: ${(Array.isArray(p.opcoes) ? p.opcoes : []).map((o) => str(o && typeof o === 'object' ? (o as Record<string, unknown>).rotulo : o)).join(', ')}`]
    case 'checkbox': return [`- [ ] ${str(p.rotulo)}${p.detalhe ? ` (${str(p.detalhe)})` : ''}`]
    case 'button': {
      const b = tipoDoBotao(p)
      if (b?.tipo === 'fonte') return [`- Abrir a tela da fonte ${b.fonte}`]
      if (b?.tipo === 'acao') return [`- Posso preparar, para a sua aprovação: ${dentro().join(' ') || b.pedido}`]
      if (b?.tipo === 'abrir') return [`- Abrir a tela de ${b.tela}${dentro().length ? `: ${dentro().join(' ')}` : ''}`]
      return b?.tipo === 'leitura' || b?.tipo === 'producao' ? [`- Posso fazer: ${dentro().join(' ') || b.pedido}`] : []
    }
    case 'cerca': return typeof p.n === 'number' && cercas[p.n] ? [cercas[p.n]] : []
    case 'divider': case 'icon': case MONTANDO: return []
    case 'desenho': return [`(Desenho${p.titulo ? `: ${str(p.titulo)}` : ''})`]
    case 'svg': return [`(Desenho${p.alt ? `: ${str(p.alt)}` : ''})`, ...(n.f.length ? [dentro().join(' · ')] : []), ...(cita ? [cita.trim()] : [])].filter(Boolean)
    default: return dentro()
  }
}

/** A resposta em palavras, com as contas feitas. */
export function emPalavras(c: Compilada, cercas: readonly string[] = []): string {
  return montar(c).pecas.map((p) => linhasDe(p, cercas).join('\n')).filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim()
}
/** Uma peça só, em palavras, com o nome dela em cima: o "Copiar" do menu da peça. */
export function pecaEmPalavras(n: Peca): string {
  const todas = linhasDe(n, [])
  if ('m' in n || typeof n.p.titulo !== 'string' || !n.p.titulo.trim()) return todas.join('\n')
  const periodo = typeof n.p.sub === 'string' ? n.p.sub.trim() : ''
  // O período que sobrou no fim, como item solto, vai para o lado do título.
  const linhas = todas.filter((l) => !periodo || l !== `- ${periodo}`)
  const sub = periodo && !linhas.some((l) => l.includes(periodo)) ? ` (${periodo})` : ''
  const cabeca = `**${n.p.titulo}**`
  // O título que a versão em palavras já escreve ganha o período ao lado; o que ela não escreve vem em cima.
  const i = linhas.findIndex((l) => l.startsWith(cabeca))
  return (i >= 0 ? linhas.map((l, k) => (k === i ? `${cabeca}${sub}${l.slice(cabeca.length)}` : l)) : [`${cabeca}${sub}`, ...linhas]).join('\n')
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
