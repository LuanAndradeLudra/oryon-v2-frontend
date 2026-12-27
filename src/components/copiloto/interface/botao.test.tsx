// O botão com tipo (auditoria de 22/12, L5): a fonte abre a tela dela com os filtros e o rótulo da tela, a ação manda o
// pedido que prepara a mudança, o pedido vai como fala da pessoa, `abrir` leva à tela inteira. O botão inválido que o
// modelo escreve não quebra a resposta: cai no tipo seguinte que valer, ou some.
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { EventoDaTrilha } from '../api'
import { aplicarEventos, estadoVazio } from '../estado'
import { codigosDasFontes, fontesPorCodigo } from '../fontes'
import { FontesDoTurno } from '../SeloDeFonte'
import { Turno, type AcoesDoTurno } from '../Turno'
import { InterfaceDaResposta } from './InterfaceDaResposta'
import { rotuloDaFonte } from './valores'

const EM = '2026-12-22T12:00:00Z'
const NEGOCIOS = { rotulo: 'Negócios em Pagamento', periodo: { de: '2026-11-01', ate: '2026-11-30' }, lidoEm: EM, codigo: 'F1', tela: '/pipelines', filtros: { periodo: '30d', etapaId: 'e-1' } }

function Onde() {
  const l = useLocation()
  return <output aria-label="endereço">{`${l.pathname}${l.search}`}</output>
}
function mostrar(texto: string, { fontes = [NEGOCIOS] as unknown[] | null, pedir = vi.fn() } = {}) {
  const lidas = fontes ? aplicarEventos(estadoVazio(), [{ seq: 1, tipo: 'turno', em: EM, pedido: 'x' }, { seq: 2, tipo: 'conferencia', em: EM, conferidos: 1, semFonte: [], fontes }]).turnos[0].conferencia?.fontes : undefined
  render(
    <MemoryRouter initialEntries={['/copilot']}>
      <FontesDoTurno.Provider value={{ porCodigo: fontesPorCodigo(lidas), conhecidos: codigosDasFontes(lidas) }}>
        <InterfaceDaResposta texto={texto} aoPedir={pedir} />
      </FontesDoTurno.Provider>
      <Onde />
    </MemoryRouter>,
  )
  return pedir
}
/** Os botões com texto (o menu da peça é só ícone). */
const botoes = () => screen.queryAllByRole('button').map((b) => b.textContent).filter(Boolean)

describe('o botão com tipo', () => {
  it('fonte: o rótulo vem da tela, a dica diz o período e o filtro que falta, e abre com os filtros que a tela lê', () => {
    mostrar('Trinta e oito param no pagamento.\n\n<button fonte="F1">Ver tudo</button>')
    const b = screen.getByRole('button', { name: /Abrir Negócios em Pagamento/ })
    expect(b.getAttribute('title')).toBe('Negócios em Pagamento · 01/11 a 30/11 · abre sem filtro; filtre por etapa, período')
    fireEvent.click(b)
    expect(screen.getByLabelText('endereço').textContent).toBe('/pipelines?periodo=30d')
  })

  it('a fonte que o turno não tem cai no pedido; sozinha, ou antes da conferência, o botão some e o texto fica', () => {
    mostrar('Fica assim.\n\n<button fonte="F9" pedido="Escreva o aviso do feriado">Escrever o aviso</button>')
    expect(botoes()).toEqual(['Escrever o aviso'])
    document.body.innerHTML = ''
    mostrar('Fica assim.\n\n<button fonte="F9"/>')
    expect(botoes()).toEqual([])
    expect(document.body.textContent).toContain('Fica assim.')
    document.body.innerHTML = ''
    mostrar('Fica assim.\n\n<button fonte="F1"/>', { fontes: null })
    expect(botoes()).toEqual([])
  })

  it('ação: manda o pedido que prepara a mudança, e diz que nada muda sem a aprovação', () => {
    const pedir = mostrar('Cobrar hoje é o mais barato.\n\n<button acao="preparar_envio_de_texto" pedido="Prepare a cobrança dos três clientes atrasados">Preparar a cobrança</button>')
    const b = screen.getByRole('button', { name: 'Preparar a cobrança' })
    expect(b.getAttribute('title')).toMatch(/nada muda sem a sua aprovação/)
    fireEvent.click(b)
    expect(pedir).toHaveBeenCalledWith('Prepare a cobrança dos três clientes atrasados')
  })

  it('pedido: vai como fala da pessoa; sem rótulo, a primeira parte do pedido', () => {
    const pedir = mostrar('Ok.\n\n<button pedido="Liste as 12 conversas sem resposta, da mais antiga à mais nova"/>')
    fireEvent.click(screen.getByRole('button', { name: 'Liste as 12 conversas sem resposta' }))
    expect(pedir).toHaveBeenCalledWith('Liste as 12 conversas sem resposta, da mais antiga à mais nova')
  })

  it('o botão inválido some sem levar a resposta: tela que não existe, ação sem pedido, nada', () => {
    mostrar('A conclusão continua aqui.\n\n<numbers titulo="Novembro" dados={[{rotulo:"Pedidos", valor:190}]}/>\n\n<button abrir="relatorios">Abrir relatórios</button>\n\n<button acao="preparar_envio_de_texto">Preparar</button>\n\n<button>Nada</button>\n\n<button abrir="funis"/>')
    expect(botoes()).toEqual(['Abrir Funis'])
    expect(document.body.textContent).toContain('A conclusão continua aqui.')
    expect(document.body.textContent).toContain('Pedidos')
  })

  it('o rótulo da fonte é cortado como o do pedido', () => {
    expect(rotuloDaFonte('Conversas abertas sem responsável na linha de vendas do centro')).toBe('Abrir Conversas abertas sem responsável')
  })
})

describe('no turno, a fonte vem da conferência', () => {
  it('o botão da fonte aparece quando a conferência chega com a fonte', () => {
    const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: EM, ...dados })
    const evs = [ev(1, 'turno', { pedido: 'Onde param os pedidos?' }), ev(2, 'mensagem', { texto: 'Param no pagamento.\n\n<button fonte="F1"/>', ui: { v: 1 } }), ev(3, 'conferencia', { conferidos: 1, semFonte: [], fontes: [NEGOCIOS], estado: 'conferida' }), ev(4, 'fim_turno', { motivo: 'end_turn' })]
    const acoes: AcoesDoTurno = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, pedirDoBloco: vi.fn() }
    render(<MemoryRouter><Turno t={aplicarEventos(estadoVazio(), evs).turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    expect(screen.getByRole('button', { name: /Abrir Negócios em Pagamento/ })).toBeInTheDocument()
  })
})
