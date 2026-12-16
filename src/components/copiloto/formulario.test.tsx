import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { copilotoApi, type EventoDaTrilha } from './api'
import { aplicarEventos, estadoVazio } from './estado'
import { gatewayFalso } from './gatewayFalso'
import { Turno } from './Turno'

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
afterEach(() => vi.unstubAllGlobals())

const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-15T12:00:00Z', ...dados })
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }

describe('formulário na conversa (parte que não depende da biblioteca)', () => {
  it('o evento `formulario` entra no turno e não o segura', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'Crie 5 etiquetas' }), ev(2, 'formulario', { id: 'fm1', tipoNoCorpo: 'lista', recurso: 'etiquetas', dados: { itens: [] } }), ev(3, 'formulario', { id: 'fm1', tipoNoCorpo: 'lista', recurso: 'etiquetas', dados: {} })])
    expect(e.turnos[0].formularios).toHaveLength(1)
    expect(e.turnos[0].formularios![0]).toMatchObject({ id: 'fm1', tipo: 'lista', recurso: 'etiquetas' })
    expect(e.turnos[0].fim).toBeNull()
  })

  it('a conversa mostra que há um formulário, com o nome do recurso, sem iframe', () => {
    const t = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), ev(2, 'formulario', { id: 'fm1', tipoNoCorpo: 'lista', recurso: 'etiquetas', dados: {} })]).turnos[0]
    const { container } = render(<MemoryRouter><Turno t={t} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    expect(screen.getByText(/Preparei um formulário/).textContent).toContain('etiquetas')
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('a chamada do cartão vai à rota do gateway, com a ferramenta e os argumentos', async () => {
    const g = gatewayFalso(() => ({ corpo: { ok: true } }))
    await copilotoApi.chamarDoFormulario('c1', 'fm1', 'salvar_etiqueta', { nome: 'VIP' })
    expect(g.chamadas[0]).toMatchObject({ metodo: 'POST', caminho: '/conversas/c1/formularios/fm1/chamar', corpo: { ferramenta: 'salvar_etiqueta', argumentos: { nome: 'VIP' } } })
  })
})
