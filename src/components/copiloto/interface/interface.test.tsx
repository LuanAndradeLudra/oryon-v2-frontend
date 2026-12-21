// A resposta em interface na tela: os componentes, o estado, a troca da que chega pela gravada, a conferência e os botões.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { limparSessao } from '@/lib/limpezaDaSessao'
import type { EventoDaTrilha } from '../api'
import { mensagemEmTexto } from '../blocos/texto'
import { aplicarEventos, estadoVazio, separarResposta, type EstadoDaConversa } from '../estado'
import { Turno, type AcoesDoTurno } from '../Turno'
import { InterfaceDaResposta } from './InterfaceDaResposta'
import { CATALOGO } from './compilador'
import { apagarGuardados, guardaDaConversa, guardar, lerGuardado, MAX_GUARDADAS } from './guardado'
import { lerInterface } from './tipos'

const EXEMPLO = `Vendemos 40 bolos e a meta era 60.

---js
const [bolos, setBolos] = useState(40)
---
<box titulo="E se vender mais?">
<slider rotulo="Bolos por semana" valor={bolos} aoMudar={setBolos} min={0} max={100}/>
<goal valor={bolos} base={40} meta={60} rotulo="Meta"/>
<row>
<stat rotulo="Rende" valor={bolos * 12} formato="reais"/>
<stat rotulo="Falta para a meta" valor={Math.max(0, 60 - bolos)}/>
</row>
</box>
<button pedido="Planeje chegar a 60 bolos">Planejar</button>
`
const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq, tipo, em: '2026-12-20T17:00:00Z', ...dados })
const parcial = (de: number, texto: string): EventoDaTrilha => ({ seq: 0, tipo: 'texto_parcial', em: '', bloco: 0, de, texto })
const conversa = (...mais: EventoDaTrilha[]) => aplicarEventos(estadoVazio(), [ev(1, 'turno', { pedido: 'E se eu vender mais?' }), ...mais])
const acoes = (mais: Partial<AcoesDoTurno> = {}): AcoesDoTurno => ({ decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, pedirDoBloco: vi.fn(), ...mais })
const noTurno = (e: EstadoDaConversa, a = acoes()) => <MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={a} /></MemoryRouter>
const controle = () => screen.getByRole('slider') as HTMLInputElement

