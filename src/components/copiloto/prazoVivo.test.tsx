import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useState } from 'react'
import type { PreviaDaAcao } from './api'
import { CartaoAprovacao, RevisaoEmLote } from './CartaoAprovacao'
import { CartaoPerguntas } from './CartaoPerguntas'
import type { AprovacaoNaTela, PerguntaNaTela } from './estado'
import type { EstadoDaPrevia } from './previas'
import { textoDaEspera } from './quando'

/** Onda 6, F1 e F2: o prazo da espera é relido a cada minuto, diz que nada será feito quando vence e vale também no lote. */

afterEach(() => { vi.useRealTimers() })

// Domingo, 13/12/2026, 10h de Brasília.
const AGORA = Date.parse('2026-12-13T13:00:00.000Z')
const previa = (extra: Partial<PreviaDaAcao> = {}): PreviaDaAcao => ({
  ferramenta: 'preparar_etiqueta', titulo: 'Criar etiqueta', efeito: 'A etiqueta passa a existir.', alvo: 'VIP', campos: [], mudancas: [], texto: null, itens: null, semVolta: false, expiraEm: null, ...extra,
})
const pronta = (hash = 'h1'): EstadoDaPrevia => ({ fase: 'pronta', previas: [previa()], hash, atualizada: false })
const aberta = (extra: Partial<AprovacaoNaTela> = {}): AprovacaoNaTela => ({
  acaoId: 'a1', seq: 2, nome: 'salvar_etiqueta', entrada: {}, risco: 'low', classe: 'comum', critica: false, contaminada: false, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null, ...extra,
})
const pergunta = (extra: Partial<PerguntaNaTela> = {}): PerguntaNaTela => ({
  id: 'p1', seq: 1, rotulo: 'Antes de começar', motivo: '', entendi: [], respondida: null, rodada: null, venceEm: null,
  perguntas: [{ rotulo: 'Período', pergunta: 'Qual período?', opcoes: [{ texto: 'Mês', detalhe: '' }], varias: false }], ...extra,
} as PerguntaNaTela)

describe('o texto da espera', () => {
  it('vencido diz que nada será feito; antes disso, até quando vale', () => {
    expect(textoDaEspera('2026-12-13T12:00:00.000Z', AGORA)).toBe('O prazo venceu: nada será feito')
    expect(textoDaEspera('2026-12-13T17:00:00.000Z', AGORA)).toBe('Esperando você · vale até hoje às 14h')
    expect(textoDaEspera('ontem', AGORA)).toBeNull()
  })
})

describe('o cartão aberto relê o prazo a cada minuto', () => {
  const passar = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

  it('aprovação: vira o prazo com o cartão aberto e o texto muda', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(AGORA)
    render(<CartaoAprovacao a={aberta({ venceEm: '2026-12-13T13:03:00.000Z' })} previa={pronta()} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(screen.getByRole('region').textContent).toContain('Esperando você · vale até hoje às 10h03')
    passar(4 * 60_000)
    expect(screen.getByRole('region').textContent).toContain('O prazo venceu: nada será feito')
    expect(screen.getByRole('region').textContent).not.toContain('Esperando você')
  })

  it('aprovação: vira o dia com o cartão aberto', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(Date.parse('2026-12-14T02:58:00.000Z')) // 23h58 de domingo em Brasília
    render(<CartaoAprovacao a={aberta({ venceEm: '2026-12-14T11:00:00.000Z' })} previa={pronta()} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(screen.getByRole('region').textContent).toContain('vale até amanhã às 8h')
    passar(3 * 60_000) // 00h01 de segunda
    expect(screen.getByRole('region').textContent).toContain('vale até hoje às 8h')
  })

  it('perguntas: o mesmo', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(AGORA)
    render(<CartaoPerguntas p={pergunta({ venceEm: '2026-12-13T13:02:00.000Z' })} aoResponder={vi.fn()} />)
    expect(screen.getByRole('region').textContent).toContain('Esperando você · vale até hoje às 10h02')
    passar(3 * 60_000)
    expect(screen.getByRole('region').textContent).toContain('O prazo venceu: nada será feito')
  })
})

describe('o lote mostra o menor prazo', () => {
  function Lote({ abertas }: { abertas: AprovacaoNaTela[] }) {
    const [escolhas, setEscolhas] = useState<Record<string, boolean>>({})
    const previas = Object.fromEntries(abertas.map((a, i) => [a.acaoId, pronta(`h${i}`)]))
    return <RevisaoEmLote abertas={abertas} previas={previas} escolhas={escolhas} aoEscolher={(m) => setEscolhas((e) => ({ ...e, ...m }))} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />
  }
  it('dois prazos: vale o menor; sem prazo nenhum, nada', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(AGORA)
    const { unmount } = render(<Lote abertas={[aberta({ acaoId: 'a1', venceEm: '2026-12-14T17:00:00.000Z' }), aberta({ acaoId: 'a2', venceEm: '2026-12-13T17:00:00.000Z' })]} />)
    expect(screen.getByRole('region', { name: 'Revisão em lote' }).textContent).toContain('Esperando você · vale até hoje às 14h')
    unmount()
    render(<Lote abertas={[aberta({ acaoId: 'a1' }), aberta({ acaoId: 'a2' })]} />)
    expect(screen.getByRole('region', { name: 'Revisão em lote' }).textContent).not.toContain('Esperando você')
  })
})
