import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { copilotoApi, type PreviaDaAcao } from './api'
import { CartaoAprovacao } from './CartaoAprovacao'
import type { AprovacaoNaTela } from './estado'
import { revisar } from './revisarNosTestes'
import { lerPreviaParaAprovar, usePrevias, type EstadoDaPrevia } from './previas'

/**
 * Onda 3: a prévia que o gateway renova (§2.7) e relê antes de `validaAte` (§2.8), as regras da empresa que ela
 * respeita (§8) e a lista de quem entra, item por item (§9.1).
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

const previa = (extra: Partial<PreviaDaAcao> = {}): PreviaDaAcao => ({
  ferramenta: 'preparar_disparo_de_campanha', titulo: 'Disparar a campanha Retorno', efeito: 'A campanha sai agora.', alvo: null,
  campos: [], mudancas: [], texto: null, itens: null, semVolta: true, expiraEm: null, ...extra,
})
const corpo = (hash: string, extra: Record<string, unknown> = {}, p: Partial<PreviaDaAcao> = {}) => ({ previas: [previa(p)], completa: true, hash, renovada: false, mudou: false, ...extra })
const acao = (): AprovacaoNaTela => ({
  acaoId: 'a1', seq: 2, nome: 'confirmar_acao', entrada: { acao: 'Disparar' }, risco: 'critical', classe: 'paciente', critica: true, contaminada: false, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null,
})
const cartao = (p: EstadoDaPrevia) => { render(<CartaoAprovacao a={acao()} previa={p} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />); revisar() }

describe('a prévia renovada', () => {
  it('lê renovada, mudou e validaAte do gateway', () => {
    const p = lerPreviaParaAprovar(corpo('h2', { renovada: true, mudou: true, validaAte: '2026-12-13T13:10:00.000Z' }))
    expect(p).toMatchObject({ fase: 'pronta', renovada: { mudou: true }, validaAte: Date.parse('2026-12-13T13:10:00.000Z') })
    const comum = lerPreviaParaAprovar(corpo('h1'))
    expect('renovada' in comum || 'validaAte' in comum).toBe(false)
  })

  it('renovada sem mudança: "Atualizei os detalhes: nada mudou."', () => {
    cartao({ ...lerPreviaParaAprovar(corpo('h2', { renovada: true, mudou: false })) })
    expect(screen.getByText('Atualizei os detalhes: nada mudou.')).toBeTruthy()
  })

  it('renovada com mudança: pede para conferir antes de confirmar (aprovar, na ação comum)', () => {
    cartao({ ...lerPreviaParaAprovar(corpo('h2', { renovada: true, mudou: true })) })
    expect(screen.getByText('Mudou desde a primeira prévia: confira antes de confirmar.')).toBeTruthy()
    expect(screen.queryByText(/Os detalhes foram atualizados agora/)).toBeNull()
  })

  it('relê 30 s antes de validaAte, em silêncio; a renovação aparece com o hash novo', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(Date.parse('2026-12-13T13:00:00.000Z'))
    const ler = vi.spyOn(copilotoApi, 'previa')
      .mockResolvedValueOnce(corpo('h1', { validaAte: '2026-12-13T13:05:00.000Z' }))
      .mockResolvedValueOnce(corpo('h2', { renovada: true, mudou: false, validaAte: '2026-12-13T13:15:00.000Z' }))
    const { result } = renderHook(() => usePrevias('c1', ['a1']))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(result.current.previas.a1).toMatchObject({ fase: 'pronta', hash: 'h1' })
    await act(async () => { await vi.advanceTimersByTimeAsync(4 * 60_000 + 29_000) })
    expect(ler).toHaveBeenCalledTimes(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    expect(ler).toHaveBeenCalledTimes(2)
    expect(result.current.previas.a1).toMatchObject({ fase: 'pronta', hash: 'h2', renovada: { mudou: false } })
  })

  it('a releitura com o mesmo hash guarda o validaAte novo e não relê sem parar no fim do prazo do token', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(Date.parse('2026-12-13T13:00:00.000Z'))
    // O token vence às 13:05: a releitura de 13:04:30 devolve o mesmo prazo, e a próxima só vem depois dele.
    const ler = vi.spyOn(copilotoApi, 'previa').mockResolvedValue(corpo('h1', { validaAte: '2026-12-13T13:05:00.000Z' }))
    renderHook(() => usePrevias('c1', ['a1']))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    await act(async () => { await vi.advanceTimersByTimeAsync(4 * 60_000 + 31_000) })
    expect(ler).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect(ler).toHaveBeenCalledTimes(2)
    // 13:05:00, a releitura de 5 em 5 minutos; 13:05:01, a do prazo. Depois, nada até a próxima volta de 5 minutos.
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(ler).toHaveBeenCalledTimes(4)
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(ler).toHaveBeenCalledTimes(4)
  })
})

describe('as regras da empresa na prévia', () => {
  it('mostra "Respeita: …" de cada regra', () => {
    cartao(lerPreviaParaAprovar(corpo('h1', {}, { regras: [{ texto: 'Respeita: sem disparo às sextas', respeitada: true }] })))
    const regras = screen.getByRole('list', { name: 'Regras da empresa' })
    expect(regras.textContent).toContain('Respeita: sem disparo às sextas')
  })

  it('regras tortas tiram o botão de aprovar', () => {
    expect(lerPreviaParaAprovar(corpo('h1', {}, { regras: [{ texto: 1 }] as never })).fase).toBe('incompleta')
    expect(lerPreviaParaAprovar(corpo('h1', {}, { itens: { total: 1, amostra: [], lista: [{ nome: 2 }] } as never })).fase).toBe('incompleta')
  })
})

describe('a lista completa de quem entra', () => {
  it('lote de 50: a amostra fica à vista e "Ver os 50" abre os 50, com o detalhe', () => {
    const lista = Array.from({ length: 50 }, (_, i) => ({ nome: `Pessoa ${i + 1}`, detalhe: i === 49 ? 'Etapa Retorno' : null }))
    cartao(lerPreviaParaAprovar(corpo('h1', {}, { itens: { total: 50, amostra: lista.slice(0, 3).map((x) => x.nome), lista } })))
    expect(screen.getByText(/e mais 47/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ver os 50' }))
    const itens = within(screen.getByRole('list', { name: 'Todos os itens' })).getAllByRole('listitem')
    expect(itens).toHaveLength(50)
    expect(itens[49].textContent).toContain('Pessoa 50')
    expect(itens[49].textContent).toContain('Etapa Retorno')
  })

  it('acima de 200, diz quantos ficaram de fora da lista', async () => {
    const lista = Array.from({ length: 200 }, (_, i) => ({ nome: `P${i}`, detalhe: null }))
    cartao(lerPreviaParaAprovar(corpo('h1', {}, { itens: { total: 230, amostra: ['P0'], lista } })))
    fireEvent.click(screen.getByRole('button', { name: 'Ver os 200' }))
    await waitFor(() => expect(screen.getByText('E mais 30 que não cabem nesta lista.')).toBeTruthy())
  })
})
