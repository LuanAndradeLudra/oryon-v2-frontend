import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { colunasPara, comporFaixas, dividir, type ItemDoLayout } from './layout'
import { reduzirCoreografia, situacaoDoPasso, useCoreografia } from './coreografia'
import { formatarTempo, fraseDaRosca, fraseDoMapa, fraseDoNumero, picoDoMapa, variacaoVsAnterior } from './variacao'

describe('organizador por faixas', () => {
  const soma = (l: { itens: Array<{ colunas: number }> }) => l.itens.reduce((t, i) => t + i.colunas, 0)

  it('põe números, depois gráficos, depois listas, seja qual for a ordem do pedido', () => {
    const itens: ItemDoLayout[] = [
      { id: 'tabela', faixa: 'lista' },
      { id: 'mapa', faixa: 'grafico' },
      { id: 'conversas', faixa: 'numero' },
      { id: 'tempo', faixa: 'numero' },
    ]
    expect(comporFaixas(itens, 12).map((l) => l.faixa)).toEqual(['numero', 'grafico', 'lista'])
  })

  it('toda linha soma as colunas: sem buraco, em qualquer largura', () => {
    const itens: ItemDoLayout[] = [
      ...['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, faixa: 'numero' as const })),
      { id: 'g1', faixa: 'grafico', peso: 2 }, { id: 'g2', faixa: 'grafico' }, { id: 'g3', faixa: 'grafico' },
      { id: 'l1', faixa: 'lista' },
    ]
    for (const colunas of [12, 6, 2]) {
      for (const linha of comporFaixas(itens, colunas)) expect(soma(linha)).toBe(colunas)
    }
  })

  it('equilibra as linhas: 5 números viram 3 + 2, não 4 + 1', () => {
    const itens = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, faixa: 'numero' as const }))
    expect(comporFaixas(itens, 12).map((l) => l.itens.map((i) => i.colunas))).toEqual([[4, 4, 4], [6, 6]])
  })

  it('respeita o peso e o pedido de destaque', () => {
    const linhas = comporFaixas([{ id: 'metas', faixa: 'grafico' }, { id: 'mapa', faixa: 'grafico', peso: 2 }], 12)
    expect(linhas[0].itens).toEqual([{ id: 'metas', colunas: 4 }, { id: 'mapa', colunas: 8 }])
    const destaque = comporFaixas([{ id: 'a', faixa: 'numero' }, { id: 'b', faixa: 'numero', destaque: true }], 12)
    expect(destaque[0].itens[0].id).toBe('b')
    expect(destaque[0].itens[0].colunas).toBeGreaterThan(destaque[0].itens[1].colunas)
  })

  it('no celular, dois números por linha e gráfico na linha inteira', () => {
    const linhas = comporFaixas([
      { id: 'a', faixa: 'numero' }, { id: 'b', faixa: 'numero' }, { id: 'c', faixa: 'numero' },
      { id: 'g', faixa: 'grafico' }, { id: 'h', faixa: 'grafico' },
    ], colunasPara(375))
    expect(linhas.map((l) => l.itens.map((i) => i.colunas))).toEqual([[1, 1], [2], [2], [2]])
  })

  it('dividir distribui o resto pelo maior resto e nunca dá zero', () => {
    expect(dividir(12, [1, 1, 1, 1, 1])).toHaveLength(5)
    expect(dividir(12, [1, 1, 1, 1, 1]).reduce((t, v) => t + v, 0)).toBe(12)
    expect(dividir(12, [10, 1]).every((v) => v >= 1)).toBe(true)
  })
})

