// O contexto de cada número (desenho v2 §16): a variação contra o período anterior e UMA frase de
// destaque por bloco. Nesta rodada a frase sai de regras sobre os números reais (sem IA); a estatística
// calcula, o texto só descreve. Funções puras, testáveis.

import { variacao } from '@/lib/snapshotDoPainel'

export type FormatoDoNumero = 'numero' | 'percentual' | 'segundos' | 'reais'

/** "maior_melhor": subir é bom (conversas resolvidas); "menor_melhor": cair é bom (tempo de resposta). */
export type Sentido = 'maior_melhor' | 'menor_melhor' | 'neutro'

export type Variacao =
  | { tipo: 'comparada'; delta: number; unidade: '%' | 'p.p.'; direcao: 'sobe' | 'desce' | 'igual'; tom: 'bom' | 'ruim' | 'neutro'; texto: string }
  | { tipo: 'sem_comparacao'; motivo: string }

const MENOS = '−'
const dec1 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })

/**
 * A variação contra o período anterior de mesma duração. Taxas: diferença em pontos percentuais.
 * Contagens, tempos e valores: %. Base zero não tem % honesto (0 → 5 não é "+∞%"): fica sem comparação,
 * a não ser que os dois sejam zero (igual). Mudança abaixo de 0,5% ou 0,1 p.p. é "igual".
 */
export function variacaoVsAnterior(
  atual: number | null,
  anterior: number | null,
  formato: FormatoDoNumero,
  sentido: Sentido,
  motivoSemAnterior = 'sem o número do período anterior',
): Variacao {
  if (atual === null) return { tipo: 'sem_comparacao', motivo: 'sem dado neste período' }
  if (anterior === null) return { tipo: 'sem_comparacao', motivo: motivoSemAnterior }
  if (formato !== 'percentual' && anterior <= 0) {
    if (atual === 0) return { tipo: 'comparada', delta: 0, unidade: '%', direcao: 'igual', tom: 'neutro', texto: 'igual' }
    return { tipo: 'sem_comparacao', motivo: 'o período anterior foi zero' }
  }
  const v = variacao(atual, anterior, formato === 'percentual' ? 'percent' : 'count')
  const delta = v.trend ?? 0
  const unidade = v.trendUnit === 'pp' ? 'p.p.' : '%'
  const limiar = unidade === 'p.p.' ? 0.1 : 0.5
  const direcao = Math.abs(delta) < limiar ? 'igual' : delta > 0 ? 'sobe' : 'desce'
  const tom = direcao === 'igual' || sentido === 'neutro' ? 'neutro'
    : (direcao === 'sobe') === (sentido === 'maior_melhor') ? 'bom' : 'ruim'
  const texto = direcao === 'igual' ? 'igual'
    : `${delta > 0 ? '+' : MENOS}${dec1(Math.abs(delta))}${unidade === 'p.p.' ? ' p.p.' : '%'}`
  return { tipo: 'comparada', delta, unidade, direcao, tom, texto }
}

/** O tempo em texto curto: "42 s", "3 min 20 s", "12 min", "1 h 05 min". */
export function formatarTempo(segundos: number): string {
  const s = Math.max(0, Math.round(segundos))
  if (s < 60) return `${s} s`
  const min = Math.floor(s / 60)
  if (min < 10) return s % 60 ? `${min} min ${s % 60} s` : `${min} min`
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return `${h} h ${String(min % 60).padStart(2, '0')} min`
}

export function formatarNumero(v: number, formato: FormatoDoNumero): string {
  switch (formato) {
    case 'percentual': return `${dec1(v)}%`
    case 'segundos': return formatarTempo(v)
    case 'reais': return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: v >= 1000 ? 0 : 2 })
    default: return Math.round(v).toLocaleString('pt-BR')
  }
}

const primeiraMaiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** A frase de destaque de um número: o que mudou, contra o quê, e se é bom ou ruim. */
export function fraseDoNumero(v: Variacao, comparadoCom: string): string {
  if (v.tipo === 'sem_comparacao') return `${primeiraMaiuscula(v.motivo)}.`
  if (v.direcao === 'igual') return `Igual ${comparadoCom}.`
  const quanto = `${dec1(Math.abs(v.delta))}${v.unidade === 'p.p.' ? ' p.p.' : '%'}`
  const verbo = v.direcao === 'sobe' ? 'Subiu' : 'Caiu'
  const juizo = v.tom === 'bom' ? ': melhor' : v.tom === 'ruim' ? ': pior' : ''
  return `${verbo} ${quanto} em relação ${comparadoCom}${juizo}.`
}

const DIAS_DA_SEMANA = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

/** O pico do mapa de calor ("terça às 10 h"), ou null quando não houve nada. Dia 0 = segunda. */
export function picoDoMapa(celulas: Array<{ day: number; hour: number; value: number }>): { dia: string; hora: number; valor: number } | null {
  let pico: { day: number; hour: number; value: number } | null = null
  for (const c of celulas) if (c.value > 0 && (!pico || c.value > pico.value)) pico = c
  return pico ? { dia: DIAS_DA_SEMANA[pico.day] ?? '—', hora: pico.hour, valor: pico.value } : null
}

export function fraseDoMapa(celulas: Array<{ day: number; hour: number; value: number }>, oQue: string): string {
  const p = picoDoMapa(celulas)
  if (!p) return `Nenhuma ${oQue} no período.`
  const total = celulas.reduce((t, c) => t + c.value, 0)
  const naHora = celulas.filter((c) => c.hour === p.hora).reduce((t, c) => t + c.value, 0)
  return `O pico é ${p.dia} às ${p.hora} h (${p.valor.toLocaleString('pt-BR')}); a faixa das ${p.hora} h concentra ${Math.round((naHora / total) * 100)}% da semana.`
}

/** A maior fatia ("42% dos negócios abertos estão em Proposta"). */
export function fraseDaRosca(fatias: Array<{ rotulo: string; valor: number }>, deQue: string): string {
  const total = fatias.reduce((t, f) => t + f.valor, 0)
  if (!total) return `Nenhum ${deQue}.`
  const maior = fatias.reduce((a, b) => (b.valor > a.valor ? b : a))
  return `${Math.round((maior.valor / total) * 100)}% dos ${deQue} estão em ${maior.rotulo}.`
}

/** O dia mais alto da série e a comparação da 2ª metade com a 1ª. */
export function fraseDaLinha(pontos: Array<{ rotulo: string; valor: number }>, oQue: string): string {
  if (!pontos.length) return `Sem ${oQue} no período.`
  const maior = pontos.reduce((a, b) => (b.valor > a.valor ? b : a))
  if (!maior.valor) return `Nenhum registro de ${oQue} no período.`
  return `O dia mais forte foi ${maior.rotulo}, com ${maior.valor.toLocaleString('pt-BR')} ${oQue}.`
}

/** Comparativo atual × anterior: o item que mais mudou de participação. */
export function fraseDoComparativo(itens: Array<{ rotulo: string; atual: number; anterior: number | null }>): string {
  const totalA = itens.reduce((t, i) => t + i.atual, 0)
  const totalB = itens.reduce((t, i) => t + (i.anterior ?? 0), 0)
  if (!totalA) return 'Nenhum atendimento no período.'
  const primeiro = itens[0]
  const pa = Math.round((primeiro.atual / totalA) * 100)
  if (!totalB || primeiro.anterior === null) return `${primeiro.rotulo}: ${pa}% dos atendimentos.`
  const pb = Math.round((primeiro.anterior / totalB) * 100)
  return pa === pb ? `${primeiro.rotulo}: ${pa}% dos atendimentos, como antes.` : `${primeiro.rotulo}: ${pa}% dos atendimentos (era ${pb}%).`
}
