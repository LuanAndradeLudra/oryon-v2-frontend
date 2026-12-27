import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { EventoDaTrilha } from './api'
import { FolhaDoArtefato } from './Artefatos'
import { aplicarEventos, estadoVazio, turnoDaMensagem, type TurnoNaTela } from './estado'
import { lerArtefato } from './leitorDeArtefatos'
import { Turno } from './Turno'

/** QUA-2 e contrato da onda 1, §7: a tela só diz "Conferi" quando a conferência do gateway passou. */

const EM = '2026-12-06T17:05:00Z' // 14h05 em Brasília
const fontes = [
  { rotulo: 'Métricas', periodo: '1 a 30/11', lidoEm: '2026-12-06T17:10:20Z' },
  { rotulo: 'Campanhas', periodo: null, lidoEm: '2026-12-06T17:10:40Z' },
]
let seq = 0
const ev = (tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq: ++seq, tipo, em: EM, ...dados })
const leitura = () => [ev('ferramenta', { id: 'u1', nome: 'consultar_metricas', rotulo: 'Consultou as métricas', fonte: 'métricas' }), ev('resultado', { usoId: 'u1', erro: false })]
const turno = (...meio: Array<() => EventoDaTrilha | EventoDaTrilha[]>): TurnoNaTela => {
  seq = 0
  const evs = [ev('turno', { pedido: 'Como foi novembro?' }), ...meio.flatMap((f) => f()), ev('fim_turno', { motivo: 'end_turn' })]
  return aplicarEventos(estadoVazio(), evs).turnos[0]
}
const resposta = () => ev('mensagem', { texto: 'Foram 402 atendimentos.' })
const conferencia = (dados: Record<string, unknown>) => () => ev('conferencia', { conferidos: 0, semFonte: [], fontes, ...dados })
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }
// 26/12: o rodapé da resposta cabe em uma linha; o que foi conferido e a lista de fontes abrem por ele (os alertas ficam à mostra).
const mostrarTurno = (t: TurnoNaTela) => {
  const r = render(<MemoryRouter><Turno t={t} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
  const pe = screen.queryByTitle('De onde veio e quanto usou')
  if (pe) fireEvent.click(pe)
  return r
}
const mostrarFolha = (t: TurnoNaTela | null) => render(<MemoryRouter><FolhaDoArtefato versoes={[lerArtefato('tipo: relatorio\ntitulo: Novembro\n---\nForam 402.', 3)!]} indice={0} turno={t} aoTrocarVersao={vi.fn()} aoFechar={vi.fn()} /></MemoryRouter>)
const texto = () => document.body.textContent ?? ''

describe('a origem dos números, na resposta e no artefato', () => {
  for (const [onde, mostrar] of [['resposta', mostrarTurno], ['artefato', mostrarFolha]] as const) {
    it(`${onde}: conferida diz quantos números, de onde, de que período e quando leu`, () => {
      mostrar(turno(leitura, resposta, conferencia({ estado: 'conferida', conferidos: 12 })))
      expect(texto()).toContain('Conferi 12 números com os dados lidos')
      expect(texto()).toContain('Métricas (1 a 30/11), Campanhas · lido em 06/12 às 14h10')
    })

    it(`${onde}: com ressalva não leva selo e diz o que ficou sem origem`, () => {
      mostrar(turno(leitura, resposta, conferencia({ estado: 'com_ressalva', conferidos: 3, semFonte: ['R$ 12.345', '18%'] })))
      expect(texto()).toContain('Não achei de onde vieram “R$ 12.345”, “18%”. Confira antes de usar.')
      expect(texto()).not.toMatch(/Conferi \d/)
      expect(texto()).toContain('Métricas (1 a 30/11)')
    })

    it(`${onde}: quando não se aplica, só de onde leu`, () => {
      mostrar(turno(leitura, resposta, conferencia({ estado: 'nao_se_aplica' })))
      expect(texto()).not.toMatch(/Conferi/)
      expect(texto()).toContain('Métricas (1 a 30/11)')
    })

    it(`${onde}: conversa antiga, sem o evento, diz o que consultou e quando, sem selo`, () => {
      const { container } = mostrar(turno(leitura, resposta))
      expect(texto()).toContain('Consultei métricas · 06/12 às 14h05')
      expect(texto()).not.toMatch(/Conferi|lidos agora/)
      expect(container.querySelector('.c5-origem .c5-ic')).toBeNull()
    })
  }

  it('a folha sem o turno (ou sem nenhuma consulta) não afirma nada sobre os números', () => {
    const { unmount } = mostrarFolha(null)
    expect(texto()).not.toMatch(/lidos|Consultei|Conferi/)
    unmount()
    mostrarFolha(turno(resposta))
    expect(texto()).not.toMatch(/lidos|Consultei|Conferi/)
  })

  it('a conferência vale para a resposta que ela viu: texto novo ou revisão depois dela tiram o selo', () => {
    const passou = conferencia({ estado: 'conferida', conferidos: 2 })
    expect(turno(leitura, resposta, passou).conferencia?.estado).toBe('conferida')
    expect(turno(leitura, resposta, passou, resposta).conferencia).toBeNull()
    expect(turno(leitura, resposta, passou, () => ev('revisao', { motivo: 'origem' })).conferencia).toBeNull()
  })

  it('evento com formato estranho não derruba a tela nem vira selo', () => {
    mostrarTurno(turno(leitura, resposta, () => ev('conferencia', { estado: 'conferida', conferidos: 'muitos', fontes: 'x', semFonte: null })))
    expect(texto()).not.toMatch(/Conferi/)
    expect(texto()).toContain('Consultei métricas')
  })

  it('acha o turno da versão do artefato pela mensagem que a trouxe', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'a' }), resposta(), ev('fim_turno', { motivo: 'end_turn' }),
      ev('turno', { pedido: 'b' }), resposta(), ev('fim_turno', { motivo: 'end_turn' }),
    ])
    expect(turnoDaMensagem(e, 2)?.pedido).toBe('a')
    expect(turnoDaMensagem(e, 5)?.pedido).toBe('b')
    expect(turnoDaMensagem(e, 99)).toBeNull()
  })
})

describe('a atividade diz só o que aconteceu', () => {
  it('resposta refeita: não afirma que os números foram conferidos', () => {
    mostrarTurno(turno(leitura, resposta, () => ev('revisao', { motivo: 'origem' }), resposta))
    expect(texto()).not.toContain('Conferi os números')
    expect(texto()).toContain('Refiz a resposta: a primeira tinha valor sem origem nos dados lidos.')
  })

  it('revisão do fechamento ou cancelada não diz "Refiz a resposta"', () => {
    mostrarTurno(turno(leitura, resposta, () => ev('revisao', { motivo: 'origem', etapa: 'fechamento' }), () => ev('revisao', { motivo: 'origem', cancelada: true })))
    expect(texto()).not.toContain('Refiz a resposta')
  })

  it('mudança barrada pela conferência de origem', () => {
    mostrarTurno(turno(leitura, () => ev('origem', { momento: 'escrita', faltam: [{ tipo: 'data', bruto: '20/12', trecho: '' }] }), resposta))
    expect(texto()).toContain('Segurei uma mudança: “20/12” não vinha de nenhum dado lido')
  })

  it('parado pela pessoa não aparece como concluído', () => {
    const t = turno(leitura, resposta)
    mostrarTurno({ ...t, fim: { motivo: 'parado', aviso: null } })
    expect(texto()).toContain('Parado')
    expect(texto()).not.toContain('Concluído')
  })
})