describe('a interface no chat', () => {
  it('o controle mexido durante a chegada fica onde está, até na troca pela resposta gravada', () => {
    const corte = EXEMPLO.indexOf('<goal')
    let e = conversa(parcial(0, EXEMPLO.slice(0, corte)))
    const { rerender, container } = render(noTurno(e))
    const antes = controle()
    expect(antes.value).toBe('40')
    fireEvent.change(antes, { target: { value: '75' } })
    e = aplicarEventos(e, [parcial(corte, EXEMPLO.slice(corte))])
    rerender(noTurno(e))
    expect(controle()).toBe(antes)
    expect(screen.getByRole('img', { name: '75; Meta: 60' })).toBeInTheDocument()
    e = aplicarEventos(e, [ev(2, 'mensagem', { texto: EXEMPLO, bloco: 0, ui: { v: 1 } }), ev(3, 'fim', { motivo: 'ok' })])
    rerender(noTurno(e))
    expect(controle()).toBe(antes)
    expect(controle().value).toBe('75')
    expect(within(screen.getByText('Rende').parentElement!).getAllByText(/900/).length).toBeGreaterThan(0)
    expect(container.textContent).not.toMatch(/useState|<box|---/)
  })

  it('todo corte do texto desenha, sem código à mostra', () => {
    const { rerender, container } = render(noTurno(conversa(parcial(0, 'V'))))
    for (let i = 2; i <= EXEMPLO.length; i += 3) {
      rerender(noTurno(conversa(parcial(0, EXEMPLO.slice(0, i)))))
      expect(container.querySelector('.c5-turno')!.textContent, `no corte ${i}`).not.toMatch(/<\w|---|useState|undefined|NaN/)
    }
  })

  it('o que ainda chega tem um esqueleto; na gravada, não', () => {
    const texto = 'Oi.\n\n<stat rotulo="A" valor={2}/>\n<bars dados={[{ rotulo: "x"'
    const { container, rerender } = render(<InterfaceDaResposta texto={texto} aoVivo />)
    expect(container.querySelector('.c5-ui-montando.c5-ui-alto')).not.toBeNull()
    rerender(<InterfaceDaResposta texto={texto} />)
    expect(container.querySelector('.c5-ui-montando')).toBeNull()
  })

  it('o botão manda o pedido; sem quem receba, espera desligado', () => {
    const pedir = vi.fn()
    const { rerender } = render(<InterfaceDaResposta texto={EXEMPLO} aoPedir={pedir} />)
    fireEvent.click(screen.getByRole('button', { name: 'Planejar' }))
    expect(pedir).toHaveBeenCalledWith('Planeje chegar a 60 bolos')
    rerender(<InterfaceDaResposta texto={EXEMPLO} />)
    expect(screen.getByRole('button', { name: 'Planejar' })).toBeDisabled()
  })

  it('o número sem leitura leva o aviso na peça dele, e o do texto, no fim', () => {
    const texto = '<stat rotulo="A" valor={2}/>\n<stat rotulo="B" valor={9}/>\nForam 77.'
    const { container } = render(<InterfaceDaResposta texto={texto} ui={{ v: 1, semFonte: [{ i: 1, numeros: ['9'] }, { i: -1, numeros: ['77'] }] }} />)
    const avisos = [...container.querySelectorAll('.c5-ui-ressalva')]
    expect(avisos.map((x) => x.textContent)).toEqual([expect.stringContaining('não achei 9 nos'), expect.stringContaining('não achei 77 nos')])
    expect(avisos[0].closest('.c5-ui-peca')!.textContent).toContain('B')
  })

  it('o artefato no meio da interface vira o cartão, no lugar dele', () => {
    const texto = '<stat rotulo="A" valor={2}/>\n\n```artefato\ntipo: relatorio\ntitulo: Novembro\n---\nCorpo {x}\n```\n\n<stat rotulo="B" valor={3}/>'
    const abrirArtefato = vi.fn()
    const { container } = render(noTurno(conversa(ev(2, 'mensagem', { texto, ui: { v: 1 } }), ev(3, 'fim', { motivo: 'ok' })), acoes({ abrirArtefato })))
    const ordem = container.querySelector('.c5-ui')!.textContent!
    expect(ordem.indexOf('A')).toBeLessThan(ordem.indexOf('Novembro'))
    expect(ordem.indexOf('Novembro')).toBeLessThan(ordem.lastIndexOf('B'))
  })

  it('sem o `ui` do gateway, a mensagem é texto; com ele errado, também', () => {
    expect(lerInterface(undefined)).toBeNull()
    expect(lerInterface({ v: 2 })).toBeNull()
    expect(lerInterface({ v: 1, semFonte: [{ i: 0, numeros: ['1'] }, { i: 'x', numeros: ['2'] }, null] })).toEqual({ v: 1, semFonte: [{ i: 0, numeros: ['1'] }] })
  })

  it('copiar, exportar e a trilha levam palavras, e não código', () => {
    const e = conversa(ev(2, 'mensagem', { texto: EXEMPLO, ui: { v: 1 } }))
    expect(mensagemEmTexto(separarResposta(e.turnos[0]).resposta[0])).toMatch(/Rende: R\$ 480/)
    const depois = aplicarEventos(e, [ev(3, 'ferramenta', { id: 'u1', nome: 'consultar_metricas', origem: 'mcp' })])
    const { trilha, resposta } = separarResposta(depois.turnos[0])
    expect(resposta).toEqual([])
    expect(JSON.stringify(trilha)).not.toMatch(/<box|useState/)
  })
})

