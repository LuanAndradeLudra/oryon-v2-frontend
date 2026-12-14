// O organizador do painel (desenho v2 §16, lacunas G1/G2/G11 da pesquisa): quem decide onde e de que
// tamanho cada bloco fica é o app, não o pedido. Cada grupo vira faixas na ordem números → gráficos →
// listas; cada faixa vira linhas equilibradas que somam exatamente as colunas (sem buraco) e, por ser
// uma linha só, todos os blocos dela têm a mesma altura.

export type Faixa = 'numero' | 'grafico' | 'lista'

export const ORDEM_DAS_FAIXAS: readonly Faixa[] = ['numero', 'grafico', 'lista']

export interface ItemDoLayout {
  id: string
  faixa: Faixa
  /** Peso relativo na linha (padrão 1): o mapa de calor pede mais largura que as metas. */
  peso?: number
  /** Pedido de posição ("em destaque"): vai primeiro na faixa e com o dobro do peso. */
  destaque?: boolean
}

export interface LinhaDoLayout {
  faixa: Faixa
  itens: Array<{ id: string; colunas: number }>
}

/** A fração mínima da largura que cada papel ocupa: 4 números, 2 gráficos ou 1 lista por linha. */
const FRACAO_MINIMA: Record<Faixa, number> = { numero: 1 / 4, grafico: 1 / 2, lista: 1 }

/** Colunas da grade pela largura disponível (o Copiloto ao lado tira largura e o painel se recompõe). */
export function colunasPara(largura: number): number {
  if (largura < 640) return 2
  if (largura < 1000) return 6
  return 12
}

/** Divide `total` em partes inteiras proporcionais aos pesos, cada uma ≥ 1, somando exatamente `total`. */
export function dividir(total: number, pesos: number[]): number[] {
  if (!pesos.length) return []
  // Mais partes que colunas não acontece no organizador (porLinha ≤ colunas); uma coluna para cada.
  if (pesos.length >= total) return pesos.map(() => 1)
  const soma = pesos.reduce((t, p) => t + p, 0)
  const brutos = pesos.map((p) => (p / soma) * total)
  const partes = brutos.map((b) => Math.max(1, Math.floor(b)))
  let falta = total - partes.reduce((t, p) => t + p, 0)
  // Maior resto primeiro; empate, o primeiro da linha.
  const ordem = brutos.map((b, i) => ({ i, resto: b - Math.floor(b) })).sort((a, b) => b.resto - a.resto || a.i - b.i)
  for (let k = 0; falta > 0; k = (k + 1) % ordem.length, falta--) partes[ordem[k].i]++
  // Passou do total (o mínimo de 1 empurrou): tira do maior.
  while (falta < 0) {
    const maior = partes.indexOf(Math.max(...partes))
    partes[maior]--
    falta++
  }
  return partes
}

/** As linhas de um grupo: faixas na ordem fixa, linhas equilibradas, cada linha soma `colunas`. */
export function comporFaixas(itens: ItemDoLayout[], colunas: number): LinhaDoLayout[] {
  const linhas: LinhaDoLayout[] = []
  for (const faixa of ORDEM_DAS_FAIXAS) {
    const daFaixa = itens.filter((i) => i.faixa === faixa)
    const lista = [...daFaixa.filter((i) => i.destaque), ...daFaixa.filter((i) => !i.destaque)]
    if (!lista.length) continue
    const minimo = Math.max(1, Math.round(colunas * FRACAO_MINIMA[faixa]))
    // No celular (2 colunas) só os números dividem a linha; gráfico e lista ocupam a linha inteira.
    const porLinha = colunas <= 2 && faixa !== 'numero' ? 1 : Math.max(1, Math.floor(colunas / minimo))
    const nLinhas = Math.ceil(lista.length / porLinha)
    // Equilibra: 5 números em linhas de 4 viram 3 + 2, não 4 + 1.
    const base = Math.floor(lista.length / nLinhas)
    const sobra = lista.length % nLinhas
    let k = 0
    for (let l = 0; l < nLinhas; l++) {
      const n = base + (l < sobra ? 1 : 0)
      const daLinha = lista.slice(k, k + n)
      k += n
      const pesos = daLinha.map((i) => (i.peso ?? 1) * (i.destaque ? 2 : 1))
      const partes = dividir(colunas, pesos)
      linhas.push({ faixa, itens: daLinha.map((i, j) => ({ id: i.id, colunas: partes[j] })) })
    }
  }
  return linhas
}
