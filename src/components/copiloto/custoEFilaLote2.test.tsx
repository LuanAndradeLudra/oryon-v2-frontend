import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { Conversa } from './Conversa'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/** Onda 5, lote 2: o 409 `custo_mudou`, o 409 `trabalho_parando` e o 202 `{ fila }` com a conversa livre. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear() })
beforeEach(() => sessionStorage.clear())

const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement
const pedir = (texto: string) => {
  fireEvent.change(caixa(), { target: { value: texto } })
  fireEvent.keyDown(caixa(), { key: 'Enter' })
}
function Pagina() {
  const [id, setId] = useState<string | null>('c1')
  return <MemoryRouter><Conversa conversaId={id} aoMudarConversa={setId} aoRamificar={() => {}} /></MemoryRouter>
}
const comGateway = (responder: (c: Chamada) => Resposta) => gatewayFalso((c) => {
  const r = responder(c)
  if (r) return r
  if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
  if (c.metodo === 'GET' && c.caminho === '/franquia') return { corpo: { mes: '2026-12', usadoPct: 40, projecao: '', renova: '', esgotada: false, restantePct: 60, tarefaPct: 3, tipicoPct: { rapido: 0.1, analise: 1.3, entrega: 2, configuracao: 0.5 } } }
  return { corpo: { modo: 'perguntar', nivel: 'auto' } }
})
const comoTarefa = async (texto: string) => {
  fireEvent.change(caixa(), { target: { value: texto } })
  fireEvent.click(screen.getByRole('button', { name: 'Mais opções do pedido' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: /Fazer como tarefa/ }))
  const dialogo = await screen.findByRole('alertdialog', { name: 'Fazer como tarefa' })
  await waitFor(() => expect((within(dialogo).getByRole('button', { name: 'Começar a tarefa' }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(within(dialogo).getByRole('button', { name: 'Começar a tarefa' }))
}

describe('409 `custo_mudou`', () => {
  it('mostra o novo % e pede para confirmar de novo; o pedido refeito leva o valor novo', async () => {
    let recusou = false
    const g = comGateway((c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) {
        if (!recusou) { recusou = true; return { status: 409, corpo: { error: 'O custo da tarefa mudou.', codigo: 'custo_mudou', tarefaPct: 4.5 } } }
        return { status: 202 }
      }
      return undefined
    })
    render(<Pagina />)
    await comoTarefa('Analise tudo')
    const dialogo = await screen.findByRole('alertdialog', { name: 'Fazer como tarefa' })
    expect(dialogo.textContent).toContain('mudou')
    expect(dialogo.textContent).toContain('4,5%')
    expect(g.de('POST', '/pedidos')).toHaveLength(1)
    expect(screen.queryByText('O custo da tarefa mudou.')).toBeNull() // nada de erro solto: a confirmação é o aviso
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Começar a tarefa' }))
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    expect(g.de('POST', '/pedidos')[1].corpo).toMatchObject({ texto: 'Analise tudo', tarefa: true, aceitouPct: 4.5 })
    expect(g.de('POST', '/pedidos')[1].corpo.chave).not.toBe(g.de('POST', '/pedidos')[0].corpo.chave)
  })

  it('"Agora não" deixa o texto na caixa, sem erro', async () => {
    comGateway((c) => (c.metodo === 'POST' && c.caminho.endsWith('/pedidos') ? { status: 409, corpo: { error: 'x', codigo: 'custo_mudou', tarefaPct: 4.5 } } : undefined))
    render(<Pagina />)
    await comoTarefa('Analise tudo')
    fireEvent.click(await screen.findByRole('button', { name: 'Agora não' }))
    expect(caixa().value).toBe('Analise tudo')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('409 `trabalho_parando`', () => {
  it('mostra o texto do gateway no ajuste e o texto fica na caixa', async () => {
    const g = comGateway((c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return c.corpo.quando === 'agora' ? { status: 409, corpo: { error: 'O trabalho está parando. Espere ele terminar e mande de novo.', codigo: 'trabalho_parando' } } : { status: 202 }
      return undefined
    })
    render(<Pagina />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    fireEvent.change(caixa(), { target: { value: 'Ajuste' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustar agora' }))
    expect(await screen.findByText('O trabalho está parando. Espere ele terminar e mande de novo.')).toBeTruthy()
    expect(caixa().value).toBe('Ajuste')
  })

  it('sem o texto do gateway, a tela usa a frase dela', async () => {
    const g = comGateway((c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return c.corpo.quando === 'agora' ? { status: 409, corpo: { codigo: 'trabalho_parando' } } : { status: 202 }
      return undefined
    })
    render(<Pagina />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    fireEvent.change(caixa(), { target: { value: 'Ajuste' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustar agora' }))
    expect(await screen.findByText(/O trabalho está parando/)).toBeTruthy()
  })
})

describe('202 `{ fila }` com a conversa livre e a fila não vazia', () => {
  it('o pedido aparece no fim da fila, sem erro, e a aba pede o primeiro da fila', async () => {
    const g = comGateway((c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/fila/proximo')) return { status: 202 }
      if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return { status: 202, corpo: { fila: { id: 'f2', posicao: 2 } } }
      return undefined
    })
    render(<Pagina />)
    await g.emitir(['turno', { pedido: 'A' }], ['fim_turno', { motivo: 'end_turn' }])
    await g.emitirSemSeq('fila', { itens: [{ id: 'f1', texto: 'B', criadoEm: '2026-12-16T12:00:00Z' }] })
    pedir('C')
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    expect(await screen.findByRole('button', { name: 'Tirar da fila: C' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tirar da fila: B' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(caixa().value).toBe('')
    // O pedido entrou no fim: o evento `fila` do gateway confirma a ordem e nada se repete.
    await g.emitirSemSeq('fila', { itens: [{ id: 'f1', texto: 'B', criadoEm: '2026-12-16T12:00:00Z' }, { id: 'f2', texto: 'C', criadoEm: '2026-12-16T12:00:01Z' }] })
    expect(screen.getAllByRole('button', { name: /Tirar da fila/ }).map((b) => b.getAttribute('aria-label'))).toEqual(['Tirar da fila: B', 'Tirar da fila: C'])
    await waitFor(() => expect(g.de('POST', '/conversas/c1/fila/proximo').length).toBeGreaterThanOrEqual(1))
  })
})
