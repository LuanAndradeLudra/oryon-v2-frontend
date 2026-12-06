// NFS-e no console (ORY-80): lista de notas com erro / aguardando dados e "Emitir de novo".
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { AdminServiceInvoiceRow } from '@/services/adminBillingApi'

const { api, toast } = vi.hoisted(() => ({
  api: { listServiceInvoices: vi.fn(), reissueServiceInvoice: vi.fn() },
  toast: vi.fn(),
}))
vi.mock('@/services/adminBillingApi', async (orig) => ({
  ...(await orig<typeof import('@/services/adminBillingApi')>()),
  adminBillingApi: api,
}))
vi.mock('@/hooks/useToast', () => ({ showToast: toast }))

import { NotasFiscaisPendentes } from './NotasFiscaisPendentes'
import { SeloNotaFiscal } from './SeloNotaFiscal'

const row = (over: Partial<AdminServiceInvoiceRow> = {}): AdminServiceInvoiceRow => ({
  id: 'n1', invoiceId: 'fat-1', tenantId: 'tenant-1', companyName: 'Clínica Acme', invoiceNumber: 'INV-2026-000001',
  status: 'error', provider: 'asaas', number: null, validationCode: null, pdfUrl: null, xmlUrl: null, valueCents: 149700,
  issuedAt: null, canceledAt: null, cancelRequestedAt: null, lastError: 'Asaas: código de serviço inválido', attempts: 5,
  updatedAt: '2026-11-18T12:00:00.000Z', ...over,
})

beforeEach(() => { vi.clearAllMocks() })

describe('NotasFiscaisPendentes', () => {
  it('mostra conta, fatura, situação e motivo de cada nota', async () => {
    api.listServiceInvoices.mockResolvedValue([
      row(),
      row({ id: 'n2', invoiceId: 'fat-2', invoiceNumber: 'INV-2026-000002', status: 'waiting_data', lastError: 'Cadastro fiscal incompleto: CEP, bairro.' }),
    ])
    render(<NotasFiscaisPendentes />)
    await waitFor(() => expect(screen.getByText('Notas com erro / aguardando dados (2)')).toBeInTheDocument())
    expect(screen.getByText('Asaas: código de serviço inválido')).toBeInTheDocument()
    expect(screen.getByText('Cadastro fiscal incompleto: CEP, bairro.')).toBeInTheDocument()
    expect(screen.getByText('NF com erro')).toBeInTheDocument()
    expect(screen.getByText('NF aguardando dados')).toBeInTheDocument()
    expect(screen.getByText(/Configurações → Dados fiscais/)).toBeInTheDocument()
  })

  it('"Emitir de novo" chama o backend e recarrega a lista', async () => {
    api.listServiceInvoices.mockResolvedValueOnce([row()]).mockResolvedValueOnce([])
    api.reissueServiceInvoice.mockResolvedValue({ invoiceId: 'fat-1', queued: true })
    render(<NotasFiscaisPendentes />)
    const item = (await screen.findByText('INV-2026-000001')).closest('li')!
    fireEvent.click(within(item).getByRole('button', { name: /Emitir de novo/ }))
    await waitFor(() => expect(api.reissueServiceInvoice).toHaveBeenCalledWith('fat-1'))
    expect(toast).toHaveBeenCalledWith('Nota enviada para emissão de novo.', 'success')
    await waitFor(() => expect(screen.queryByText('INV-2026-000001')).not.toBeInTheDocument())
  })

  it('recusa do backend vira aviso com a mensagem dele', async () => {
    api.listServiceInvoices.mockResolvedValue([row()])
    api.reissueServiceInvoice.mockRejectedValue({ response: { data: { message: 'A emissão de NFS-e está desligada.' } } })
    render(<NotasFiscaisPendentes />)
    fireEvent.click(await screen.findByRole('button', { name: /Emitir de novo/ }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/desligada|Não foi possível/), 'error'))
  })

  it('sem pendência, a seção não aparece', async () => {
    api.listServiceInvoices.mockResolvedValue([])
    const { container } = render(<NotasFiscaisPendentes />)
    await waitFor(() => expect(api.listServiceInvoices).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})

describe('SeloNotaFiscal', () => {
  it('emitida mostra o número; as outras situações, o rótulo', () => {
    const { rerender } = render(<SeloNotaFiscal status="authorized" numero="321" />)
    expect(screen.getByText('NF nº 321')).toBeInTheDocument()
    rerender(<SeloNotaFiscal status="processing" />)
    expect(screen.getByText('NF em emissão')).toBeInTheDocument()
    rerender(<SeloNotaFiscal status="canceled" />)
    expect(screen.getByText('NF cancelada')).toBeInTheDocument()
  })
})
