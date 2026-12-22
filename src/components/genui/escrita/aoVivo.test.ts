// O pedaço do desenho que a caixa mostra enquanto ele chega: nenhum script, nada pela metade.
import { describe, expect, it } from 'vitest'
import { pedacoVisivel } from './aoVivo'

describe('o pedaço visível do desenho que chega', () => {
  it('tira o script fechado e corta o aberto com o resto', () => {
    expect(pedacoVisivel('<div>a</div><script>x()</script><p>b</p>')).toBe('<div>a</div><p>b</p>')
    expect(pedacoVisivel('<div>a</div><script>const n = 1; if (n <')).toBe('<div>a</div>')
    expect(pedacoVisivel('<div>a</div><SCRIPT type="x">y</SCRIPT >')).toBe('<div>a</div>')
  })

  it('o estilo fechado vale; o aberto espera', () => {
    expect(pedacoVisivel('<style>.a{color:red}</style><div class="a">oi')).toBe('<style>.a{color:red}</style><div class="a">oi')
    expect(pedacoVisivel('<style>.a{color:red}</style><style>.b{col')).toBe('<style>.a{color:red}</style>')
  })

  it('a tag, o comentário e a entidade pela metade saem', () => {
    expect(pedacoVisivel('<div>a</div><div cla')).toBe('<div>a</div>')
    expect(pedacoVisivel('<p>a &amp')).toBe('<p>a ')
    expect(pedacoVisivel('<p>a</p><!-- nota')).toBe('<p>a</p>')
    expect(pedacoVisivel('<p>a</p><!-- nota --><p>b</p>')).toBe('<p>a</p><!-- nota --><p>b</p>')
  })
})
