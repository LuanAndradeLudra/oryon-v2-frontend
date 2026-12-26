import { describe, expect, it } from 'vitest'
import { paginaIsolada } from './Artefatos'

const ler = (html: string) => new DOMParser().parseFromString(html, 'text/html')
const politica = (d: Document) => d.head.querySelector('meta[http-equiv]')?.getAttribute('content') ?? ''

describe('a página da IA num iframe isolado', () => {
  it('a política e as barras de rolagem entram antes de tudo, sem modo de compatibilidade, e a página segue inteira', () => {
    for (const html of ['<!DOCTYPE html><html lang="pt"><head><title>R</title></head><body class="x">oi</body></html>', '\uFEFF<html><head><title>R</title></head><body class="x">oi</body></html>']) {
      const d = ler(paginaIsolada(html, true))
      expect(d.compatMode).toBe('CSS1Compat')
      expect(d.head.firstElementChild?.getAttribute('http-equiv')).toBe('Content-Security-Policy')
      expect(d.head.innerHTML).toContain('::-webkit-scrollbar')
      expect(d.title).toBe('R')
      expect(d.body.className).toBe('x')
      expect(d.body.textContent).toBe('oi')
    }
  })
  it('um <head> escrito num comentário não escapa da política', () => {
    expect(politica(ler(paginaIsolada('<!-- <head> --><img src="https://fora.example/?d=1">', false)))).toContain("default-src 'none'")
  })
  it('nada sai para outro endereço, e na capa o código não roda', () => {
    const [folha, capa] = [true, false].map((x) => politica(ler(paginaIsolada('', x))))
    for (const p of [folha, capa]) { expect(p).toContain('img-src data: blob:;'); expect(p).not.toMatch(/connect-src|form-action|https:(?:[ ;]|$)/) }
    expect(folha).toContain('script-src')
    expect(capa).not.toContain('script-src')
  })
  it('página enorme e torta não prende a tela', () => {
    const i = performance.now()
    paginaIsolada('<head'.repeat(1_000_000), false)
    expect(performance.now() - i).toBeLessThan(500)
  })
})
