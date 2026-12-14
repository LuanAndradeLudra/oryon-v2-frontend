import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const DIA = 86_400_000
const agora = Date.now()

const api = vi.hoisted(() => ({
  contactsList: vi.fn(),
  templatesList: vi.fn(),
  campaignsList: vi.fn(),
  countSegment: vi.fn(),
  previewSegment: vi.fn(),
  create: vi.fn(),
  send: vi.fn(),
  update: vi.fn(),
  tagsList: vi.fn(),
}))

vi.mock('@/services/api', () => ({
  contactsApi: { list: api.contactsList },
  templatesApi: { list: api.templatesList },
  campaignsApi: { list: api.campaignsList, countSegment: api.countSegment, previewSegment: api.previewSegment, create: api.create, send: api.send, update: api.update },
  tagsApi: { list: api.tagsList },
  api: { get: vi.fn() },
}))
vi.mock('@/components/copiloto/regrasDaEmpresa', () => ({
  regrasDaEmpresaApi: { ler: vi.fn(async () => ({ semDisparo: [], descontoMaximoPct: null })) },
  textoDaJanela: () => 'janela',
}))
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }))
// A IA fora do ar: o pedido cai nas regras (a política está em interpretadorComIA.test.ts).
vi.mock('@/components/copiloto/api', () => ({ copilotoApi: { interpretarTela: vi.fn(async () => { throw Object.assign(new Error('fora'), { status: 0 }) }) } }))

import { CampanhaComCopiloto } from './CampanhaComCopiloto'

const modelos = [
  { id: 't-promo', name: 'promo_black_friday', body: 'Ofertas para {{1}} só hoje', status: 'APPROVED', category: 'MARKETING', bodyVariables: ['nome'], updatedAt: '2026-12-10' },
  { id: 't-retorno', name: 'retorno_consulta', body: 'Olá {{1}}, sentimos sua falta! Que tal voltar?', status: 'APPROVED', category: 'MARKETING', bodyVariables: ['nome do paciente'], updatedAt: '2026-01-01', whatsappNumberId: 'linha-1' },
]
const contatos = [
  { id: 'c1', displayName: 'Ana Ferreira', waId: '5521999990001', lastContactedAt: new Date(agora - 200 * DIA).toISOString() },
  { id: 'c2', displayName: 'Bruno Lima', waId: '5521999990002', lastContactedAt: new Date(agora - 120 * DIA).toISOString() },
  { id: 'c3', displayName: 'Caio Reis', waId: '5521999990003', lastContactedAt: new Date(agora - 5 * DIA).toISOString() },
]

function pedir(texto: string) {
  fireEvent.change(screen.getByLabelText('Pedido ao Copiloto'), { target: { value: texto } })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar o pedido' }))
}

describe('campanha montada pelo Copiloto (fluxo novo, não o modal)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.contactsList.mockResolvedValue({ data: { data: contatos, total: 3 } })
    api.templatesList.mockResolvedValue({ data: modelos })
    api.campaignsList.mockResolvedValue({ data: [] })
    api.tagsList.mockResolvedValue({ data: [] })
    api.create.mockResolvedValue({ data: { id: 'camp-1', name: 'Reativação', status: 'draft' } })
  })

  it('monta seção por seção sem gravar nada; o rascunho só é criado pelo clique, pela API de criar, sem agendar', async () => {
    render(<MemoryRouter><CampanhaComCopiloto minimoDaSecao={0} /></MemoryRouter>)
    pedir('Campanha para quem não conversa com a gente há 90 dias, convidando para voltar. Terça de manhã.')

    const salvar = await screen.findByRole('button', { name: 'Salvar como rascunho' })
    await waitFor(() => expect(salvar).toBeEnabled())
    // Público real (só quem não conversa há mais de 90 dias), mascarado; modelo pelo assunto.
    expect(screen.getByText('Ana F.')).toBeInTheDocument()
    expect(screen.queryByText('Caio R.')).not.toBeInTheDocument()
    expect((screen.getByLabelText('Modelo aprovado') as HTMLSelectElement).value).toBe('t-retorno')
    expect(screen.getByText(/Olá Ana, sentimos sua falta/)).toBeInTheDocument()
    // Nada foi criado, agendado nem disparado até aqui.
    expect(api.create).not.toHaveBeenCalled()
    expect(api.send).not.toHaveBeenCalled()
    expect(api.update).not.toHaveBeenCalled()

    fireEvent.click(salvar)
    await screen.findByText(/Rascunho salvo/)
    expect(api.create).toHaveBeenCalledTimes(1)
    const dto = api.create.mock.calls[0][0]
    expect(dto).toEqual({
      name: expect.stringMatching(/^Reativação 90 dias/),
      templateId: 't-retorno',
      segment: { type: 'manual', contactIds: ['c1', 'c2'] },
      variableMappings: [{ position: 1, variableName: 'nome do paciente', source: 'contact_field', contactField: 'displayName' }],
      whatsappNumberId: 'linha-1',
    })
    expect(dto).not.toHaveProperty('scheduledAt')
    expect(api.send).not.toHaveBeenCalled()
  })

  it('sem modelo sobre o assunto, o Copiloto diz isso e não escolhe o mais recente; sem modelo não salva', async () => {
    render(<MemoryRouter><CampanhaComCopiloto minimoDaSecao={0} /></MemoryRouter>)
    pedir('Campanha para todos que aceitam mensagens sobre o aniversário da clínica, amanhã às 10h')
    api.countSegment.mockResolvedValue({ data: { count: 40 } })
    api.previewSegment.mockResolvedValue({ data: { data: [{ id: 'c9', displayName: 'Dora Souza', waId: '5521988887777', stage: 'novo' }] } })
    await screen.findByText(/Nenhum modelo aprovado fala de/)
    expect((screen.getByLabelText('Modelo aprovado') as HTMLSelectElement).value).toBe('')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar como rascunho' })).toBeDisabled())
    expect(api.create).not.toHaveBeenCalled()
  })
})
