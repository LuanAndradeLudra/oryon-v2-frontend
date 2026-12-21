import { describe, expect, it } from 'vitest'
import type { EventoDaTrilha } from './api'
import {
  csvDaTabela, lerBloco, lerDocumento, lerHistorico, lerNumeroEscrito, maisNova, MAX_BLOCOS, MAX_ITENS, MAX_LINHAS_DA_TABELA, numeroEmPortugues, planilhasDoDocumento,
  textoLimpo, valorCurto, valorEmTexto, variacaoEmTexto, type BlocoEditavel,
} from './documentos'
import { conteudoDoRascunho, rascunhoDoBloco } from './edicaoDeBloco'
import { aplicarEventos, estadoVazio } from './estado'

/** Onda 6, §4 (QUA-9): o documento em blocos: a leitura que não aceita menos que o contrato, os textos e a planilha. */

const DOC = '11111111-1111-4111-8111-111111111111'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const documento = (extra: Record<string, unknown> = {}, blocos: unknown[] = [{ id: id(1), tipo: 'titulo', texto: 'Resumo da semana', nivel: 1 }]) => ({
  documentoId: DOC, versao: 1, baseVersao: null, autor: 'copiloto', titulo: 'Resumo da semana', blocos, deFora: false, ...extra,
})

describe('a leitura do documento', () => {
  it('lê o documento do contrato e deixa de fora o que não é dele', () => {
    const d = lerDocumento(documento({}, [{ id: id(1), tipo: 'titulo', texto: 'Resumo', nivel: 1, selo: 'conferido' }, { id: id(2), tipo: 'numero', titulo: 'Atendimentos', valor: 402, anterior: 365, formato: 'numero', selo: 'com_ressalva', semFonte: ['402'] }]))!
    expect(d.versao).toBe(1)
    expect(d.blocos.map((b) => b.tipo)).toEqual(['titulo', 'numero'])
    expect(d.blocos[1].selo).toBe('com_ressalva')
    expect(d.blocos[1].semFonte).toEqual(['402'])
    expect(lerDocumento({ ...documento(), documentoId: 'nao-e-id' })).toBeNull()
    expect(lerDocumento({ ...documento(), versao: 0 })).toBeNull()
    expect(lerDocumento({ ...documento(), blocos: 'x' })).toBeNull()
    expect(lerDocumento(null)).toBeNull()
  })

  it('bloco fora do contrato vira "ilegível": não some em silêncio', () => {
    const d = lerDocumento(documento({}, [{ id: id(1), tipo: 'titulo', texto: 'Ok', nivel: 1 }, { id: id(2), tipo: 'inventado' }, null, { tipo: 'paragrafo', texto: 'sem id' }, { id: id(3), tipo: 'tabela', titulo: 'T', colunas: [], linhas: [] }]))!
    expect(d.blocos.map((b) => b.tipo)).toEqual(['titulo', 'ilegivel', 'ilegivel', 'ilegivel', 'ilegivel'])
  })

  it('sem dado é nulo, nunca zero; número que não é número também', () => {
    const b = lerBloco({ id: id(1), tipo: 'linha', titulo: 'x', formato: 'numero', itens: [{ rotulo: 'a', valor: null }, { rotulo: 'b', valor: '12' }, { rotulo: 'c', valor: Infinity }, { rotulo: 'd', valor: 0 }] })
    expect(b.tipo === 'linha' && b.itens.map((i) => i.valor)).toEqual([null, null, null, 0])
  })

  it('tira caractere invisível e de direção do que vem de fora, e mantém a quebra de linha', () => {
    expect(textoLimpo('ocupada‮olá​\u0007x', 50)).toBe('ocupadaoláx')
    const p = lerBloco({ id: id(1), tipo: 'paragrafo', texto: 'linha 1\nlinha‮ 2' })
    expect(p.tipo === 'paragrafo' && p.texto).toBe('linha 1\nlinha 2')
  })

  it('põe teto em tudo: blocos, itens, linhas, colunas, células do mapa e tamanho do texto', () => {
    const muitos = Array.from({ length: MAX_BLOCOS + 40 }, (_, i) => ({ id: id(i + 1), tipo: 'paragrafo', texto: 'x' }))
    expect(lerDocumento(documento({}, muitos))!.blocos).toHaveLength(MAX_BLOCOS)
    const grafico = lerBloco({ id: id(1), tipo: 'barras', titulo: 'g', formato: 'numero', itens: Array.from({ length: 500 }, (_, i) => ({ rotulo: `i${i}`, valor: i })) })
    expect(grafico.tipo === 'barras' && grafico.itens).toHaveLength(MAX_ITENS)
    const tabela = lerBloco({ id: id(1), tipo: 'tabela', titulo: 't', colunas: Array.from({ length: 40 }, (_, i) => `c${i}`), linhas: Array.from({ length: 900 }, () => ['a']) })
    expect(tabela.tipo === 'tabela' && [tabela.colunas.length, tabela.linhas.length]).toEqual([12, MAX_LINHAS_DA_TABELA])
    const mapa = lerBloco({ id: id(1), tipo: 'mapa', titulo: 'm', celulas: [{ dia: 0, hora: 0, valor: 1 }, { dia: 0, hora: 0, valor: 2 }, { dia: 9, hora: 1, valor: 3 }, { dia: 6, hora: 23, valor: null }] })
    expect(mapa.tipo === 'mapa' && mapa.celulas).toEqual([{ dia: 0, hora: 0, valor: 1 }, { dia: 6, hora: 23, valor: null }])
    const longo = lerBloco({ id: id(1), tipo: 'paragrafo', texto: 'a'.repeat(100_000) })
    expect(longo.tipo === 'paragrafo' && longo.texto.length).toBe(4_000)
  })

  it('linha da tabela de outro tamanho que as colunas é completada: a tabela nunca desalinha', () => {
    const t = lerBloco({ id: id(1), tipo: 'tabela', titulo: 't', colunas: ['a', 'b'], linhas: [['x'], ['1', 2, 3]] })
    expect(t.tipo === 'tabela' && t.linhas).toEqual([['x', null], ['1', 2]])
  })

  it('o histórico vem da versão mais nova para a mais velha, sem entrada torta', () => {
    const h = lerHistorico([{ versao: 1, baseVersao: null, autor: 'copiloto', criadoEm: '2026-12-17T12:00:00Z' }, { versao: 'x' }, { versao: 3, baseVersao: 2, autor: 'pessoa', criadoEm: '' }, { versao: 2, baseVersao: 1, autor: 'copiloto', criadoEm: '' }])
    expect(h.map((v) => v.versao)).toEqual([3, 2, 1])
    expect(h[0]).toMatchObject({ autor: 'pessoa', baseVersao: 2 })
  })

  it('maisNova fica com a versão maior e o turno do cartão', () => {
    const a = lerDocumento(documento({ versao: 2 }), 7)!
    const b = lerDocumento(documento({ versao: 3 }), 0)!
    expect(maisNova(a, b)).toMatchObject({ versao: 3, turnoSeq: 7 })
    expect(maisNova(b, a).versao).toBe(3)
    expect(maisNova(a, null)).toBe(a)
  })
})

