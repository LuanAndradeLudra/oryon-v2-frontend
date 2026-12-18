import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { BlocoNaResposta } from './Blocos'
import { textoDoBloco } from './texto'
import type { BlocoDoChat } from './tipos'

/** Auditoria de UX de 17/12, lote L5: mais formas na resposta (rosca, metas, mensagem, lista) e "Ver como tabela". */

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

const desenhar = (b: BlocoDoChat, aoPedir?: (p: string) => void) => render(<MemoryRouter><BlocoNaResposta b={b} conferir={false} aoPedir={aoPedir} /></MemoryRouter>)

describe('as formas novas', () => {
  it('rosca: as fatias com o valor e a parte de cada uma; no menu, vira tabela e lembra a escolha', () => {
    const rosca: BlocoDoChat = { tipo: 'rosca', titulo: 'Quem resolveu', formato: 'numero', fonte: 'F1', itens: [{ rotulo: 'IA', medida: { valor: 257 } }, { rotulo: 'Equipe', medida: { valor: 93 } }] }
    const { unmount } = desenhar(rosca)
    const fig = screen.getByRole('figure')
    expect(within(fig).getByText('IA').closest('li')).toHaveTextContent('IA25773%')
    fireEvent.click(screen.getByRole('button', { name: 'Mais ações: Quem resolveu' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ver como tabela' }))
    expect(screen.getByRole('table')).toHaveTextContent('Equipe93')
    expect(localStorage.getItem('copiloto:forma:rosca')).toBe('tabela')
    unmount()
    desenhar(rosca)
    expect(screen.getByRole('table')).toBeTruthy()
  })

  it('metas: diz se está no alvo, e a meta que é teto (tempo de espera) vale ao contrário', () => {
    desenhar({ tipo: 'metas', titulo: 'Metas do mês', fonte: 'F1', itens: [
      { rotulo: 'Resolução da IA', formato: 'percentual', atual: { valor: 73 }, meta: 60 },
      { rotulo: '1ª resposta da equipe', formato: 'minutos', atual: { valor: 17 }, meta: 15, menor: true },
    ] })
    const [ia, equipe] = screen.getAllByRole('listitem')
    expect(ia).toHaveTextContent('No alvo · meta de 60%')
    expect(equipe).toHaveTextContent('Acima do limite · meta até 15 min')
  })

  it('mensagem: a bolha do WhatsApp com a variável marcada; o número sem leitura leva a ressalva', () => {
    desenhar({ tipo: 'mensagem', titulo: 'Dezembro, check-ups', texto: 'Olá, {{1}}! Check-up por R$ 450.', semFonte: true })
    expect(screen.getByText('{{1}}')).toHaveClass('c5-variavel')
    expect(screen.getByText(/não está nos dados que li/)).toBeTruthy()
  })

  it('lista: em ordem, com o motivo, e o "Pedir" manda a frase pronta', () => {
    const aoPedir = vi.fn()
    desenhar({ tipo: 'lista', titulo: 'Quem chamar primeiro', itens: [{ rotulo: 'Jorge F.', detalhe: 'lista de espera', pedido: 'Abra a conversa do Jorge F.' }, { rotulo: 'Heloísa C.' }] }, aoPedir)
    expect(screen.getByText('lista de espera')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Pedir' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Pedir' }))
    expect(aoPedir).toHaveBeenCalledWith('Abra a conversa do Jorge F.')
  })

  it('em texto (copiar, exportar): cada forma nova em palavras', () => {
    expect(textoDoBloco({ tipo: 'metas', titulo: 'Metas', itens: [{ rotulo: 'Espera', formato: 'minutos', atual: { valor: 17 }, meta: 15, menor: true }] })).toBe('Metas:\n- Espera: 17 min; meta até 15 min')
    expect(textoDoBloco({ tipo: 'lista', titulo: 'Quem chamar', itens: [{ rotulo: 'Jorge F.', detalhe: 'lista de espera' }] })).toBe('Quem chamar:\n1. Jorge F.: lista de espera')
  })
})
