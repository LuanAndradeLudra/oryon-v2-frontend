// O organizador híbrido do painel (§16; lacunas G1, G2 e G11 da pesquisa). Quem decide posição e
// tamanho é o app: cada grupo vira faixas na ordem números → gráficos → listas, cada linha soma
// exatamente as colunas (sem buraco) e, sendo uma linha só, os blocos dela têm a mesma altura.
//
// O pedido pode dar INTENÇÕES, e o resto se reorganiza em volta:
//   - destaque: o bloco vai primeiro na faixa, com o dobro do peso;
//   - topo: o bloco abre o grupo, numa linha antes dos números;
//   - par (lado a lado): os blocos do par dividem uma linha, no lugar da faixa do primeiro.
// No celular (2 colunas) só os números dividem a linha; o resto vai um por linha, por prioridade.

import { comporFaixas, dividir, ORDEM_DAS_FAIXAS, type ItemDoLayout } from '../direcoes/layout'
import { GRUPOS_DO_PAINEL, type Faixa, type GrupoDoPainel, type VisualDoBloco } from './fontesDoPainel'
import type { BlocoDaTela } from '../tela'

export { colunasPara } from '../direcoes/layout'

export interface LinhaDoPainel {
  /** De onde a linha veio: uma faixa, o topo do grupo ou um par lado a lado. */
  tipo: Faixa | 'topo' | 'par'
  itens: Array<{ id: string; colunas: number }>
}

export interface GrupoComposto {
  grupo: GrupoDoPainel
  titulo: string
  descricao: string
  linhas: LinhaDoPainel[]
}

/** Quanto cada representação pede de largura numa linha (o mapa e a linha no tempo pedem mais). */
const PESO_DO_VISUAL: Partial<Record<VisualDoBloco, number>> = { mapa: 2, linha: 2 }
const PESO_NO_PAR: Record<Faixa, number> = { numero: 1, grafico: 2, lista: 2 }

const porPrioridade = (a: BlocoDaTela, b: BlocoDaTela) => (a.destaque ? 0 : 1) - (b.destaque ? 0 : 1) || a.prioridade - b.prioridade

const comoItem = (b: BlocoDaTela): ItemDoLayout => ({ id: b.id, faixa: b.papel, peso: PESO_DO_VISUAL[b.visual] ?? 1, destaque: !!b.destaque })

/** As linhas de um grupo, com as intenções aplicadas. */
export function comporGrupo(blocos: BlocoDaTela[], colunas: number): LinhaDoPainel[] {
  const celular = colunas <= 2
  const ordenados = [...blocos].sort(porPrioridade)
  const linhas: LinhaDoPainel[] = []

  // Pares com pelo menos dois blocos presentes (no celular não há lado a lado: cada um segue a sua faixa).
  const membros = new Map<string, BlocoDaTela[]>()
  if (!celular) for (const b of ordenados) if (b.par) membros.set(b.par, [...(membros.get(b.par) ?? []), b])
  const pares = [...membros.values()].filter((m) => m.length >= 2)
  const noPar = new Set(pares.flat().map((b) => b.id))

  // 1. O topo do grupo.
  const topo = ordenados.filter((b) => b.topo && !noPar.has(b.id))
  if (topo.length) {
    for (const l of comporFaixas(topo.map((b) => ({ ...comoItem(b), faixa: celular ? b.papel : 'numero' })), colunas)) linhas.push({ tipo: 'topo', itens: l.itens })
  }
  const resto = ordenados.filter((b) => !b.topo && !noPar.has(b.id))

  // 2. As faixas; cada par entra no começo da faixa do seu primeiro bloco.
  for (const faixa of ORDEM_DAS_FAIXAS) {
    for (const par of pares.filter((p) => p[0].papel === faixa)) {
      const partes = dividir(colunas, par.map((b) => PESO_NO_PAR[b.papel] * (b.destaque ? 2 : 1)))
      linhas.push({ tipo: 'par', itens: par.map((b, i) => ({ id: b.id, colunas: partes[i] })) })
    }
    const daFaixa = resto.filter((b) => b.papel === faixa)
    if (daFaixa.length) for (const l of comporFaixas(daFaixa.map(comoItem), colunas)) linhas.push({ tipo: l.faixa, itens: l.itens })
  }
  return linhas
}

/** O painel inteiro: os grupos na ordem fixa, só os que têm bloco. */
export function comporPainel(blocos: BlocoDaTela[], colunas: number): GrupoComposto[] {
  return GRUPOS_DO_PAINEL
    .map((g) => ({ grupo: g.id, titulo: g.titulo, descricao: g.descricao, linhas: comporGrupo(blocos.filter((b) => b.grupo === g.id), colunas) }))
    .filter((g) => g.linhas.length > 0)
}

/** A ordem de leitura (grupo, linha, posição): a ordem em que o celular empilha e o Copiloto preenche. */
export const ordemDeLeitura = (blocos: BlocoDaTela[], colunas: number): string[] =>
  comporPainel(blocos, colunas).flatMap((g) => g.linhas.flatMap((l) => l.itens.map((i) => i.id)))
