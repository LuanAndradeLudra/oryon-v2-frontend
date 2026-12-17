import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AvisosDoCopiloto } from './AvisosDoCopiloto'
import { quandoCurto, resumoDosLigados, type AvisosDaPessoa } from './textosDosAvisos'

const { get, put } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/services/api', () => ({ api: { get, put } }))

const BASE: AvisosDaPessoa = {
  horario: { texto: 'seg a sáb, das 7h às 19h (Brasília)', provisorio: true },
  limitePorDia: 6,
  avisos: [
    {
      tipo: 'fila_sla',
      titulo: 'Fila acima da meta',
      quando: 'Nos horários escolhidos, de segunda a sábado.',
      ativa: false,
      parametros: { horarios: ['10:00', '14:00', '16:00'], acimaDaMeta: 5, semDono: 10 },
      proximaEm: null,
    },
    {
      tipo: 'higiene',
      titulo: 'Higiene da conta',
      quando: 'Todo dia 5, às 9h.',
      ativa: true,
      parametros: { itensMinimos: 5 },
      proximaEm: '2026-12-07T12:00:00.000Z',
    },
  ],
}

describe('Avisos do Copiloto (ORY-199)', () => {
  beforeEach(() => {
    get.mockReset()
    put.mockReset()
  })

  it('mostra como funciona, o horário provisório e o resumo do que está ligado', async () => {
    get.mockResolvedValue({ data: BASE })
    render(<AvisosDoCopiloto />)
    expect(await screen.findByText('Como funciona')).toBeTruthy()
    expect(screen.getByText(/Esse horário é provisório/)).toBeTruthy()
    expect(screen.getByTestId('resumo-dos-avisos').textContent).toBe('Ligados agora: Higiene da conta.')
    expect(screen.getByText(/Próxima conferência: seg, 07\/12 às 09:00/)).toBeTruthy()
  })

  it('ligar um aviso salva na hora; o erro do servidor aparece em português', async () => {
    get.mockResolvedValue({ data: BASE })
    put.mockResolvedValueOnce({
      data: { ...BASE, avisos: [{ ...BASE.avisos[0], ativa: true }, BASE.avisos[1]] },
    })
    render(<AvisosDoCopiloto />)
    fireEvent.click(await screen.findByLabelText('Ligar o aviso Fila acima da meta'))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/copiloto/avisos/fila_sla', { ativa: true }))
    expect(await screen.findByLabelText('Conversas acima da meta')).toBeTruthy()

    put.mockRejectedValueOnce({ response: { data: { message: 'O limite de conversas acima da meta vai de 1 a 200.' } } })
    fireEvent.change(screen.getByLabelText('Conversas acima da meta'), { target: { value: '500' } })
    fireEvent.click(screen.getByText('Salvar'))
    expect(await screen.findByText('O limite de conversas acima da meta vai de 1 a 200.')).toBeTruthy()
  })

  it('textos auxiliares', () => {
    expect(resumoDosLigados([])).toMatch(/Nenhum aviso ligado/)
    expect(resumoDosLigados([{ ...BASE.avisos[0], ativa: true }])).toBe('Ligados agora: Fila acima da meta (10h, 14h, 16h).')
    expect(quandoCurto('2026-12-02T17:00:00.000Z')).toBe('qua, 02/12 às 14:00')
  })
})

describe('Avisos "terminei" e "preciso de você" (onda 5, §3.3)', () => {
  it('a tela diz quando eles chegam, com o exemplo, e manda ligar em Notificações', async () => {
    get.mockResolvedValue({ data: BASE })
    render(<AvisosDoCopiloto />)
    const bloco = await screen.findByTestId('avisos-da-conversa')
    expect(bloco.textContent).toContain('O Copiloto terminou')
    expect(bloco.textContent).toContain('O Copiloto espera sua decisão')
    expect(bloco.textContent).toContain('você não está com a conversa aberta')
    expect(screen.getByText(/Ligue ou desligue em Notificações/)).toBeTruthy()
  })
})
