// A garantia da tela: todo campo que o contrato promete mostrar aparece para a pessoa, direto ou com um toque. Peça nova sem
// lugar para um campo falha aqui, e não numa conversa.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fireEvent, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { CONTRATOS, type Campos } from './contrato'
import { Icone } from './Icones'
import { InterfaceDaResposta } from './InterfaceDaResposta'

/** Uma peça com todos os campos preenchidos por palavras únicas. */
function cheia(campos: Campos, marca: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(campos).flatMap(([k, c]): Array<[string, unknown]> => {
    const m = `${marca}${k}`
    if (c.tipo === 'texto') return [[k, `palavra ${m}`]]
    if (k === 'min') return [[k, 1]]
    if (k === 'max') return [[k, 90]]
    if (c.tipo === 'dado' || c.tipo === 'medida') return [[k, k === 'escolhida' || k === 'recomendada' ? 0 : k === 'dia' ? (marca.endsWith('b') ? 9 : 8) : marca.endsWith('b') ? 30 : 41]]
    if (c.tipo === 'cor') return [[k, '#5c8360']]
    if (c.tipo === 'id') return [[k, k === 'mes' ? '2026-12' : m]]
    if (c.tipo === 'pedido') return [[k, `Peça ${m}`]]
    if (c.tipo === 'lista') return [[k, c.de ? [cheia(c.de, `${m}a`), cheia(c.de, `${m}b`)] : c.solta === 'grade' ? [[`palavra ${m}g`, 3], [`palavra ${m}h`, 4]] : c.solta === 'dado' ? [1, 2] : [`palavra ${m}s`, `palavra ${m}t`]]]
    return c.tipo === 'objeto' && c.de ? [[k, cheia(c.de, m)]] : []
  }))
}
const palavrasDe = (v: unknown): string[] => (typeof v === 'string' ? (v.startsWith('palavra ') ? [v] : []) : v && typeof v === 'object' ? Object.values(v).flatMap(palavrasDe) : [])

describe('todo campo do contrato aparece na tela', () => {
  it.each(Object.keys(CONTRATOS))('%s', (nome) => {
    const p = cheia(CONTRATOS[nome].props, nome)
    const props = Object.entries(p).map(([k, v]) => `${k}={${JSON.stringify(v)}}`)
    if (nome === 'simulator') props.push('conta={(v) => 10}')
    const { container } = render(<MemoryRouter><InterfaceDaResposta texto={`<${nome} ${props.join(' ')}/>`} aoPedir={() => undefined} /></MemoryRouter>)
    let visto = container.textContent ?? ''
    // O que abre ao tocar também conta.
    for (let i = 0; i < 40; i += 1) {
      const b = container.querySelectorAll<HTMLButtonElement>('button')[i]
      if (!b) break
      fireEvent.click(b)
      visto += ` ${container.textContent}`
    }
    visto += [...container.querySelectorAll('[aria-label],[title]')].map((e) => ` ${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`).join('')
    expect(palavrasDe(p).filter((t) => !visto.includes(t))).toEqual([])
  })
})

describe('os ícones', () => {
  it('todo ícone escrito nos componentes existe na lista', () => {
    const pasta = join(process.cwd(), 'src/components/copiloto/interface')
    const nomes = new Set(readdirSync(pasta).filter((f) => f.endsWith('.tsx') && !f.includes('.test.')).flatMap((f) => [...readFileSync(join(pasta, f), 'utf8').matchAll(/(?:<Icone nome=|icone: )(?:"|')([\w-]+)/g)].map((m) => m[1])))
    expect(nomes.size).toBeGreaterThan(3)
    expect([...nomes].filter((nome) => !render(<Icone nome={nome} tamanho={16} />).container.querySelector('svg'))).toEqual([])
  })
})