describe('variação contra o período anterior', () => {
  it('contagem em %, com juízo pelo sentido', () => {
    const v = variacaoVsAnterior(112, 100, 'numero', 'maior_melhor')
    expect(v).toMatchObject({ tipo: 'comparada', direcao: 'sobe', tom: 'bom', texto: '+12%' })
    const t = variacaoVsAnterior(90, 120, 'segundos', 'menor_melhor')
    expect(t).toMatchObject({ direcao: 'desce', tom: 'bom', texto: '−25%' })
  })

  it('taxa em pontos percentuais', () => {
    expect(variacaoVsAnterior(38, 31.5, 'percentual', 'maior_melhor')).toMatchObject({ unidade: 'p.p.', texto: '+6,5 p.p.', tom: 'bom' })
  })

  it('sem anterior, base zero e sem dado não inventam variação', () => {
    expect(variacaoVsAnterior(5, null, 'numero', 'neutro', 'retrato de agora')).toEqual({ tipo: 'sem_comparacao', motivo: 'retrato de agora' })
    expect(variacaoVsAnterior(5, 0, 'numero', 'neutro')).toEqual({ tipo: 'sem_comparacao', motivo: 'o período anterior foi zero' })
    expect(variacaoVsAnterior(0, 0, 'numero', 'neutro')).toMatchObject({ direcao: 'igual' })
    expect(variacaoVsAnterior(null, 10, 'numero', 'neutro')).toMatchObject({ tipo: 'sem_comparacao' })
  })

  it('mudança pequena é "igual"', () => {
    expect(variacaoVsAnterior(1002, 1000, 'numero', 'maior_melhor')).toMatchObject({ direcao: 'igual', tom: 'neutro' })
  })

  it('a frase de destaque diz o que mudou, contra o quê e se é melhor', () => {
    expect(fraseDoNumero(variacaoVsAnterior(112, 100, 'numero', 'maior_melhor'), 'aos 7 dias anteriores'))
      .toBe('Subiu 12% em relação aos 7 dias anteriores: melhor.')
    expect(fraseDoNumero(variacaoVsAnterior(3, null, 'numero', 'neutro', 'retrato de agora, sem período anterior'), 'x'))
      .toBe('Retrato de agora, sem período anterior.')
  })

  it('frases dos gráficos saem dos números', () => {
    const celulas = [{ day: 1, hour: 10, value: 30 }, { day: 0, hour: 10, value: 10 }, { day: 2, hour: 15, value: 20 }]
    expect(picoDoMapa(celulas)).toEqual({ dia: 'terça', hora: 10, valor: 30 })
    expect(fraseDoMapa(celulas, 'mensagem')).toContain('terça às 10 h')
    expect(fraseDoMapa([], 'mensagem')).toBe('Nenhuma mensagem no período.')
    expect(fraseDaRosca([{ rotulo: 'Proposta', valor: 6 }, { rotulo: 'Novo', valor: 4 }], 'negócios abertos')).toBe('60% dos negócios abertos estão em Proposta.')
  })

  it('tempo em texto curto', () => {
    expect(formatarTempo(42)).toBe('42 s')
    expect(formatarTempo(200)).toBe('3 min 20 s')
    expect(formatarTempo(3900)).toBe('1 h 05 min')
  })
})

describe('coreografia passo a passo', () => {
  it('o redutor anda um passo por vez, pausa, continua e pula', () => {
    let e = reduzirCoreografia({ fase: 'fim', concluidos: 3 }, { tipo: 'tocar' }, 3)
    expect(e).toEqual({ fase: 'tocando', concluidos: 0 })
    expect(situacaoDoPasso(e, 0)).toBe('atual')
    expect(situacaoDoPasso(e, 1)).toBe('futuro')
    e = reduzirCoreografia(e, { tipo: 'concluir_passo' }, 3)
    expect(situacaoDoPasso(e, 0)).toBe('feito')
    e = reduzirCoreografia(e, { tipo: 'pausar' }, 3)
    expect(reduzirCoreografia(e, { tipo: 'concluir_passo' }, 3)).toBe(e)
    e = reduzirCoreografia(e, { tipo: 'continuar' }, 3)
    e = reduzirCoreografia(reduzirCoreografia(e, { tipo: 'concluir_passo' }, 3), { tipo: 'concluir_passo' }, 3)
    expect(e).toEqual({ fase: 'fim', concluidos: 3 })
    expect(reduzirCoreografia({ fase: 'tocando', concluidos: 1 }, { tipo: 'pular' }, 3)).toEqual({ fase: 'fim', concluidos: 3 })
  })

  describe('no tempo', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    it('cada passo espera a própria duração antes de concluir', () => {
      const passos = [{ id: 'a', duracaoMs: 1000 }, { id: 'b', duracaoMs: 1500 }]
      const { result } = renderHook(() => useCoreografia(passos))
      expect(result.current.estado.fase).toBe('fim')
      act(() => result.current.tocar())
      act(() => { vi.advanceTimersByTime(999) })
      expect(result.current.estado.concluidos).toBe(0)
      act(() => { vi.advanceTimersByTime(1) })
      expect(result.current.estado.concluidos).toBe(1)
      act(() => result.current.pausar())
      act(() => { vi.advanceTimersByTime(5000) })
      expect(result.current.estado).toEqual({ fase: 'pausada', concluidos: 1 })
      act(() => result.current.continuar())
      act(() => { vi.advanceTimersByTime(1500) })
      expect(result.current.estado).toEqual({ fase: 'fim', concluidos: 2 })
    })
  })
})
