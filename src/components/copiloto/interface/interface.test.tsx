// A resposta em interface na tela: os componentes, o estado, a troca da que chega pela gravada, a conferência e os botões.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { limparSessao } from '@/lib/limpezaDaSessao'
import type { EventoDaTrilha } from '../api'
import { mensagemEmTexto } from '../blocos/texto'
import { aplicarEventos, estadoVazio, separarResposta, type EstadoDaConversa } from '../estado'
import { Turno, type AcoesDoTurno } from '../Turno'
import { InterfaceDaResposta } from './InterfaceDaResposta'
import { abrirTela, rotuloDoPedido } from './valores'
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

  it('a peça que ainda chega já tem moldura e título, e o número que falta tem o lugar dele; na gravada, nada espera', () => {
    const texto = 'Oi.\n\n<bars titulo="Vendas" dados={[{ rotulo: "Pix", valor: 3 }, { rotulo: "Cartão"'
    const { container, rerender } = render(<InterfaceDaResposta texto={texto} aoVivo />)
    expect(container.querySelector('.c5-ui-painel h4')!.textContent).toBe('Vendas')
    expect(container.querySelector('.c5-ui-barras')!.textContent).toMatch(/Pix.*Cartão/)
    expect(container.querySelectorAll('.c5-ui-numero-que-vem')).toHaveLength(1)
    rerender(<InterfaceDaResposta texto={texto} />)
    expect(container.querySelector('.c5-ui-numero-que-vem, .c5-ui-espera, .c5-ui-montando')).toBeNull()
  })
  it('antes do primeiro item, a forma da peça; com colunas, os lugares vazios já estão lá, e quem chega ocupa um deles', () => {
    const vivo = (t: string) => <InterfaceDaResposta texto={t} aoVivo />
    const { container, rerender } = render(vivo('<schedule titulo="Semana" dados={['))
    expect([container.querySelector('h4')!.textContent, container.querySelectorAll('.c5-ui-espera .c5-ui-lugar').length]).toEqual(['Semana', 5])
    rerender(vivo('<schedule titulo="Semana" dados={[{dia:"Seg", turnos:[{hora:"8h", quem:["Ana"]}]},{dia:"Ter"'))
    expect([container.querySelectorAll('.c5-ui-escala > li:not(.c5-ui-vaga)').length, container.querySelectorAll('.c5-ui-escala > .c5-ui-vaga').length]).toEqual([2, 3])
  })
  it('enquanto chega, nada abre sozinho: a etapa que pede revisão abre quando todas chegaram', () => {
    const t = '<stages titulo="Funil" dados={[{nome:"Novo", valor:8},{nome:"Pós", valor:1, estado:"rever", significa:"Quase vazia"}'
    const { container, rerender } = render(<InterfaceDaResposta texto={t} aoVivo />)
    expect(container.textContent).not.toContain('Quase vazia')
    rerender(<InterfaceDaResposta texto={`${t}]}/>`} />)
    expect(container.textContent).toContain('Quase vazia')
  })

  it('o botão manda o pedido; sem quem receba, espera desligado', () => {
    const pedir = vi.fn()
    const { rerender } = render(<InterfaceDaResposta texto={EXEMPLO} aoPedir={pedir} />)
    fireEvent.click(screen.getByRole('button', { name: 'Planejar' }))
    expect(pedir).toHaveBeenCalledWith('Planeje chegar a 60 bolos')
    rerender(<InterfaceDaResposta texto={EXEMPLO} />)
    expect(screen.getByRole('button', { name: 'Planejar' })).toBeDisabled()
  })

  it('o número sem prova vai numa linha só, no fim, sem alarme; o de outro item é aviso, na peça dele', () => {
    const texto = '<stat rotulo="A" valor={2}/>\n<stat rotulo="B" valor={9}/>\nForam 77.'
    const { container, unmount } = render(<InterfaceDaResposta texto={texto} ui={{ v: 1, semFonte: [{ i: 1, numeros: ['9'] }, { i: -1, numeros: ['77', '9'] }] }} />)
    expect(container.querySelector('.c5-ui-ressalva')).toBeNull()
    expect([...container.querySelectorAll('.c5-ui-origem')].map((x) => x.textContent)).toEqual([expect.stringMatching(/estimativas do Copiloto.*: 9 · 77\.$/)])
    unmount()
    const outro = render(<InterfaceDaResposta texto={texto} ui={{ v: 1, semFonte: [{ i: 1, numeros: ['B: 9'] }] }} />).container
    const avisos = [...outro.querySelectorAll('.c5-ui-ressalva')]
    expect(avisos.map((x) => x.textContent)).toEqual([expect.stringContaining('é de outro item (B: 9)')])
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
    expect(container.querySelector('.c5-ui-numero')!.textContent).toBe('A22antes 3')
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
    expect(boa.style.padding).toBe('16px')
    expect(boa).toHaveClass('c5-ui-cheio')
    expect(ma.style.background).toBe('')
    expect(ma.style.padding).toBe('24px')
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

// Os componentes que cuidam do próprio arranjo (21/12): o que cada um calcula e o que acontece ao tocar.
describe('os componentes prontos', () => {
  const pedir = vi.fn()
  beforeEach(() => pedir.mockClear())
  const ver = (texto: string) => render(<MemoryRouter><InterfaceDaResposta texto={texto} aoPedir={pedir} /></MemoryRouter>)
  const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome })
  const barra = (c: HTMLElement, i: number) => c.querySelectorAll<HTMLElement>('.c5-ui-barras i')[i].style

  it('barra negativa sai do zero para a esquerda, e a positiva para a direita', () => {
    const { container } = ver('<bars dados={[{rotulo:"Ganhou", valor:30},{rotulo:"Perdeu", valor:-10}]}/>')
    expect([barra(container, 0).getPropertyValue('--de'), barra(container, 0).getPropertyValue('--p')]).toEqual(['25%', '75%'])
    expect([barra(container, 1).getPropertyValue('--de'), barra(container, 1).getPropertyValue('--p')]).toEqual(['0%', '25%'])
    expect(container.querySelector('.c5-ui-negativa')).toBeTruthy()
  })
  it('muitas barras: mostra oito, e o resto a um toque; maior primeiro reordena', () => {
    const { container } = ver('<bars dados={[3,9,1,4,8,2,7,5,6,10,11,12].map((v) => ({rotulo:"Item " + v, valor:v}))}/>')
    expect(container.querySelectorAll('.c5-ui-barras > li')).toHaveLength(8)
    fireEvent.click(botao('Maior primeiro'))
    expect(container.querySelector('.c5-ui-barras > li')!.textContent).toContain('Item 12')
    fireEvent.click(botao('Mostrar os outros 4'))
    expect(container.querySelectorAll('.c5-ui-barras > li')).toHaveLength(12)
  })
  it('tocar numa barra diz a parte do total e a posição', () => {
    ver('<bars dados={[{rotulo:"Pix", valor:30},{rotulo:"Cartão", valor:10}]}/>')
    fireEvent.click(botao(/Cartão/))
    expect(screen.getByText(/25% do total de 40 · 2º de 2/)).toBeInTheDocument()
  })
  it('a rosca com mais de cinco partes junta o resto em "Outros", com a soma e os nomes', () => {
    ver('<donut dados={[50,20,10,8,6,4,2].map((v) => ({rotulo:"P" + v, valor:v}))}/>')
    fireEvent.click(botao(/Outros 3/))
    expect(botao(/Outros 3/).textContent).toContain('12')
    expect(screen.getByText('Outros 3: P6 (6), P4 (4), P2 (2)')).toBeInTheDocument()
  })
  it('a linha sem nenhum valor diz que não tem dado, e o negativo não vira NaN', () => {
    const { container, unmount } = ver('<line dados={[{rotulo:"Jan", valor:null},{rotulo:"Fev", valor:null}]}/>')
    expect(container.querySelector('svg.c5-ui-linha, .c5-ui-linha svg')).toBeNull()
    unmount()
    const outra = ver('<line dados={[{rotulo:"Jan", valor:-5},{rotulo:"Fev", valor:12}]}/>')
    expect(outra.container.querySelector('.c5-ui-linha svg')).toBeTruthy()
    expect(outra.container.innerHTML).not.toContain('NaN')
  })
  it('a tabela ordena por número, tempo e dinheiro, e volta à ordem original', () => {
    const { container } = ver('<table colunas={["Quem","Espera"]} linhas={[["Ana","16 min 54 s"],["Beto","16 s"],["Caio","2 h 5 min"]]}/>')
    const nomes = () => [...container.querySelectorAll('tbody tr')].map((l) => l.querySelector('td')!.textContent)
    fireEvent.click(botao(/Espera/))
    const uma = nomes()
    fireEvent.click(botao(/Espera/))
    expect([uma, nomes()].map((x) => x.join())).toEqual(expect.arrayContaining(['Beto,Ana,Caio', 'Caio,Ana,Beto']))
    fireEvent.click(botao(/Espera/))
    expect(nomes()).toEqual(['Ana', 'Beto', 'Caio'])
  })
  it('números: a diferença e a meta são calculadas aqui, e tocar abre o detalhe com o pedido', () => {
    const { container } = ver('<numbers comparado="maio" dados={[{rotulo:"Vendas", valor:120, antes:100, melhor:"maior"},{rotulo:"Espera", valor:420, formato:"segundos", meta:300, melhor:"menor", detalhe:"Pico de manhã", pedido:"Veja a espera por hora"}]}/>')
    expect(container.textContent).toContain('20%')
    expect(screen.getByText(/Fora da meta/)).toBeInTheDocument()
    expect(screen.queryByText('Pico de manhã')).toBeNull()
    fireEvent.click(botao(/Espera/))
    expect(screen.getByText('Pico de manhã')).toBeInTheDocument()
    fireEvent.click(botao('Veja a espera por hora'))
    expect(pedir).toHaveBeenCalledWith('Veja a espera por hora')
  })
  it('etapas: a que pede revisão já vem aberta, e tocar em outra troca o detalhe', () => {
    ver('<stages dados={[{nome:"Novo", valor:8, significa:"Acabou de chegar"},{nome:"Pós", valor:1, estado:"rever", significa:"Quase vazia", fazer:"Tirar do funil"},{nome:"Compareceu", valor:33, estado:"ganho", significa:"Veio"}]}/>')
    expect(screen.getByText('Quase vazia')).toBeInTheDocument()
    fireEvent.click(botao(/Novo/))
    expect(screen.getByText('Acabou de chegar')).toBeInTheDocument()
    expect(screen.queryByText('Quase vazia')).toBeNull()
  })
  it('o fluxo é testável: a resposta leva à próxima pergunta, e o desvio encerra', () => {
    const flow = '<flow dados={[{titulo:"É urgente?", desvio:{quando:"sim", titulo:"Chamar na hora"}},{titulo:"Envolve dinheiro?", desvio:{quando:"sim", titulo:"Financeiro"}},{titulo:"A IA resolve"}]}/>'
    ver(flow)
    fireEvent.click(botao('não'))
    expect(screen.getByRole('group', { name: 'Envolve dinheiro?' })).toBeInTheDocument()
    fireEvent.click(botao('sim'))
    expect(screen.getByText('Resultado: Financeiro')).toBeInTheDocument()
    fireEvent.click(botao('Testar outro caso'))
    fireEvent.click(botao('não'))
    fireEvent.click(botao('não'))
    expect(screen.getByText('Resultado: A IA resolve')).toBeInTheDocument()
  })
  it('a escala soma as horas de cada pessoa e filtra por ela', () => {
    const { container } = ver('<schedule dados={[{dia:"Seg", pico:true, turnos:[{hora:"7h às 13h", quem:["Ana","Beto"]},{hora:"13h às 19h", quem:["Caio"]}]},{dia:"Ter", turnos:[{hora:"7h às 13h", quem:["Ana"]}]}]}/>')
    expect(botao(/^Ana/).textContent).toContain('12')
    fireEvent.click(botao(/^Caio/))
    expect(container.querySelectorAll('.c5-ui-turno[data-apagado]')).toHaveLength(2)
    expect(container.querySelectorAll('.c5-ui-turno[data-aceso]')).toHaveLength(1)
  })
  it('a unidade do controle fica no lugar certo', () => {
    const { container } = ver('<simulator rotulo="Receita" campos={[{id:"d", rotulo:"Diária", valor:412, min:300, max:600, sufixo:"R$"},{id:"n", rotulo:"Prazo", valor:30, min:10, max:70, sufixo:"dias"},{id:"t", rotulo:"Taxa", valor:22, min:10, max:70, formato:"porcento", sufixo:"%"}]} conta={(v) => v.d * v.n}/>')
    const texto = container.textContent!.replace(/\s/g, ' ')
    for (const t of ['R$ 412', '30 dias', '22%']) expect(texto).toContain(t)
    expect(texto).not.toMatch(/412R\$|%%/)
  })
  it('o simulador refaz a conta, diz o que falta, aplica o atalho e volta ao de hoje', () => {
    ver('<simulator rotulo="Encomendas" meta={300} campos={[{id:"p", rotulo:"Pedidos", valor:600, min:300, max:1200},{id:"t", rotulo:"Compram", valor:30, min:10, max:70, sufixo:"%"}]} conta={(v) => v.p * v.t / 100} atalhos={[{rotulo:"Vender melhor", valores:{t:51}}]}/>')
    expect(screen.getByText('Faltam 120 para a meta')).toBeInTheDocument()
    fireEvent.click(botao('Vender melhor'))
    expect(screen.getByText('Passa da meta em 6')).toBeInTheDocument()
    fireEvent.click(botao('Voltar ao de hoje'))
    expect(screen.getByText('Faltam 120 para a meta')).toBeInTheDocument()
  })
  it('comparação marca a recomendada, e o botão abre a tela ou manda o pedido', () => {
    ver('<compare escolhida={0} opcoes={[{titulo:"Forno", pros:["Quente"], contras:[], pedido:"Planeje o forno"},{titulo:"Fora", pros:[], contras:["Frio"]}]}/>\n\n<button abrir="funis">Abrir Funis</button>')
    expect(screen.getByRole('region', { name: 'Forno' }).textContent).toContain('Recomendo')
    fireEvent.click(botao('Planeje o forno'))
    expect(pedir).toHaveBeenCalledWith('Planeje o forno')
    expect(screen.getByText('Abrir Funis')).toBeInTheDocument()
  })
  it('a paleta mostra a cor de verdade, copia o código e diz se serve para texto; código torto não entra', () => {
    const copiar = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: copiar } }))
    try {
      const { container } = ver('<palette dados={[{cor:"#5C8360", nome:"Marca", uso:"cabeçalho", parte:10},{cor:"#fff", parte:34.3},{cor:"red;background:url(x)"},{cor:"#12345"}]}/>')
      const amostras = [...container.querySelectorAll<HTMLElement>('.c5-ui-cores i')].map((e) => e.style.getPropertyValue('--amostra'))
      expect(amostras).toEqual(['#5c8360', '#ffffff'])
      expect(screen.getByRole('img', { name: 'Marca: 10%; #ffffff: 34,3%' })).toBeInTheDocument()
      fireEvent.click(botao(/Marca/))
      expect(screen.getByText(/Branco em cima: 4,31 para 1, só para título grande/)).toBeInTheDocument()
      fireEvent.click(botao('Copiar código'))
      expect(copiar).toHaveBeenCalledWith('#5c8360')
    } finally { vi.unstubAllGlobals() }
  })
  it('no desenho livre, a cor em código só vale quando o próprio desenho a escreve', () => {
    const { container } = ver('<svg viewBox="0 0 200 100" alt="Cores">\n<rect x="0" y="0" width="40" height="40" fill="#5c8360"/>\n<rect x="50" y="0" width="40" height="40" fill="#ff0000"/>\n<text x="0" y="60">#5C8360, marca</text>\n</svg>')
    expect([...container.querySelectorAll('rect')].map((r) => r.getAttribute('fill') === '#5c8360')).toEqual([true, false])
  })
  it('o fluxo que termina em perda não fica com a cor de concluído', () => {
    const { container, unmount } = ver('<flow testar={false} dados={[{titulo:"Agendado"},{titulo:"Não veio", tom:"ruim"}]}/>')
    expect(container.querySelector('.c5-ui-fim')).toBeNull()
    unmount()
    expect(ver('<flow testar={false} dados={[{titulo:"Agendado"},{titulo:"Veio", tom:"bom"}]}/>').container.querySelector('.c5-ui-fim')).toBeTruthy()
  })
  it('o fluxo que termina numa pergunta ganha um fim, e a última resposta leva a ele', () => {
    ver('<flow dados={[{titulo:"É urgente?", desvio:{quando:"sim", titulo:"Chamar"}}]}/>')
    fireEvent.click(botao('não'))
    expect(screen.getByText('Resultado: Nenhum destes casos')).toBeInTheDocument()
  })
  it('o nome comprido do desvio vai dentro do cartão, e o curto fica na linha', () => {
    const { container } = ver('<flow testar={false} dados={[{titulo:"A", desvio:{quando:"Exame, retorno ou financeiro", titulo:"Equipe"}},{titulo:"B", desvio:{quando:"sim", titulo:"C"}},{titulo:"D"}]}/>')
    expect([...container.querySelectorAll('.c5-ui-desvio > em')].map((e) => e.textContent)).toEqual(['sim'])
    expect(screen.getByText('Se exame, retorno ou financeiro')).toBeInTheDocument()
  })
  it('a linha do tempo conta o espaço entre dois instantes, e não a partir de um intervalo', () => {
    const { container } = ver('<timeline dados={[{quando:"09:00", titulo:"A"},{quando:"09:30–09:45", titulo:"B"},{quando:"11:00", titulo:"C"}]}/>')
    expect([...container.querySelectorAll('.c5-ui-tempo li > em')].map((e) => e.textContent)).toEqual(['30 min depois'])
  })
  it('sem dizer com o que compara, o número mostra o valor de antes; as etapas dizem que se tocam', () => {
    const { container } = ver('<numbers dados={[{rotulo:"Atendimentos", valor:402, antes:515}]}/>\n\n<stages dados={[{nome:"Novo", valor:1, significa:"Chegou"}]}/>')
    expect(container.textContent).toContain('21,9% abaixo de 515')
    expect(screen.getByText(/Toque numa etapa/)).toBeInTheDocument()
  })
  it('o valor que a resposta supôs aparece escrito como suposição', () => {
    ver('<simulator campos={[{id:"a", rotulo:"Preço", valor:18000, min:1, max:30000, suposto:true}]} conta={(v) => v.a}/>')
    expect(screen.getByText('suposição')).toBeInTheDocument()
  })
  it('só entre datas existe melhora e piora: entre grupos, a diferença fica sem cor e sem seta', () => {
    const cartao = (comparado: string) => ver(`<numbers ${comparado} dados={[{rotulo:"Faltas sem lembrete", valor:23.1, formato:"porcento", antes:17.3, melhor:"menor"}]}/>`)
    for (const [comparado, frase] of [['comparado="com lembrete"', '5,8 pontos acima; com lembrete: 17,3%'], ['', '5,8 pontos acima de 17,3%']]) {
      const { container, unmount } = cartao(comparado)
      expect(container.textContent).toContain(frase)
      expect(container.querySelector('.c5-ui-ruim, .c5-ui-bom, .c5-ui-dif svg')).toBeNull()
      unmount()
    }
    for (const data of ['março', 'outubro', 'o mês passado', '02/10 a 31/10', 'período anterior', '2025']) {
      const { container, unmount } = cartao(`comparado="${data}"`)
      expect(container.querySelector('.c5-ui-ruim'), data).toBeTruthy()
      unmount()
    }
  })
  it('ao vivo, o cartão não abre espaço para o texto que começa, e a linha de números nasce como cartões', () => {
    const vivo = (texto: string) => <MemoryRouter><InterfaceDaResposta texto={texto} aoVivo /></MemoryRouter>
    const t = '<row gap={3}>\n<box background="surface" padding={3}>\n<text weight="semibold">Novo</text>\n<text size="3xl">6</text>\n</box>\n</row>'
    const { container, rerender } = render(vivo(''))
    for (let i = 1; i <= t.length; i += 1) { rerender(vivo(t.slice(0, i))); expect(container.querySelector('.c5-ui-caixa .c5-ui-caixa .c5-ui-montando'), t.slice(0, i)).toBeNull() }
    rerender(vivo('<row>\n<stat rotulo="A" valor={1}/>\n<stat rotulo="B"'))
    const cartoes = container.querySelector('.c5-ui-numeros')
    expect(cartoes).toBeTruthy()
    rerender(vivo('<row>\n<stat rotulo="A" valor={1}/>\n<stat rotulo="B" valor={2}/>\n</row>'))
    expect(container.querySelector('.c5-ui-numeros')).toBe(cartoes)
  })
  it('ao vivo, a caixa de fora que abriu sem nada pronto guarda a espera, e a de dentro não', () => {
    const vivo = (texto: string) => <MemoryRouter><InterfaceDaResposta texto={texto} aoVivo /></MemoryRouter>
    const t = 'Antes.\n\n<box columns={2} gap={3}>\n<stat rotulo="Pico" valor="148 pedidos"/>\n</box>'
    const { container, rerender } = render(vivo(''))
    // Do nome da caixa até o primeiro número inteiro, o lugar nunca fica vazio (a resposta recuaria).
    for (let i = t.indexOf('<box') + 5; i < t.indexOf('/>'); i += 1) {
      rerender(vivo(t.slice(0, i)))
      expect(container.querySelector('.c5-ui > .c5-ui-peca:last-child .c5-ui-espera'), t.slice(0, i)).toBeTruthy()
    }
    // O cartão que abre dentro da linha não ganha espera: abriria e fecharia espaço dentro dele.
    rerender(vivo('<box columns={2}>\n<box background="surface" padding={3}>\n'))
    expect(container.querySelector('.c5-ui-caixa .c5-ui-espera')).toBeNull()
  })
  it('as etapas da mesma turma mostram a queda calculada; o parado só aparece quando é tempo', () => {
    const { container } = ver('<stages titulo="Onde desiste" dados={[{nome:"Cesta", valor:2140}, {nome:"Frete", valor:1490, parado:880}, {nome:"Pagamento", valor:610, parado:"6 dias"}]}/>')
    const textos = [...container.querySelectorAll('.c5-ui-funil-de-etapas small')].map((e) => e.textContent)
    expect(textos).toEqual(['650 a menos (30%)', '880 a menos (59%)', 'parado 6 dias'])
  })
  it('as etapas têm a forma do funil: uma embaixo da outra, com a barra pelo tamanho', () => {
    const turma = ver('<stages titulo="Onde desiste" dados={[{nome:"Cesta", valor:2000}, {nome:"Frete", valor:1500, parado:"500 saíram antes", estado:"rever"}, {nome:"Compra", valor:500}]}/>').container
    const barras = [...turma.querySelectorAll<HTMLElement>('.c5-ui-funil-de-etapas .c5-ui-trilho i')]
    expect(barras.map((b) => b.style.getPropertyValue('--p'))).toEqual(['100%', '75%', '25%'])
    // A que pede revisão fica em teal; as outras, em cinza.
    expect(barras.map((b) => b.classList.contains('c5-ui-resto'))).toEqual([true, false, true])
    // "500 saíram antes" é contagem, e repetia a queda que a tela já mostra.
    expect(turma.textContent).not.toContain('saíram antes')
    // Quem está em cada etapa agora sobe e desce: a barra mostra o tamanho do mesmo jeito.
    const agora = ver('<stages titulo="Abertos" dados={[{nome:"Interessado", valor:64}, {nome:"Visita", valor:32}, {nome:"Proposta", valor:16}, {nome:"Fechando", valor:48}]}/>').container
    expect([...agora.querySelectorAll<HTMLElement>('.c5-ui-funil-de-etapas .c5-ui-trilho i')].map((b) => b.style.getPropertyValue('--p'))).toEqual(['100%', '50%', '25%', '75%'])
  })
  it('enquanto as etapas chegam, o funil não guarda lugar em colunas: cada etapa só acrescenta uma linha', () => {
    const vivo = (texto: string) => <MemoryRouter><InterfaceDaResposta texto={texto} aoVivo /></MemoryRouter>
    const { container } = render(vivo('<stages titulo="Funil" dados={[{nome:"Cesta", valor:30}, {nome:"Fre'))
    expect(container.querySelectorAll('.c5-ui-funil-de-etapas .c5-ui-vaga')).toHaveLength(0)
  })
  it('a palavra de tamanho que a conta não sustenta aparece com a conta certa', () => {
    const ui = lerInterface({ v: 1, exageros: [{ palavra: 'quase metade', conta: '859 de 1.541 é 56%' }, { palavra: 3 }] })!
    expect(ui.exageros).toEqual([{ palavra: 'quase metade', conta: '859 de 1.541 é 56%' }])
    const { container } = render(<MemoryRouter><InterfaceDaResposta texto={'Somam quase metade (859 de 1.541).\n\n<bars titulo="Pedidos" dados={[{rotulo:"Sexta", valor:420}]}/>'} ui={ui} /></MemoryRouter>)
    expect(container.querySelector('.c5-ui-ressalva')?.textContent).toBe('Confira: “quase metade” não bate com a conta (859 de 1.541 é 56%).')
  })
  it('a linha com duas séries diz o nome de cada uma, e o fim da pontilhada tem número', () => {
    const { container } = ver('<line titulo="Quem entrou e quem saiu" series={["Saídas","Entradas"]} dados={[{rotulo:"Out", valor:32, antes:29}, {rotulo:"Nov", valor:38, antes:19}]}/>')
    expect(container.querySelector('.c5-ui-linha figcaption')?.textContent).toBe('Linha cheia: Saídas. Pontilhada: Entradas.')
    expect(container.querySelector('.c5-ui-linha svg')?.getAttribute('aria-label')).toBe('Out: Saídas 32, Entradas 29; Nov: Saídas 38, Entradas 19')
    expect([...container.querySelectorAll('.c5-ui-linha svg text')].map((t) => t.textContent)).toContain('19')
    // Sem `series`, a pontilhada continua sendo o mesmo dado antes.
    expect(ver('<line titulo="Vendas" dados={[{rotulo:"Out", valor:32, antes:29}, {rotulo:"Nov", valor:38, antes:19}]}/>').container.querySelector('.c5-ui-linha figcaption')?.textContent).toBe('Linha cheia: agora. Pontilhada: antes.')
  })
  it('enquanto as etapas chegam, a de fim de agora não desce para "Como termina" (desceria e subiria de novo)', () => {
    const vivo = (texto: string) => <MemoryRouter><InterfaceDaResposta texto={texto} aoVivo /></MemoryRouter>
    const { container, rerender } = render(vivo('<stages titulo="Funil" dados={[{nome:"Cesta", valor:30}, {nome:"Pagamento", valor:20, estado:"perda"}, {nome:"Com'))
    expect(container.querySelector('.c5-ui-funil-de-etapas ul')).toBeNull()
    rerender(<MemoryRouter><InterfaceDaResposta texto={'<stages titulo="Funil" dados={[{nome:"Cesta", valor:30}, {nome:"Pagamento", valor:20}, {nome:"Compraram", valor:12, estado:"ganho"}]}/>'} /></MemoryRouter>)
    expect([...container.querySelectorAll('.c5-ui-funil-de-etapas ul .c5-ui-etapa-nome')].map((e) => e.textContent)).toEqual(['Compraram'])
  })
  it('com a aba em segundo plano, o número não fica parado em zero', () => {
    vi.useFakeTimers()
    const quadros = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    try {
      const { container } = ver('<numbers dados={[{rotulo:"Vendas", valor:79}]}/>')
      act(() => { vi.advanceTimersByTime(1000) })
      expect(container.querySelector('.c5-num [aria-hidden]')!.textContent).toBe('79')
    } finally { quadros.mockRestore(); vi.useRealTimers() }
  })
})

