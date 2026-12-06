/**
 * Política de Privacidade (A2): com o perfil com IA desligado na empresa, o
 * card do contato não oferece "Analisar com IA" nem "Atualizar" e diz onde
 * ligar — o link só para administrador.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AIContextCard } from './AIContextCard'
import { esquecerPerfilComIa } from '@/hooks/usePerfilComIa'
import type { Contact } from '@/types'

const estado = vi.hoisted(() => ({ ligado: false, role: 'admin' }))
const generateAiProfile = vi.hoisted(() => vi.fn())
vi.mock('@/services/api', () => ({
  api: { get: vi.fn(async () => ({ data: { aiContactProfileEnabled: estado.ligado } })) },
  contactsApi: { generateAiProfile: (id: string) => generateAiProfile(id) },
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: estado.role, tenantId: 't1' } }) }))

const semPerfil = { id: 'k1', aiUpdatedAt: null } as unknown as Contact
const comPerfil = { id: 'k1', aiUpdatedAt: '2026-11-01T10:00:00Z', aiSummary: 'Quer marcar retorno.' } as unknown as Contact

function montar(contact: Contact) {
  render(<MemoryRouter><AIContextCard contact={contact} /></MemoryRouter>)
}

describe('AIContextCard · opção "Perfil com IA" da empresa', () => {
  beforeEach(() => {
    esquecerPerfilComIa()
    estado.ligado = false
    estado.role = 'admin'
    generateAiProfile.mockReset()
  })

  it('desligada: sem botão de analisar; admin vê o link para ligar', async () => {
    montar(semPerfil)
    expect(await screen.findByText(/Perfil com IA desligado nesta empresa/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Analisar com IA/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Ligar em Configurações' })).toHaveAttribute(
      'href', expect.stringContaining('/settings/ai-contact-profile'),
    )
  })

  it('desligada, atendente: explica sem o link', async () => {
    estado.role = 'agent'
    montar(semPerfil)
    expect(await screen.findByText(/Um administrador pode ligar em Configurações/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('desligada com perfil antigo: o perfil continua visível, sem "Atualizar"', async () => {
    montar(comPerfil)
    fireEvent.click(screen.getByText('IA contextual'))
    expect(await screen.findByText('Quer marcar retorno.')).toBeInTheDocument()
    expect(screen.getByText(/Perfil com IA desligado nesta empresa/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Atualizar/ })).toBeNull()
  })

  it('ligada: oferece "Analisar com IA"', async () => {
    estado.ligado = true
    montar(semPerfil)
    expect(await screen.findByRole('button', { name: /Analisar com IA/ })).toBeInTheDocument()
    expect(screen.queryByText(/Perfil com IA desligado/)).toBeNull()
  })

  it('backend recusa com 403 (opção desligada depois): passa a mostrar o aviso', async () => {
    estado.ligado = true
    generateAiProfile.mockRejectedValue({ response: { status: 403 } })
    montar(semPerfil)

    fireEvent.click(await screen.findByRole('button', { name: /Analisar com IA/ }))

    await waitFor(() => expect(screen.getByText(/Perfil com IA desligado nesta empresa/)).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /Analisar com IA/ })).toBeNull()
  })
})