describe('o que a pessoa mexeu', () => {
  beforeEach(() => localStorage.clear())
  const LISTA = '<checkbox rotulo="Avisar Ana F."/>\n<checkbox rotulo="Ligar"/>\n<checkbox rotulo="Ligar"/>'
  const guarda = guardaDaConversa('t:u', 'conversa-1')

  it('volta ao reabrir a conversa: o controle e a caixa marcada', () => {
    const e = conversa(ev(2, 'mensagem', { texto: `${EXEMPLO}\n${LISTA}`, bloco: 0, ui: { v: 1 } }), ev(3, 'fim', { motivo: 'ok' }))
    const tela = () => <MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes()} guarda={guarda} /></MemoryRouter>
    const primeira = render(tela())
    fireEvent.change(controle(), { target: { value: '75' } })
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Ligar' })[1])
    primeira.unmount()
    render(tela())
    expect(controle().value).toBe('75')
    expect(screen.getAllByRole('checkbox').map((x) => (x as HTMLInputElement).checked)).toEqual([false, false, true])
  })
  it('o que foi mexido enquanto a resposta chegava volta na gravada', () => {
    const viva = render(<MemoryRouter><Turno t={conversa(parcial(0, EXEMPLO)).turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes()} guarda={guarda} /></MemoryRouter>)
    fireEvent.change(controle(), { target: { value: '90' } })
    viva.unmount()
    render(<MemoryRouter><Turno t={conversa(ev(2, 'mensagem', { texto: EXEMPLO, bloco: 0, ui: { v: 1 } })).turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes()} guarda={guarda} /></MemoryRouter>)
    expect(controle().value).toBe('90')
  })
  it('o texto da resposta não fica no navegador, nem o rótulo da caixa', () => {
    render(<InterfaceDaResposta texto={LISTA} guarda="t:u|c|1|b0" />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Avisar Ana F.' }))
    expect(localStorage.length).toBe(1)
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/Ana|Avisar/)
    guardar('t:u|c|1|b1', { valores: [1, [{ nome: 'Ana' }]], marcas: {} })
    guardar('t:u|c|1|b2', { valores: ['x'.repeat(61)], marcas: {} })
    expect(lerGuardado('t:u|c|1|b1').valores).toEqual([])
    expect(lerGuardado('t:u|c|1|b2').valores).toEqual([])
  })
  it('outra pessoa não vê, a conversa apagada leva o dela, e o logout leva tudo', () => {
    guardar(`${guarda}1|b0`, { valores: [7], marcas: {} })
    guardar(`${guardaDaConversa('t:u', 'conversa-2')}1|b0`, { valores: [8], marcas: {} })
    expect(lerGuardado(`${guardaDaConversa('t:outra', 'conversa-1')}1|b0`).valores).toEqual([])
    apagarGuardados('conversa-1')
    expect(lerGuardado(`${guarda}1|b0`).valores).toEqual([])
    expect(lerGuardado(`${guardaDaConversa('t:u', 'conversa-2')}1|b0`).valores).toEqual([8])
    limparSessao()
    expect(localStorage.length).toBe(0)
  })
  it('tem limite: a mais antiga sai; guardado estragado vale como vazio', () => {
    for (let i = 0; i < MAX_GUARDADAS + 5; i += 1) guardar(`t:u|c|${i}|b0`, { valores: [i], marcas: {} })
    expect(localStorage.length).toBe(MAX_GUARDADAS)
    localStorage.setItem('copiloto:interface:x', '{estragado')
    expect(lerGuardado('x')).toEqual({ valores: [], marcas: {} })
    expect(guardaDaConversa(null, 'c')).toBeUndefined()
  })
})

