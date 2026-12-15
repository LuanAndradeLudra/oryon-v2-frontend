import { describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { conferirPedido } from './registro'
import { criarPonte, paraConsulta, type JanelaDaCaixa, type LeitorDaPonte } from './ponte'

const PERIODO = '30d'

describe('o registro da ponte', () => {
  it('aceita as chamadas do contrato e devolve só os parâmetros permitidos', () => {
    const r = conferirPedido('valores', { metricas: ['new_contacts', 'resolution_rate', 'new_contacts'], periodo: PERIODO, comparar: 'anterior' })
    expect(r).toEqual({ ok: true, chamada: 'valores', args: { metricas: ['new_contacts', 'resolution_rate'], periodo: '30d', comparar: 'anterior' } })
    expect(conferirPedido('serie', { metrica: 'attendances', por: 'semana', periodo: { de: '2026-01-01', ate: '2026-03-31' } }).ok).toBe(true)
    expect(conferirPedido('distribuicao', { metrica: 'attendances', por: 'dia_da_semana', periodo: '7d' }).ok).toBe(true)
    expect(conferirPedido('lista', { conjunto: 'team_performance', periodo: '30d', filtros: { setor: 'a' }, ordem: '-atendimentos', limite: 10 }).ok).toBe(true)
    expect(conferirPedido('distribuicao', { metrica: 'deals', por: 'etapa', periodo: '30d', funil: 'f1' })).toMatchObject({ ok: true, args: { funil: 'f1' } })
    expect(conferirPedido('distribuicao', { metrica: 'deals', por: 'hora', periodo: '30d', funil: 'f1' })).toMatchObject({ ok: false, erro: { codigo: 'invalido' } })
    expect(conferirPedido('catalogo', undefined)).toEqual({ ok: true, chamada: 'catalogo', args: {} })
  })

  it('recusa chamada fora do registro e parâmetro desconhecido', () => {
    expect(conferirPedido('sql', { consulta: 'select 1' })).toMatchObject({ ok: false, erro: { codigo: 'invalido' } })
    expect(conferirPedido('valores', { metricas: ['a'], periodo: PERIODO, campo: 'cpf' })).toMatchObject({ ok: false, erro: { codigo: 'invalido', mensagem: expect.stringContaining('campo') } })
    expect(conferirPedido('valores', { metricas: ["x'; drop table"], periodo: PERIODO })).toMatchObject({ ok: false, erro: { codigo: 'invalido' } })
    expect(conferirPedido('serie', { metrica: 'a', por: 'hora', periodo: PERIODO })).toMatchObject({ ok: false, erro: { codigo: 'invalido' } })
    expect(conferirPedido('valores', { metricas: ['a'], periodo: { de: '2026-02-30', ate: '2026-03-01' } })).toMatchObject({ ok: false, erro: { codigo: 'invalido' } })
    expect(conferirPedido('lista', { conjunto: 'x', filtros: { f: { aninhado: 1 } } })).toMatchObject({ ok: false, erro: { codigo: 'invalido' } })
  })

  it('filtro com lista de valores é recusado (o backend só aceita um valor) e o funil aceita UUID', () => {
    expect(conferirPedido('lista', { conjunto: 'x', filtros: { setor: ['a', 'b'] } })).toMatchObject({ ok: false, erro: { codigo: 'invalido' } })
    const uuid = '3f2b8c1e-9d4a-4b7e-8a61-2c5d9e0f1a34'
    expect(conferirPedido('distribuicao', { metrica: 'deals', por: 'etapa', periodo: '30d', funil: uuid })).toMatchObject({ ok: true, args: { funil: uuid } })
    expect(conferirPedido('distribuicao', { metrica: 'deals', por: 'etapa', periodo: '30d', funil: '3f2b; drop' })).toMatchObject({ ok: false })
  })

  it('aplica os limites (métricas, período, pontos, linhas)', () => {
    const muitas = Array.from({ length: 31 }, (_, i) => `m${i}`)
    expect(conferirPedido('valores', { metricas: muitas, periodo: PERIODO })).toMatchObject({ ok: false, erro: { codigo: 'limite' } })
    expect(conferirPedido('valores', { metricas: ['a'], periodo: { de: '2025-01-01', ate: '2026-03-01' } })).toMatchObject({ ok: false, erro: { codigo: 'limite' } })
    expect(conferirPedido('serie', { metrica: 'a', por: 'dia', periodo: '90d' })).toMatchObject({ ok: false, erro: { codigo: 'limite' } })
    expect(conferirPedido('serie', { metrica: 'a', por: 'dia', periodo: '30d' }).ok).toBe(true)
    expect(conferirPedido('lista', { conjunto: 'x', limite: 51 })).toMatchObject({ ok: false, erro: { codigo: 'limite' } })
  })

  it('leva os parâmetros na query sem nome livre', () => {
    expect(paraConsulta({ metricas: ['a', 'b'], periodo: '7d', comparar: 'anterior', porUnidade: true })).toEqual({ metricas: 'a,b', periodo: '7d', comparar: 'anterior', porUnidade: 'true' })
    expect(paraConsulta({ metrica: 'a', por: 'dia', periodo: { de: '2026-01-01', ate: '2026-01-31' } })).toEqual({ metrica: 'a', por: 'dia', de: '2026-01-01', ate: '2026-01-31' })
    expect(paraConsulta({ conjunto: 'x', filtros: { s: [1] } })).toEqual({ conjunto: 'x', filtros: '{"s":[1]}' })
  })
})

describe('a ponte no app', () => {
  const CANAL = 'abcdef0123456789'
  const montar = (leitor: LeitorDaPonte) => {
    const caixa = { postMessage: vi.fn<(mensagem: unknown, destino: string) => void>() } satisfies JanelaDaCaixa
    const avisos: unknown[] = []
    const ponte = criarPonte({ janela: () => caixa, canal: CANAL, leitor, aoAviso: (a) => avisos.push(a) })
    const pedir = (id: string, chamada: unknown, args: unknown, extra: Partial<{ source: unknown; origin: string; canal: string }> = {}) =>
      ponte.receber({ source: extra.source ?? caixa, origin: extra.origin ?? 'null', data: { canal: extra.canal ?? CANAL, tipo: 'pedido', id, chamada, args } })
    const respostas = () => caixa.postMessage.mock.calls.map((c) => c[0] as { id: string; ok: boolean; dados?: unknown; erro?: { codigo: string } })
    return { caixa, ponte, pedir, respostas, avisos }
  }
  const esperar = () => new Promise((r) => setTimeout(r, 0))

  it('lê com os parâmetros conferidos e responde à caixa com o mesmo id', async () => {
    const leitor = vi.fn(async () => ({ itens: [], fonte: 'Oryon', lidoEm: '2026-12-15T12:00:00Z' }))
    const { pedir, respostas, caixa } = montar(leitor as unknown as LeitorDaPonte)
    pedir('p1', 'valores', { metricas: ['new_contacts'], periodo: '7d' })
    await esperar()
    expect(leitor).toHaveBeenCalledWith('valores', { metricas: ['new_contacts'], periodo: '7d' })
    expect(respostas()).toEqual([{ canal: CANAL, tipo: 'resposta', id: 'p1', ok: true, dados: { itens: [], fonte: 'Oryon', lidoEm: '2026-12-15T12:00:00Z' } }])
    expect(caixa.postMessage.mock.calls[0][1]).toBe('*')
  })

  it('recusa a chamada fora do registro sem ler o backend', async () => {
    const leitor = vi.fn()
    const { pedir, respostas } = montar(leitor as unknown as LeitorDaPonte)
    pedir('p1', 'apagar', { tudo: true })
    pedir('p2', 'valores', { metricas: ['a'], periodo: '7d', url: 'http://fora' })
    await esperar()
    expect(leitor).not.toHaveBeenCalled()
    expect(respostas().map((r) => [r.id, r.ok, r.erro?.codigo])).toEqual([['p1', false, 'invalido'], ['p2', false, 'invalido']])
  })

  it('ignora mensagem de outra janela, de outra origem ou de outro canal', async () => {
    const leitor = vi.fn(async () => ({}))
    const { pedir, respostas, ponte } = montar(leitor as unknown as LeitorDaPonte)
    pedir('a', 'catalogo', {}, { source: { postMessage: vi.fn() } })
    pedir('b', 'catalogo', {}, { origin: 'https://outro.site' })
    pedir('c', 'catalogo', {}, { origin: window.location.origin })
    pedir('d', 'catalogo', {}, { canal: 'ffffffffffffffff' })
    ponte.receber({ source: null, origin: 'null', data: { canal: CANAL, tipo: 'pedido', id: 'e', chamada: 'catalogo' } })
    await esperar()
    expect(leitor).not.toHaveBeenCalled()
    expect(respostas()).toEqual([])
  })

  it('traduz as falhas da leitura nos códigos da ponte', async () => {
    const erroHttp = (status: number, data: unknown = {}) => new AxiosError('x', 'ERR', undefined, undefined, { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } })
    const leitor = vi.fn()
      .mockRejectedValueOnce(erroHttp(403))
      .mockResolvedValueOnce({ erro: { codigo: 'sem_dado', mensagem: 'Sem atendimentos no período.' } })
      .mockRejectedValueOnce(erroHttp(429))
      .mockRejectedValueOnce(new Error('rede'))
    const { pedir, respostas } = montar(leitor as unknown as LeitorDaPonte)
    pedir('1', 'serie', { metrica: 'a', por: 'dia', periodo: '7d' })
    pedir('2', 'serie', { metrica: 'b', por: 'dia', periodo: '7d' })
    pedir('3', 'serie', { metrica: 'c', por: 'dia', periodo: '7d' })
    pedir('4', 'serie', { metrica: 'd', por: 'dia', periodo: '7d' })
    await esperar()
    await esperar()
    expect(respostas().map((r) => [r.id, r.erro?.codigo]).sort()).toEqual([['1', 'sem_permissao'], ['2', 'sem_dado'], ['3', 'limite'], ['4', 'falha']])
    expect(respostas().find((r) => r.id === '2')?.erro).toEqual({ codigo: 'sem_dado', mensagem: 'Sem atendimentos no período.' })
  })

  it('limita as leituras ao mesmo tempo e reaproveita o pedido igual', async () => {
    let soltar: () => void = () => undefined
    const trava = new Promise<void>((r) => { soltar = r })
    const leitor = vi.fn(async () => { await trava; return { pontos: [] } })
    const { pedir, respostas } = montar(leitor as unknown as LeitorDaPonte)
    for (let i = 0; i < 10; i++) pedir(`p${i}`, 'serie', { metrica: `m${i}`, por: 'dia', periodo: '7d' })
    pedir('igual', 'serie', { metrica: 'm0', por: 'dia', periodo: '7d' })
    await esperar()
    expect(leitor).toHaveBeenCalledTimes(8)
    expect(respostas().filter((r) => r.erro?.codigo === 'limite').map((r) => r.id)).toEqual(['p8', 'p9'])
    soltar()
    await esperar()
    await esperar()
    expect(respostas().find((r) => r.id === 'igual')).toMatchObject({ ok: true, dados: { pontos: [] } })
    expect(leitor).toHaveBeenCalledTimes(8)
  })

  it('repassa altura, erro e bloqueio da caixa, com limites', () => {
    const { ponte, avisos, caixa } = montar(vi.fn() as unknown as LeitorDaPonte)
    const avisar = (data: object) => ponte.receber({ source: caixa, origin: 'null', data: { canal: CANAL, ...data } })
    avisar({ tipo: 'altura', altura: 812.4 })
    avisar({ tipo: 'altura', altura: 9e9 })
    avisar({ tipo: 'erro', mensagem: 'x'.repeat(500) })
    avisar({ tipo: 'bloqueio', diretiva: 'connect-src' })
    expect(avisos).toEqual([
      { tipo: 'altura', altura: 813 },
      { tipo: 'altura', altura: 20_000 },
      { tipo: 'erro', mensagem: 'x'.repeat(300) },
      { tipo: 'bloqueio', diretiva: 'connect-src' },
    ])
  })

  it('desligada, não responde mais', async () => {
    const leitor = vi.fn(async () => ({}))
    const { pedir, respostas, ponte } = montar(leitor as unknown as LeitorDaPonte)
    ponte.desligar()
    pedir('p', 'catalogo', {})
    await esperar()
    expect(leitor).not.toHaveBeenCalled()
    expect(respostas()).toEqual([])
  })
})