// A linguagem visual (onda 2): uma moldura por peça, um número principal e a cor pelo papel.
describe('a linguagem visual', () => {
  const ver = (texto: string, mais = {}) => render(<MemoryRouter><InterfaceDaResposta texto={texto} {...mais} /></MemoryRouter>).container
  it('toda peça de dado tem a mesma moldura; dentro de outra, ela não desenha a dela', () => {
    const c = ver('<bars titulo="Vendas" sub="novembro" fonte="F1" dados={[{rotulo:"A", valor:3}]}/>\n\n<box titulo="Fora">\n<bars titulo="Dentro" dados={[{rotulo:"B", valor:3}]}/>\n</box>')
    const painel = c.querySelector('.c5-ui-painel')!
    expect(painel).toHaveAccessibleName('Vendas')
    expect(painel.querySelector(':scope > header')!.textContent).toMatch(/Vendas.*novembro.*F1/)
    expect([...c.querySelectorAll('.c5-ui-painel')].map((e) => e.classList.contains('c5-ui-raso'))).toEqual([false, false, true])
  })
  it('sem título, a fonte e o menu ficam no cabeçalho, uma vez só', () => {
    const c = ver('<bars fonte="F2" dados={[{rotulo:"A", valor:3}]}/>')
    expect(c.querySelector('.c5-ui-painel > header h4')).toBeNull()
    expect(c.querySelectorAll('.c5-ui-fonte')).toHaveLength(1)
    expect(c.querySelectorAll('.c5-ui-painel > header .c5-ui-menu-da-peca')).toHaveLength(1)
  })
  it('o primeiro número é o principal, e o "contra outubro" é dito uma vez', () => {
    const c = ver('<numbers comparado="outubro" dados={[{rotulo:"Vendas", valor:12, antes:10},{rotulo:"Ticket", valor:9, antes:10},{rotulo:"Nota", valor:4}]}/>')
    expect(c.querySelector('.c5-ui-principal')!.textContent).toContain('Vendas')
    expect(c.querySelectorAll('.c5-ui-faixa > .c5-ui-numero')).toHaveLength(2)
    expect(c.textContent!.match(/contra outubro/g)).toHaveLength(1)
  })
  it('com um destaque, ele fica na cor da marca e o resto em cinza; sem destaque, todas iguais', () => {
    const c = ver('<bars dados={[{rotulo:"A", valor:3, destaque:true},{rotulo:"B", valor:2}]}/>\n\n<bars dados={[{rotulo:"C", valor:3},{rotulo:"D", valor:2}]}/>')
    expect([...c.querySelectorAll('.c5-ui-trilho i')].map((i) => i.classList.contains('c5-ui-resto'))).toEqual([false, true, false, false])
  })
  it('letra branca só sobre cor cheia: numa caixa clara ela vira a cor do texto', () => {
    const c = ver('<box background="surface">\n<text color="white">Some no claro</text>\n</box>\n\n<svg viewBox="0 0 200 60" alt="x">\n<rect x={0} y={0} width={180} height={50} fill="surface"/>\n<text x={10} y={30} fill="white">Oi</text>\n</svg>')
    expect(c.querySelector<HTMLElement>('.c5-ui-texto')!.style.color).toBe('var(--tx)')
    expect(c.querySelector('svg text')!.getAttribute('fill')).toBe('var(--tx)')
  })
})
it('o número sozinho não repete o título, e a caixa transparente não tira a moldura de quem está nela', () => {
  const { container } = render(<MemoryRouter><InterfaceDaResposta texto={'<stat titulo="Sexta a domingo" rotulo="Pedidos" valor={1164}/>\n\n<box background="transparent">\n<bars dados={[{rotulo:"A", valor:1}]}/>\n</box>'} /></MemoryRouter>)
  expect(container.textContent!.match(/Sexta a domingo/g)).toHaveLength(1)
  expect(container.querySelectorAll('.c5-ui-painel:not(.c5-ui-raso)')).toHaveLength(2)
})
it('com valor negativo, a variação é em unidades, e não em porcentagem', () => {
  const { container } = render(<MemoryRouter><InterfaceDaResposta texto={'<numbers comparado="outubro" dados={[{rotulo:"Saldo", valor:-19, antes:-3}]}/>'} /></MemoryRouter>)
  expect(container.textContent).toMatch(/16\s*contra outubro/)
  expect(container.textContent).not.toContain('%')
})
describe('os botões dizem a ação', () => {
  it('a primeira parte do pedido, sem palavra solta no fim; a tela, pelo nome', () => {
    expect(rotuloDoPedido('Liste os negócios parados em Visita feita, do mais antigo ao mais recente')).toBe('Liste os negócios parados em Visita feita')
    expect(rotuloDoPedido('Monte uma campanha de reativação para os 214 clientes que não vêm há mais de 60 dias')).toBe('Monte uma campanha de reativação para os 214')
    expect(rotuloDoPedido('Mostre')).toBe('Mostre')
    expect(abrirTela('funis')).toBe('Abrir Funis')
    expect(abrirTela('automações')).toBe('Abrir Automações')
  })
  it('nenhuma peça mostra mais "Pedir", "Abrir" sozinho ou "Perguntar sobre isto"', () => {
    const { container } = render(<MemoryRouter><InterfaceDaResposta texto={'<steps dados={[{titulo:"A", pedido:"Escreva o aviso do feriado"},{titulo:"B", abrir:"equipe"}]}/>\n\n<numbers dados={[{rotulo:"X", valor:1, detalhe:"d", pedido:"Compare com outubro"}]}/>'} aoPedir={() => undefined} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /^X/ }))
    const rotulos = [...container.querySelectorAll('button')].map((b) => b.textContent!.trim())
    expect(rotulos).toEqual(expect.arrayContaining(['Escreva o aviso do feriado', 'Abrir Equipe', 'Compare com outubro']))
    expect(rotulos.filter((r) => /^(?:Pedir|Abrir|Perguntar sobre isto)$/.test(r))).toEqual([])
  })
})
it('no funil, ganho e perda só valem no fim: marcada no meio, a etapa fica no lugar dela', () => {
  const { container } = render(<MemoryRouter><InterfaceDaResposta texto={'<stages dados={[{nome:"Cesta", valor:9, estado:"ganho"},{nome:"Frete", valor:5},{nome:"Compraram", valor:2, estado:"ganho"}]}/>'} /></MemoryRouter>)
  expect([...container.querySelectorAll('.c5-ui-funil-de-etapas ol .c5-ui-etapa-nome')].map((e) => e.textContent)).toEqual(['Cesta', 'Frete'])
  expect([...container.querySelectorAll('.c5-ui-funil-de-etapas ul .c5-ui-etapa-nome')].map((e) => e.textContent)).toEqual(['Compraram'])
})
