// O bloco em palavras, com os números: é o que o leitor de tela lê, o que "Copiar" leva e o que a pessoa vê quando um
// número não passou na conferência. Quem escreve é a tela, não o modelo.

import { textoLegivel } from '../leitorDeArtefatos'
import { numeroEmPortugues, valorEmTexto, type Formato } from '../documentos'
import { lugarDaCerca, textoDaInterface } from '../interface/palavras'
import type { InterfaceGravada } from '../interface/tipos'
import type { ResultadoDaLeitura } from './ponte'
import { semCercas } from './segmentos'
import type { BlocoDoChat, BlocoGravado, ItemDeNumeros, Medida, Periodo } from './tipos'

const dia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
export const periodoEscrito = (p: Periodo): string => (p.de === p.ate ? dia(p.de) : `${dia(p.de)} a ${dia(p.ate)}`)

/** O valor como o bloco o mostra: no máximo uma casa ("90,6%", "18,4 min"); dinheiro segue o formato do documento. */
export function valorDoBloco(v: number | null, f: Formato): string {
  if (v === null || Number.isInteger(v) || f === 'reais') return valorEmTexto(v, f)
  return `${numeroEmPortugues(v, 1).replace(/,0$/, '')}${f === 'percentual' ? '%' : f === 'minutos' ? ' min' : ''}`
}

const mesmoNome = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR')
/** De que métrica e de quando é o número lido na hora: o nome dela na Oryon (se o rótulo disser outro) e o período, ou a hora da leitura. */
export function origemDaLeitura(rotulo: string, periodo: Periodo, r: ResultadoDaLeitura | undefined, nome = r?.nome): string {
  return [nome && !mesmoNome(nome, rotulo) ? nome : '', r?.deAgora ? `agora (${r.deAgora})` : periodoEscrito(periodo)].filter(Boolean).join(' · ')
}

/** O valor para comparar: a taxa já em porcentagem. */
export const valorDe = (m: Medida): number => ('den' in m ? (m.num / m.den) * 100 : m.valor)
export const valorEscrito = (m: Medida, f: Formato): string => ('den' in m ? `${Math.round(valorDe(m))}%` : valorDoBloco(m.valor, f))
export const baseEscrita = (m: Medida): string => ('den' in m ? `${numeroEmPortugues(m.num)} de ${numeroEmPortugues(m.den)}` : '')
const medidaEscrita = (m: Medida, f: Formato) => valorEscrito(m, f) + ('den' in m ? ` (${baseEscrita(m)})` : '')

/** A variação entre duas medidas: em pontos nas taxas, em porcentagem no resto. Antes zero não tem variação. */
export function variacaoDe(antes: number, depois: number, emPontos: boolean): { valor: number; texto: string } | null {
  if (!emPontos && antes === 0) return null
  const v = emPontos ? depois - antes : ((depois - antes) / Math.abs(antes)) * 100
  const n = Math.round(v)
  return { valor: n, texto: `${n > 0 ? '+' : n < 0 ? '−' : ''}${numeroEmPortugues(Math.abs(n))}${emPontos ? ' p.p.' : '%'}` }
}

function linhaDoNumero(i: ItemDeNumeros, r?: ResultadoDaLeitura): string {
  const lido = i.leitura ? r?.valores?.[i.leitura.metrica] : undefined
  const valor = i.leitura
    ? lido?.valor == null ? 'sem valor para mostrar' : valorDoBloco(lido.valor, lido.formato)
    : i.medida ? medidaEscrita(i.medida, i.formato) : 'sem dado'
  const antes = i.leitura ? (lido?.anterior == null ? '' : ` (antes: ${valorDoBloco(lido.anterior, lido.formato)})`) : i.anterior ? ` (antes: ${medidaEscrita(i.anterior, i.formato)})` : ''
  return `- ${i.rotulo}: ${valor}${antes}${i.leitura ? ` · ${origemDaLeitura(i.rotulo, i.leitura.periodo, r, lido?.nome)}` : ''}${i.detalhe ? ` · ${i.detalhe}` : ''}`
}