describe('o documento na trilha da conversa', () => {
  const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-17T12:00:00Z', ...dados })

  it('fica a versão mais nova; evento velho ou repetido não a desfaz; o cartão fica no turno em que nasceu', () => {
    const e = aplicarEventos(estadoVazio(), [
      ev(1, 'turno', { pedido: 'Faça o resumo' }),
      ev(2, 'documento', documento({ versao: 1 })),
      ev(3, 'fim_turno', { motivo: 'end_turn' }),
      ev(4, 'turno', { pedido: 'Outra coisa' }),
      ev(5, 'documento', documento({ versao: 2, autor: 'pessoa', baseVersao: 1 })),
      ev(6, 'documento', documento({ versao: 1 })),
    ])
    expect(e.documentos).toHaveLength(1)
    expect(e.documentos![0]).toMatchObject({ versao: 2, autor: 'pessoa', turnoSeq: 1 })
  })

  it('o `tipo` do corpo não apaga o nome do evento, e evento torto não entra', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), ev(2, 'documento', { ...documento(), blocos: 'torto' }), ev(3, 'documento', { ...documento({ documentoId: id(9) }) })])
    expect(e.documentos?.map((d) => d.documentoId)).toEqual([id(9)])
  })
})

describe('números e textos em português', () => {
  it('formata o valor pelo formato do bloco; sem dado não é zero', () => {
    expect(valorEmTexto(1234.5, 'reais')).toBe('R$ 1.234,50')
    expect(valorEmTexto(12, 'percentual')).toBe('12%')
    expect(valorEmTexto(3, 'minutos')).toBe('3 min')
    expect(valorEmTexto(0, 'numero')).toBe('0')
    expect(valorEmTexto(null, 'reais')).toBe('Sem dado')
    expect(numeroEmPortugues(-1234567)).toBe('-1.234.567')
  })

  it('eixo curto e variação', () => {
    expect(valorCurto(1_200_000, 'numero')).toBe('1,2 mi')
    expect(valorCurto(15_000, 'reais')).toBe('R$ 15 mil')
    expect(variacaoEmTexto(110, 100)).toBe('+10%')
    expect(variacaoEmTexto(90, 100)).toBe('-10%')
    expect(variacaoEmTexto(5, 0)).toBe('')
    expect(variacaoEmTexto(null, 3)).toBe('')
  })

  it('lê o número como a pessoa escreve', () => {
    expect(lerNumeroEscrito('1.234,5')).toBe(1234.5)
    expect(lerNumeroEscrito('12')).toBe(12)
    expect(lerNumeroEscrito('-3,2')).toBe(-3.2)
    expect(lerNumeroEscrito('R$ 10,00')).toBe(10)
    expect(lerNumeroEscrito('')).toBeNull()
    expect(lerNumeroEscrito('abc')).toBe('invalido')
    expect(lerNumeroEscrito('1,2,3')).toBe('invalido')
  })
})

