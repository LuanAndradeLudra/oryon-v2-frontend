// UI generativa (prévia): o assistente de campanha conduzido pelo Copiloto. Sem `conducao` ele é o de
// sempre; com `conducao`, preenche os campos pelos setters da tela, pausa quando a pessoa mexe e para
// na Revisão sem enviar, agendar nem salvar nada.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const create = vi.fn()
const send = vi.fn()
vi.mock('@/services/appLogger', () => ({ appLogger: { logWizardEvent: vi.fn(), logActivity: vi.fn() } }))
vi.mock('@/services/api', () => ({
  campaignsApi: { create: (...a: unknown[]) => create(...a), send: (...a: unknown[]) => send(...a) },
  contactsApi: { list: vi.fn(async () => ({ data: { data: [], total: 0 } })) },
  templatesApi: {
    list: vi.fn(async () => ({ data: [
      { id: 't1', name: 'promo_natal', body: 'Promoção de Natal', status: 'APPROVED', category: 'MARKETING', language: 'pt_BR', bodyVariables: [] },
      { id: 't2', name: 'lembrete_retorno', body: 'Olá {{1}}, que tal marcar seu retorno?', status: 'APPROVED', category: 'MARKETING', language: 'pt_BR', bodyVariables: ['nome'] },
    ] })),
    ensureFromMeta: vi.fn(async () => ({ data: [] })),
  },
  tagsApi: { list: vi.fn(async () => ({ data: [] })) },
  whatsappNumbersApi: { list: vi.fn(async () => ({ data: [] })), listDetailed: vi.fn(async () => ({ data: [] })) },
}))
vi.mock('@/hooks/useSmartLineDefault', () => ({ useSmartLineDefault: () => ({ lineId: null }) }))
vi.mock('@/contexts/CRMConfigContext', () => ({ useCRMConfig: () => ({ stages: [], pipelines: [], fieldDefs: [] }) }))
vi.mock('@/contexts/WorkspaceNumberContext', () => ({ useWorkspaceNumber: () => ({ numbers: [], findById: () => null, refresh: vi.fn(), loading: false }) }))

import { CampaignWizard } from './CampaignWizard'
import type { ConducaoDoFluxo } from '@/components/genui/conducao'

const CONDUCAO: ConducaoDoFluxo = {
  id: 'c1',
  fim: 'Pronto para você conferir. Nada foi enviado nem agendado: o botão “Agendar campanha” é seu.',
  operacoes: [
    { op: 'preencher_fluxo', campo: 'nome', valor: 'Retorno · sem voltar há 6 meses', narracao: 'Dando nome…' },
    { op: 'preencher_fluxo', campo: 'modelo', valor: { id: 't2', nome: 'lembrete_retorno' }, narracao: 'Escolhendo o modelo…' },
    { op: 'preencher_fluxo', campo: 'passo', valor: 2, narracao: 'Indo para o público…' },
    { op: 'preencher_fluxo', campo: 'publico', valor: { tipo: 'filter', optIn: true, comConversa: true }, narracao: 'Público: quem aceita mensagens, que já conversaram…' },
    { op: 'preencher_fluxo', campo: 'passo', valor: 3, narracao: 'Indo para as variáveis…' },
    { op: 'preencher_fluxo', campo: 'variaveis', valor: [{ posicao: 1, campoDoContato: 'displayName' }], narracao: 'Preenchendo as variáveis…' },
    { op: 'preencher_fluxo', campo: 'passo', valor: 4, narracao: 'Indo para o agendamento…' },
    { op: 'preencher_fluxo', campo: 'agendamento', valor: { quando: '2026-12-15T09:00' }, narracao: 'Agendando…' },
    { op: 'preencher_fluxo', campo: 'passo', valor: 5, narracao: 'Abrindo a revisão…' },
  ],
}

beforeEach(() => {
  // Pouco movimento: a condução anda em ~90 ms por passo (o teste não espera os 300–420 ms da tela).
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }))
  create.mockReset(); send.mockReset()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('assistente de campanha · sem condução', () => {
  it('é o de sempre: nenhum Copiloto, nenhum campo destacado, nada preenchido', async () => {
    const { container } = render(<CampaignWizard open onClose={vi.fn()} onCreated={vi.fn()} />)
    const nome = await waitFor(() => screen.getByPlaceholderText('Ex: Campanha Black Friday 2026'))
    await waitFor(() => expect(screen.getByText('lembrete_retorno')).toBeInTheDocument())
    expect(nome).toHaveValue('')
    expect(container.ownerDocument.querySelector('[data-conducao-controle]')).toBeNull()
    expect(container.ownerDocument.querySelector('[data-campo-ativo]')).toBeNull()
    expect(screen.getByRole('button', { name: /Próximo/ })).toBeDisabled()
  })
})

describe('assistente de campanha · conduzido pelo Copiloto', () => {
  it('preenche nome, modelo, público, variáveis e agendamento e para na Revisão, sem criar nada', async () => {
    render(<CampaignWizard open onClose={vi.fn()} onCreated={vi.fn()} conducao={CONDUCAO} />)
    await waitFor(() => expect(screen.getByText(CONDUCAO.fim)).toBeInTheDocument(), { timeout: 4000 })
    // Revisão: o nome, o modelo e o botão de agendar, que é da pessoa.
    expect(screen.getAllByText('Retorno · sem voltar há 6 meses').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/lembrete_retorno/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Agendar campanha' })).toBeEnabled()
    expect(create).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('a pessoa mexe: a condução pausa onde está e o que ela fez vale; Continuar segue', async () => {
    render(<CampaignWizard open onClose={vi.fn()} onCreated={vi.fn()} conducao={CONDUCAO} />)
    const nome = await waitFor(() => {
      const el = screen.getByPlaceholderText('Ex: Campanha Black Friday 2026') as HTMLInputElement
      expect(el.value).toBe('Retorno · sem voltar há 6 meses')
      return el
    }, { timeout: 4000 })
    fireEvent.pointerDown(nome)
    fireEvent.change(nome, { target: { value: 'Meu nome' } })
    expect(await screen.findByText('Pausei: o que você mudou vale. Continuar?')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 400))
    // Parada no passo 1, com o nome da pessoa.
    expect(screen.getByPlaceholderText('Ex: Campanha Black Friday 2026')).toHaveValue('Meu nome')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() => expect(screen.getByText(CONDUCAO.fim)).toBeInTheDocument(), { timeout: 4000 })
    expect(screen.getAllByText('Meu nome').length).toBeGreaterThan(0)
    expect(create).not.toHaveBeenCalled()
  })
})
