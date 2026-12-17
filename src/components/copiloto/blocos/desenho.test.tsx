import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { fixarEscrito, lerEscritos, useEscritos } from '@/components/genui/escrita/armazenamento'
import { montarDocumento } from '@/components/genui/escrita/documento'
import { api } from '@/services/api'
import type { EventoDaTrilha } from '../api'
import { Conversa } from '../Conversa'
import { aplicarEventos, estadoVazio } from '../estado'
import { gatewayFalso } from '../gatewayFalso'
import { codigoDoBloco } from './codigoDoBloco'
import type { BlocoDoChat } from './tipos'

const DONO = '22222222-2222-4222-8222-222222222222'
vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '22222222-2222-4222-8222-222222222222', firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

const CODIGO = '<p>Raias</p><script>oryon.catalogo()</script>'
const PEDIDO = { id: 'D1', usoId: 'u', titulo: 'Jornada do paciente', pedido: 'Em raias.', dados: [] }
const ESCRITA = '/tela/gerar'

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(api, 'get').mockResolvedValue({ data: { metricas: [], conjuntos: [], fonte: '', lidoEm: '' } })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

/** `escrita`: a recusa da rota da tela; sem ela, a escrita fica em curso. */
function conversa(escrita?: { status: number; corpo: unknown }) {
  let soltar: () => void = () => undefined
  const espera = new Promise<void>((r) => { soltar = r })
  const g = gatewayFalso(async (c) => {
    if (c.caminho === ESCRITA) { if (escrita) return escrita; await espera; return { status: 500 } }
    if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
    return { corpo: { modo: 'perguntar', nivel: 'auto' } }
  })
  const r = render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={() => {}} /></MemoryRouter>)
  return { g, r, soltar }
}
const cerca = '```bloco\n{"tipo":"desenho","id":"D1"}\n```'
const RESPOSTA = { texto: `Antes.\n${cerca}\nDepois.`, blocos: [{ inicio: 7, fim: 7 + cerca.length, estado: 'ok', bloco: { tipo: 'desenho', id: 'D1' } }] }

