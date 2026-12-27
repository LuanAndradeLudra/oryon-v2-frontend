// A linguagem visual é uma só porque nada entra fora dela: letra, raio, espaço, peso e cor saem da escala do `interface.css`,
// e todo par de texto e fundo da casa tem contraste de 4,5 para 1 nos dois temas.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contraste } from '@/components/settings/sections/contrasteDoRelatorio'

const ler = (f: string): string => readFileSync(join(process.cwd(), 'src/components/copiloto', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const css = ler('interface/interface.css')
/** Cada declaração, sem as que definem uma cor ou uma medida da casa (`--nome: valor`). */
const declaracoes = [...css.matchAll(/[{;]\s*([a-z-]+)\s*:\s*([^;}]+)/g)].map(([, prop, valor]) => ({ prop, valor: valor.replace('!important', '').trim() }))
const de = (re: RegExp) => declaracoes.filter((d) => re.test(d.prop))
const ESPACO = /^(?:0|auto|calc\(var\(--ui-e\d\) \+ var\(--ui-e\d\)\)|var\(--ui-(?:e[1-6]|braco)\)|calc\(-1 \* var\(--ui-e[1-6]\)\))$/
/** Separa "a b calc(-1 * c)" sem cortar dentro dos parênteses. */
const partes = (v: string): string[] => v.match(/(?:[^\s()]|\([^()]*(?:\([^()]*\)[^()]*)*\))+/g) ?? []

describe('a escala', () => {
  it('quatro tamanhos de letra e dois pesos', () => {
    expect(de(/^font-size$/).filter((d) => !/^(?:inherit|var\(--ui-l[1-4]\)|min\(var\(--ui-l[34]\), \d+cqi\))$/.test(d.valor))).toEqual([])
    expect(de(/^font-weight$/).filter((d) => !/^(?:400|600)$/.test(d.valor))).toEqual([])
  })
  it('três raios', () => {
    expect(de(/^border-radius$/).filter((d) => !partes(d.valor).every((x) => /^(?:0|var\(--ui-r[123]\))$/.test(x)))).toEqual([])
  })
  it('seis espaços', () => {
    expect(de(/^(?:gap|column-gap|row-gap|padding(?:-\w+)?|margin(?:-\w+)?)$/).filter((d) => !partes(d.valor).every((x) => ESPACO.test(x)))).toEqual([])
  })
  it('nenhuma cor escrita à mão', () => {
    expect(declaracoes.filter((d) => !d.prop.startsWith('--') && /#[\da-f]{3,8}\b|rgba?\(/i.test(d.valor) && !/^(?:mask-image|box-shadow)$/.test(d.prop))).toEqual([])
  })
})

describe('o contraste, no claro e no escuro', () => {
  const cores = (seletor: string): Record<string, string> => Object.fromEntries([css, ler('v5.css')].flatMap((t) => [...t.matchAll(/([^{}]+)\{([^{}]*)\}/g)]).filter(([, s]) => s.trim() === seletor).flatMap(([, , c]) => [...c.matchAll(/--([\w-]+)\s*:\s*(#[\da-fA-F]{3,6})\b/g)].map(([, n, v]) => [n, v.length === 4 ? `#${[...v.slice(1)].map((x) => x + x).join('')}` : v])))
  const escuro = cores('.c5')
  const claro = { ...escuro, ...cores('[data-theme="light"] .c5') }
  const faltam = (t: Record<string, string>, textos: readonly string[], fundos: readonly string[], minimo: number) => textos.flatMap((a) => fundos.flatMap((b) => { const k = contraste(t[a], t[b]); return k >= minimo ? [] : [`${a} em ${b}: ${k.toFixed(2)}`] }))
  it.each([['escuro', escuro], ['claro', claro]])('%s', (_, t) => {
    expect(faltam(t, ['tx', 'tx2', 'tx3', 'ok', 'warn', 'danger', 'ui-d1'], ['ui-superficie', 'ui-celula'], 4.5)).toEqual([])
    expect(faltam(t, ['ui-sobre'], ['ui-f1', 'ui-f2', 'ui-f3', 'ui-f4', 'ui-f5', 'ui-f6', 'ui-f7', 'ui-f8'], 4.5)).toEqual([])
    // Barra, fatia e traço: 3 para 1 basta.
    expect(faltam(t, ['ui-d1', 'ui-d2', 'ui-d3', 'ui-d4', 'ui-d5', 'ui-neutra'], ['ui-superficie'], 3)).toEqual([])
  })
})
