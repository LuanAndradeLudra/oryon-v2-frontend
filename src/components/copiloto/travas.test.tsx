import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { MemoriaDoCopiloto } from './api'
import { ConfiguracoesDoCopiloto } from './ConfiguracoesDoCopiloto'
import { gatewayFalso } from './gatewayFalso'

/**
 * Onda 3, §8 e decisão do João (12/12): as travas da empresa (sem disparo de campanha e desconto máximo) ficam na
 * Memória do Copiloto, ao lado das regras da casa. Todos veem; só a gestão muda. Valem para o app inteiro.
 */

const backend = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), default: backend }))

afterEach(() => { vi.unstubAllGlobals(); backend.get.mockReset(); backend.put.mockReset() })

const memoria = (podeEditarEmpresa: boolean): MemoriaDoCopiloto => ({
  empresa: [], pessoa: [], podeEditarEmpresa, uso: { tokens: 1, teto: 10 }, foraDoBloco: [], instrucoesCortadas: false, instrucoesLidas: true,
})
const abrir = (podeEditarEmpresa: boolean, regras: unknown) => {
  backend.get.mockResolvedValue({ data: regras })
  gatewayFalso((c) => (c.caminho === '/memoria' ? { corpo: memoria(podeEditarEmpresa) } : { corpo: {} }))
  render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="memoria" /></MemoryRouter>)
}
const bloco = () => screen.findByRole('region', { name: 'Garantido pelo sistema' })

