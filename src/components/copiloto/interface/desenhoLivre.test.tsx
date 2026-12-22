// O desenho livre da resposta (`<desenho>`): o título fora, o código na caixa isolada, a espera enquanto ele chega e o
// pedido do desenho pelo caminho dos botões. Ao vivo (F3), a caixa abre com o primeiro pedaço que aparece.

import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { criarPonte, type JanelaDaCaixa, type LeitorDaPonte } from '@/components/genui/escrita/ponte'
import { InterfaceDaResposta } from './InterfaceDaResposta'

const DESENHO = 'A conclusão.\n\n<desenho titulo="Como o pedido anda">\n<div class="a"><b data-fonte="F1">305</b> entregues</div>\n<script>document.querySelector(".a").dataset.ok = "1"</script>\n</desenho>\n\nDepois, o que fazer.'

describe('o desenho livre na resposta', () => {
  it('mostra o título fora e roda o código na caixa isolada, sem rede', async () => {
    const { container } = render(<InterfaceDaResposta texto={DESENHO} ui={{ v: 1 }} />)
    expect(await screen.findByText('Como o pedido anda')).toBeTruthy()
    const caixa = await waitFor(() => { const f = container.querySelector('iframe'); if (!f) throw new Error('sem caixa'); return f })
    expect(caixa.getAttribute('sandbox')).toBe('allow-scripts')
    expect(caixa.getAttribute('title')).toBe('Desenho: Como o pedido anda')
    const doc = caixa.getAttribute('srcdoc') ?? ''
    expect(doc).toContain('<b data-fonte="F1">305</b> entregues')
    expect(doc).toContain("default-src 'none'")
    // O texto em volta continua texto.
    expect(screen.getByText('A conclusão.')).toBeTruthy()
    expect(screen.getByText('Depois, o que fazer.')).toBeTruthy()
  })

  it('enquanto só o estilo chegou, espera no lugar', async () => {
    const { container } = render(<InterfaceDaResposta texto={'A conclusão.\n\n<desenho titulo="Como o pedido anda">\n<style>.a{color:var(--marca)}</style>\n<div cla'} aoVivo ui={{ v: 1 }} />)
    expect(await screen.findByText('Como o pedido anda')).toBeTruthy()
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('quando chega o que aparece, a caixa abre ao vivo, sem o código no documento', async () => {
    const { container } = render(<InterfaceDaResposta texto={DESENHO.slice(0, DESENHO.indexOf('<script>'))} aoVivo ui={{ v: 1 }} />)
    const caixa = await waitFor(() => { const f = container.querySelector('iframe'); if (!f) throw new Error('sem caixa'); return f })
    const doc = caixa.getAttribute('srcdoc') ?? ''
    expect(doc).toContain('data-ao-vivo="1"')
    expect(doc).not.toContain('entregues')
  })

  it('a ponte passa o pedido do desenho, limpo e curto', () => {
    const caixa = { postMessage: vi.fn() } satisfies JanelaDaCaixa
    const avisos: unknown[] = []
    const ponte = criarPonte({ janela: () => caixa, canal: 'c'.repeat(16), leitor: vi.fn() as unknown as LeitorDaPonte, aoAviso: (a) => avisos.push(a) })
    const mandar = (texto: unknown) => ponte.receber({ source: caixa, origin: 'null', data: { canal: 'c'.repeat(16), tipo: 'mandar', texto } })
    mandar('  Montar   a escala\ncom 4 pessoas ')
    mandar(42)
    mandar('x'.repeat(900))
    expect(avisos).toEqual([{ tipo: 'mandar', texto: 'Montar a escala com 4 pessoas' }, { tipo: 'mandar', texto: 'x'.repeat(600) }])
  })
})
