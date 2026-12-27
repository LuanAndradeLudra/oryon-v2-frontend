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
    await waitFor(() => expect(aoMudar).toHaveBeenCalledTimes(1))
    // A conversa nasce com o primeiro pedido (22/12): a tela escolhe o id, e não há ida de criação.
    const id = String(aoMudar.mock.calls[0][0])
    expect(id).toMatch(UUID)
    expect(g.de('POST', '/conversas')).toHaveLength(0)
    const pedidos = g.de('POST', '/pedidos')
    expect(pedidos.map((c) => c.caminho)).toEqual([`/conversas/${id}/pedidos`, `/conversas/${id}/pedidos`])
    expect(pedidos[0].corpo.nova).toEqual({ nivel: 'auto', modo: 'perguntar' })
    expect(pedidos[1].corpo.chave).toBe(pedidos[0].corpo.chave)
  })

  it('gateway de antes (404 no pedido que criaria a conversa): a tela cria a conversa e pede de novo, com a mesma chave', async () => {
    const g = comPedidos([{ status: 404, corpo: { error: 'Conversa não encontrada.' } }])
    const aoMudar = vi.fn()
    render(<Pagina inicial={null} aoMudar={aoMudar} />)
    pedir('Oi')
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith('nova-1'))
    expect(g.de('POST', '/conversas')).toHaveLength(1)
    const pedidos = g.de('POST', '/pedidos')
    expect(pedidos).toHaveLength(2)
    expect(pedidos[1].caminho).toBe('/conversas/nova-1/pedidos')
    expect(pedidos[1].corpo.nova).toBeUndefined()
    expect(caixa().value).toBe('')
  })

  it('o primeiro pedido chegou sem a tela saber e a pessoa mandou outro texto: a tela vai para a conversa que já trabalha', async () => {
    comPedidos(['rede', { status: 409, corpo: { error: 'x', codigo: 'ja_trabalhando' } }])
    const aoMudar = vi.fn()
    render(<Pagina inicial={null} aoMudar={aoMudar} />)
    pedir('Oi')
    await waitFor(() => expect(caixa().value).toBe('Oi'))
    pedir('Oi de novo')
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith(expect.stringMatching(UUID)))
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

  it('um pedido recusado com a conversa trabalhando não se perde: o texto fica na caixa e o "Tentar de novo" repete a MESMA chave', async () => {
    const g = comPedidos([{ status: 202 }, { status: 429, corpo: { error: 'x', codigo: 'muitos_pedidos' } }])
    render(<Pagina inicial="c1" />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    pedir('Segundo')
    expect(await screen.findByText(/pedidos demais em andamento/)).toBeTruthy()
    expect(caixa().value).toBe('Segundo')
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(3))
    const pedidos = g.de('POST', '/pedidos')
    expect(pedidos[2].corpo.texto).toBe('Segundo')
    expect(pedidos[2].corpo.chave).toBe(pedidos[1].corpo.chave)
  })
})

describe('a fila de pedidos', () => {
  it('conversa nova: o segundo pedido espera o primeiro sair e então vai ao servidor, que o põe na fila', async () => {
    let soltar = () => {}
    const segurar = new Promise<void>((r) => { soltar = r })
    let n = 0
    const g = gatewayFalso(async (c) => {
      if (c.metodo === 'POST' && c.caminho.endsWith('/pedidos')) {
        n += 1
        if (n === 1) await segurar
        return n === 1 ? { status: 202 } : { status: 202, corpo: { fila: { id: 'f1', posicao: 1 } } }
      }
      if (c.metodo === 'POST' && c.caminho === '/conversas') return { status: 201, corpo: { id: 'nova-1', nivel: 'auto' } }
      if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
      return { corpo: { modo: 'perguntar', nivel: 'auto' } }
    })
    render(<Pagina inicial={null} />)
    pedir('Primeiro')
    pedir('Segundo')
    expect(await screen.findByRole('button', { name: 'Tirar da fila: Segundo' })).toBeTruthy()
    expect(g.de('POST', '/pedidos')).toHaveLength(1)
    await act(async () => { soltar() })
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    expect(g.de('POST', '/pedidos')[1].corpo.texto).toBe('Segundo')
    expect(screen.queryByText(/Ainda estou trabalhando/)).toBeNull()
  })

  it('gateway antigo ("ainda trabalhando"): o pedido espera na fila da tela e sai quando o turno acaba, sem erro', async () => {
    const g = comPedidos([{ status: 202 }, { status: 409, corpo: { error: 'x', codigo: 'ja_trabalhando' } }])
    render(<Pagina inicial="c1" />)
    pedir('Primeiro')
    await g.emitir(['turno', { pedido: 'Primeiro' }])
    pedir('Segundo')
    expect(await screen.findByRole('button', { name: 'Tirar da fila: Segundo' })).toBeTruthy()
    expect(screen.queryByText(/Ainda estou trabalhando/)).toBeNull()
    await g.emitir(['mensagem', { texto: 'Pronto.' }], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(3))
    expect(g.de('POST', '/pedidos')[2].corpo.texto).toBe('Segundo')
    expect(g.de('POST', '/pedidos')[2].corpo.chave).toBe(g.de('POST', '/pedidos')[1].corpo.chave)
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
    // O modo vai junto do pedido que cria a conversa (22/12), sem a ida de ajuste.
    const primeiro = g.de('POST', '/pedidos')[0]
    expect(primeiro.corpo.nova).toEqual({ nivel: 'auto', modo: 'auto' })
    const id = primeiro.caminho.split('/')[2]
    expect(g.de('PATCH', `/conversas/${id}`)).toHaveLength(0)
    escolher(/^Perguntar/)
    fireEvent.keyDown(caixa(), { key: 'Enter' })
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(2))
    // A conversa pode ter nascido na primeira tentativa, com o modo daquela hora: a nova ajusta os dois e pede de novo.
    expect(g.de('PATCH', `/conversas/${id}`).at(-1)?.corpo).toEqual({ modo: 'perguntar', nivel: 'auto' })
    expect(g.de('POST', '/pedidos')[1].corpo.nova).toEqual({ nivel: 'auto', modo: 'perguntar' })
  })
})
