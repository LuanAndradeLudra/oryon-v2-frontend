import { describe, expect, it } from 'vitest'
import { ateAPalavra, fecharMarcas, foraDeComponente, trechosDoTexto } from './textoFluido'

describe('o fim do texto que ainda chega', () => {
  it.each([
    ['negrito aberto já sai em negrito', 'Foram **402 atend', 'Foram **402 atend**\u200B'],
    ['negrito que só abriu espera', 'Foram **', 'Foram '],
    ['negrito fechando pela metade', 'Foram **402*', 'Foram **402**\u200B'],
    ['negrito fechado não muda', 'Foram **402** e', 'Foram **402** e'],
    ['negrito aberto na linha de cima', 'A **b\nc d', 'A **b\nc d**\u200B'],
    ['itálico aberto', 'mostra que *a maior par', 'mostra que *a maior par*'],
    ['conta com asterisco não é itálico', '3 * 4 é 12', '3 * 4 é 12'],
    ['código aberto', 'use `npm ru', 'use `npm ru`'],
    ['selo da fonte pela metade', 'Foram 402 [F1', 'Foram 402 '],
    ['marca da lista sem texto', 'Oi\n- ', 'Oi\n'],
    ['item com negrito', '- **Agenda', '- **Agenda**\u200B'],
    ['número da lista sem texto', 'Oi\n2.', 'Oi\n'],
    ['título sem texto', 'Oi\n\n##', 'Oi\n\n'],
    ['linha de tabela pela metade', '| a | b |\n|---|---|\n| 1 | 2', '| a | b |\n|---|---|\n'],
    ['cabeçalho sozinho', 'Oi\n\n| a | b |\n', 'Oi\n\n'],
    ['cabeçalho com a separação chegando', 'Oi\n\n| a | b |\n|--', 'Oi\n\n'],
    ['linhas prontas ficam', '| a |\n|---|\n| 1 |\n', '| a |\n|---|\n| 1 |\n'],
    ['dentro do código nada muda', '```\n**a', '```\n**a'],
  ])('%s', (_n, de, para) => expect(fecharMarcas(de)).toBe(para))
  it('qualquer corte de um texto real deixa a tela sem marca crua no fim', () => {
    const t = '**Resumo:** foi *bom*.\n\n## Título\n\n- **Um:** a `b` c\n- dois\n\n| a | b |\n|---|---|\n| 1 | **2** |\n\nFim.'
    for (let i = 0; i <= t.length; i++) {
      const p = trechosDoTexto(fecharMarcas(t.slice(0, i))).pop() ?? ''
      expect((p.match(/\*\*/g) ?? []).length % 2, t.slice(0, i)).toBe(0)
      expect(p, t.slice(0, i)).not.toMatch(/^\s*(?:-|#+|\|[^|]*)$/)
    }
  })
})
it('para antes da palavra que ainda não coube, e não parte emoji', () => {
  expect(['Bom dia a todos'].map((t) => t.slice(0, ateAPalavra(t, 9)))).toEqual(['Bom dia a'])
  expect('Bom dia'.slice(0, ateAPalavra('Bom dia', 5))).toBe('Bom')
  expect(ateAPalavra('x'.repeat(60), 40)).toBe(40)
  expect(ateAPalavra(`${'x'.repeat(39)}😀yy`, 40)).toBe(39)
})
it('os trechos não partem código nem mudam o texto', () => {
  expect(trechosDoTexto('a\n\n\n```\nb\n\nc\n```\n\nd\ne')).toEqual(['a', '```\nb\n\nc\n```', 'd\ne'])
})
it('só fecha marcas quando o fim é uma frase, nunca dentro de um componente', () => {
  expect(['Oi **a', '<box>\n**a', '<stat valor={a * 2', '<stat\n  rotulo="a', '---js\nconst a = 1 *', '---js\nconst a = 1\n---\nOi **a', '<stat valor={a}/> x'].map(foraDeComponente)).toEqual([true, true, false, false, false, true, false])
})
