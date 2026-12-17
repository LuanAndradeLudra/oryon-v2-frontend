import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { EventoDaTrilha } from './api'
import { aplicarEventos, estadoVazio } from './estado'
import { destinoDaFonte, fontesPorCodigo, lerPeriodo } from './fontes'
import { Turno } from './Turno'

/** Onda 5, §6.3: `[F3]` vira um selo que abre a tela com os filtros na URL; tela que não lê a URL abre sem filtro e o selo diz "filtre por …". */

const EM = '2026-12-15T12:00:00Z'
let seq = 0
const ev = (tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq: ++seq, tipo, em: EM, ...dados })
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }

const turno = (texto: string, fontes: unknown[] | null) => {
  seq = 0
  const evs = [ev('turno', { pedido: 'Como foi novembro?' }), ev('mensagem', { texto }), ...(fontes ? [ev('conferencia', { conferidos: 2, semFonte: [], fontes })] : []), ev('fim_turno', { motivo: 'end_turn' })]
  return aplicarEventos(estadoVazio(), evs).turnos[0]
}
const mostrar = (t: ReturnType<typeof turno>) => render(<MemoryRouter><Turno t={t} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)

const negocios = { rotulo: 'Negócios', periodo: { de: '2026-11-01', ate: '2026-11-30' }, lidoEm: EM, codigo: 'F1', tela: '/pipelines', filtros: { periodo: '30d', resp: 'ana' } }
const relatorio = { rotulo: 'Métricas do mês', periodo: null, lidoEm: EM, codigo: 'F2', tela: '/atendimentos', filtros: { canal: 'whatsapp' } }

describe('o selo de fonte', () => {
  it('[F1] vira um link para a tela, com os filtros que ela lê na URL', () => {
    mostrar(turno('Foram 402 negócios [F1] no mês.', [negocios]))
    const selo = screen.getByRole('link', { name: /Abrir a fonte F1/ })
    expect(selo.textContent).toBe('F1')
    expect(selo.getAttribute('href')).toBe('/pipelines?periodo=30d&resp=ana')
    expect(document.body.textContent).not.toContain('[F1]')
  })

  it('tela que ainda não lê a URL abre sem filtro, e o selo diz por qual NOME de filtro procurar, nunca o valor nem o id', () => {
    const id = '3fa85f64-5717-4562-b3fc-2c963f66afa6'
    const conversas = { ...relatorio, tela: '/conversations', filtros: { status: 'open', responsavelId: id, etiquetaId: id } }
    mostrar(turno('Foram 90 [F2] atendimentos.', [conversas]))
    const selo = screen.getByRole('link', { name: /Abrir a fonte F2/ })
    expect(selo.getAttribute('href')).toBe('/conversations')
    expect(selo.getAttribute('title')).toContain('abre sem filtro; filtre por situação, responsável, etiqueta')
    const lido = `${selo.getAttribute('title')} ${selo.getAttribute('aria-label')}`
    expect(lido).not.toContain('open')
    expect(lido).not.toContain(id)
  })

  it('/pipelines/<id> vale como /pipelines, e responsavelId vira `resp` (o id que a página de funis lê)', () => {
    const f = fontesPorCodigo([{ ...negocios, periodo: null, tela: '/pipelines/9b1c2d3e', filtros: { responsavelId: 'u-1', etapaId: 'e-1' } }]).F1
    const d = destinoDaFonte(f)
    expect(d.href).toBe('/pipelines/9b1c2d3e?resp=u-1')
    expect(d.semFiltro).toEqual(['etapa'])
    expect(destinoDaFonte({ ...f, filtros: { responsavelId: 'sem_responsavel' } }).href).toBe('/pipelines/9b1c2d3e?resp=none')
  })

  it('código que a conferência não tem sai do texto; com a conferência ainda por vir, fica só o rótulo, sem link', () => {
    mostrar(turno('Veja [F7] aqui.', [negocios]))
    expect(screen.queryByText('F7')).toBeNull()
    expect(document.body.textContent).not.toContain('[F7]')
    expect(document.body.textContent).toContain('Veja  aqui.')
  })

  it('sem conferência ainda (texto recém-escrito), o selo aparece sem link', () => {
    mostrar(turno('Veja [F7].', null))
    expect(screen.queryByRole('link', { name: /F7/ })).toBeNull()
    expect(screen.getByText('F7').tagName).toBe('SUP')
  })

  it('fonte da conferência sem tela continua selo, sem link; "F03" vale por F3', () => {
    mostrar(turno('Dois [F2] e [F03].', [{ ...relatorio, tela: null }, { ...negocios, codigo: 'F3' }]))
    expect(screen.getByText('F2').tagName).toBe('SUP')
    expect(screen.queryByRole('link', { name: /F2/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Abrir a fonte F03/ })).toBeTruthy()
  })

  it('a rota da fonte é do app: endereço de fora, com esquema ou barra dupla, não vira link', () => {
    const f = (tela: string) => fontesPorCodigo([{ rotulo: 'x', periodo: null, lidoEm: EM, codigo: 'F1', tela }])
    expect(Object.keys(f('https://evil.example/x'))).toEqual([])
    expect(Object.keys(f('//evil.example'))).toEqual([])
    expect(Object.keys(f('/pipelines?x=1'))).toEqual([])
    expect(Object.keys(f('/pipelines'))).toEqual(['F1'])
  })

  it('o valor do filtro entra codificado na URL e sem caractere de direção', () => {
    const fontes = fontesPorCodigo(aplicarEventos(estadoVazio(), [ev('turno', { pedido: 'x' }), ev('conferencia', { fontes: [{ ...negocios, filtros: { q: 'a&b=c\u202e#x' } }] })]).turnos[0].conferencia!.fontes)
    expect(fontes.F1.filtros.q).toBe('a&b=c#x')
    expect(destinoDaFonte(fontes.F1).href).toBe('/pipelines?q=a%26b%3Dc%23x')
  })

  it('o período vem como `{ de, ate }` do backend ou como texto do gateway antigo', () => {
    expect(lerPeriodo({ de: '2026-11-01', ate: '2026-11-30' })).toBe('01/11 a 30/11')
    expect(lerPeriodo('1 a 30/11')).toBe('1 a 30/11')
    expect(lerPeriodo(null)).toBeNull()
  })
})
