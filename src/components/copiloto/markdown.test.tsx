// O texto em linha (23/12): o link escrito pelo Copiloto vira link de verdade, só http e https, em nova aba.
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { emLinha, enderecoSeguro } from './markdown'

const desenhar = (s: string) => render(<p>{emLinha(s, 't')}</p>).container.firstElementChild!

describe('o link no texto', () => {
  it('[texto](https://…) vira link em nova aba, sem passar a página de origem; os parênteses de fora ficam', () => {
    const p = desenhar('Doctoralia: 3 de 5 ([link](https://www.doctoralia.com.br/clinicas/hospital-sao-lucas-15))')
    const a = p.querySelector('a')!
    expect(a.textContent).toBe('link')
    expect(a.getAttribute('href')).toBe('https://www.doctoralia.com.br/clinicas/hospital-sao-lucas-15')
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel')).toBe('noopener noreferrer nofollow')
    expect(p.textContent).toBe('Doctoralia: 3 de 5 (link)')
  })
  it('negrito dentro do link e link junto de negrito e selo de fonte', () => {
    const p = desenhar('**Serrano:** 25 itens em [**especialidades**](https://hospitalserrano.com/especialidades/) [F2]')
    expect(p.querySelector('a strong')?.textContent).toBe('especialidades')
    expect(p.querySelector('strong')?.textContent).toBe('Serrano:')
  })
  it('sem http ou https, nada de link (javascript:, data:, oryon:// e endereço torto ficam como texto)', () => {
    expect(desenhar('[clique](javascript:alert(1))').querySelector('a')).toBeNull()
    expect(desenhar('[ver](data:text/html,oi)').querySelector('a')).toBeNull()
    expect(desenhar('[campanha](oryon://campanhas/1)').querySelector('a')).toBeNull()
    expect(enderecoSeguro('https://')).toBeNull()
    expect(enderecoSeguro('http://exemplo.com.br/x')).toBe('http://exemplo.com.br/x')
  })
})
