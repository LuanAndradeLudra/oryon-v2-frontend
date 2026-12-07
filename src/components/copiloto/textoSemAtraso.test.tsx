import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { EventoDaTrilha } from './api'
import { aplicarEventos, estadoVazio } from './estado'
import { Turno } from './Turno'

/** EFI-5: a resposta já chegou inteira; a tela não segura o texto (eram +6 s na mediana e +13 s no p90). */

describe('resposta ao vivo', () => {
  const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-06T17:00:00Z', ...dados })
  const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }
  const paragrafo = Array.from({ length: 400 }, (_, i) => `palavra${i}`).join(' ')
  const texto = `${paragrafo}\n\n| Canal | Atendimentos |\n|---|---|\n| IA | 293 |\n\nFim da **resposta**.`
  const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'Como foi o mês?' }), ev(2, 'mensagem', { texto })])
  const tela = (aoVivoDesde: number) => <MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={aoVivoDesde} avaliacoes={{}} acoes={acoes} /></MemoryRouter>

  it('aparece inteira no primeiro desenho, sem esqueleto e sem sair aos pedaços', () => {
    const { container } = render(tela(0))
    expect(screen.getByText(paragrafo)).toBeTruthy()
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getByText('resposta').tagName).toBe('STRONG')
    expect(container.querySelector('.c5-esqueleto')).toBeNull()
    expect(container.querySelectorAll('.c5-texto-novo')).toHaveLength(1)
  })

  it('reaberta, aparece sem transição', () => {
    const { container } = render(tela(999))
    expect(screen.getByText(paragrafo)).toBeTruthy()
    expect(container.querySelector('.c5-texto-novo')).toBeNull()
  })
})
