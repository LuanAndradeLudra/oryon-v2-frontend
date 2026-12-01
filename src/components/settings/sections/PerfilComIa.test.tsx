/**
 * Política de Privacidade (A2): o perfil do contato com IA é opção da empresa,
 * desligada por padrão. Ligar é decisão do controlador (confirma); desligar
 * vale na hora. Grava por PATCH /organizations/current (auditado no backend).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PerfilComIa } from './PerfilComIa'
import { esquecerPerfilComIa } from '@/hooks/usePerfilComIa'

const api = vi.hoisted(() => ({
  ligado: false as boolean | undefined,
  get: vi.fn(),
  patch: vi.fn(),
}))
vi.mock('@/services/api', () => ({
  api: {
    get: (url: string) => api.get(url),
    patch: (url: string, body: unknown) => api.patch(url, body),
  },
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'admin', tenantId: 't1' } }) }))
const toast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ toast }) }))

function montar() {
  render(<MemoryRouter><PerfilComIa /></MemoryRouter>)
  return screen.findByRole('switch', { name: 'Perfil com IA' })
}

describe('Configurações › Perfil com IA', () => {
  beforeEach(() => {
    esquecerPerfilComIa()
    api.ligado = false
    api.get.mockReset().mockImplementation(async () => ({ data: { businessName: 'Clínica', aiContactProfileEnabled: api.ligado } }))
    api.patch.mockReset().mockResolvedValue({ data: {} })
    toast.mockReset()
  })

  it('mostra desligado quando a empresa não ligou (e quando o campo nem vem)', async () => {
    api.ligado = undefined
    const chave = await montar()
    expect(api.get).toHaveBeenCalledWith('/settings/company')
    expect(chave).toHaveAttribute('aria-checked', 'false')
  })

  it('avisa sobre dado de saúde', async () => {
    await montar()
    expect(screen.getByText(/pode ser dado de saúde/)).toBeInTheDocument()
  })

  it('ligar pede confirmação antes de gravar', async () => {
    const chave = await montar()
    fireEvent.click(chave)

    expect(api.patch).not.toHaveBeenCalled()
    expect(screen.getByText('Ligar o perfil com IA?')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/organizations/current', { aiContactProfileEnabled: true }))
    await waitFor(() => expect(chave).toHaveAttribute('aria-checked', 'true'))
    expect(toast).toHaveBeenCalledWith('Perfil com IA ligado.', 'success')
  })

  it('cancelar a confirmação não grava nada', async () => {
    const chave = await montar()
    fireEvent.click(chave)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(api.patch).not.toHaveBeenCalled()
    expect(chave).toHaveAttribute('aria-checked', 'false')
  })

  it('desligar grava na hora, sem confirmação', async () => {
    api.ligado = true
    const chave = await montar()
    expect(chave).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(chave)
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/organizations/current', { aiContactProfileEnabled: false }))
    await waitFor(() => expect(chave).toHaveAttribute('aria-checked', 'false'))
  })

  it('falha ao gravar: mantém o valor e avisa', async () => {
    api.patch.mockRejectedValue(new Error('500'))
    api.ligado = true
    const chave = await montar()

    fireEvent.click(chave)
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Não foi possível salvar. Tente de novo.', 'error'))
    expect(chave).toHaveAttribute('aria-checked', 'true')
  })
})
