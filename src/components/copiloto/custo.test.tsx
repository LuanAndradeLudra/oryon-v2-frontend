import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Conversa } from './Conversa'
import { aplicarEventos, estadoVazio, separarResposta, textoDoRebaixamento } from './estado'
import { gatewayFalso } from './gatewayFalso'

/** Contrato da onda 2, §8: avisos de custo e teto do Rápido, a recusa da franquia e a resposta que substitui outra. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => vi.unstubAllGlobals())

const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement
const pedir = (texto: string) => {
  fireEvent.change(caixa(), { target: { value: texto } })
  fireEvent.keyDown(caixa(), { key: 'Enter' })
}
const recusarPedido = (status: number, codigo: string) => gatewayFalso((c) => {
  if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return { status, corpo: { error: 'recusado', codigo } }
  if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
  return { corpo: { modo: 'perguntar', nivel: 'auto' } }
})

describe('o nível Rápido por custo', () => {
  it('o motivo do rebaixamento aparece em palavras, nunca o código', () => {
    expect(textoDoRebaixamento('plataforma')).toBe('Respondi no nível Rápido: a sua equipe usou muito o Copiloto na última hora.')
    expect(textoDoRebaixamento('franquia')).toBe('Respondi no nível Rápido: a franquia do mês acabou.')
    expect(textoDoRebaixamento('pessoa_dia')).toBe('Respondi no nível Rápido: você chegou ao limite de hoje.')
    expect(textoDoRebaixamento('codigo_novo')).toBe('Respondi no nível Rápido.')
  })

  it('na conversa, o turno rebaixado mostra o motivo sem o código', async () => {
    const g = gatewayFalso((c) => (c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
    await g.emitir(['turno', { pedido: 'Como foi hoje?', rebaixado: 'plataforma' }], ['mensagem', { texto: 'Bem.' }], ['fim_turno', { motivo: 'end_turn' }])
    expect(await screen.findByText('Respondi no nível Rápido: a sua equipe usou muito o Copiloto na última hora.')).toBeTruthy()
    expect(screen.queryByText(/plataforma/)).toBeNull()
  })
})

describe('recusas de custo', () => {
  it('franquia esgotada: a mensagem, o plano e nada de "Tentar de novo"', async () => {
    recusarPedido(402, 'franquia_esgotada')
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
    pedir('Como foi hoje?')
    expect(await screen.findByText('A franquia do Copiloto deste mês acabou e o uso passou do limite. Novos pedidos voltam quando a franquia renovar.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver plano' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
  })

  it('plataforma cheia: diz para esperar uns minutos', async () => {
    recusarPedido(503, 'plataforma_cheia')
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
    pedir('Como foi hoje?')
    await waitFor(() => expect(screen.getByText('O Copiloto está com muito movimento agora. Tente de novo em alguns minutos.')).toBeTruthy())
  })
})

describe('a resposta que substitui outra', () => {
  it('a mensagem com `substitui` tira a substituída da tela', () => {
    const e = aplicarEventos(estadoVazio(), [
      { seq: 1, tipo: 'turno', em: '', pedido: 'Como foi hoje?' },
      { seq: 2, tipo: 'mensagem', em: '', texto: 'Foram 40.' },
      { seq: 3, tipo: 'mensagem', em: '', texto: 'Foram 42.', substitui: 2 },
    ])
    expect(separarResposta(e.turnos[0]).resposta).toEqual([{ seq: 3, texto: 'Foram 42.' }])
  })
})
