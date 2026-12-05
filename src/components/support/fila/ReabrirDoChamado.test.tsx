// Revisão de 02/12 — "Reabrir" no painel do chamado: só o encerramento feito pela equipe
// (sem resposta, ou a ocorrência interna); motivo opcional; 409 recarrega como as outras ações.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ChamadoDaEquipe } from '@/types/support'

const { reabrir, toast } = vi.hoisted(() => ({ reabrir: vi.fn(), toast: vi.fn() }))
vi.mock('@/services/supportApi', () => ({ adminSupportApi: { reabrir } }))
vi.mock('@/hooks/useToast', () => ({ showToast: toast }))

import { ReabrirDoChamado, podeReabrir } from './ReabrirDoChamado'

const chamado = (extra: Partial<ChamadoDaEquipe> = {}) =>
  ({ id: 'c1', numero: 'SUP-0001', kind: 'sup', status: 'closed', version: 7, encerramento: { motivo: 'engano', duplicadoDe: null }, ...extra }) as ChamadoDaEquipe

beforeEach(() => vi.clearAllMocks())

describe('podeReabrir', () => {
  it('mostra no encerrado sem resposta pela equipe e na ocorrência interna encerrada', () => {
    expect(podeReabrir(chamado())).toBe(true)
    expect(podeReabrir(chamado({ kind: 'oco', encerramento: null }))).toBe(true)
  })
  it('não mostra no que a empresa encerrou, no resolvido nem no aberto', () => {
    expect(podeReabrir(chamado({ encerramento: null }))).toBe(false)
    expect(podeReabrir(chamado({ status: 'resolved', encerramento: null }))).toBe(false)
    expect(podeReabrir(chamado({ kind: 'oco', status: 'triaged', encerramento: null }))).toBe(false)
  })
})

describe('ReabrirDoChamado', () => {
  function montar(c = chamado()) {
    const onAtualizar = vi.fn()
    const onRecarregar = vi.fn()
    render(<ReabrirDoChamado c={c} onAtualizar={onAtualizar} onRecarregar={onRecarregar} />)
    fireEvent.click(screen.getByRole('button', { name: /Reabrir/ }))
    return { onAtualizar, onRecarregar }
  }

  it('confirma com o motivo, manda a versão da tela, atualiza o chamado e avisa', async () => {
    const novo = chamado({ status: 'triaged', encerramento: null, version: 8 })
    reabrir.mockResolvedValue(novo)
    const { onAtualizar } = montar()
    expect(screen.getByText('A empresa verá este motivo no histórico.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Motivo da reabertura'), { target: { value: '  Encerrado por engano  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))
    await waitFor(() => expect(onAtualizar).toHaveBeenCalledWith(novo))
    expect(reabrir).toHaveBeenCalledWith('c1', { version: 7, motivo: 'Encerrado por engano' })
    expect(toast).toHaveBeenCalledWith('Chamado reaberto', 'success')
  })

  it('sem motivo, não manda o campo; Cancelar volta ao botão sem chamar a API', async () => {
    reabrir.mockResolvedValue(chamado({ status: 'triaged', encerramento: null }))
    montar(chamado({ kind: 'oco', encerramento: null }))
    expect(screen.getByText('O motivo fica no histórico interno.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(reabrir).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Reabrir/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))
    await waitFor(() => expect(reabrir).toHaveBeenCalledWith('c1', { version: 7 }))
  })

  it('409: mostra o erro e recarrega o chamado', async () => {
    reabrir.mockRejectedValue({ response: { status: 409, data: { message: 'O chamado mudou. Recarregue.' } } })
    const { onAtualizar, onRecarregar } = montar()
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))
    await waitFor(() => expect(onRecarregar).toHaveBeenCalled())
    expect(toast).toHaveBeenCalledWith('O chamado mudou. Recarregue.', 'error')
    expect(onAtualizar).not.toHaveBeenCalled()
  })

  it('400: mostra a mensagem do servidor e não recarrega', async () => {
    const msg = 'Só o encerramento feito pela equipe sem resposta volta por aqui; o que a empresa encerrou, só ela reabre.'
    reabrir.mockRejectedValue({ response: { status: 400, data: { message: msg } } })
    const { onRecarregar } = montar()
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith(msg, 'error'))
    expect(onRecarregar).not.toHaveBeenCalled()
  })
})
