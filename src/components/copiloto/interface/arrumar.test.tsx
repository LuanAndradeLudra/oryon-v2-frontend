// A resposta só em texto, montada com as peças da casa: o mesmo conteúdo, sem palavra nova nem perdida.
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { EventoDaTrilha } from '../api'
import { aplicarEventos, estadoVazio } from '../estado'
import { Turno, type AcoesDoTurno } from '../Turno'
import { arrumarTexto } from './arrumar'
import { InterfaceDaResposta } from './InterfaceDaResposta'

const PASSOS = `Eu focaria em duas coisas:

1. **Acesso e equipe:** confira a aba **Equipe** [F1].

2. **Conversas.** acompanhe por uma hora
   - *Pode a IA resolver:* marcar horário
   - *Passa na hora:* cobrança

Se quiser, eu mostro.`
const TABELA = `Resumo.

| Campanha | Entregues | Taxa |
|---|---:|---|
| **Outubro Rosa** | 305 | 13,8% [F2] |
| Retorno | 1.230 | 9,4% [F2] |

Fim.`
const NUMEROS = `Veja:

- **Primeira resposta da equipe:** mediana de 15 min 57 s, contra a meta de 15 min.
- **Agendamentos**: 1.504 no período [F1].
- **Conversão:** 91,1% no período [F2].
- **Dezembro:** ainda não há dado.`

describe('arrumarTexto', () => {
  it('a lista numerada com título vira passos, com o que está recuado dentro do passo dele', () => {
    const t = arrumarTexto(PASSOS)
    expect(t).toContain('{"titulo":"Acesso e equipe","detalhe":"Confira a aba **Equipe**."}')
    expect(t).toContain('*Pode a IA resolver:* marcar horário *Passa na hora:* cobrança')
    expect(t).toContain('[F1]')
    expect(t.startsWith('Eu focaria em duas coisas:')).toBe(true)
    expect(t.endsWith('Se quiser, eu mostro.')).toBe(true)
  })
  it('a tabela vira a tabela que ordena, com a fonte no selo', () => {
    const t = arrumarTexto(TABELA)
    expect(t).toContain('<table colunas={["Campanha","Entregues","Taxa"]} linhas={[["**Outubro Rosa**","305","13,8%"],["Retorno","1.230","9,4%"]]} fonte="F2"/>')
  })
  it('os tópicos com número viram cartões; o que não tem número continua texto', () => {
    const t = arrumarTexto(NUMEROS)
    expect(t).toContain('{"rotulo":"Primeira resposta da equipe (mediana)","valor":"15 min 57 s","nota":"Contra a meta de 15 min."}')
    expect(t).toContain('"rotulo":"Agendamentos","valor":1504')
    expect(t).toContain('"valor":91.1,"formato":"porcento"')
    expect(t).toContain('[F1] [F2]')
    expect(t).toContain('- **Dezembro:** ainda não há dado.')
  })
  it.each([
    ['texto corrido', 'Foram **402** conversas e **213** agendamentos.'],
    ['lista sem título', '1. abra a tela\n2. salve'],
    ['tópicos sem número', '- **Equipe:** responde tarde\n- **IA:** vai bem'],
    ['um número só', '- **Equipe:** 46% no prazo\n- **IA:** vai bem'],
    ['datas, faixas e ordinais', '- **Envio:** 04/11 às 9h30\n- **Prazo:** 5 a 10 dias\n- **Vez:** 1ª resposta'],
    ['código', '```\n1. **A:** b\n- **X:** 10\n- **Y:** 20\n```'],
    ['citação', '> 1. **A:** b'],
    ['tabela sem a linha de separação', '| a | b |\n| c | d |'],
  ])('não mexe em %s', (_, t) => { expect(arrumarTexto(t)).toBe(t) })
  it('todo corte do texto ao vivo desenha sem mostrar código', () => {
    for (const t of [PASSOS, TABELA, NUMEROS]) {
      const { container, rerender } = render(<MemoryRouter><InterfaceDaResposta texto="" aoVivo /></MemoryRouter>)
      for (let i = 1; i <= t.length; i += 5) {
        rerender(<MemoryRouter><InterfaceDaResposta texto={arrumarTexto(t.slice(0, i))} aoVivo /></MemoryRouter>)
        expect(container.textContent).not.toMatch(/dados=|colunas=|"titulo"/)
      }
    }
  })
})

const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-21T17:00:00Z', ...dados })
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, pedirDoBloco: vi.fn() } as unknown as AcoesDoTurno
const noTurno = (roteiro: string[], texto: string) => {
  const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'Compare', roteiro }), ev(2, 'mensagem', { texto }), ev(3, 'fim', { motivo: 'ok' })])
  return render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
}
describe('na conversa', () => {
  it('monta quando o pedido aceita peças, e a tabela ordena', () => {
    const { container } = noTurno(['oryon-blocos: Resposta desenhada'], TABELA.replace('| Retorno', '| Pesquisa | 135 | 30,4% |\n| Retorno'))
    expect(container.querySelector('.c5-ui-tabela')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Entregues/ }))
    expect(container.querySelector('tbody td')!.textContent).toBe('Retorno')
  })
  it('no visual simples, na entrega e na conversa antiga, o texto fica como veio', () => {
    expect(noTurno([], TABELA).container.querySelector('.c5-ui')).toBeNull()
  })
})
