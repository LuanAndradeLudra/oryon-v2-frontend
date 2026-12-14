import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const contar = vi.fn((seg: { filterTagIds?: string[] }) => Promise.resolve({ data: { count: seg.filterTagIds?.includes('t2') ? 40 : 120 } }))
vi.mock('@/services/api', () => ({
  tagsApi: { list: () => Promise.resolve({ data: [{ id: 't1', name: 'Retorno' }, { id: 't2', name: 'VIP' }] }) },
  stagesApi: { list: () => Promise.resolve({ data: [] }) },
  campaignsApi: {
    countSegment: (s: { filterTagIds?: string[] }) => contar(s),
    previewSegment: () => Promise.resolve({ data: { data: [{ id: 'c', displayName: 'Ana Prado', waId: '5521998765412', stage: null }] } }),
    list: () => Promise.resolve({ data: [] }),
  },
  templatesApi: { list: () => Promise.resolve({ data: [{ id: 'm', name: 'lembrete_retorno', status: 'APPROVED', category: 'MARKETING', language: 'pt_BR', body: 'Olá {{1}}, está na hora do seu retorno.', bodyVariables: ['nome'] }] }) },
}))
vi.mock('@/components/copiloto/regrasDaEmpresa', () => ({
  regrasDaEmpresaApi: { ler: () => Promise.resolve({ semDisparo: [], descontoMaximoPct: null }) },
  textoDaJanela: () => '',
}))

import { CampanhaPorIntencao } from './CampanhaPorIntencao'

describe('Campanhas · nova campanha por intenção', () => {
  it('monta os 4 passos com dados reais e o ajuste refaz só o público, com antes × depois', async () => {
    render(<MemoryRouter><CampanhaPorIntencao /></MemoryRouter>)
    const campo = screen.getByLabelText('O que você quer fazer?')
    await waitFor(() => expect(screen.getByRole('button', { name: /etiqueta Retorno/ })).toBeInTheDocument())
    fireEvent.change(campo, { target: { value: 'Convidar quem tem a etiqueta Retorno para voltar' } })
    fireEvent.click(screen.getByRole('button', { name: 'Montar plano' }))

    expect((await screen.findAllByText('120')).length).toBe(2) // público e custo
    expect(await screen.findByText('lembrete_retorno')).toBeInTheDocument()
    expect(await screen.findByText('Horário dentro das regras da empresa')).toBeInTheDocument()
    expect(screen.getAllByText('[sem dado nesta prévia]').length).toBeGreaterThan(0) // custo sem fonte

    fireEvent.change(screen.getByLabelText('Ajustar em texto'), { target: { value: 'só a etiqueta VIP' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar' }))
    expect(await screen.findByText('Antes')).toBeInTheDocument()
    expect(await screen.findByText('Depois')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByText('40').length).toBeGreaterThan(0))
    expect(screen.getByText(/Ajuste aplicado ao passo Público/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Preparar disparo' }))
    const cartao = await screen.findByRole('dialog')
    expect(within(cartao).getByText('Prévia: nada foi enviado.')).toBeInTheDocument()
  })
})
