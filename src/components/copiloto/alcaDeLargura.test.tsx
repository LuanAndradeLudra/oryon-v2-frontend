import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef } from 'react'
import { AlcaDeLargura } from './AlcaDeLargura'
import { MolduraDaFolha } from './Artefatos'

/** Auditoria de UX de 17/12, lote L2: o painel de artefatos muda de largura com mouse, dedo e teclado. */

beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks() })

function Painel({ aoMudar, aoSoltar }: { aoMudar: (l: number | null) => void; aoSoltar?: (l: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div ref={ref} data-testid="painel">
      <AlcaDeLargura alvo={ref} min={360} max={() => 900} aoMudar={aoMudar} aoSoltar={aoSoltar} rotulo="Largura do painel" />
    </div>
  )
}
const caixa = (largura: number, direita: number) => ({ width: largura, right: direita, left: direita - largura, top: 0, bottom: 800, height: 800, x: 0, y: 0, toJSON: () => ({}) } as DOMRect)
const medir = (largura: number, direita = 1440) => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return this.classList.contains('c5-conversa') ? caixa(1440, 1440) : caixa(largura, direita) })

describe('a borda que muda a largura', () => {
  it('setas alargam e estreitam (Shift dá passo maior); Home e End vão aos limites; Enter volta ao padrão', () => {
    medir(440)
    const aoMudar = vi.fn()
    const aoSoltar = vi.fn()
    render(<Painel aoMudar={aoMudar} aoSoltar={aoSoltar} />)
    const alca = screen.getByRole('separator', { name: 'Largura do painel' })
    expect(alca).toHaveAttribute('tabindex', '0')
    expect(alca).toHaveAttribute('aria-valuenow', '440')
    fireEvent.keyDown(alca, { key: 'ArrowLeft' })
    expect(aoMudar).toHaveBeenLastCalledWith(456)
    expect(aoSoltar).toHaveBeenLastCalledWith(456)
    fireEvent.keyDown(alca, { key: 'ArrowRight', shiftKey: true })
    expect(aoMudar).toHaveBeenLastCalledWith(376)
    fireEvent.keyDown(alca, { key: 'Home' })
    expect(aoMudar).toHaveBeenLastCalledWith(360)
    fireEvent.keyDown(alca, { key: 'End' })
    expect(aoMudar).toHaveBeenLastCalledWith(900)
    fireEvent.keyDown(alca, { key: 'Enter' })
    expect(aoMudar).toHaveBeenLastCalledWith(null)
  })

  it('não passa dos limites, e o duplo clique volta ao padrão', () => {
    medir(895)
    const aoMudar = vi.fn()
    render(<Painel aoMudar={aoMudar} />)
    const alca = screen.getByRole('separator')
    fireEvent.keyDown(alca, { key: 'ArrowLeft', shiftKey: true })
    expect(aoMudar).toHaveBeenLastCalledWith(900)
    fireEvent.doubleClick(alca)
    expect(aoMudar).toHaveBeenLastCalledWith(null)
  })

  it('arrastar: a largura é a distância até a borda direita; no fim, guarda; o iframe não rouba o ponteiro', () => {
    medir(440, 1400)
    const aoMudar = vi.fn()
    const aoSoltar = vi.fn()
    render(<Painel aoMudar={aoMudar} aoSoltar={aoSoltar} />)
    const alca = screen.getByRole('separator')
    fireEvent.pointerDown(alca, { button: 0, pointerId: 1, clientX: 960 })
    expect(document.documentElement).toHaveClass('c5-arrastando')
    fireEvent.pointerMove(alca, { pointerId: 1, clientX: 800 })
    expect(aoMudar).toHaveBeenLastCalledWith(600)
    fireEvent.pointerMove(alca, { pointerId: 1, clientX: 100 })
    expect(aoMudar).toHaveBeenLastCalledWith(900)
    fireEvent.pointerUp(alca, { pointerId: 1 })
    expect(aoSoltar).toHaveBeenLastCalledWith(900)
    expect(document.documentElement).not.toHaveClass('c5-arrastando')
  })
})

describe('a folha do artefato', () => {
  // A conversa inteira tem 1440 px: o painel pode ir até 75% dela.
  const moldura = (extra: { flutuante?: boolean; cheia?: boolean } = {}) => render(
    <div className="c5-conversa"><MolduraDaFolha rotulo="Arquivo: relatorio.pdf" glifo="relatorio" titulo="relatorio.pdf" subtitulo="PDF" acoes={null} rotuloFechar="Fechar" aoFechar={() => {}} {...extra}>
      <p>corpo</p>
    </MolduraDaFolha></div>,
  )

  it('ao lado da conversa tem a borda; a largura escolhida volta da próxima vez', () => {
    medir(440)
    const { unmount } = moldura()
    fireEvent.keyDown(screen.getByRole('separator', { name: 'Largura do painel: relatorio.pdf' }), { key: 'ArrowLeft', shiftKey: true })
    expect(localStorage.getItem('copiloto:largura-da-folha')).toBe('504')
    unmount()
    moldura()
    expect(screen.getByRole('region', { name: 'Arquivo: relatorio.pdf' }).style.getPropertyValue('--c5-larg-folha')).toBe('504px')
  })

  it('por cima da conversa (tela estreita) ou em largura total, não tem borda nem largura escolhida', () => {
    localStorage.setItem('copiloto:largura-da-folha', '600')
    moldura({ flutuante: true })
    expect(screen.queryByRole('separator')).toBeNull()
    expect(screen.getByRole('region').style.getPropertyValue('--c5-larg-folha')).toBe('')
    cleanup()
    moldura({ cheia: true })
    expect(screen.queryByRole('separator')).toBeNull()
  })
})
