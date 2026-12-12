import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { copilotoApi, type EventoDaTrilha } from './api'
import { fecharAviso, lerAvisos } from './avisos'
import { aplicarEventos, estadoVazio } from './estado'
import { Turno, type AcoesDoTurno } from './Turno'

/** QUA-5 e contrato da onda 1, §8: motivo no "Não útil", nota que muda e obrigado só depois de gravar. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))

const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-06T17:00:00Z', ...dados })
const { turnos: [t] } = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'Como foi?' }), ev(2, 'mensagem', { texto: 'Bem.' }), ev(3, 'fim_turno', { motivo: 'end_turn' })])
const tela = (avaliar: AcoesDoTurno['avaliar'], avaliacoes: Record<number, 'boa' | 'ruim'> = {}) => (
  <MemoryRouter><Turno t={t} ultimo aoVivoDesde={999} avaliacoes={avaliacoes} acoes={{ decidir: vi.fn(), responder: vi.fn(), avaliar, repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }} /></MemoryRouter>
)
const util = () => screen.getByRole('button', { name: 'Resposta útil' }) as HTMLButtonElement
const naoUtil = () => screen.getByRole('button', { name: 'Resposta não foi útil' }) as HTMLButtonElement
const avisos = () => lerAvisos().map((a) => a.texto)

beforeEach(() => lerAvisos().forEach((a) => fecharAviso(a.id)))
afterEach(() => vi.restoreAllMocks())

describe('avaliar a resposta', () => {
  it('agradece só depois de gravar', async () => {
    let gravar = () => {}
    const avaliar = vi.fn(() => new Promise<void>((r) => { gravar = r }))
    render(tela(avaliar))
    fireEvent.click(util())
    expect(avaliar).toHaveBeenCalledWith(2, 'boa', undefined)
    await Promise.resolve()
    expect(avisos()).toEqual([])
    gravar()
    await waitFor(() => expect(avisos()).toEqual(['Obrigado pelo retorno']))
  })

  it('não gravou: diz que não deu, não agradece e deixa tentar de novo', async () => {
    const avaliar = vi.fn(async () => { throw new Error('rede') })
    render(tela(avaliar))
    fireEvent.click(naoUtil())
    await waitFor(() => expect(avisos()).toEqual(['Não consegui registrar a avaliação. Tente de novo.']))
    expect(screen.queryByRole('group', { name: 'O que não ajudou?' })).toBeNull()
    expect(naoUtil().disabled).toBe(false)
  })

  it('"Não útil" grava na hora e pergunta o motivo; o motivo e o comentário vão num segundo envio', async () => {
    const avaliar = vi.fn(async () => {})
    render(tela(avaliar))
    fireEvent.click(naoUtil())
    await screen.findByRole('group', { name: 'O que não ajudou?' })
    expect(avaliar).toHaveBeenCalledWith(2, 'ruim', undefined)
    expect(avisos()).toEqual([])
    expect(screen.getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['Número errado', 'Não respondeu o que pedi', 'Difícil de entender', 'Outro motivo'])
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Número errado' }))
    expect((screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Número errado' }))
    fireEvent.change(screen.getByRole('textbox', { name: /Quer contar mais/ }), { target: { value: '  Eram 458  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(avisos()).toEqual(['Obrigado pelo retorno']))
    expect(avaliar).toHaveBeenLastCalledWith(2, 'ruim', { motivo: 'numero_errado', comentario: 'Eram 458' })
    expect(screen.queryByRole('group', { name: 'O que não ajudou?' })).toBeNull()
    expect(document.activeElement).toBe(naoUtil())
  })

  it('o motivo não gravou: o que a pessoa escreveu continua lá', async () => {
    const avaliar = vi.fn<AcoesDoTurno['avaliar']>().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('rede'))
    render(tela(avaliar))
    fireEvent.click(naoUtil())
    const campo = await screen.findByRole('textbox', { name: /Quer contar mais/ })
    fireEvent.change(campo, { target: { value: 'Eram 458' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(avisos()).toEqual(['Não consegui registrar a avaliação. Tente de novo.']))
    expect((screen.getByRole('textbox', { name: /Quer contar mais/ }) as HTMLTextAreaElement).value).toBe('Eram 458')
  })

  it('dá para mudar a nota; repetir a mesma não grava de novo', async () => {
    const avaliar = vi.fn(async () => {})
    const { rerender } = render(tela(avaliar, { 2: 'boa' }))
    expect(util().getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(util())
    expect(avaliar).not.toHaveBeenCalled()
    fireEvent.click(naoUtil())
    await screen.findByRole('group', { name: 'O que não ajudou?' })
    expect(avaliar).toHaveBeenCalledWith(2, 'ruim', undefined)
    rerender(tela(avaliar, { 2: 'ruim' }))
    expect(naoUtil().getAttribute('aria-pressed')).toBe('true')
    // Mudou de ideia com a pergunta aberta: a pergunta some.
    fireEvent.click(util())
    await waitFor(() => expect(avaliar).toHaveBeenLastCalledWith(2, 'boa', undefined))
    await waitFor(() => expect(screen.queryByRole('group', { name: 'O que não ajudou?' })).toBeNull())
  })

  it('já avaliada como não útil: o botão abre de novo a pergunta, sem gravar outra nota; Esc fecha', () => {
    const avaliar = vi.fn(async () => {})
    render(tela(avaliar, { 2: 'ruim' }))
    fireEvent.click(naoUtil())
    const grupo = screen.getByRole('group', { name: 'O que não ajudou?' })
    expect(avaliar).not.toHaveBeenCalled()
    fireEvent.keyDown(grupo, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'O que não ajudou?' })).toBeNull()
  })

  it('a última nota da trilha é a que vale', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), ev(2, 'mensagem', { texto: 'y' }), ev(3, 'avaliacao', { alvoSeq: 2, nota: 'ruim', motivo: 'outro' }), ev(4, 'avaliacao', { alvoSeq: 2, nota: 'boa' })])
    expect(e.avaliacoes).toEqual({ 2: 'boa' })
  })

  it('o que vai para o gateway', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{"ok":true}', { status: 201 }))
    await copilotoApi.avaliar('c1', 2, 'ruim', { motivo: 'nao_respondeu', comentario: 'faltou a campanha' })
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ seq: 2, nota: 'ruim', motivo: 'nao_respondeu', comentario: 'faltou a campanha' })
  })
})
