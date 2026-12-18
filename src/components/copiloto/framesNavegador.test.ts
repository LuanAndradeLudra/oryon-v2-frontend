import { medirDeslocamento } from './rolagemInterna'
import { describe, it, expect, vi } from 'vitest'
import { criarLeitorDeFrames } from './framesNavegador'

describe('vídeo do navegador', () => {
  it('junta pedaços arbitrários sem confundir a posição de dois JPEGs', () => {
    const receber = vi.fn()
    const ler = criarLeitorDeFrames(receber)
    function quadro(scrollY: number) {
      const meta = new TextEncoder().encode(JSON.stringify({ tipo: 'quadro', endereco: 'https://teste.com/ação', scrollY }))
      const b = new Uint8Array(8 + meta.length + 4)
      new DataView(b.buffer).setUint32(0, meta.length)
      new DataView(b.buffer).setUint32(4, 4)
      b.set(meta, 8)
      b.set([255, 216, 255, 1], 8 + meta.length)
      return b
    }
    const a = quadro(0), b = quadro(40)
    ler(a.slice(0, 5))
    ler(a.slice(5, -1))
    expect(receber).not.toHaveBeenCalled()
    ler(new Uint8Array([1, ...b]))
    expect(receber.mock.calls.map(([e]) => [e.scrollY, e.jpeg.size])).toEqual([[0, 4], [40, 4]])
    expect(receber.mock.calls[0][0].endereco).toBe('https://teste.com/ação')
  })
  it('recusa quadros acima do teto sem reservar memória adicional', () => {
    const ler = criarLeitorDeFrames(vi.fn())
    expect(() => ler(new Uint8Array([0, 0, 0, 4, 255, 255, 255, 255]))).toThrow()
  })
})

describe('rolagem dentro de aplicativos', () => {
  const tela = (y: number) => Uint8Array.from({ length: 32 * 600 }, (_, i) => {
    const p = i < 32 * 60 || i >= 32 * 570 ? i : i + y * 32
    return Math.floor((1 + Math.sin(p * 9.713 + p * p)) * 120)
  })
  it('mede os dois sentidos e preserva barras imóveis', () => {
    const a = tela(0), b = tela(210)
    expect(medirDeslocamento(a, b, 1)).toEqual({ delta: 210, topo: 60, rodape: 30 })
    expect(medirDeslocamento(b, a, -1)).toEqual({ delta: -210, topo: 60, rodape: 30 })
  })
  it('mantém o vídeo quando não há correspondência ou o sentido mudou', () => {
    expect(medirDeslocamento(tela(0), tela(0), 1)).toBeUndefined()
    expect(medirDeslocamento(tela(0), tela(89), -1)).toBeUndefined()
    expect(medirDeslocamento(tela(0), tela(800), 1)).toBeUndefined()
  })
})
