/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { contraste } from '@/components/settings/sections/contrasteDoRelatorio'

/**
 * Onda 6, §4: contraste do documento nos dois temas (defeito 21). O texto de apoio e o texto dos selos precisam de pelo
 * menos 4,5 para 1 sobre o fundo e sobre o tom elevado; as cores dos gráficos, de pelo menos 3 para 1 sobre o fundo.
 * Os tokens vêm do CSS de verdade (no vitest o CSS não carrega), então uma cor mudada lá quebra aqui.
 */

const AQUI = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(join(AQUI, 'v5.css'), 'utf8') + readFileSync(join(AQUI, 'v5-app.css'), 'utf8')

/** Os tokens do primeiro bloco `seletor { … }` que declara `marca` (o `.c5` aparece em mais de uma regra). */
function tokens(seletor: string, marca: string): Record<string, string> {
  let i = css.indexOf(`${seletor} {`)
  while (i >= 0) {
    const corpo = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i))
    if (corpo.includes(marca)) return Object.fromEntries([...corpo.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]))
    i = css.indexOf(`${seletor} {`, i + 1)
  }
  throw new Error(`sem o bloco ${seletor} com ${marca}`)
}

const base = tokens('.c5', '--bg:')
const TEMAS = {
  escuro: { ...base, ...tokens('.c5', '--c5-serie-1') },
  claro: { ...base, ...tokens('[data-theme="light"] .c5', '--bg:'), ...tokens('[data-theme="light"] .c5', '--c5-serie-1') },
}
const series = (tema: 'escuro' | 'claro') => Object.entries(TEMAS[tema]).filter(([k]) => k.startsWith('--c5-serie'))

describe.each(['escuro', 'claro'] as const)('contraste no tema %s', (tema) => {
  const t = TEMAS[tema]
  it('texto de apoio e dos selos: 4,5 para 1 sobre o fundo e sobre o tom elevado', () => {
    for (const fundo of ['--bg', '--hover', '--raise']) {
      for (const texto of ['--tx', '--tx2', '--tx3']) expect(contraste(t[texto], t[fundo]), `${texto} sobre ${fundo}`).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('as cores dos gráficos e dos ícones: 3 para 1 sobre o fundo', () => {
    const cores = series(tema)
    expect(cores).toHaveLength(6)
    for (const [nome, cor] of cores) expect(contraste(cor, t['--bg']), nome).toBeGreaterThanOrEqual(3)
    for (const k of ['--ok', '--warn', '--brand']) expect(contraste(t[k], t['--bg']), k).toBeGreaterThanOrEqual(3)
  })
})
