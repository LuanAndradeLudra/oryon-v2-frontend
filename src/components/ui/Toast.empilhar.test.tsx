// Revisão de 02/12 (fila de suporte, ORY-139): um toast novo cobria o "Desfazer" de um
// fechamento ainda pendente. Toast com `manterVisivel` fica empilhado; os outros, como sempre.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ToastContainer } from './Toast'

describe('Toast empilhado (manterVisivel)', () => {
  it('a ação com manterVisivel continua visível e clicável quando chega um toast mais novo', () => {
    const desfazer = vi.fn()
    const onDismiss = vi.fn()
    render(<ToastContainer onDismiss={onDismiss} toasts={[
      { id: 't1', type: 'success', message: 'SUP-0001 resolvido · Corrigido', action: { label: 'Desfazer', onClick: desfazer, manterVisivel: true } },
      { id: 't2', type: 'success', message: 'Chamado atribuído a você.' },
    ]} />)
    expect(screen.getByText('SUP-0001 resolvido · Corrigido')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Chamado atribuído a você.')
    // O empilhado fica fora da região anunciada (já foi anunciado quando chegou).
    expect(screen.getByRole('status')).not.toHaveTextContent('SUP-0001')
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(desfazer).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledWith('t1')
  })

  it('dois "Desfazer" pendentes aparecem juntos, cada um com a sua ação', () => {
    render(<ToastContainer onDismiss={vi.fn()} toasts={[
      { id: 't1', type: 'success', message: 'SUP-0001 resolvido', action: { label: 'Desfazer', onClick: vi.fn(), manterVisivel: true } },
      { id: 't2', type: 'success', message: 'SUP-0002 resolvido', action: { label: 'Desfazer', onClick: vi.fn(), manterVisivel: true } },
    ]} />)
    expect(screen.getAllByRole('button', { name: 'Desfazer' })).toHaveLength(2)
  })

  it('sem manterVisivel, nada muda: só o mais novo aparece', () => {
    render(<ToastContainer onDismiss={vi.fn()} toasts={[
      { id: 't1', type: 'success', message: 'Ana entrou em Suporte.', action: { label: 'Ver no board', onClick: vi.fn() } },
      { id: 't2', type: 'info', message: 'ok' },
    ]} />)
    expect(screen.queryByText('Ana entrou em Suporte.')).toBeNull()
    expect(screen.getByText('ok')).toBeInTheDocument()
  })
})
