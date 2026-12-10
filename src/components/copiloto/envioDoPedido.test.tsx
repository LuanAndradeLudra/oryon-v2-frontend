import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { Conversa } from './Conversa'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/** Contrato da onda 1, §3: cada envio leva uma chave; a nova tentativa repete a mesma chave. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => vi.unstubAllGlobals())

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const caixa = () => screen.getByRole('combobox') as HTMLTextAreaElement
const pedir = (texto: string) => {
  fireEvent.change(caixa(), { target: { value: texto } })
  fireEvent.keyDown(caixa(), { key: 'Enter' })
}

/** A página de verdade troca o id quando a conversa nasce. */
function Pagina({ inicial, aoMudar }: { inicial: string | null; aoMudar?: (id: string) => void }) {
  const [id, setId] = useState(inicial)
  return <MemoryRouter><Conversa conversaId={id} aoMudarConversa={(novo) => { setId(novo); aoMudar?.(novo) }} aoRamificar={(novo) => aoMudar?.(novo)} /></MemoryRouter>
}

/** As respostas dos pedidos, na ordem; o resto do gateway responde o mínimo. */
const comPedidos = (respostas: Resposta[], outras?: (c: Chamada) => Resposta) => gatewayFalso((c) => {
  if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) return respostas.length ? respostas.shift() : { status: 202 }
  if (c.metodo === 'POST' && c.caminho === '/conversas') return { status: 201, corpo: { id: 'nova-1', nivel: 'auto' } }
  if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
  return outras?.(c) ?? { corpo: { modo: 'perguntar', nivel: 'auto' } }
})

describe('a chave do envio', () => {
  it('a resposta se perdeu: o texto volta à caixa e a nova tentativa leva a MESMA chave; o envio seguinte, outra', async () => {
    const g = comPedidos(['rede'])
    render(<Pagina inicial="c1" />)
    pedir('Como foi novembro?')
    await waitFor(() => expect(caixa().value).toBe('Como foi novembro?'))
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    await g.emitir(['turno', { pedido: 'Como foi novembro?' }], ['mensagem', { texto: 'Bem.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar' })).toBeTruthy())
    pedir('Como foi novembro?')
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(3))
    const chaves = g.de('POST', '/pedidos').map((c) => String(c.corpo.chave))
    expect(chaves[0]).toMatch(UUID)
    expect(chaves[1]).toBe(chaves[0])
    expect(chaves[2]).not.toBe(chaves[0])
  })

  it('o aceite se perdeu, mas o pedido apareceu na trilha: a caixa esvazia, o erro some e pedir o mesmo depois é outro envio', async () => {
    const g = comPedidos(['rede'])
    render(<Pagina inicial="c1" />)
    await g.emitir(['turno', { pedido: 'Como está a fila?' }], ['mensagem', { texto: 'Vazia.' }], ['fim_turno', { motivo: 'end_turn' }])
    pedir('Como está a fila?')
    await screen.findByText(/Não consegui falar com o Copiloto/)
    expect(caixa().value).toBe('Como está a fila?') // o turno antigo, de mesmo texto, não conta como chegada
    await g.emitir(['turno', { pedido: 'Como está a fila?' }], ['mensagem', { texto: 'Duas.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(caixa().value).toBe(''))
    expect(screen.queryByText(/Não consegui falar com o Copiloto/)).toBeNull()
    pedir('Como está a fila?')
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    const [a, b] = g.de('POST', '/pedidos').map((c) => c.corpo.chave)
    expect(b).not.toBe(a)
  })

  it('mudou o texto depois da falha: é outro envio, com outra chave', async () => {
    const g = comPedidos(['rede'])
    render(<Pagina inicial="c1" />)
    pedir('Como foi novembro?')
    await waitFor(() => expect(caixa().value).toBe('Como foi novembro?'))
    pedir('Como foi outubro?')
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    const [a, b] = g.de('POST', '/pedidos').map((c) => c.corpo.chave)
    expect(b).not.toBe(a)
  })

  it('falhou no primeiro pedido da conversa: tentar de novo usa a conversa já criada, com a mesma chave, e a tela vai para ela', async () => {
    const g = comPedidos(['rede'])
    const aoMudar = vi.fn()
    render(<Pagina inicial={null} aoMudar={aoMudar} />)
    pedir('Oi')
    await waitFor(() => expect(caixa().value).toBe('Oi'))
    expect(aoMudar).not.toHaveBeenCalled()
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith('nova-1'))
    expect(g.de('POST', '/conversas')).toHaveLength(1)
    const pedidos = g.de('POST', '/pedidos')
    expect(pedidos.map((c) => c.caminho)).toEqual(['/conversas/nova-1/pedidos', '/conversas/nova-1/pedidos'])
    expect(pedidos[1].corpo.chave).toBe(pedidos[0].corpo.chave)
  })

  it('o primeiro pedido chegou sem a tela saber e a pessoa mandou outro texto: a tela vai para a conversa que já trabalha', async () => {
    comPedidos(['rede', { status: 409, corpo: { error: 'x', codigo: 'ja_trabalhando' } }])
    const aoMudar = vi.fn()
    render(<Pagina inicial={null} aoMudar={aoMudar} />)
    pedir('Oi')
    await waitFor(() => expect(caixa().value).toBe('Oi'))
    pedir('Oi de novo')
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith('nova-1'))
    expect(caixa().value).toBe('Oi de novo')
  })

  it('editar o pedido: a nova tentativa não abre outra versão e repete a chave', async () => {
    const g = comPedidos(['rede'], (c) => (c.metodo === 'POST' && c.caminho.endsWith('/versoes') ? { status: 201, corpo: { id: 'v2' } } : undefined))
    const aoMudar = vi.fn()
    render(<Pagina inicial="c1" aoMudar={aoMudar} />)
    await g.emitir(['turno', { pedido: 'Como foi novembro?' }], ['mensagem', { texto: 'Bem.' }], ['fim_turno', { motivo: 'end_turn' }])
    const editar = async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Editar e reenviar' }))
      const campo = screen.getByRole('textbox', { name: 'Editar o pedido' })
      fireEvent.change(campo, { target: { value: 'Como foi outubro?' } })
      fireEvent.keyDown(campo, { key: 'Enter' })
    }
    await editar()
    await screen.findByText(/Não consegui falar com o Copiloto/)
    await editar()
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith('v2'))
    expect(g.de('POST', '/versoes')).toHaveLength(1)
    const [a, b] = g.de('POST', '/v2/pedidos').map((c) => c.corpo.chave)
    expect(a).toMatch(UUID)
    expect(b).toBe(a)
  })
})

