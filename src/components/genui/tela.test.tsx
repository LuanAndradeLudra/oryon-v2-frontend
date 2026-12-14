import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { chaveDosPaineis, lerPaineis, usePaineis } from './armazenamento'
import { FONTES_FIXAS, montarBloco, type BlocoDoPainel } from './fontes'
import { aplicarOperacao, aplicarOperacoes, blocosDe, narrar, novoPainel, validarTela } from './tela'

const fonte = (id: string) => FONTES_FIXAS.find((f) => f.id === id)!
const bloco = (id: string, extra: Parameters<typeof montarBloco>[1] = { id: `b-${id}` }) => montarBloco(fonte(id), extra)!
const vazio = () => novoPainel('p1', 'Meu dia', 'u1')

describe('operações na TelaSpec', () => {
  it('adicionar, mover, configurar, renomear e remover', () => {
    const { spec, recusadas } = aplicarOperacoes(vazio(), [
      { op: 'adicionar', bloco: bloco('fila') },
      { op: 'adicionar', bloco: bloco('ia', { id: 'b-ia', periodo: 'ontem' }) },
      { op: 'mover', blocoId: 'b-ia', posicao: 0 },
      { op: 'configurar', blocoId: 'b-ia', mudancas: { periodo: 'mes', tipo: 'barras' } },
      { op: 'renomear', alvo: 'painel', titulo: 'Reunião de segunda' },
      { op: 'remover', blocoId: 'b-fila' },
    ])
    expect(recusadas).toEqual([])
    expect(spec!.titulo).toBe('Reunião de segunda')
    expect(blocosDe(spec!)).toEqual([expect.objectContaining({
      id: 'b-ia', tipo: 'barras', periodo: 'mes', titulo: 'Resolvidas pela IA · este mês',
      dados: { consulta: 'ia.porOrigem', args: { periodo: 'mes' } },
    })])
  })

  it('configurar refaz a referência dos dados pela fonte (o bloco nunca aponta para leitura errada)', () => {
    const base = aplicarOperacoes(vazio(), [{ op: 'adicionar', bloco: bloco('parados') }]).spec!
    const r = aplicarOperacao(base, { op: 'configurar', blocoId: 'b-parados', mudancas: { tipo: 'barras' } })
    expect(r.ok && blocosDe(r.spec)[0].dados).toEqual({ consulta: 'negocios.paradosPorEtapa', args: { dias: 7 } })
  })

  it('o título que a pessoa deu não muda com o período', () => {
    const { spec } = aplicarOperacoes(vazio(), [
      { op: 'adicionar', bloco: bloco('ia') },
      { op: 'renomear', alvo: 'b-ia', titulo: 'Minha IA' },
      { op: 'configurar', blocoId: 'b-ia', mudancas: { periodo: 'mes' } },
    ])
    expect(blocosDe(spec!)[0]).toMatchObject({ titulo: 'Minha IA', periodo: 'mes' })
  })

  it('recusa sem mexer: período em bloco de agora, tipo que a fonte não tem, bloco inexistente', () => {
    const base = aplicarOperacoes(vazio(), [{ op: 'adicionar', bloco: bloco('fila') }]).spec!
    expect(aplicarOperacao(base, { op: 'configurar', blocoId: 'b-fila', mudancas: { periodo: 'mes' } })).toEqual({ ok: false, motivo: '“Fila agora” é de agora: não muda com o período' })
    expect(aplicarOperacao(base, { op: 'configurar', blocoId: 'b-fila', mudancas: { tipo: 'ficha' } }).ok).toBe(false)
    expect(aplicarOperacao(base, { op: 'remover', blocoId: 'nao-existe' }).ok).toBe(false)
    expect(aplicarOperacao(null, { op: 'remover', blocoId: 'b-fila' })).toEqual({ ok: false, motivo: 'nenhum painel aberto' })
  })

  it('a narração diz o que entra, em linguagem de gente', () => {
    const b = bloco('agendamentos', { id: 'b-ag', periodo: 'ontem' })
    expect(narrar({ op: 'adicionar', bloco: b }, vazio())).toBe('Acrescentando: agendamentos de ontem…')
  })
})

