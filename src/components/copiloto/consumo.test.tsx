import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { EstadoDaFranquia } from './api'
import { ConfiguracoesDoCopiloto } from './ConfiguracoesDoCopiloto'
import { avisoAntesDeEnviar, lerUsoDaEquipe, pctLegivel, textoDoConsumo } from './consumo'
import { Conversa } from './Conversa'
import { aplicarEventos, estadoVazio } from './estado'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/**
 * Onda 3, §5: o consumo da franquia sempre em porcentagem: por pedido, antes de um pedido caro e, para a gestão, por
 * pessoa e por tipo. Com a cobrança fora da Oryon, nada de "Ver plano".
 */

const cobranca = vi.hoisted(() => ({ oculta: false }))
vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/hooks/useCobrancaOculta', () => ({ useCobrancaOculta: () => cobranca.oculta }))
vi.mock('@/services/api', async (original) => ({
  ...(await original<object>()),
  homeApi: { getStats: async () => ({ data: {} }) },
  usersApi: { list: async () => ({ data: [{ id: 'u1', firstName: 'João', lastName: 'Silva' }, { id: 'u2', firstName: 'Carla', lastName: 'Souza' }] }) },
}))

afterEach(() => { vi.unstubAllGlobals(); cobranca.oculta = false })

const franquia = (extra: Partial<EstadoDaFranquia> = {}): EstadoDaFranquia => ({
  mes: '2026-12', usadoPct: 96, projecao: 'acaba antes do fim do mês', renova: '01/01', esgotada: false,
  paradaPct: 125, restantePct: 4, tipicoPct: { rapido: 0.1, analise: 1.3, entrega: 2, configuracao: 0.8 }, ...extra,
})

describe('as contas do consumo', () => {
  it('porcentagem com vírgula; abaixo de 0,1%, "menos de 0,1%"', () => {
    expect(pctLegivel(0.7)).toBe('0,7%')
    expect(pctLegivel(12)).toBe('12%')
    expect(pctLegivel(0.04)).toBe('menos de 0,1%')
    expect(textoDoConsumo({ pctDoTurno: 0.7, usadoPct: 30, cobrado: true })).toBe('Este pedido usou 0,7% da franquia do mês')
    expect(textoDoConsumo({ pctDoTurno: 0, usadoPct: 30, cobrado: false })).toBeNull()
  })

  it('o aviso antes de enviar só no Avançado ou na análise aprofundada, quando o típico passa de 5% do que resta', () => {
    const texto = 'Pedidos assim costumam usar cerca de 1,3% da franquia; restam 4%.'
    expect(avisoAntesDeEnviar(franquia(), 'avancado', false)).toBe(texto)
    expect(avisoAntesDeEnviar(franquia(), 'auto', true)).toBe(texto)
    expect(avisoAntesDeEnviar(franquia(), 'auto', false)).toBeNull()
    expect(avisoAntesDeEnviar(franquia({ restantePct: 60 }), 'avancado', false)).toBeNull()
    // Gateway de antes, sem o típico: nada de número inventado.
    expect(avisoAntesDeEnviar(franquia({ tipicoPct: undefined }), 'avancado', false)).toBeNull()
  })

  it('o uso da equipe fora do formato vira nulo; item torto sai', () => {
    expect(lerUsoDaEquipe({ mes: 1 })).toBeNull()
    expect(lerUsoDaEquipe({ mes: '2026-12', porPessoa: [{ userId: 'u1', voce: true, pct: 3, pedidos: 2 }, { userId: 5 }], porTipo: [{ tipo: 'outro', pct: 1, pedidos: 1 }] }))
      .toEqual({ mes: '2026-12', porPessoa: [{ userId: 'u1', voce: true, pct: 3, pedidos: 2 }], porTipo: [] })
  })

  it('fim_turno traz o consumo do pedido para o turno', () => {
    const e = aplicarEventos(estadoVazio(), [
      { seq: 1, tipo: 'turno', em: '', pedido: 'x' },
      { seq: 2, tipo: 'fim_turno', em: '', motivo: 'end_turn', consumo: { pctDoTurno: 0.7, usadoPct: 30.2, cobrado: true } },
    ])
    expect(e.turnos[0].consumo).toEqual({ pctDoTurno: 0.7, usadoPct: 30.2, cobrado: true })
  })
})