describe('Garantido pelo sistema, na Memória', () => {
  it('mostra as janelas sem disparo e o desconto máximo, e diz que vale para todo o app', async () => {
    abrir(false, { semDisparo: [{ dia: 5, de: '00:00', ate: '24:00' }, { dia: 1, de: '08:00', ate: '12:00' }], descontoMaximoPct: 10 })
    const b = await bloco()
    await waitFor(() => expect(b.textContent).toContain('Sem disparo às sextas'))
    expect(b.textContent).toContain('Sem disparo às segundas, das 08:00 às 12:00')
    expect(b.textContent).toContain('Desconto máximo de 10% por item')
    expect(b.textContent).toContain('Vale para todo o app, não só para o Copiloto.')
    expect(backend.get).toHaveBeenCalledWith('/regras-da-empresa')
    // Fora da gestão, só leitura.
    expect(within(b).queryByRole('button', { name: 'Mudar' })).toBeNull()
  })

  it('a gestão muda: acrescenta um dia inteiro, tira o desconto e salva as duas de uma vez', async () => {
    abrir(true, { semDisparo: [{ dia: 1, de: '08:00', ate: '12:00' }], descontoMaximoPct: 10 })
    backend.put.mockImplementation(async (_url: string, corpo: unknown) => ({ data: corpo }))
    const b = await bloco()
    fireEvent.click(await within(b).findByRole('button', { name: 'Mudar' }))
    fireEvent.click(within(b).getByRole('button', { name: 'Adicionar horário' }))
    const linhas = within(b).getAllByRole('group', { name: /Horário sem disparo/ })
    expect(linhas).toHaveLength(2)
    fireEvent.change(within(linhas[1]).getByLabelText('Dia'), { target: { value: '5' } })
    fireEvent.click(within(linhas[1]).getByLabelText('Dia inteiro'))
    fireEvent.click(within(b).getByRole('button', { name: 'Sem limite de desconto' }))
    fireEvent.click(within(b).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(backend.put).toHaveBeenCalledTimes(1))
    expect(backend.put).toHaveBeenCalledWith('/regras-da-empresa', {
      semDisparo: [{ dia: 1, de: '08:00', ate: '12:00' }, { dia: 5, de: '00:00', ate: '24:00' }],
      descontoMaximoPct: null,
    })
    await waitFor(() => expect(b.textContent).toContain('Sem disparo às sextas'))
    expect(b.textContent).toContain('Sem desconto máximo por item')
  })

  it('horário que termina antes de começar não sai da tela; o erro do backend aparece', async () => {
    abrir(true, { semDisparo: [], descontoMaximoPct: null })
    backend.put.mockRejectedValue({ response: { data: { message: 'Só a gestão muda as regras.' } } })
    const b = await bloco()
    fireEvent.click(await within(b).findByRole('button', { name: 'Mudar' }))
    fireEvent.click(within(b).getByRole('button', { name: 'Adicionar horário' }))
    const linha = within(b).getByRole('group', { name: /Horário sem disparo/ })
    fireEvent.change(within(linha).getByLabelText('De'), { target: { value: '18:00' } })
    fireEvent.change(within(linha).getByLabelText('Até'), { target: { value: '08:00' } })
    fireEvent.click(within(b).getByRole('button', { name: 'Salvar' }))
    expect(await within(b).findByText(/precisa começar antes de terminar/)).toBeTruthy()
    expect(backend.put).not.toHaveBeenCalled()
    fireEvent.change(within(linha).getByLabelText('Até'), { target: { value: '20:00' } })
    fireEvent.click(within(b).getByRole('button', { name: 'Salvar' }))
    expect(await within(b).findByText('Só a gestão muda as regras.')).toBeTruthy()
  })

  it('desconto inválido ou apagado sem querer não grava: mostra erro e não manda nada', async () => {
    abrir(true, { semDisparo: [], descontoMaximoPct: 10 })
    backend.put.mockImplementation(async (_url: string, corpo: unknown) => ({ data: corpo }))
    const b = await bloco()
    fireEvent.click(await within(b).findByRole('button', { name: 'Mudar' }))
    const campo = within(b).getByLabelText('Desconto máximo por item (%)')
    for (const torto of ['10..5', '1e', 'abc', '101', '-1', '12,345', '']) {
      fireEvent.change(campo, { target: { value: torto } })
      fireEvent.click(within(b).getByRole('button', { name: 'Salvar' }))
      expect(await within(b).findByText(/O desconto máximo vai de 0 a 100%/)).toBeTruthy()
    }
    expect(backend.put).not.toHaveBeenCalled()
    // Vírgula e ponto valem.
    fireEvent.change(campo, { target: { value: '12,5' } })
    fireEvent.click(within(b).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(backend.put).toHaveBeenCalledWith('/regras-da-empresa', { semDisparo: [], descontoMaximoPct: 12.5 }))
  })

  it('onda 6, F3: "Até o fim do dia" grava 24:00 numa janela que não é de dia inteiro, e o campo Até some', async () => {
    abrir(true, { semDisparo: [], descontoMaximoPct: null })
    backend.put.mockImplementation(async (_url: string, corpo: unknown) => ({ data: corpo }))
    const b = await bloco()
    fireEvent.click(await within(b).findByRole('button', { name: 'Mudar' }))
    fireEvent.click(within(b).getByRole('button', { name: 'Adicionar horário' }))
    const linha = within(b).getByRole('group', { name: /Horário sem disparo/ })
    fireEvent.change(within(linha).getByLabelText('De'), { target: { value: '18:00' } })
    fireEvent.click(within(linha).getByLabelText('Até o fim do dia'))
    expect(within(linha).queryByLabelText('Até')).toBeNull()
    fireEvent.click(within(b).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(backend.put).toHaveBeenCalledWith('/regras-da-empresa', { semDisparo: [{ dia: 5, de: '18:00', ate: '24:00' }], descontoMaximoPct: null }))
  })

  it('onda 6, F3: o limite é de 50 horários; na 50ª o botão de acrescentar some', async () => {
    abrir(true, { semDisparo: Array.from({ length: 49 }, () => ({ dia: 1, de: '08:00', ate: '12:00' })), descontoMaximoPct: null })
    const b = await bloco()
    fireEvent.click(await within(b).findByRole('button', { name: 'Mudar' }))
    fireEvent.click(within(b).getByRole('button', { name: 'Adicionar horário' }))
    expect(within(b).getAllByRole('group', { name: /Horário sem disparo/ })).toHaveLength(50)
    expect(within(b).queryByRole('button', { name: 'Adicionar horário' })).toBeNull()
    expect(b.textContent).toContain('50 horários')
  })

  it('onda 6, F3: 400 sem texto em português vira mensagem nossa; com texto em português, o do backend', async () => {
    abrir(true, { semDisparo: [], descontoMaximoPct: 10 })
    backend.put.mockRejectedValueOnce({ response: { status: 400, data: { message: ['semDisparo.0.ate must match /^(...)$/ regular expression'] } } })
    const b = await bloco()
    fireEvent.click(await within(b).findByRole('button', { name: 'Mudar' }))
    fireEvent.click(within(b).getByRole('button', { name: 'Salvar' }))
    expect(await within(b).findByText(/Algum horário ou o desconto não vale/)).toBeTruthy()
    backend.put.mockRejectedValueOnce({ response: { status: 400, data: { message: 'Os horários não podem se repetir.' } } })
    fireEvent.click(within(b).getByRole('button', { name: 'Salvar' }))
    expect(await within(b).findByText('Os horários não podem se repetir.')).toBeTruthy()
  })

  it('sem conseguir ler, diz isso e não inventa regra', async () => {
    backend.get.mockRejectedValue(new Error('rede'))
    gatewayFalso((c) => (c.caminho === '/memoria' ? { corpo: memoria(true) } : { corpo: {} }))
    render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="memoria" /></MemoryRouter>)
    const b = await bloco()
    expect(await within(b).findByText('Não deu para ler as regras garantidas agora.')).toBeTruthy()
    expect(within(b).queryByRole('button', { name: 'Mudar' })).toBeNull()
  })
})
