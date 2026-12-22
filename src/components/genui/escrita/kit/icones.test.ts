// O vocabulário do desenho livre na caixa (docs/ui-generativa/PROPOSTA-DESENHO-NIVEL-CLAUDE.md, F1): os ícones que o
// documento leva, o kit que os desenha e as cores e medidas que o guia do gateway promete ao modelo.
import { beforeAll, describe, expect, it } from 'vitest'
import KIT_JS from './kit.js?raw'
import { ICONES_DA_CAIXA } from './icones'
import { KIT_CSS } from './kitCss'
import { iconesDoCodigo, montarDocumento } from '../documento'

/** A mesma lista de `TOKENS_DO_DESENHO` no gateway (`src/copiloto/gateway/desenhos/guia.ts`): os dois lados mudam juntos. */
const TOKENS_DO_DESENHO = [
  '--fundo', '--superficie', '--superficie-2', '--hover', '--borda', '--borda-2',
  '--texto', '--texto-2', '--texto-3', '--marca', '--marca-tx', '--marca-bg',
  '--bom', '--bom-bg', '--bom-tx', '--atencao', '--atencao-bg', '--atencao-tx', '--ruim', '--ruim-bg', '--ruim-tx',
  '--dado-0', '--dado-1', '--dado-2', '--dado-3', '--dado-4',
  '--raio', '--raio-p', '--e1', '--e2', '--e3', '--e4', '--e5', '--fs-1', '--fs-2', '--fs-3', '--fs-4', '--fs-5',
]

beforeAll(() => {
  document.documentElement.setAttribute('data-canal', '0123456789abcdef')
  Object.defineProperty(window, 'oryonIcones', { value: { calendar: ICONES_DA_CAIXA.calendar, bell: ICONES_DA_CAIXA.bell }, configurable: true })
  new Function(KIT_JS)()
})

describe('o vocabulário do desenho livre', () => {
  it('o CSS define toda cor e medida que o guia promete, no claro e no escuro', () => {
    for (const t of TOKENS_DO_DESENHO) expect(KIT_CSS, t).toMatch(new RegExp(`${t}:`))
    // As cores novas existem no claro e no escuro (o escuro entra duas vezes: pelo sistema e pelo tema escolhido).
    expect(KIT_CSS.match(/--marca-bg:/g)).toHaveLength(3)
    expect(KIT_CSS.match(/--atencao-tx:/g)).toHaveLength(3)
  })

  it('os ícones vêm da Lucide, com a licença, e o apelido segue para o ícone de verdade', () => {
    expect(Object.keys(ICONES_DA_CAIXA)).toHaveLength(106)
    expect(ICONES_DA_CAIXA.calendar).toBe('<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>')
    expect(ICONES_DA_CAIXA.filter).toContain('<path d=')
    for (const svg of Object.values(ICONES_DA_CAIXA)) expect(svg).not.toMatch(/<script|on\w+=|href=/i)
  })

  it('o documento leva só os ícones que o código usa, sem como fechar a etiqueta do script', () => {
    expect(Object.keys(iconesDoCodigo('<i data-icone="calendar"></i><i data-icone=\'bell\'></i><i data-icone="nao-existe"></i>'))).toEqual(['calendar', 'bell'])
    const com = montarDocumento({ codigo: '<i data-icone="calendar"></i>', canal: '0123456789abcdef', tema: 'claro' })
    expect(com).toContain("Object.defineProperty(window, 'oryonIcones'")
    expect(com.slice(com.indexOf('oryonIcones'), com.indexOf('</script>', com.indexOf('oryonIcones')))).not.toContain('<')
    // O ícone vem antes do kit, que o lê.
    expect(com.indexOf('oryonIcones')).toBeLessThan(com.indexOf('versaoDoKit'))
    expect(montarDocumento({ codigo: '<p>sem ícone</p>', canal: '0123456789abcdef', tema: 'claro' })).not.toContain("Object.defineProperty(window, 'oryonIcones'")
  })

  it('o kit troca <i data-icone> pelo desenho, também no que o script cria depois; nome desconhecido fica vazio', async () => {
    document.body.innerHTML = '<div id="oryon-raiz"><i data-icone="calendar" aria-hidden="true"></i><i data-icone="nao-existe"></i></div>'
    document.dispatchEvent(new Event('DOMContentLoaded'))
    const [i1, i2] = document.querySelectorAll('[data-icone]')
    expect(i1.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(i1.querySelector('svg')?.getAttribute('stroke')).toBe('currentColor')
    expect(i1.querySelector('svg rect')).not.toBeNull()
    expect(i2.querySelector('svg')).toBeNull()
    const novo = document.createElement('i')
    novo.setAttribute('data-icone', 'bell')
    document.getElementById('oryon-raiz')!.appendChild(novo)
    await new Promise((r) => setTimeout(r, 0))
    expect(novo.querySelector('svg')).not.toBeNull()
  })
})