/** `leituras`: o que a ponte trouxe para este bloco, na ordem dos itens (os números) ou só a primeira (os gráficos). */
export function textoDoBloco(b: BlocoDoChat, leituras: ReadonlyArray<ResultadoDaLeitura | undefined> = []): string {
  const lido = leituras[0]
  const doModelo = 'sub' in b ? b.sub : undefined
  const sub = (b.tipo === 'barras' || b.tipo === 'linha') && b.leitura ? origemDaLeitura(b.titulo, b.leitura.periodo, lido) : doModelo
  const titulo = 'titulo' in b && b.titulo ? `${b.titulo}${sub ? ` (${sub})` : ''}:` : ''
  const com = (linhas: string[]) => [...(titulo ? [titulo] : []), ...linhas].join('\n')
  const doGrafico = () => lido?.pontos?.map((p) => `- ${p.rotulo}: ${valorDoBloco(p.valor, lido.formato ?? 'numero')}`) ?? ['- sem valores para mostrar']
  switch (b.tipo) {
    case 'numeros': return com(b.itens.map((i, k) => linhaDoNumero(i, leituras[k])))
    case 'barras': return com(b.itens ? b.itens.map((i) => `- ${i.rotulo}: ${medidaEscrita(i.medida, b.formato)}`) : doGrafico())
    case 'linha': return com(b.pontos ? b.pontos.map((p) => `- ${p.rotulo}: ${valorDoBloco(p.valor, b.formato)}`) : doGrafico())
    case 'comparativo': return com(b.pares.map((p) => `- ${p.rotulo}: ${b.colunas[0]}, ${medidaEscrita(p.antes, p.formato)}; ${b.colunas[1]}, ${medidaEscrita(p.depois, p.formato)}`))
    case 'alerta': return `${b.nivel === 'grave' ? 'Alerta grave' : 'Atenção'}: ${b.titulo}. ${b.frase}`
    case 'plano': return com(b.etapas.map((e, i) => `${i + 1}. ${e.quando ? `${e.quando}: ` : ''}${e.titulo}.${e.linha ? ` ${e.linha}` : ''}${e.estimativa ? ` Estimativa: ${estimativaEscrita(e.estimativa)}.` : ''}`))
    case 'fluxo': {
      const nome = new Map(b.nos.map((n) => [n.id, n.rotulo]))
      return com(b.ligacoes.map((l) => `- ${nome.get(l.de)} → ${l.rotulo ? `(${l.rotulo}) ` : ''}${nome.get(l.para)}`))
    }
    case 'rosca': return com(b.itens.map((i) => `- ${i.rotulo}: ${medidaEscrita(i.medida, b.formato)}`))
    case 'metas': return com(b.itens.map((i) => `- ${i.rotulo}: ${medidaEscrita(i.atual, i.formato)}; meta ${i.menor ? 'até' : 'de'} ${valorDoBloco(i.meta, i.formato)}`))
    case 'mensagem': return com([b.texto, ...(b.nota ? [`(${b.nota})`] : [])])
    case 'lista': return com(b.itens.map((i, k) => `${k + 1}. ${i.rotulo}${i.detalhe ? `: ${i.detalhe}` : ''}`))
    case 'desenho': return '(Desenho na conversa do Copiloto.)'
    case 'acoes': return ['Posso fazer:', ...b.itens.map((i) => `- ${i.rotulo}`)].join('\n')
  }
}

export const estimativaEscrita = (e: { de: number; ate?: number; unidade: string }): string =>
  `${numeroEmPortugues(e.de)}${e.ate === undefined ? '' : ` a ${numeroEmPortugues(e.ate)}`} ${e.unidade}`

/** A mensagem inteira em texto (copiar a resposta, exportar a conversa): cada bloco em palavras, sem cerca nenhuma. */
export function mensagemEmTexto(m: { texto: string; blocos?: readonly BlocoGravado[]; ui?: InterfaceGravada }): string {
  const cercas: string[] = []
  let out = ''
  let de = 0
  for (const b of m.blocos ?? []) {
    const escrito = b.bloco ? textoDoBloco(b.bloco) : ''
    // Na interface, o bloco entra pelo lugar dele: uma chave no texto dele não é código.
    out += semCercas(m.texto.slice(de, b.inicio)) + (m.ui ? lugarDaCerca(cercas.push(escrito) - 1) : escrito)
    de = b.fim
  }
  out = textoLegivel(out + semCercas(m.texto.slice(de)))
  return (m.ui ? textoDaInterface(out, cercas) : out).replace(/\n{3,}/g, '\n\n')
}
