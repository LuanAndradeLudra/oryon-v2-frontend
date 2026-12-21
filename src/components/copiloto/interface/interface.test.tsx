// A resposta em interface na tela: os componentes, o estado, a troca da que chega pela gravada, a conferência e os botões.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { EventoDaTrilha } from '../api'
import { mensagemEmTexto } from '../blocos/texto'
import { aplicarEventos, estadoVazio, separarResposta, type EstadoDaConversa } from '../estado'
import { Turno, type AcoesDoTurno } from '../Turno'
import { InterfaceDaResposta } from './InterfaceDaResposta'
import { CATALOGO } from './compilador'
import { lerInterface } from './tipos'

const EXEMPLO = `Vendemos 40 bolos e a meta era 60.

---js
const [bolos, setBolos] = useState(40)
---
<box titulo="E se vender mais?">
<slider rotulo="Bolos por semana" valor={bolos} aoMudar={setBolos} min={0} max={100}/>
<goal valor={bolos} base={40} meta={60} rotulo="Meta"/>
<row>
<stat rotulo="Rende" valor={bolos * 12} formato="reais"/>
<stat rotulo="Falta para a meta" valor={Math.max(0, 60 - bolos)}/>
</row>
</box>
<button pedido="Planeje chegar a 60 bolos">Planejar</button>
`
const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-20T17:00:00Z', ...dados })
const parcial = (de: number, texto: string): EventoDaTrilha => ({ seq: 0, tipo: 'texto_parcial', em: '', bloco: 0, de, texto })
const conversa = (...mais: EventoDaTrilha[]) => aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'E se eu vender mais?' }), ...mais])
const acoes = (mais: Partial<AcoesDoTurno> = {}): AcoesDoTurno => ({ decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, pedirDoBloco: vi.fn(), ...mais })
const noTurno = (e: EstadoDaConversa, a = acoes()) => <MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={a} /></MemoryRouter>
const controle = () => screen.getByRole('slider') as HTMLInputElement

