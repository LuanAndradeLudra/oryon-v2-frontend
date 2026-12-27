import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { EventoDaTrilha } from './api'
import { aplicarEventos, estadoVazio, type TurnoNaTela } from './estado'
import { Turno } from './Turno'

/**
 * Auditoria de 22/12 (2.1): o verificador do fim do turno manda em `conferencia.achados` o que ficou depois da reescrita
 * A tela mostra cada um, com a correção só quando é um fato (G1, G5, G14), na linha de origem, sem banner.
 */

const EM = '2026-12-22T12:00:00Z'
let seq = 0
const ev = (tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq: ++seq, tipo, em: EM, ...dados })
const turno = (conferencia: Record<string, unknown>): TurnoNaTela => {
  seq = 0
  return aplicarEventos(estadoVazio(), [
    ev('turno', { pedido: 'Quanto soma a grade?' }), ev('mensagem', { texto: 'A grade soma 1.500 pedidos.' }),
    ev('conferencia', { conferidos: 0, semFonte: [], fontes: [{ rotulo: 'Pedidos', periodo: '1 a 30/11', lidoEm: EM }], ...conferencia }), ev('fim_turno', { motivo: 'end_turn' }),
  ]).turnos[0]
}
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }
const mostrar = (t: TurnoNaTela) => render(<MemoryRouter><Turno t={t} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)

describe('os achados do verificador na tela', () => {
  it('cada achado, com a correção quando o código sabe, na lista de pontos a conferir; sem selo', () => {
    mostrar(turno({ estado: 'com_ressalva', achados: [
      { g: 'G1', problema: '1.500 não é o total da peça', correcao: 'o total da peça é 1.541' },
      { g: 'G14', problema: '"R$ 68" está ao lado do link de abrasel.com.br, mas não no que a pesquisa leu nessa página', correcao: 'confira na página antes de usar' },
      { g: 'G8', problema: 'o botão pede "Liste os pedidos de almoço", e a resposta diz que não há "pedidos de almoço"', correcao: 'troque o botão por um próximo passo que existe nos dados, ou tire-o' },
      { g: 'G1', problema: '1.500 não é o total da peça', correcao: 'o total da peça é 1.541' },
    ] }))
    const itens = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(itens).toEqual([
      '1.500 não é o total da peça: o total da peça é 1.541.',
      '"R$ 68" está ao lado do link de abrasel.com.br, mas não no que a pesquisa leu nessa página: confira na página antes de usar.',
      'O botão pede "Liste os pedidos de almoço", e a resposta diz que não há "pedidos de almoço".',
    ])
    const texto = document.body.textContent ?? ''
    expect(texto).toContain('Pontos a conferir')
    expect(texto).toContain('Confira antes de usar.')
    // O achado já diz o que ficou: a frase genérica de "sem origem" não vem junto, e não há selo de conferido.
    expect(texto).not.toContain('Parte dos números ficou sem origem')
    expect(texto).not.toMatch(/Conferi \d/)
    // Cor só para estado: a linha leva a classe da ressalva, e nada de banner novo.
    expect(document.querySelector('.c5-origem.c5-ressalva')).not.toBeNull()
  })

  it('o achado com formato estranho fica de fora; texto longo é cortado, sem caractere invisível', () => {
    const t = turno({ estado: 'com_ressalva', achados: [
      { g: 'X1', problema: 'inventado' }, { g: 'G3', problema: '' }, null, 7, { g: 'G3', problema: `sem segunda\u202e${'x'.repeat(400)}` },
    ] })
    expect(t.conferencia?.achados).toHaveLength(1)
    expect(t.conferencia?.achados[0].problema).not.toContain('\u202e')
    expect(t.conferencia?.achados[0].problema.length).toBeLessThanOrEqual(300)
    expect(turno({ estado: 'conferida', conferidos: 2 }).conferencia?.achados).toEqual([])
  })
})