describe('quando o gateway recusa o envio', () => {
  it('ja_trabalhando e muitos_pedidos dizem o que houve e o que fazer', async () => {
    comPedidos([{ status: 409, corpo: { error: 'x', codigo: 'ja_trabalhando' } }, { status: 429, corpo: { error: 'x', codigo: 'muitos_pedidos' } }])
    render(<Pagina inicial="c1" />)
    pedir('Oi')
    expect(await screen.findByText(/Ainda estou trabalhando no pedido anterior/)).toBeTruthy()
    expect(caixa().value).toBe('Oi')
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    expect(await screen.findByText(/pedidos demais em andamento/)).toBeTruthy()
    expect(caixa().value).toBe('Oi')
  })

  it('o pedido que estava na fila não se perde nem fica tentando sozinho: volta à fila e sai no "Tentar de novo"', async () => {
    const g = comPedidos([{ status: 202 }, { status: 429, corpo: { error: 'x', codigo: 'muitos_pedidos' } }])
    render(<Pagina inicial="c1" />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    pedir('Segundo')
    expect(await screen.findByRole('button', { name: 'Tirar da fila: Segundo' })).toBeTruthy()
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    expect(await screen.findByText(/pedidos demais em andamento/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tirar da fila: Segundo' })).toBeTruthy()
    expect(g.de('POST', '/pedidos')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(3))
    const pedidos = g.de('POST', '/pedidos')
    expect(pedidos[2].corpo.texto).toBe('Segundo')
    expect(pedidos[2].corpo.chave).toBe(pedidos[1].corpo.chave)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Tirar da fila: Segundo' })).toBeNull())
  })
})

/** Um gateway que, como o de verdade, recusa um segundo trabalho enquanto o primeiro não acaba. */
function gatewayDeUmTrabalhoPorVez() {
  const estado = { trabalhando: false, segurar: null as Promise<void> | null }
  const g = gatewayFalso(async (c) => {
    if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) {
      if (estado.segurar) await estado.segurar
      if (estado.trabalhando) return { status: 409, corpo: { error: 'x', codigo: 'ja_trabalhando' } }
      estado.trabalhando = true
      return { status: 202 }
    }
    if (c.metodo === 'POST' && c.caminho === '/conversas') return { status: 201, corpo: { id: 'nova-1', nivel: 'auto' } }
    if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
    return { corpo: { modo: 'perguntar', nivel: 'auto' } }
  })
  const terminar = async () => {
    estado.trabalhando = false
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
  }
  return { g, estado, terminar }
}

describe('a fila de pedidos', () => {
  it('conversa nova: o segundo pedido espera o turno do primeiro aparecer, sem bater no gateway ocupado', async () => {
    let soltar = () => {}
    const { g, estado, terminar } = gatewayDeUmTrabalhoPorVez()
    estado.segurar = new Promise<void>((r) => { soltar = r })
    render(<Pagina inicial={null} />)
    pedir('Primeiro')
    pedir('Segundo')
    expect(await screen.findByRole('button', { name: 'Tirar da fila: Segundo' })).toBeTruthy()
    await act(async () => { estado.segurar = null; soltar() })
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    expect(g.de('POST', '/pedidos')).toHaveLength(1)
    await terminar()
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    expect(g.de('POST', '/pedidos')[1].corpo.texto).toBe('Segundo')
    expect(screen.queryByText(/Ainda estou trabalhando/)).toBeNull()
  })

  it('"ainda trabalhando" num pedido da fila não para a fila: ele espera e sai sozinho, sem erro', async () => {
    const g = comPedidos([{ status: 202 }, { status: 409, corpo: { error: 'x', codigo: 'ja_trabalhando' } }])
    render(<Pagina inicial="c1" />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    pedir('Segundo')
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    expect(screen.queryByText(/Ainda estou trabalhando/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Tirar da fila: Segundo' })).toBeTruthy()
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(3), { timeout: 5_000 })
    expect(g.de('POST', '/pedidos')[2].corpo.texto).toBe('Segundo')
  })

  it('a fila parada continua com "Tentar de novo" depois que o erro some', async () => {
    const g = comPedidos([{ status: 202 }, { status: 429, corpo: { error: 'x', codigo: 'muitos_pedidos' } }])
    render(<Pagina inicial="c1" />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    pedir('Segundo')
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    expect(await screen.findByText(/pedidos demais em andamento/)).toBeTruthy()
    // Um pedido de outra aba abre um turno que pede aprovação; decidir limpa o erro.
    await g.emitir(['turno', { pedido: 'De outra aba' }], ['aprovacao', { acaoId: 'a1', nome: 'salvar_etiqueta', entrada: {}, risco: 'low', critica: false }])
    fireEvent.click(await screen.findByRole('button', { name: 'Recusar' }))
    await waitFor(() => expect(screen.queryByText(/pedidos demais em andamento/)).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await g.emitir(['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(3))
    expect(g.de('POST', '/pedidos')[2].corpo.texto).toBe('Segundo')
  })

  it('o aceite de um pedido se perdeu e a pessoa já escreveu outro: o turno que chega não apaga os extras do novo', async () => {
    const g = comPedidos(['rede'])
    render(<Pagina inicial="c1" />)
    pedir('Primeiro')
    await waitFor(() => expect(caixa().value).toBe('Primeiro'))
    fireEvent.change(caixa(), { target: { value: 'Segundo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções do pedido' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Análise aprofundada/ }))
    expect(screen.getByRole('button', { name: 'Desligar Análise aprofundada' })).toBeTruthy()
    await g.emitir(['turno', { pedido: 'Primeiro' }], ['mensagem', { texto: 'Ok.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(screen.queryByText(/Não consegui falar com o Copiloto/)).toBeNull())
    expect(caixa().value).toBe('Segundo')
    expect(screen.getByRole('button', { name: 'Desligar Análise aprofundada' })).toBeTruthy()
  })

  it('o aceite de um pedido da fila se perdeu: sai da fila só ele, não os de texto igual', async () => {
    const g = comPedidos([{ status: 202 }, 'rede'])
    render(<Pagina inicial="c1" />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    pedir('Repetido')
    pedir('Repetido')
    expect(await screen.findAllByRole('button', { name: 'Tirar da fila: Repetido' })).toHaveLength(2)
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    await screen.findByText(/Não consegui falar com o Copiloto/)
    await g.emitir(['turno', { pedido: 'Repetido' }])
    await waitFor(() => expect(screen.queryByText(/Não consegui falar com o Copiloto/)).toBeNull())
    expect(screen.getAllByRole('button', { name: 'Tirar da fila: Repetido' })).toHaveLength(1)
  })
})

describe('a autonomia da conversa nova', () => {
  it('falhou em Automático e a pessoa voltou para Perguntar: a nova tentativa leva o modo escolhido ao gateway', async () => {
    const g = comPedidos(['rede'])
    render(<Pagina inicial={null} />)
    const escolher = (nome: RegExp) => {
      fireEvent.click(screen.getByRole('button', { name: /^Autonomia:/ }))
      fireEvent.click(screen.getByRole('menuitemradio', { name: nome }))
    }
    escolher(/^Automático/)
    pedir('Oi')
    await waitFor(() => expect(caixa().value).toBe('Oi'))
    expect(g.de('PATCH', '/conversas/nova-1').map((c) => c.corpo.modo)).toEqual(['auto'])
    escolher(/^Perguntar/)
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    expect(g.de('PATCH', '/conversas/nova-1').at(-1)?.corpo).toEqual({ modo: 'perguntar', nivel: 'auto' })
  })
})