describe('a planilha (CSV): uma por tabela', () => {
  it('ponto e vírgula, BOM, vírgula decimal, nulo vazio, aspas quando precisa', () => {
    const csv = csvDaTabela(['Dia', 'Valor (R$)', 'Obs'], [['Seg', 1234.5, 'ok; "bom"'], ['Ter', null, 'linha\ndois'], ['Qua', 0.1, '']])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toBe('﻿Dia;Valor (R$);Obs\r\nSeg;1234,5;"ok; ""bom"""\r\nTer;;"linha\ndois"\r\nQua;0,1;\r\n')
  })

  it('célula de texto que o Excel leria como fórmula leva um apóstrofo na frente; número negativo não', () => {
    const csv = csvDaTabela(['=SOMA(A1)', 'b'], [['=1+1', -5], ['+55 21', '@cmd'], ['-x', '\tsorrateiro'], ['normal', 0]])
    expect(csv).toContain("'=SOMA(A1);b")
    expect(csv).toContain("'=1+1;-5")
    expect(csv).toContain("'+55 21;'@cmd")
    expect(csv).toContain("'-x;'\tsorrateiro")
    expect(csv).toContain('normal;0')
  })

  it('o documento dá uma planilha por tabela, na ordem', () => {
    const d = lerDocumento(documento({}, [
      { id: id(1), tipo: 'tabela', titulo: 'Por dia', colunas: ['Dia', 'N'], linhas: [['seg', 3]] },
      { id: id(2), tipo: 'paragrafo', texto: 'x' },
      { id: id(3), tipo: 'tabela', titulo: 'Por canal', colunas: ['Canal'], linhas: [['site']] },
    ]))!
    const p = planilhasDoDocumento(d)
    expect(p.map((x) => x.titulo)).toEqual(['Por dia', 'Por canal'])
    expect(p[0].csv).toContain('seg;3')
  })
})