describe('o que a bateria de 21/12 mostrou', () => {
  it('a conta dentro de um texto aparece feita, e não como código', () => {
    const { container } = render(<InterfaceDaResposta texto={'<people dados={[{ nome: "Ana", detalhe: "19 de 20 ({Math.round(19 / 20 * 100)}%)" }]}/>'} />)
    expect(container.textContent).toContain('19 de 20 (95%)')
    expect(container.textContent).not.toContain('Math')
  })
  it('segundos viram tempo falado, e o funil que cresce vira barras', () => {
    const { container } = render(<InterfaceDaResposta texto={'<stat rotulo="Espera" valor={1014} formato="segundos"/>\n<funnel formato="reais" dados={[{ rotulo: "Oferecido", valor: 1430 }, { rotulo: "Agendado", valor: 5380 }]}/>'} />)
    expect(container.textContent).toContain('16 min 54 s')
    expect(container.querySelector('.c5-ui-funil')).toBeNull()
    expect(container.querySelectorAll('.c5-ui-barras li')).toHaveLength(2)
  })
  it('a citação não aparece crua numa peça, e o nome da versão fica fora do balão', () => {
    const { container } = render(<InterfaceDaResposta texto={'<stat rotulo="A" valor={2} detalhe="antes 3 [F1]" fonte="F1"/>\n<message>\n**Versão 1 · Acolhedora**\nOlá, {{1}}! Sentimos **sua falta**.\n</message>'} />)
    expect(container.querySelector('.c5-ui-dado')!.textContent).toBe('A22antes 3')
    expect(screen.getByRole('heading', { name: 'Versão 1 · Acolhedora' })).toBeInTheDocument()
    expect(container.querySelector('.c5-bolha')!.textContent).toContain('Sentimos *sua falta*')
    expect(container.querySelector('.c5-bolha')!.textContent).not.toContain('Versão')
  })
  it('peças da mesma fonte levam um selo só; de fontes diferentes, um cada', () => {
    const selos = (texto: string) => { const { container, unmount } = render(<InterfaceDaResposta texto={texto} />); const n = container.querySelectorAll('.c5-ui-fonte').length; unmount(); return n }
    const s = (f: string) => `<stat rotulo="A" valor={2} fonte="${f}"/>`
    expect(selos(`<box titulo="T">\n<row>\n${s('F1')}\n${s('F1')}\n</row>\n${s('F1')}\n</box>`)).toBe(1)
    expect(selos(`<box titulo="T">\n${s('F1')}\n${s('F2')}\n</box>`)).toBe(2)
    expect(selos(`<box titulo="T" fonte="F1">\n${s('F1')}\n${s('F1')}\n</box>`)).toBe(1)
  })
  it('o mapa de calor do dia inteiro tira só as horas vazias das pontas', () => {
    const horas = Array.from({ length: 24 }, (_, h) => `${h}h`)
    const valores = [horas.map((_, h) => (h === 7 || h === 20 ? 5 : 0))]
    render(<InterfaceDaResposta texto={`<heatmap linhas={["Seg"]} colunas={${JSON.stringify(horas)}} valores={${JSON.stringify(valores)}}/>`} />)
    expect(screen.getAllByRole('columnheader').map((x) => x.textContent)).toEqual(horas.slice(7, 21))
  })
})

describe('os componentes', () => {
  // Dado faltando, de outro tipo ou vazio: nenhum componente pode derrubar a resposta.
  const VALORES = ['', '={null}', '={0}', '={"x"}', '={[]}', '={[null, 1, "a", {}, []]}', '={[{}]}', '={{ a: 1 }}', '={() => 1}', '={0 / 0}']
  it.each(Object.keys(CATALOGO).filter((c) => c !== 'cerca'))('<%s> aguenta sem nada e com qualquer dado', (nome) => {
    const calado = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const v of VALORES) {
      const props = CATALOGO[nome].map((p) => `${p}${v}`).join(' ')
      const { container, unmount } = render(<InterfaceDaResposta texto={`<${nome} ${v ? props : ''}>oi</${nome}>\n\nfica`} aoPedir={() => {}} />)
      expect(container.textContent, `${nome} ${v}`).toContain('fica')
      expect(container.textContent, `${nome} ${v}`).not.toMatch(/NaN|undefined|\[object/)
      unmount()
    }
    expect(calado.mock.calls.map((c) => String(c[0])).filter((m) => !m.includes('key'))).toEqual([])
    calado.mockRestore()
  })
})