describe('a interface no chat', () => {
  it('o controle mexido durante a chegada fica onde está, até na troca pela resposta gravada', () => {
    const corte = EXEMPLO.indexOf('<goal')
    let e = conversa(parcial(0, EXEMPLO.slice(0, corte)))
    const { rerender, container } = render(noTurno(e))
    const antes = controle()
    expect(antes.value).toBe('40')
    fireEvent.change(antes, { target: { value: '75' } })
    e = aplicarEventos(e, [parcial(corte, EXEMPLO.slice(corte))])
    rerender(noTurno(e))
    expect(controle()).toBe(antes)
    expect(screen.getByRole('img', { name: '75; Meta: 60' })).toBeInTheDocument()
    e = aplicarEventos(e, [ev(2, 'mensagem', { texto: EXEMPLO, bloco: 0, ui: { v: 1 } }), ev(3, 'fim', { motivo: 'ok' })])
    rerender(noTurno(e))
    expect(controle()).toBe(antes)
    expect(controle().value).toBe('75')
    expect(within(screen.getByText('Rende').parentElement!).getAllByText(/900/).length).toBeGreaterThan(0)
    expect(container.textContent).not.toMatch(/useState|<box|---/)
  })

  it('todo corte do texto desenha, sem código à mostra', () => {
    const { rerender, container } = render(noTurno(conversa(parcial(0, 'V'))))
    for (let i = 2; i <= EXEMPLO.length; i += 3) {
      rerender(noTurno(conversa(parcial(0, EXEMPLO.slice(0, i)))))
      expect(container.querySelector('.c5-turno')!.textContent, `no corte ${i}`).not.toMatch(/<\w|---|useState|undefined|NaN/)
    }
  })

  it('o que ainda chega tem um esqueleto; na gravada, não', () => {
    const texto = 'Oi.\n\n<stat rotulo="A" valor={2}/>\n<bars dados={[{ rotulo: "x"'
    const { container, rerender } = render(<InterfaceDaResposta texto={texto} aoVivo />)
    expect(container.querySelector('.c5-ui-montando.c5-ui-alto')).not.toBeNull()
    rerender(<InterfaceDaResposta texto={texto} />)
    expect(container.querySelector('.c5-ui-montando')).toBeNull()
  })

  it('o botão manda o pedido; sem quem receba, espera desligado', () => {
    const pedir = vi.fn()
    const { rerender } = render(<InterfaceDaResposta texto={EXEMPLO} aoPedir={pedir} />)
    fireEvent.click(screen.getByRole('button', { name: 'Planejar' }))
    expect(pedir).toHaveBeenCalledWith('Planeje chegar a 60 bolos')
    rerender(<InterfaceDaResposta texto={EXEMPLO} />)
    expect(screen.getByRole('button', { name: 'Planejar' })).toBeDisabled()
  })

  it('o número sem leitura leva o aviso na peça dele, e o do texto, no fim', () => {
    const texto = '<stat rotulo="A" valor={2}/>\n<stat rotulo="B" valor={9}/>\nForam 77.'
    const { container } = render(<InterfaceDaResposta texto={texto} ui={{ v: 1, semFonte: [{ i: 1, numeros: ['9'] }, { i: -1, numeros: ['77'] }] }} />)
    const avisos = [...container.querySelectorAll('.c5-ui-ressalva')]
    expect(avisos.map((x) => x.textContent)).toEqual([expect.stringContaining('não achei 9 nos'), expect.stringContaining('não achei 77 nos')])
    expect(avisos[0].closest('.c5-ui-peca')!.textContent).toContain('B')
  })

  it('o artefato no meio da interface vira o cartão, no lugar dele', () => {
    const texto = '<stat rotulo="A" valor={2}/>\n\n```artefato\ntipo: relatorio\ntitulo: Novembro\n---\nCorpo {x}\n```\n\n<stat rotulo="B" valor={3}/>'
    const abrirArtefato = vi.fn()
    const { container } = render(noTurno(conversa(ev(2, 'mensagem', { texto, ui: { v: 1 } }), ev(3, 'fim', { motivo: 'ok' })), acoes({ abrirArtefato })))
    const ordem = container.querySelector('.c5-ui')!.textContent!
    expect(ordem.indexOf('A')).toBeLessThan(ordem.indexOf('Novembro'))
    expect(ordem.indexOf('Novembro')).toBeLessThan(ordem.lastIndexOf('B'))
  })

  it('sem o `ui` do gateway, a mensagem é texto; com ele errado, também', () => {
    expect(lerInterface(undefined)).toBeNull()
    expect(lerInterface({ v: 2 })).toBeNull()
    expect(lerInterface({ v: 1, semFonte: [{ i: 0, numeros: ['1'] }, { i: 'x', numeros: ['2'] }, null] })).toEqual({ v: 1, semFonte: [{ i: 0, numeros: ['1'] }] })
  })

  it('copiar, exportar e a trilha levam palavras, e não código', () => {
    const e = conversa(ev(2, 'mensagem', { texto: EXEMPLO, ui: { v: 1 } }))
    expect(mensagemEmTexto(separarResposta(e.turnos[0]).resposta[0])).toMatch(/Rende: R\$ 480/)
    const depois = aplicarEventos(e, [ev(3, 'ferramenta', { id: 'u1', nome: 'consultar_metricas', origem: 'mcp' })])
    const { trilha, resposta } = separarResposta(depois.turnos[0])
    expect(resposta).toEqual([])
    expect(JSON.stringify(trilha)).not.toMatch(/<box|useState/)
  })
})

describe('os componentes', () => {
  // Dado faltando, de outro tipo ou vazio: nenhum componente pode derrubar a resposta.
  const VALORES = ['', '={null}', '={0}', '={"x"}', '={[]}', '={[null, 1, "a", {}, []]}', '={[{}]}', '={{ a: 1 }}', '={() => 1}', '={0 / 0}']
  it.each(Object.keys(CATALOGO).filter((c) => c !== 'cerca'))('<%s> aguenta sem nada e com qualquer dado', (nome) => {
    const calado = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const v of VALORES) {
      const props = CATALOGO[nome].map((p) => `${p}${v}`).join(' ')
      const { container, unmount } = render(<InterfaceDaResposta texto={`<${nome} ${v ? props : ''}>oi</${nome}>\n\nfica`} aoPedir={() => {}} />)
      expect(container.textContent, `${nome} ${v}`).toContain('fica')
      expect(container.textContent, `${nome} ${v}`).not.toMatch(/NaN|undefined|\[object/)
      unmount()
    }
    expect(calado.mock.calls.map((c) => String(c[0])).filter((m) => !m.includes('key'))).toEqual([])
    calado.mockRestore()
  })
})