describe('na conversa', () => {
  const abrir = (outras?: (c: Chamada) => Resposta) => {
    const g = gatewayFalso((c) => {
      const r = outras?.(c)
      if (r) return r
      if (c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
      if (c.caminho === '/franquia') return { corpo: franquia() }
      return { corpo: { modo: 'perguntar', nivel: 'avancado' } }
    })
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
    return g
  }

  it('debaixo da resposta: quanto o pedido usou da franquia', async () => {
    const g = abrir()
    await g.emitir(['turno', { pedido: 'Como foi hoje?' }], ['mensagem', { texto: 'Bem.' }], ['fim_turno', { motivo: 'end_turn', consumo: { pctDoTurno: 0.04, usadoPct: 30, cobrado: true } }])
    // 26/12: o consumo fica no rodapé de uma linha e a frase inteira abre por ele.
    fireEvent.click(await screen.findByTitle('De onde veio e quanto usou'))
    expect(await screen.findByText('Este pedido usou menos de 0,1% da franquia do mês')).toBeTruthy()
  })

  it('onda 6, F4: abrir uma conversa com 20 turnos antigos lê a franquia uma vez; só o fim de turno ao vivo a relê', async () => {
    const g = abrir()
    const antigo = { em: '2026-01-01T10:00:00.000Z' }
    const turnos = Array.from({ length: 20 }, (_, i): Array<[string, Record<string, unknown>]> => [['turno', { pedido: `Pedido ${i}`, ...antigo }], ['fim_turno', { motivo: 'end_turn', ...antigo }]]).flat()
    await g.emitir(...turnos)
    expect(await screen.findByText('Pedido 19')).toBeTruthy()
    expect(g.de('GET', '/franquia')).toHaveLength(1)
    await g.emitir(['turno', { pedido: 'Agora' }], ['fim_turno', { motivo: 'end_turn' }])
    await vi.waitFor(() => expect(g.de('GET', '/franquia')).toHaveLength(2))
  })

  it('no Avançado, com pouco restando, avisa antes de enviar', async () => {
    abrir()
    expect(await screen.findByText('Pedidos assim costumam usar cerca de 1,3% da franquia; restam 4%.')).toBeTruthy()
  })

  it('franquia esgotada com a cobrança fora da Oryon: a mensagem fica, o "Ver plano" não', async () => {
    cobranca.oculta = true
    abrir((c) => (c.metodo === 'POST' && c.caminho.endsWith('/pedidos') ? { status: 402, corpo: { error: 'x', codigo: 'franquia_esgotada' } } : undefined))
    const caixa = await screen.findByRole('combobox')
    fireEvent.change(caixa, { target: { value: 'Como foi hoje?' } })
    fireEvent.keyDown(caixa, { key: 'Enter' })
    expect(await screen.findByText(/A franquia do Copiloto deste mês acabou/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Ver plano' })).toBeNull()
  })
})

describe('Uso e franquia, nas Configurações', () => {
  const abrir = (uso: Resposta) => {
    const g = gatewayFalso((c) => (c.caminho === '/franquia' ? { corpo: franquia() } : c.caminho === '/franquia/uso' ? uso : { corpo: {} }))
    render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="uso" /></MemoryRouter>)
    return g
  }

  it('a gestão vê o uso do mês por pessoa (com o nome da equipe) e por tipo, em porcentagem', async () => {
    const g = abrir({ corpo: {
      mes: '2026-12',
      porPessoa: [{ userId: 'u2', voce: false, pct: 12.5, pedidos: 40 }, { userId: 'u1', voce: true, pct: 3, pedidos: 9 }, { userId: 'u9', voce: false, pct: 0.05, pedidos: 1 }],
      porTipo: [{ tipo: 'analise', pct: 10, pedidos: 20 }, { tipo: 'pergunta', pct: 5.5, pedidos: 30 }],
    } })
    const pessoas = await screen.findByRole('table', { name: 'Uso por pessoa' })
    const linhas = within(pessoas).getAllByRole('row').slice(1).map((l) => l.textContent)
    expect(linhas).toEqual(['Carla Souza12,5%40', 'Você3%9', 'Pessoa que saiu da equipemenos de 0,1%1'])
    const tipos = screen.getByRole('table', { name: 'Uso por tipo de pedido' })
    expect(within(tipos).getAllByRole('row').slice(1).map((l) => l.textContent)).toEqual(['Análises10%20', 'Perguntas5,5%30'])
    expect(g.de('GET', '/franquia/uso')).toHaveLength(1)
    expect(document.body.textContent).not.toMatch(/US\$|R\$|centavo/)
  })

  it('fora da gestão (403), a seção não aparece', async () => {
    const g = abrir({ status: 403, corpo: { error: 'Só a gestão da conta vê o uso da equipe.' } })
    expect(await screen.findByText('da franquia usada')).toBeTruthy()
    await vi.waitFor(() => expect(g.de('GET', '/franquia/uso')).toHaveLength(1))
    expect(screen.queryByRole('table', { name: 'Uso por pessoa' })).toBeNull()
    expect(screen.queryByText(/Só a gestão/)).toBeNull()
  })

  it('com a cobrança fora da Oryon, não fala em plano', async () => {
    cobranca.oculta = true
    abrir({ status: 403, corpo: {} })
    expect(await screen.findByText('da franquia usada')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/plano/i)
  })
})

describe('o limite do aviso vem do gateway', () => {
  it('usa o avisoPct da franquia; sem ele, 5', () => {
    const texto = 'Pedidos assim costumam usar cerca de 1,3% da franquia; restam 4%.'
    // 1,3% passa de 5% de 4 (0,2), mas não de 50% de 4 (2).
    expect(avisoAntesDeEnviar(franquia({ avisoPct: 50 }), 'avancado', false)).toBeNull()
    expect(avisoAntesDeEnviar(franquia({ avisoPct: 1 }), 'avancado', false)).toBe(texto)
    expect(avisoAntesDeEnviar(franquia({ avisoPct: undefined }), 'avancado', false)).toBe(texto)
    expect(avisoAntesDeEnviar(franquia({ avisoPct: undefined, restantePct: 60 }), 'avancado', false)).toBeNull()
  })
})
