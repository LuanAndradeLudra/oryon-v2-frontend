import { describe, it, expect, vi } from 'vitest'
import { criarLeitorDeFrames } from './framesNavegador'
import { deslocar } from './rolagemLocal'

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
  it('respeita o começo e o fim da faixa local inclusive ao inverter o sentido', () => {
    const f = { largura: 800, altura: 600, inicio: 100, fim: 1800, y: 700, topo: 50, rodape: 0, imagem: '' }
    expect(deslocar(f, 700, -1400)).toBe(100)
    expect(deslocar(f, 100, 230)).toBe(330)
    expect(deslocar(f, 330, 2000)).toBe(1200)
  })
})