describe('o desenho na conversa', () => {
  it('é pedido uma vez, com o catálogo; o lugar fica reservado e a caixa isolada entra com o código', async () => {
    const { g } = conversa()
    await g.emitir(['turno', { pedido: 'Desenhe a jornada' }], ['desenho', PEDIDO])
    await waitFor(() => expect(g.de('POST', ESCRITA)).toHaveLength(1))
    expect(g.de('POST', ESCRITA)[0].corpo).toMatchObject({ versao: 1, desenho: { conversaId: 'c1', id: 'D1' }, catalogo: { metricas: [] } })
    expect(g.de('POST', ESCRITA)[0].corpo).not.toHaveProperty('pedido')
    expect(g.de('POST', ESCRITA)[0].corpo).not.toHaveProperty('refazer')
    await g.emitir(['mensagem', RESPOSTA], ['fim_turno', { motivo: 'end_turn' }])
    expect(screen.getByText('Depois.')).toBeInTheDocument()
    expect(screen.getByText(/Desenhando…/)).toBeInTheDocument()
    await g.emitir(['desenho_pronto', { id: 'D1', codigo: CODIGO, resumo: 'Mostra as raias.', alertas: [] }])
    const caixa = await screen.findByTitle('Desenho: Jornada do paciente')
    expect(caixa).toHaveAttribute('sandbox', 'allow-scripts')
    expect(caixa.getAttribute('srcdoc')).toContain("default-src 'none'")
    expect(caixa.getAttribute('srcdoc')).toContain(CODIGO)
    expect(screen.queryByText(/Desenhando…/)).toBeNull()
    expect(screen.getByText('Mostra as raias.')).toBeInTheDocument()
    expect(g.de('POST', ESCRITA)).toHaveLength(1)
  })

  it('a falha diz o motivo e deixa tentar de novo; a outra aba já pedindo não é falha', async () => {
    const { g, r } = conversa({ status: 402, corpo: { codigo: 'franquia_esgotada', error: 'A franquia acabou.' } })
    await g.emitir(['turno', { pedido: 'Desenhe' }], ['desenho', PEDIDO], ['mensagem', RESPOSTA], ['fim_turno', { motivo: 'end_turn' }])
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(g.de('POST', ESCRITA)).toHaveLength(2))
    r.unmount()
    const outra = conversa({ status: 409, corpo: { codigo: 'ja_desenhando', error: 'x' } })
    await outra.g.emitir(['turno', { pedido: 'Desenhe' }], ['desenho', PEDIDO], ['mensagem', RESPOSTA], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(outra.g.de('POST', ESCRITA)).toHaveLength(1))
    await act(async () => { await new Promise((ok) => setTimeout(ok, 20)) })
    expect(screen.getByText(/Desenhando…/)).toBeInTheDocument()
  })

  it('a falha gravada na conversa solta a aba que só esperava; o desenho já pronto só é refeito a pedido', async () => {
    const { g } = conversa({ status: 409, corpo: { codigo: 'ja_desenhando', error: 'x' } })
    await g.emitir(['turno', { pedido: 'Desenhe' }], ['desenho', PEDIDO], ['mensagem', RESPOSTA], ['fim_turno', { motivo: 'end_turn' }])
    await waitFor(() => expect(g.de('POST', ESCRITA)).toHaveLength(1))
    await g.emitir(['desenho_falhou', { id: 'D1', codigo: 'codigo_recusado' }])
    expect(screen.getByText(/não passou na conferência de segurança/)).toBeInTheDocument()
    expect(screen.queryByText(/Desenhando…/)).toBeNull()
    await g.emitir(['desenho_pronto', { id: 'D1', codigo: CODIGO, resumo: '', alertas: [] }])
    expect(screen.queryByText(/conferência de segurança/)).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Refazer' }))
    await waitFor(() => expect(g.de('POST', ESCRITA)).toHaveLength(2))
    expect(g.de('POST', ESCRITA)[1].corpo).toMatchObject({ refazer: true })
  })

  it('quem fechou o painel e voltou logo não precisa pedir; num desenho antigo, só a pedido', async () => {
    const pedir = async (minutos: number) => {
      const { g, r } = conversa()
      const em = new Date(Date.now() - minutos * 60_000).toISOString()
      await g.emitir(['turno', { em, pedido: 'Desenhe' }], ['desenho', { em, ...PEDIDO }], ['mensagem', { em, ...RESPOSTA }], ['fim_turno', { em, motivo: 'end_turn' }])
      expect(g.de('POST', ESCRITA)).toHaveLength(0)
      await act(async () => { await new Promise((ok) => setTimeout(ok, 1_700)) })
      const n = g.de('POST', ESCRITA).length
      r.unmount()
      return n
    }
    expect(await pedir(1)).toBe(1)
    expect(await pedir(30)).toBe(0)
  })

  it('o desenho que o texto não posicionou entra depois da resposta; o código mostra o que foi escrito', async () => {
    const { g } = conversa()
    await g.emitir(['turno', { pedido: 'Desenhe' }], ['desenho', PEDIDO], ['mensagem', { texto: 'Pronto.' }], ['desenho_pronto', { id: 'D1', codigo: CODIGO, resumo: '', alertas: ['número escrito à mão'] }], ['fim_turno', { motivo: 'end_turn' }])
    await screen.findByTitle('Desenho: Jornada do paciente')
    expect(screen.getByText(/Há número escrito à mão/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fixar no Dashboard' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver código' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('<p>Raias</p>')
  })

  it('fixar cria o painel da pessoa no Dashboard; com dado avulso, que ficaria velho, o botão não aparece', async () => {
    const { g, r } = conversa()
    await g.emitir(['turno', { pedido: 'Desenhe' }], ['desenho', PEDIDO], ['mensagem', RESPOSTA], ['desenho_pronto', { id: 'D1', codigo: CODIGO, resumo: '', alertas: [] }])
    fireEvent.click(await screen.findByRole('button', { name: 'Fixar no Dashboard' }))
    const [p] = await waitFor(() => { const ps = lerEscritos(DONO); expect(ps).toHaveLength(1); return ps })
    expect(p).toMatchObject({ titulo: 'Jornada do paciente', codigo: CODIGO })
    expect(await screen.findByRole('link', { name: 'Abrir no Dashboard' })).toHaveAttribute('href', `/dashboard?painel=${p.painel}`)
    r.unmount()
    const com = conversa()
    await com.g.emitir(['turno', { pedido: 'Desenhe' }], ['desenho', { ...PEDIDO, dados: [{ rotulo: 'A', valor: 1, formato: 'numero', texto: '1' }] }], ['mensagem', RESPOSTA], ['desenho_pronto', { id: 'D1', codigo: CODIGO, resumo: '', alertas: [] }])
    expect(await screen.findByRole('button', { name: 'Ver código' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fixar no Dashboard' })).toBeNull()
  })
})

describe('os eventos do desenho', () => {
  it('o dado conferido guarda a fonte, que vira o selo', () => {
    const e = estado({ tipo: 'desenho', ...PEDIDO, dados: [{ rotulo: 'A', valor: 1, formato: 'numero', texto: '1', fonte: 'F2' }, { rotulo: 'B', valor: 2, formato: 'numero', texto: '2', fonte: '<b>' }] })
    expect(e.desenhos![0].dados.map((d) => d.fonte)).toEqual(['F2', undefined])
  })
  const estado = (...evs: Array<Record<string, unknown>>) => aplicarEventos(estadoVazio(), [{ tipo: 'turno', pedido: 'x' }, ...evs].map((e, i) => ({ seq: i + 1, em: '', ...e })) as unknown as EventoDaTrilha[])
  it('valem a última escrita, o pedido uma vez só e nada fora do formato', () => {
    const e = estado({ tipo: 'desenho', ...PEDIDO }, { tipo: 'desenho', ...PEDIDO, titulo: 'Outro' }, { tipo: 'desenho', id: '<b>' }, { tipo: 'desenho_pronto', id: 'D1', codigo: 'a' }, { tipo: 'desenho_pronto', id: 'D1', codigo: 'b', alertas: [] }, { tipo: 'desenho_pronto', id: 'D1', codigo: 'x'.repeat(60_001) }, { tipo: 'desenho_pronto', id: 'D7', codigo: 'c' })
    expect(e.desenhos).toEqual([{ id: 'D1', turnoSeq: 1, seq: 2, em: '', titulo: 'Jornada do paciente', dados: [], codigo: 'b', codigoSeq: 6, resumo: '', comNumeroFixo: false, falha: null }])
  })
})

describe('o que entra na caixa', () => {
  it('os valores conferidos vão só leitura, antes do código, e não fecham a etiqueta do script', () => {
    const doc = montarDocumento({ codigo: CODIGO, canal: 'abcdef0123456789', tema: 'claro', conferidos: [{ rotulo: '</script><img src=x>', valor: 42 }] })
    expect(doc).not.toContain('</script><img')
    expect(doc.indexOf('oryonConferidos')).toBeGreaterThan(doc.indexOf('Content-Security-Policy'))
    expect(doc.indexOf('oryonConferidos')).toBeLessThan(doc.indexOf(CODIGO))
    expect(montarDocumento({ codigo: CODIGO, canal: 'abcdef0123456789', tema: 'claro' })).not.toContain('oryonConferidos')
  })
})

describe('o bloco de métrica no Dashboard', () => {
  const linha: BlocoDoChat = { tipo: 'linha', titulo: 'Por </script> dia', formato: 'numero', leitura: { metrica: 'attendances', periodo: { de: '2026-11-18', ate: '2026-12-17', rolante: '30d' }, por: 'dia', comparar: true } }
  it('leva a leitura, e não valores; o "30 dias" anda com o calendário e o período em datas fica', () => {
    const codigo = codigoDoBloco(linha)!
    expect(codigo).toContain('oryon.serie({"metrica":"attendances","por":"dia","comparar":"anterior","periodo":"30d"})')
    expect(codigo).not.toContain('Por </script>')
    expect(codigoDoBloco({ ...linha, leitura: { ...linha.leitura!, periodo: { de: '2026-11-01', ate: '2026-11-30' } } } as BlocoDoChat)).toContain('"periodo":{"de":"2026-11-01","ate":"2026-11-30"}')
  })
  it('o bloco com valor copiado não se fixa: ficaria parado no tempo', () => {
    expect(codigoDoBloco({ tipo: 'barras', titulo: 'X', formato: 'numero', itens: [{ rotulo: 'A', medida: { valor: 1 } }] })).toBeNull()
    expect(codigoDoBloco({ tipo: 'numeros', itens: [{ rotulo: 'A', formato: 'numero', medida: { valor: 1 } }, { rotulo: 'B', formato: 'numero', leitura: { metrica: 'x', periodo: { de: '2026-11-01', ate: '2026-11-30' } } }] })).toBeNull()
  })
  it('com o Dashboard aberto, o painel fixado aparece e a próxima gravação dele não o apaga', () => {
    const { result } = renderHook(() => useEscritos(DONO))
    let fixado = ''
    act(() => { const r = fixarEscrito(DONO, 'Da conversa', CODIGO); if (r.ok) fixado = r.painel })
    expect(result.current.paineis.map((p) => p.painel)).toEqual([fixado])
    act(() => { result.current.criar('p-outro', 'Outro') })
    expect(lerEscritos(DONO).map((p) => p.painel)).toEqual([fixado, 'p-outro'])
  })
  it('o teto é o de painéis do Dashboard', () => {
    for (let i = 0; i < 8; i++) expect(fixarEscrito(DONO, `P${i}`, CODIGO).ok).toBe(true)
    expect(fixarEscrito(DONO, 'P9', CODIGO)).toEqual({ ok: false, motivo: 'cheio' })
  })
})
