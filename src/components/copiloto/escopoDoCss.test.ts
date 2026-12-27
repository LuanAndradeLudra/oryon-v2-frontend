/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * O CSS do Copiloto não pode vazar para o app: `table`, `th` e `button:disabled` sem escopo mudavam as tabelas e
 * os botões de todas as telas (10/12, Contatos perdeu o alinhamento do título "Negócios"). Todo seletor começa
 * numa classe do Copiloto (`.c5`, `.c5-…`), com o tema claro na frente quando for o caso.
 */

// Lido do disco: no vitest o CSS vem vazio (css: false, até com ?raw) e `new URL('./x.css', import.meta.url)` o Vite
// troca pela URL do asset.
const AQUI = dirname(fileURLToPath(import.meta.url))
const ESCOPO = /^(\[data-theme="light"\]\s+)?\.c5(-[\w-]+)?(?![\w-])/

/** Os seletores de regra (fora de @keyframes), sem os comentários. */
function seletores(css: string): string[] {
  const limpo = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const achados: string[] = []
  const pilha: string[] = []
  let atual = ''
  for (const ch of limpo) {
    if (ch === '{') {
      const sel = atual.trim()
      if (!sel.startsWith('@') && !pilha.some((p) => p.startsWith('@keyframes'))) achados.push(...sel.split(',').map((p) => p.trim()))
      pilha.push(sel)
      atual = ''
    } else if (ch === '}') {
      pilha.pop()
      atual = ''
    } else if (ch === ';') atual = ''
    else atual += ch
  }
  return achados
}

describe('o CSS do Copiloto fica dentro do Copiloto', () => {
  for (const arquivo of ['v5.css', 'v5-app.css', 'blocos/blocos.css', 'interface/interface.css', 'atividade.css']) {
    it(`${arquivo}: nenhum seletor sem a classe do Copiloto na frente`, () => {
      const todos = seletores(readFileSync(join(AQUI, arquivo), 'utf8'))
      expect(todos.length).toBeGreaterThan(40)
      expect(todos.filter((s) => !ESCOPO.test(s))).toEqual([])
    })
  }

  it('a conferência pega o que vazava', () => {
    expect(seletores('table { x:1 } .c5 th { y:2 } th.c5-n, .c5-a td { z:3 } @media (x) { * { a:b } } @keyframes k { from { o:0 } }').filter((s) => !ESCOPO.test(s)))
      .toEqual(['table', 'th.c5-n', '*'])
  })
})

/** Contraste WCAG entre duas cores "#RRGGBB". */
function contraste(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

describe('contraste do texto de apoio (--tx3) no escuro', () => {
  const css = readFileSync(join(AQUI, 'v5.css'), 'utf8')
  const token = (nome: string) => new RegExp(`${nome}:(#[0-9A-Fa-f]{6})`).exec(css.slice(0, css.indexOf('[data-theme="light"] .c5')))![1]
  for (const fundo of ['--raise', '--menu', '--bg']) {
    it(`passa de 4,5:1 sobre ${fundo}`, () => {
      expect(contraste(token('--tx3'), token(fundo))).toBeGreaterThanOrEqual(4.5)
    })
  }
})
