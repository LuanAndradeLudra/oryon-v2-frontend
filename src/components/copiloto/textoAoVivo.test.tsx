import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { lerBlocoSse, type EventoDaTrilha } from './api'
import { aplicarEventos, estadoVazio, textoAoVivo, type EstadoDaConversa } from './estado'
import { Conversa } from './Conversa'
import { gatewayFalso } from './gatewayFalso'
import { Turno } from './Turno'

/** Onda 4, §4.1 e §10: o texto aparece enquanto é escrito, e o texto gravado o substitui. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-15T17:00:00Z', ...dados })
const parcial = (bloco: number, de: number, texto: string): EventoDaTrilha => ({ seq: 0, tipo: 'texto_parcial', em: '', bloco, de, texto })
const comTurno = (...mais: EventoDaTrilha[]): EstadoDaConversa => aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'Como foi o mês?' }), ...mais])
const vivo = (e: EstadoDaConversa) => textoAoVivo(e.turnos[0]).map((b) => b.texto)
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }

describe('o texto parcial no estado', () => {
  it('junta os pedaços de um bloco pela posição, sem mexer na ordem da trilha', () => {
    const e = comTurno(parcial(0, 0, 'Foram 402 '), parcial(0, 10, 'atendimentos.'))
    expect(vivo(e)).toEqual(['Foram 402 atendimentos.'])
    expect(e.ultimoSeq).toBe(1)
  })

  it('pedaço repetido não duplica e pedaço que se sobrepõe só traz o que falta', () => {
    const e = comTurno(parcial(0, 0, 'Foram 402'), parcial(0, 0, 'Foram 402'), parcial(0, 6, '402 atendimentos'))
    expect(vivo(e)).toEqual(['Foram 402 atendimentos'])
  })

  it('buraco na posição: o bloco espera o texto final e não volta, nem com pedaço bom depois', () => {
    const e = comTurno(parcial(0, 0, 'Foram'), parcial(0, 50, 'perdi o meio'), parcial(0, 5, ' 402'))
    expect(vivo(e)).toEqual([])
  })

  it('começar do meio (a tela abriu com o texto andando) também espera o final', () => {
    expect(vivo(comTurno(parcial(0, 120, 'resto')))).toEqual([])
  })

  it('o buraco de um bloco não atrapalha o outro', () => {
    expect(vivo(comTurno(parcial(0, 9, 'x'), parcial(1, 0, 'Segundo bloco')))).toEqual(['Segundo bloco'])
  })

  it('a mensagem gravada substitui o texto ao vivo do bloco que fechou, e o seguinte continua', () => {
    const e = comTurno(parcial(0, 0, 'Primeiro.'), parcial(1, 0, 'Segundo, ainda escrevendo'), ev(2, 'mensagem', { texto: 'Primeiro.' }))
    expect(vivo(e)).toEqual(['Segundo, ainda escrevendo'])
    expect(vivo(aplicarEventos(e, [ev(3, 'mensagem', { texto: 'Segundo, pronto.' })]))).toEqual([])
  })

  it('M3: a mensagem com `bloco` substitui o parcial daquele bloco, não o mais antigo', () => {
    const e = comTurno(parcial(0, 0, 'Primeiro, ainda aberto'), parcial(1, 0, 'Segundo ao vivo'), ev(2, 'mensagem', { texto: 'Segundo.', bloco: 1 }))
    expect(vivo(e)).toEqual(['Primeiro, ainda aberto'])
  })

  it('o fim do turno limpa o que sobrou; sem turno aberto, o parcial é ignorado', () => {
    const fechado = comTurno(parcial(0, 0, 'sobra'), ev(2, 'fim_turno', { motivo: 'end_turn' }))
    expect(vivo(fechado)).toEqual([])
    expect(textoAoVivo(aplicarEventos(fechado, [parcial(0, 0, 'tarde')]).turnos[0])).toEqual([])
    expect(aplicarEventos(estadoVazio(), [parcial(0, 0, 'antes do turno')]).turnos).toEqual([])
  })

  it('evento torto não derruba nem entra', () => {
    const torto = [{ ...parcial(0, 0, 'x'), bloco: 'a' }, { ...parcial(0, 0, 'x'), de: -1 }, { ...parcial(0, 0, 'x'), texto: 7 }, { ...parcial(-2, 0, 'x') }, { ...parcial(0, 0, 'x'), de: 1.5 }] as EventoDaTrilha[]
    expect(vivo(comTurno(...torto))).toEqual([])
  })
})

describe('a trilha lida do gateway', () => {
  it('texto_parcial vem sem id nem seq: chega com seq 0', () => {
    expect(lerBlocoSse('event: texto_parcial\ndata: {"bloco":0,"de":0,"texto":"Oi"}')).toMatchObject({ tipo: 'texto_parcial', seq: 0, bloco: 0, de: 0, texto: 'Oi' })
  })
})

describe('o texto ao vivo na tela', () => {
  const tela = (e: EstadoDaConversa) => <MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes} /></MemoryRouter>

  it('desenha o parcial por bloco, sem a transição do texto novo', () => {
    const { container } = render(tela(comTurno(parcial(0, 0, 'Foram **402** atendimentos'))))
    expect(screen.getByText('402').tagName).toBe('STRONG')
    expect(container.querySelector('.c5-texto-novo')).toBeNull()
  })

  it('artefato ainda aberto no parcial vira "montando", sem cartão', () => {
    render(tela(comTurno(parcial(0, 0, 'Segue:\n```artefato\ntipo: relatorio\ntitulo: Nov'))))
    expect(screen.getByText('Segue:')).toBeTruthy()
    expect(screen.getByText('Montando o artefato')).toBeTruthy()
  })

  it('"Conferindo os valores" só depois do texto pronto e some com a conferência', () => {
    vi.useFakeTimers()
    const pronto = comTurno(ev(2, 'mensagem', { texto: 'Foram 402 atendimentos.' }))
    const { rerender } = render(tela(pronto))
    expect(screen.queryByText(/Conferindo os valores/)).toBeNull()
    act(() => { vi.advanceTimersByTime(700) })
    expect(screen.getByText(/Conferindo os valores/)).toBeTruthy()
    rerender(tela(aplicarEventos(pronto, [ev(3, 'conferencia', { estado: 'conferida', conferidos: 1, fontes: [], semFonte: [] })])))
    expect(screen.queryByText(/Conferindo os valores/)).toBeNull()
  })

  it('não diz que confere enquanto o texto ainda está sendo escrito, nem depois do fim do turno', () => {
    vi.useFakeTimers()
    const { rerender } = render(tela(comTurno(ev(2, 'mensagem', { texto: 'Pronto.' }), parcial(1, 0, 'Mais um bloco'))))
    act(() => { vi.advanceTimersByTime(2000) })
    expect(screen.queryByText(/Conferindo os valores/)).toBeNull()
    rerender(tela(comTurno(ev(2, 'mensagem', { texto: 'Pronto.' }), ev(3, 'fim_turno', { motivo: 'end_turn' }))))
    act(() => { vi.advanceTimersByTime(2000) })
    expect(screen.queryByText(/Conferindo os valores/)).toBeNull()
  })
})

describe('na conversa de verdade', () => {
  it('o parcial chega pela rede sem id, aparece, e a mensagem gravada o substitui sem duplicar', async () => {
    const g = gatewayFalso((c) => (c.caminho.endsWith('/versoes') ? { corpo: { versoes: [] } } : { corpo: { modo: 'perguntar', nivel: 'auto' } }))
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} /></MemoryRouter>)
    await g.emitir(['turno', { pedido: 'Como foi o mês?' }])
    await g.emitirParcial({ bloco: 0, de: 0, texto: 'Foram 402 ' })
    await g.emitirParcial({ bloco: 0, de: 10, texto: 'atendimentos.' })
    expect(await screen.findByText('Foram 402 atendimentos.')).toBeTruthy()
    await g.emitir(['mensagem', { texto: 'Foram 402 atendimentos.' }])
    expect(screen.getAllByText('Foram 402 atendimentos.')).toHaveLength(1)
  })
})
