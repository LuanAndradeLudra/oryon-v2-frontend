import { describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { CSP_DA_CAIXA, montarDocumento } from './documento'
import { KIT_CSS } from './kit/kitCss'
import { TelaEscrita } from './TelaEscrita'
import type { LeitorDaPonte } from './ponte'

const CODIGO = '<div class="cartao"><h3>Oi</h3><div id="n"></div></div><script>window.oryon.ui.numero("#n", null)</script>'

describe('o documento da caixa', () => {
  it('põe a CSP sem rede antes de qualquer script, depois o kit e o código', () => {
    const doc = montarDocumento({ codigo: CODIGO, canal: 'abcdef0123456789', tema: 'claro' })
    const csp = doc.indexOf('Content-Security-Policy')
    expect(csp).toBeGreaterThan(0)
    expect(csp).toBeLessThan(doc.indexOf('<script>'))
    expect(doc).toContain(`content="${CSP_DA_CAIXA}"`)
    expect(CSP_DA_CAIXA).toContain("default-src 'none'")
    expect(CSP_DA_CAIXA).toContain("script-src 'unsafe-inline'")
    expect(CSP_DA_CAIXA).toContain("img-src data:")
    expect(CSP_DA_CAIXA).not.toMatch(/connect-src|https?:|\*/)
    expect(doc).toContain('data-canal="abcdef0123456789" data-tema="claro"')
    expect(doc.indexOf('window.oryon')).toBeLessThan(doc.indexOf(CODIGO))
    expect(doc).toContain(`<div id="oryon-raiz">${CODIGO}</div>`)
  })

  it('o kit tem os tokens e as classes que o gateway promete ao modelo, nos dois temas', () => {
    for (const t of ['--fundo', '--superficie', '--borda', '--texto', '--texto-suave', '--marca', '--positivo', '--negativo', '--raio', '--espaco']) expect(KIT_CSS).toContain(`${t}:`)
    for (const c of ['.grade', '.cartao', ...Array.from({ length: 12 }, (_, i) => `.col-${i + 1} `)]) expect(KIT_CSS).toContain(c)
    expect(KIT_CSS).toContain('prefers-color-scheme: dark')
    expect(KIT_CSS).toContain(':root[data-tema="escuro"]')
    expect(CSP_DA_CAIXA).toContain("form-action 'none'")
    expect(CSP_DA_CAIXA).toContain("base-uri 'none'")
  })

  it('recusa canal fora do formato (nada de injetar atributo)', () => {
    expect(() => montarDocumento({ codigo: '', canal: '" onload="x', tema: 'escuro' })).toThrow()
  })
})

describe('a caixa no app', () => {
  const leitor = vi.fn(async () => ({})) as unknown as LeitorDaPonte

  it('é um iframe só com allow-scripts (sem same-origin), com o srcdoc do documento', () => {
    render(<TelaEscrita codigo={CODIGO} leitor={leitor} titulo="Minha tela" />)
    const caixa = screen.getByTitle('Minha tela') as HTMLIFrameElement
    expect(caixa.tagName).toBe('IFRAME')
    expect(caixa.getAttribute('sandbox')).toBe('allow-scripts')
    expect(caixa.getAttribute('sandbox')).not.toContain('same-origin')
    expect(caixa.getAttribute('referrerpolicy')).toBe('no-referrer')
    const doc = caixa.getAttribute('srcdoc') ?? ''
    expect(doc).toContain(CSP_DA_CAIXA)
    expect(doc).toContain(CODIGO)
  })

  it('erro no código vira uma linha legível, e a altura segue o aviso da caixa', () => {
    const corrigir = vi.fn()
    render(<TelaEscrita codigo={CODIGO} leitor={leitor} titulo="Minha tela" aoCorrigir={corrigir} />)
    const caixa = screen.getByTitle('Minha tela') as HTMLIFrameElement
    const canal = /data-canal="([0-9a-f]+)"/.exec(caixa.getAttribute('srcdoc') ?? '')![1]
    const da = (data: object, source: unknown = caixa.contentWindow) => act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { canal, ...data }, origin: 'null', source: source as Window }))
    })
    da({ tipo: 'erro', mensagem: 'x is not defined' }, window)
    expect(screen.queryByRole('alert')).toBeNull()
    da({ tipo: 'altura', altura: 640 })
    expect(caixa.style.height).toBe('640px')
    da({ tipo: 'erro', mensagem: 'x is not defined' })
    expect(screen.getByRole('alert').textContent).toContain('A tela não abriu por inteiro: x is not defined')
    act(() => { screen.getByText('Pedir a correção ao Copiloto').click() })
    expect(corrigir).toHaveBeenCalledWith('x is not defined')
    da({ tipo: 'bloqueio', diretiva: 'connect-src' })
    expect(screen.getByText(/foi barrada/)).toBeTruthy()
  })

  it('aviso de saída (a caixa navegou): fecha a caixa e a ponte para de responder', async () => {
    const leitorDoTeste = vi.fn(async () => ({ metricas: [] })) as unknown as LeitorDaPonte
    render(<TelaEscrita codigo={CODIGO} leitor={leitorDoTeste} titulo="Minha tela" />)
    const caixa = screen.getByTitle('Minha tela') as HTMLIFrameElement
    const canal = /data-canal="([0-9a-f]+)"/.exec(caixa.getAttribute('srcdoc') ?? '')![1]
    const janela = caixa.contentWindow!
    const espiao = vi.spyOn(janela, 'postMessage')
    const da = (data: object) => act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { canal, ...data }, origin: 'null', source: janela as unknown as Window }))
    })
    da({ tipo: 'saindo' })
    expect(screen.queryByTitle('Minha tela')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('tentou sair da caixa isolada')
    da({ tipo: 'pedido', id: 'p1', chamada: 'catalogo', args: {} })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(espiao).not.toHaveBeenCalled()
  })
})