describe('as peças pequenas', () => {
  const tela = (texto: string, mais = {}) => render(<InterfaceDaResposta texto={texto} {...mais} />)
  it('a caixa usa só a aparência da casa: cor, medida e espaço fora da lista não passam', () => {
    const { container } = tela('<box background="teal" padding={5} radius="xl" gap={3}>\n<text size="2xl" weight="semibold" color="white">Oi</text>\n</box>\n<box background="url(https://x.y)" padding={9999} height="9999vh">\n<text color="red;position:fixed">Tchau</text>\n</box>')
    const [boa, ma] = [...container.querySelectorAll<HTMLElement>('.c5-ui-caixa')]
    expect(boa.style.background).toBe('var(--ui-f1)')
    expect(boa.style.padding).toBe('20px')
    expect(boa).toHaveClass('c5-ui-cheio')
    expect(ma.style.background).toBe('')
    expect(ma.style.padding).toBe('64px')
    expect(ma.style.height).toBe('')
    expect(container.innerHTML).not.toMatch(/https|fixed/)
  })
  it('a faixa proporcional mostra a proporção de verdade, com valor grande e com porcentagem quebrada', () => {
    const { container } = tela('---js\nconst p = [1430, 5380, 170]\n---\n<row gap={1}>\n{p.map((v) => <box key={v} flex={v} height={20} background="teal"/>)}\n</row>\n<row gap={1}>\n{p.map((v) => <box key={v} width={`${v / 6980 * 100}%`} height={20} background="blue"/>)}\n</row>')
    const lugares = [...container.querySelectorAll<HTMLElement>('.c5-ui-caixa .c5-ui-peca')]
    expect(lugares.slice(0, 3).map((x) => x.style.flexGrow)).toEqual(['1430', '5380', '170'])
    expect(lugares.slice(3).map((x) => x.style.width)).toEqual(['20.49%', '77.08%', '2.44%'])
    expect(container.querySelector<HTMLElement>('.c5-ui-caixa .c5-ui-caixa')!.style.padding).toBe('0px')
  })
  it('o desenho só aceita forma e atributo da lista', () => {
    const { container } = tela('<svg viewBox="0 0 100 50" alt="Prova">\n<rect x={1} y={2} width={3} height={4} fill="violet"/>\n<path d="M0 0 L9 9" arrow stroke="teal"/>\n<path d="M0 0 url(javascript:1)"/>\n<circle cx={5} cy={5} r={2} fill="url(#x)" transform="matrix(1)"/>\n<text x={5} y={9} fontSize={12}>**Oi** [F1]</text>\n<script>1</script>\n</svg>')
    const svg = screen.getByRole('img', { name: 'Prova' })
    expect(svg.querySelector('rect')!.getAttribute('fill')).toBe('var(--ui-f2)')
    expect(svg.querySelector('path[marker-end]')).not.toBeNull()
    expect(svg.innerHTML).not.toMatch(/javascript|url\(#x\)|matrix|script/)
    expect(svg.querySelector('text')!.textContent).toBe('Oi')
    expect(container.querySelector('script')).toBeNull()
  })
  it('caixa e forma com clique funcionam no teclado e mudam a resposta', () => {
    tela('---js\nconst [n, setN] = useState(1)\n---\n<box border padding={2} aoClicar={() => setN(n + 1)}>\n<text>Vezes: {n}</text>\n</box>')
    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' })
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button')).toHaveTextContent('Vezes: 3')
  })
  it('ícone pelo nome da Lucide, com os apelidos comuns; nome estranho não desenha nada', () => {
    const { container } = tela('<icon name="calendar-check" size={30} color="teal"/>\n<icon name="AlertTriangle"/>\n<icon name="robot"/>\n<icon name="nao-existe"/>')
    expect(container.querySelectorAll('svg.c5-ui-icone')).toHaveLength(3)
  })
  it('a mesma fonte aparece uma vez em cada pedaço, também dentro do negrito', () => {
    const { container } = tela('Foram **402 [F1]** e 213 [F1], de 9 [F2].\n\n<box padding={2}>\n<text>Outra vez 402 [F1]</text>\n</box>')
    expect(container.textContent!.match(/F1/g)).toHaveLength(2)
    expect(container.textContent).not.toContain('[F')
  })
})
