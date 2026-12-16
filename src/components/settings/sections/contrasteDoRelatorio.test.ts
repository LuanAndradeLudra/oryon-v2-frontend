import { describe, expect, it } from 'vitest'
import { contraste, textoNoBranco, textoSobre } from './contrasteDoRelatorio'

describe('contraste do relatório', () => {
  it('calcula o contraste conhecido de preto e branco', () => {
    expect(contraste('#000000', '#FFFFFF')).toBeCloseTo(21, 0)
    expect(contraste('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5)
  })

  it('escolhe branco sobre fundo escuro e #111827 sobre fundo claro', () => {
    expect(textoSobre('#1E3A8A')).toBe('#FFFFFF')
    expect(textoSobre('#FDE047')).toBe('#111827')
  })

  it('escolhe o texto de maior contraste em fundo médio', () => {
    const fundo = '#16A34A'
    const escolhido = textoSobre(fundo)
    const outro = escolhido === '#FFFFFF' ? '#111827' : '#FFFFFF'
    expect(contraste(escolhido, fundo)).toBeGreaterThanOrEqual(contraste(outro, fundo))
  })

  it('usa a primária como texto só se tiver 4,5:1 no branco', () => {
    expect(textoNoBranco('#1E3A8A')).toBe('#1E3A8A')
    expect(textoNoBranco('#FDE047')).toBe('#111827')
  })
})