describe('editar um bloco', () => {
  const lido = (b: unknown) => lerBloco(b) as BlocoEditavel

  it('texto vira conteúdo; vazio não passa', () => {
    const b = lido({ id: id(1), tipo: 'paragrafo', texto: 'Antes' })
    const r = rascunhoDoBloco(b)
    expect(conteudoDoRascunho(b, { ...r, campos: { texto: '  Depois  ' } })).toEqual({ ok: true, conteudo: { tipo: 'paragrafo', texto: 'Depois' } })
    expect(conteudoDoRascunho(b, { ...r, campos: { texto: '  ' } })).toEqual({ ok: false, erro: 'Preencha o texto.' })
  })

  it('número em português; vazio é "sem dado"; texto que não é número volta com o motivo', () => {
    const b = lido({ id: id(1), tipo: 'numero', titulo: 'Receita', valor: 10, anterior: 8, formato: 'reais', detalhe: 'no mês' })
    const r = rascunhoDoBloco(b)
    expect(r.campos.valor).toBe('10')
    const ok = conteudoDoRascunho(b, { ...r, campos: { ...r.campos, valor: '1.234,5', anterior: '' } })
    expect(ok).toEqual({ ok: true, conteudo: { tipo: 'numero', titulo: 'Receita', valor: 1234.5, anterior: null, formato: 'reais', detalhe: 'no mês' } })
    const mau = conteudoDoRascunho(b, { ...r, campos: { ...r.campos, valor: 'muito' } })
    expect(mau.ok === false && mau.erro).toContain('“muito” não é um número')
  })

  it('metas pedem a meta; tabela guarda número como número e texto como texto', () => {
    const m = lido({ id: id(1), tipo: 'metas', titulo: 'Metas', formato: 'numero', itens: [{ rotulo: 'A', valor: 5, meta: 10 }] })
    const rm = rascunhoDoBloco(m)
    expect(conteudoDoRascunho(m, { ...rm, itens: [{ rotulo: 'A', valor: '5', meta: '' }] })).toEqual({ ok: false, erro: 'Diga a meta do item 1.' })
    const t = lido({ id: id(2), tipo: 'tabela', titulo: 'T', colunas: ['a', 'b'], linhas: [['x', 2], ['y', null]] })
    const rt = rascunhoDoBloco(t)
    expect(rt.linhas).toEqual([['x', '2'], ['y', '']])
    expect(conteudoDoRascunho(t, { ...rt, linhas: [['novo', '3,5'], ['y', '']] })).toMatchObject({ ok: true, conteudo: { linhas: [['novo', 3.5], ['y', null]] } })
  })
})

describe('os blocos paleta e imagem', () => {
  it('paleta: hex #rrggbb em maiúsculas, cor torta sai, até 24, e sem nenhuma cor boa o bloco é ilegível', () => {
    const b = lerBloco({ id: id(1), tipo: 'paleta', titulo: 'Cores', cores: [{ hex: '#0f766e', nome: 'Verde', uso: 'Botões' }, { hex: 'verde', nome: 'x', uso: '' }, { hex: '#12345', nome: 'y', uso: '' }] })
    expect(b).toMatchObject({ tipo: 'paleta', cores: [{ hex: '#0F766E', nome: 'Verde', uso: 'Botões' }] })
    const muitas = lerBloco({ id: id(2), tipo: 'paleta', titulo: 'Cores', cores: Array.from({ length: 30 }, () => ({ hex: '#000000', nome: 'p', uso: 'u' })) })
    expect(muitas.tipo === 'paleta' && muitas.cores).toHaveLength(24)
    expect(lerBloco({ id: id(3), tipo: 'paleta', titulo: 'Cores', cores: [{ hex: 'azul' }] }).tipo).toBe('ilegivel')
  })

  it('paleta: o editor recusa código fora de #rrggbb', () => {
    const b = lerBloco({ id: id(1), tipo: 'paleta', titulo: 'Cores', cores: [{ hex: '#0f766e', nome: 'Verde', uso: '' }] }) as BlocoEditavel
    const r = rascunhoDoBloco(b)
    expect(conteudoDoRascunho(b, { ...r, itens: [{ hex: '#GGGGGG', nome: 'a', uso: '' }] }).ok).toBe(false)
    expect(conteudoDoRascunho(b, { ...r, itens: [] }).ok).toBe(false)
  })

  it('imagem: a captura precisa ser um id; sem ele o bloco é ilegível', () => {
    expect(lerBloco({ id: id(1), tipo: 'imagem', titulo: 'T', captura: id(7), legenda: 'L' })).toMatchObject({ tipo: 'imagem', captura: id(7), legenda: 'L' })
    expect(lerBloco({ id: id(1), tipo: 'imagem', titulo: 'T', captura: '../x', legenda: 'L' }).tipo).toBe('ilegivel')
  })
})