describe('validador: catálogo fechado e consultas registradas', () => {
  const comBloco = (b: Partial<BlocoDoPainel>) => aplicarOperacao(vazio(), { op: 'adicionar', bloco: { ...bloco('fila'), ...b } as BlocoDoPainel })

  it('bloco fora do catálogo é recusado', () => {
    expect(comBloco({ tipo: 'html_livre' as never })).toEqual({ ok: false, motivo: 'componente fora do catálogo: html_livre' })
  })

  it('consulta fora do registro é recusada', () => {
    expect(comBloco({ dados: { consulta: 'sql.livre', args: {} } })).toEqual({ ok: false, motivo: 'leitura fora do registro: sql.livre' })
  })

  it('consulta registrada mas de outra fonte é recusada (sem número trocado de lugar)', () => {
    expect(comBloco({ dados: { consulta: 'metas.progresso' } }).ok).toBe(false)
  })

  it('validarTela tira o que não passa e mantém o resto', () => {
    const s = vazio()
    s.zonas.principal.blocos = [bloco('fila'), { ...bloco('ia'), tipo: 'script' as never }, bloco('fila')]
    const { spec, descartados } = validarTela(s)
    expect(blocosDe(spec).map((b) => b.id)).toEqual(['b-fila'])
    expect(descartados.map((d) => d.motivo)).toEqual(['componente fora do catálogo: script', 'bloco repetido'])
  })
})

describe('armazenamento: painéis, histórico e desfazer', () => {
  it('guarda por pessoa, desfaz o último passo e volta ao padrão', () => {
    localStorage.clear()
    const { result } = renderHook(() => usePaineis('u1'))
    const s1 = vazio()
    act(() => result.current.salvar(s1, { versao: 'Painel criado', desfazer: true }))
    const s2 = aplicarOperacoes(s1, [{ op: 'adicionar', bloco: bloco('fila') }]).spec!
    act(() => result.current.salvar(s2, { versao: '“Fila agora” entrou', desfazer: true }))
    expect(blocosDe(result.current.paineis[0])).toHaveLength(1)
    expect(result.current.historico('p1').map((v) => v.descricao)).toEqual(['“Fila agora” entrou', 'Painel criado'])
    expect(lerPaineis('u1').paineis).toHaveLength(1)
    expect(lerPaineis('outra-pessoa').paineis).toHaveLength(0)

    act(() => { result.current.desfazer() })
    expect(blocosDe(result.current.paineis[0])).toHaveLength(0)

    act(() => result.current.voltarAoPadrao())
    expect(result.current.paineis).toEqual([])
    act(() => { result.current.desfazer() })
    expect(result.current.paineis).toHaveLength(1)
  })

  it('a montagem do Copiloto vira UM passo de desfazer', () => {
    localStorage.clear()
    const { result } = renderHook(() => usePaineis('u1'))
    act(() => result.current.marcarPasso())
    let s = vazio()
    act(() => result.current.salvar(s))
    s = aplicarOperacoes(s, [{ op: 'adicionar', bloco: bloco('fila') }]).spec!
    act(() => result.current.salvar(s))
    s = aplicarOperacoes(s, [{ op: 'adicionar', bloco: bloco('parados') }]).spec!
    act(() => result.current.salvar(s, { versao: 'Copiloto: “Monte…”' }))
    expect(blocosDe(result.current.paineis[0])).toHaveLength(2)
    act(() => { result.current.desfazer() })
    expect(result.current.paineis).toEqual([])
  })

  it('descrição guardada com bloco fora do catálogo abre sem ele (nunca quebra a tela)', () => {
    const s = vazio()
    s.zonas.principal.blocos = [bloco('fila'), { ...bloco('ia'), dados: { consulta: 'fetch.qualquer' } }]
    localStorage.setItem(chaveDosPaineis('u2'), JSON.stringify({ versao: 2, paineis: [s, { versaoDoSchema: 1 }], historico: {} }))
    const lido = lerPaineis('u2')
    expect(lido.paineis).toHaveLength(1)
    expect(blocosDe(lido.paineis[0]).map((b) => b.id)).toEqual(['b-fila'])
  })
})
