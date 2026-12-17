import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { copilotoApi, ErroDoCopiloto, type EventoDaTrilha } from './api'
import { aplicarEventos, estadoVazio, lerRespostaDoFormulario } from './estado'
import { gatewayFalso } from './gatewayFalso'
import { Turno } from './Turno'

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
afterEach(() => vi.unstubAllGlobals())

const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-15T12:00:00Z', ...dados })
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }

describe('formulário na conversa (parte que não depende da biblioteca)', () => {
  it('o evento `formulario` entra no turno e não o segura', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'Crie 5 etiquetas' }), ev(2, 'formulario', { id: 'fm1', tipoDoFormulario: 'lista', recurso: 'etiquetas', dados: { itens: [] } }), ev(3, 'formulario', { id: 'fm1', tipoDoFormulario: 'lista', recurso: 'etiquetas', dados: {} })])
    expect(e.turnos[0].formularios).toHaveLength(1)
    expect(e.turnos[0].formularios![0]).toMatchObject({ id: 'fm1', tipo: 'lista', recurso: 'etiquetas' })
    expect(e.turnos[0].fim).toBeNull()
  })

  it('sem a rota do formulário, a conversa mostra a prévia comum, sem o endereço interno e sem iframe', () => {
    const t = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), ev(2, 'formulario', { id: 'fm1', tipoDoFormulario: 'lista', recurso: 'ui://oryon/abc/cartoes.html', dados: { formulario: 'lista', valores: {} }, ferramentas: ['salvar_etiqueta'] })]).turnos[0]
    expect(t.formularios![0].ferramentas).toEqual(['salvar_etiqueta'])
    const { container } = render(<MemoryRouter><Turno t={t} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    expect(screen.getByText(/Preparei um formulário/).textContent).not.toContain('ui://')
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('a chamada do cartão vai à rota do gateway, com a ferramenta e os argumentos', async () => {
    const g = gatewayFalso(() => ({ corpo: { ok: true } }))
    await copilotoApi.chamarDoFormulario('c1', 'fm1', 'salvar_etiqueta', { nome: 'VIP' })
    expect(g.chamadas[0]).toMatchObject({ metodo: 'POST', caminho: '/conversas/c1/formularios/fm1/chamar', corpo: { ferramenta: 'salvar_etiqueta', argumentos: { nome: 'VIP' } } })
  })

  it('`contaminada` entra no formulário, e o cartão avisa que os valores vieram de texto de fora', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), ev(2, 'formulario', { id: 'fm1', tipoDoFormulario: 'lista', recurso: 'etiquetas', dados: {}, contaminada: true }), ev(3, 'formulario', { id: 'fm2', tipoDoFormulario: 'agente', recurso: 'agente', dados: {} })])
    expect(e.turnos[0].formularios!.map((f) => [f.tipo, f.contaminada])).toEqual([['lista', true], ['agente', false]])
    const { container } = render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    const avisos = container.querySelectorAll('.c5-formulario')
    expect(avisos[0].textContent).toMatch(/texto de fora/)
    expect(avisos[1].textContent).not.toMatch(/texto de fora/)
  })
})

describe('formulário copiado para outra conversa (C-I3)', () => {
  it('`encerrado: true` mostra o cartão sem abrir o quadro, mesmo com a rota para chamar', () => {
    const t = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'x' }), ev(2, 'formulario', { id: 'fm1', tipoDoFormulario: 'lista', recurso: 'ui://oryon/abc/cartoes.html', dados: { formulario: 'lista', valores: {} }, ferramentas: ['salvar_etiqueta'], encerrado: true })]).turnos[0]
    expect(t.formularios![0].encerrado).toBe(true)
    const { container } = render(<MemoryRouter><Turno t={t} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={{ ...acoes, chamarDoFormulario: vi.fn() }} /></MemoryRouter>)
    expect(screen.getByText('Este formulário ficou na conversa original.')).toBeTruthy()
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.queryByText(/Preparei um formulário/)).toBeNull()
  })
})

describe('a chamada do cartão do formulário (onda 5, lote 2)', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

  it('cada chamada leva uma `chave` nova (um clique em Salvar); a mesma chave pode ser repetida de propósito', async () => {
    const g = gatewayFalso(() => ({ corpo: { resultado: {} } }))
    await copilotoApi.chamarDoFormulario('c1', 'fm1', 'salvar_etiqueta', { nome: 'VIP' })
    await copilotoApi.chamarDoFormulario('c1', 'fm1', 'salvar_etiqueta', { nome: 'VIP' })
    const [a, b] = g.chamadas.map((c) => c.corpo.chave)
    expect(a).toMatch(UUID)
    expect(b).toMatch(UUID)
    expect(a).not.toBe(b)
    await copilotoApi.chamarDoFormulario('c1', 'fm1', 'salvar_etiqueta', { nome: 'VIP' }, a as string)
    expect(g.chamadas[2].corpo.chave).toBe(a)
  })

  it('`repetida: true` volta com os itens do primeiro clique, sem mudança nova', async () => {
    gatewayFalso(() => ({ corpo: { resultado: { isError: false, content: [] }, acaoId: 'a1', repetida: true, itens: [{ acao: 'Criar VIP', desfecho: 'feita', motivo: null }, { torto: true }] } }))
    const r = lerRespostaDoFormulario(await copilotoApi.chamarDoFormulario('c1', 'fm1', 'salvar_etiqueta', { nome: 'VIP' }))
    expect(r).toMatchObject({ repetida: true, acaoId: 'a1', itens: [{ acao: 'Criar VIP', desfecho: 'feita', motivo: null }] })
    expect(lerRespostaDoFormulario({ resultado: {} })).toMatchObject({ repetida: false, itens: [] })
  })

  it('os erros do gateway viram frases da tela, sem termo técnico', async () => {
    const falha = (status: number, corpo: Record<string, unknown>) => { gatewayFalso(() => ({ status, corpo })); return copilotoApi.chamarDoFormulario('c1', 'fm1', 'salvar_etiqueta', {}).then(() => { throw new Error("não falhou") }, (e: unknown) => e as ErroDoCopiloto) }
    expect((await falha(409, { codigo: 'ja_enviada', error: 'x' })).message).toMatch(/já foi enviada\. Confira/)
    expect((await falha(403, { codigo: 'fora_do_formulario', error: 'ferramenta interna preparar_x' })).message).toBe('Este formulário não pode fazer essa mudança.')
    expect((await falha(404, { error: 'Formulário não encontrado.' })).message).toMatch(/não está mais disponível/)
    const confira = await falha(502, { error: 'A Oryon não respondeu agora. Confira na tela se a mudança foi feita.', acaoId: 'a1' })
    expect(confira.message).toMatch(/Confira na tela se a mudança foi feita/)
    expect(confira.status).toBe(502)
  })
})
