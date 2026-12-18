import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import type { EventoDaTrilha } from './api'
import { AbasC5, propsDoPainel } from './Abas'
import { AnunciosDaConversa, LEMBRETE_MS } from './AnunciosDaConversa'
import { ModalC5 } from './Camada'
import { aplicarEventos, estadoVazio } from './estado'
import { TextoRico } from './TextoRico'

/** Auditoria de UX de 17/12, lote L1: acessibilidade e correções do chat. */

afterEach(() => { cleanup(); vi.useRealTimers() })

let seq = 0
const ev = (tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq: ++seq, tipo, em: new Date().toISOString(), ...dados })
const regiao = () => screen.getByRole('status')

describe('o leitor de tela ouve a conversa uma vez só', () => {
  it('trabalhando, lembrete com a etapa de agora, e a resposta inteira no fim', () => {
    vi.useFakeTimers()
    seq = 0
    const inicio = [ev('turno', { pedido: 'Como foi o mês?' }), ev('plano', { etapas: [{ texto: 'Ler as métricas', estado: 'fazendo' }] })]
    const { rerender } = render(<AnunciosDaConversa estado={aplicarEventos(estadoVazio(), inicio)} aoVivoDesde={0} />)
    expect(regiao()).toHaveTextContent('Copiloto trabalhando no pedido.')
    act(() => { vi.advanceTimersByTime(LEMBRETE_MS) })
    expect(regiao()).toHaveTextContent('Ainda trabalhando: Ler as métricas.')
    const fim = [...inicio, ev('mensagem', { texto: 'Foram **402** atendimentos, 22% a mais.' }), ev('fim_turno', { motivo: 'end_turn' })]
    rerender(<AnunciosDaConversa estado={aplicarEventos(estadoVazio(), fim)} aoVivoDesde={0} />)
    expect(regiao()).toHaveTextContent('Resposta pronta. Foram 402 atendimentos, 22% a mais.')
  })

  it('a conversa antiga, aberta agora, não é lida sozinha', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [ev('turno', { pedido: 'x' }), ev('mensagem', { texto: 'y' }), ev('fim_turno', { motivo: 'end_turn' })])
    render(<AnunciosDaConversa estado={e} aoVivoDesde={Number.MAX_SAFE_INTEGER} />)
    expect(regiao()).toBeEmptyDOMElement()
  })
})

describe('a janela prende e devolve o foco', () => {
  function Tela() {
    const [aberta, setAberta] = useState(false)
    return (
      <>
        <button type="button" onClick={() => setAberta(true)}>Configurações</button>
        <ModalC5 aberto={aberta} aoFechar={() => setAberta(false)} rotulo="Configurações do Copiloto">
          <button type="button">Primeiro</button>
          <button type="button">Último</button>
        </ModalC5>
      </>
    )
  }
  it('abre com o foco dentro, o Tab dá a volta, e o Esc devolve ao botão que abriu', () => {
    render(<Tela />)
    const abrir = screen.getByRole('button', { name: 'Configurações' })
    abrir.focus()
    fireEvent.click(abrir)
    const janela = screen.getByRole('dialog', { name: 'Configurações do Copiloto' })
    expect(janela.contains(document.activeElement)).toBe(true)
    screen.getByRole('button', { name: 'Último' }).focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Primeiro' }))
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Último' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(abrir)
  })
})

describe('as abas do painel', () => {
  function Painel() {
    const [aba, setAba] = useState<'visao' | 'dados' | 'versoes'>('visao')
    return (
      <>
        <AbasC5 id="a" abas={[['visao', 'Visão geral'], ['dados', 'Dados'], ['versoes', 'Versões']]} atual={aba} aoTrocar={setAba} rotulo="Partes do relatório" />
        <div {...propsDoPainel('a', aba)}>{aba}</div>
      </>
    )
  }
  it('só a aberta entra no Tab; as setas trocam; a aba diz qual painel controla', () => {
    render(<Painel />)
    const [visao, dados, versoes] = screen.getAllByRole('tab')
    expect([visao, dados, versoes].map((t) => t.tabIndex)).toEqual([0, -1, -1])
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', visao.id)
    visao.focus()
    fireEvent.keyDown(visao, { key: 'ArrowLeft' })
    expect(versoes).toHaveAttribute('aria-selected', 'true')
    expect(document.activeElement).toBe(versoes)
    fireEvent.keyDown(versoes, { key: 'Home' })
    expect(visao).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(visao, { key: 'ArrowRight' })
    expect(screen.getByRole('tabpanel')).toHaveTextContent('dados')
    expect(dados).toHaveAttribute('aria-controls', screen.getByRole('tabpanel').id)
  })
})

describe('o texto da resposta', () => {
  it('a citação vira citação, sem o ">" na frente', () => {
    render(<TextoRico texto={'Texto do modelo:\n\n> Olá, {{1}}! Feche o ano cuidando da saúde.\n> Responda aqui.\n\nOs preços vêm do catálogo.'} />)
    const citacao = document.querySelector('blockquote')!
    expect(citacao).toHaveTextContent('Olá, {{1}}! Feche o ano cuidando da saúde.')
    expect(document.body.textContent).not.toContain('>')
    expect(screen.getByText('Os preços vêm do catálogo.')).toBeTruthy()
  })
})
