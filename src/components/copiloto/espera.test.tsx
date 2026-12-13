import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ApagarConversa } from './ApagarConversa'
import { Conversa } from './Conversa'
import { aplicarEventos, estadoVazio } from './estado'
import { gatewayFalso } from './gatewayFalso'
import { prazoDaEspera } from './quando'

/**
 * Onda 3, §2 (pacote 1.6): o turno espera a pessoa, com prazo. O cartão diz até quando vale, em linguagem de gente;
 * na espera a caixa oferece Cancelar; a espera que venceu diz que nada foi feito e oferece Retomar.
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

// Domingo, 13/12/2026, 10h de Brasília.
const AGORA = Date.parse('2026-12-13T13:00:00.000Z')

describe('o prazo da espera em linguagem de gente (horário de Brasília)', () => {
  it.each([
    ['2026-12-13T17:00:00.000Z', 'vale até hoje às 14h'],
    ['2026-12-14T17:30:00.000Z', 'vale até amanhã às 14h30'],
    ['2026-12-16T21:00:00.000Z', 'vale até quarta às 18h'],
    ['2026-12-20T13:00:00.000Z', 'vale até 20/12 às 10h'],
    // 05h UTC de segunda é 02h de segunda em Brasília: o dia conta pelo calendário de lá.
    ['2026-12-14T05:00:00.000Z', 'vale até amanhã às 2h'],
  ])('%s → %s', (venceEm, texto) => {
    expect(prazoDaEspera(venceEm, AGORA)).toBe(texto)
  })

  it('passou do prazo ou data torta', () => {
    expect(prazoDaEspera('2026-12-13T12:00:00.000Z', AGORA)).toBe('o prazo venceu')
    expect(prazoDaEspera('ontem', AGORA)).toBeNull()
  })
})

describe('na conversa', () => {
  const abrir = (estado: Record<string, unknown> = {}) => {
    const g = gatewayFalso((c) => {
      if (c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
      if (c.caminho.endsWith('/previa')) return { status: 500, corpo: {} }
      if (c.caminho === '/conversas/c1' && c.metodo === 'GET') return { corpo: { modo: 'perguntar', nivel: 'auto', espera: null, ...estado } }
      if (c.caminho.endsWith('/pedidos')) return { corpo: { classe: 'pergunta', agente: 'rapido' } }
      return { corpo: {} }
    })
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
    return g
  }
  const pergunta = (extra: Record<string, unknown> = {}) => ['pergunta', {
    id: 'p1', rotulo: 'Antes de começar', motivo: '', perguntas: [{ rotulo: 'Período', pergunta: 'Qual período?', opcoes: [{ texto: 'Mês', detalhe: '' }], varias: false }], ...extra,
  }] as [string, Record<string, unknown>]

  it('a pergunta diz até quando espera, e a caixa troca o enviar por Cancelar, que para a espera', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(AGORA)
    const g = abrir()
    await g.emitir(['turno', { pedido: 'Como foi o mês?' }], pergunta({ venceEm: '2026-12-14T17:00:00.000Z' }))
    const cartao = await screen.findByRole('region', { name: /Perguntas/ })
    expect(cartao.textContent).toContain('Esperando você · vale até amanhã às 14h')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(g.de('POST', '/conversas/c1/parar')).toHaveLength(1))
  })

  it('cartão de antes da onda 3 (sem venceEm no evento): usa o prazo da espera que o GET da conversa trouxe', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(AGORA)
    const g = abrir({ espera: { tipo: 'aprovacao', desde: '2026-12-13T12:00:00.000Z', venceEm: '2026-12-13T19:00:00.000Z' } })
    await g.emitir(['turno', { pedido: 'Mude a etiqueta' }], ['aprovacao', { acaoId: 'a1', nome: 'salvar_etiqueta', entrada: { nome: 'VIP' }, risco: 'low' }])
    expect((await screen.findByRole('region', { name: /Aprovação/ })).textContent).toContain('Esperando você · vale até hoje às 16h')
  })

  it('o Cancelar que falhou (cofre fora do ar) diz o que houve', async () => {
    const g = gatewayFalso((c) => {
      if (c.caminho.endsWith('/parar')) return { status: 503, corpo: { error: 'Não deu agora. Tente de novo em instantes.', codigo: 'tente_de_novo' } }
      if (c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
      return { corpo: { modo: 'perguntar', nivel: 'auto' } }
    })
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
    await g.emitir(['turno', { pedido: 'Como foi o mês?' }], pergunta())
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('Não deu agora. Tente de novo em instantes.')).toBeTruthy()
  })

  it('espera vencida: diz que nada foi feito, a ação fica como vencida e Retomar manda "Continue de onde parou."', async () => {
    const g = abrir()
    await g.emitir(
      ['turno', { pedido: 'Mude a etiqueta' }],
      ['aprovacao', { acaoId: 'a1', nome: 'salvar_etiqueta', entrada: { nome: 'VIP' }, risco: 'low', venceEm: '2026-12-14T17:00:00.000Z' }],
      ['espera_vencida', { origem: 'aprovacao', pergunta: null, acoes: ['Criar a etiqueta VIP'] }],
      ['fim_turno', { motivo: 'espera_vencida' }],
    )
    expect(await screen.findByText('Esta espera venceu sem resposta. Nada foi feito.')).toBeTruthy()
    expect(screen.getByRole('region', { name: /Aprovação/ }).textContent).toContain('Venceu')
    fireEvent.click(screen.getByRole('button', { name: 'Retomar' }))
    await waitFor(() => expect(g.de('POST', '/conversas/c1/pedidos')).toHaveLength(1))
    expect(g.de('POST', '/conversas/c1/pedidos')[0].corpo.texto).toBe('Continue de onde parou.')
  })

  it('no estado, a espera vencida fica no turno e o cartão aberto vira "vencida"', () => {
    const e = aplicarEventos(estadoVazio(), [
      { seq: 1, tipo: 'turno', em: '', pedido: 'x' },
      { seq: 2, tipo: 'aprovacao', em: '', acaoId: 'a1', nome: 'n', venceEm: '2026-12-14T17:00:00.000Z' },
      { seq: 3, tipo: 'espera_vencida', em: '', pergunta: null, acoes: ['A'] },
      { seq: 4, tipo: 'fim_turno', em: '', motivo: 'espera_vencida' },
    ])
    expect(e.turnos[0].aprovacoes[0]).toMatchObject({ estado: 'vencida', venceEm: '2026-12-14T17:00:00.000Z' })
    expect(e.turnos[0].esperaVencida).toBe(true)
  })
})

describe('apagar a conversa que espera você', () => {
  it('pede para cancelar antes, com o texto do gateway, e não oferece apagar', () => {
    render(<ApagarConversa dialogo={{ alvo: { id: 'c1', titulo: 'Mês', versoes: 1, esperando: true }, ocupado: false, erro: null, confirmar: vi.fn(), cancelar: vi.fn() }} />)
    const dialogo = screen.getByRole('alertdialog')
    expect(dialogo.textContent).toContain('Cancele o que está esperando você antes de apagar a conversa.')
    expect(within(dialogo).queryByRole('button', { name: 'Apagar' })).toBeNull()
  })
})
