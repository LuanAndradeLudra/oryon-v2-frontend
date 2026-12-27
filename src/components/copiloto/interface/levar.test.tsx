// As peças que viram trabalho (onda 5): o menu de cada peça, a tabela que sai do contrato e a peça ampliada.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InterfaceDaResposta } from './InterfaceDaResposta'
import { compilar } from './compilador'
import { CONTRATOS } from './contrato'
import { codigoDaFoto, emCsv, emTsv, nomeDoArquivo, tabelaDaPeca } from './levar'
import { montar, type Peca } from './motor'

const peca = (texto: string) => montar(compilar(texto)).pecas.find((p) => 't' in p) as Exclude<Peca, { m: string }>
const ver = (texto: string) => render(<MemoryRouter><InterfaceDaResposta texto={texto} /></MemoryRouter>)

describe('a tabela da peça', () => {
  it('as colunas são os campos que a peça mostra, na ordem do contrato; número continua número', () => {
    const t = tabelaDaPeca(peca('<bars titulo="Custo" dados={[{rotulo:"Vestido", valor:8064, detalhe:"84 peças"},{rotulo:"Blazer", valor:6216}]}/>'))!
    expect(t).toEqual({ colunas: ['Item', 'Valor', 'Detalhe'], linhas: [['Vestido', 8064, '84 peças'], ['Blazer', 6216, '']] })
  })
  it('grade, escala e comparação viram linhas legíveis', () => {
    expect(tabelaDaPeca(peca('<heatmap linhas={["Seg","Ter"]} colunas={["18h","19h"]} valores={[[1,2],[3,4]]}/>'))).toEqual({ colunas: ['', '18h', '19h'], linhas: [['Seg', 1, 2], ['Ter', 3, 4]] })
    expect(tabelaDaPeca(peca('<schedule dados={[{dia:"Seg", turnos:[{hora:"8h às 13h", quem:["Ana","Beto"]}]}]}/>'))!.linhas).toEqual([['Seg', '8h às 13h Ana; Beto']])
    expect(tabelaDaPeca(peca('<compare opcoes={[{titulo:"Forno", pros:["Quente","Barato"], contras:["Espaço"]}]}/>'))!.linhas).toEqual([['Forno', 'Quente; Barato', 'Espaço']])
  })
  it('toda peça de dado com lista tem tabela', () => {
    const semTabela = Object.entries(CONTRATOS).filter(([, c]) => c.lista && c.props[c.lista]?.de).map(([nome]) => nome).filter((nome) => {
      const c = CONTRATOS[nome]
      const item = Object.fromEntries(Object.keys(c.props[c.lista!].de!).filter((k) => c.props[c.lista!].de![k].tipo === 'texto').slice(0, 1).map((k) => [k, 'x']))
      return !tabelaDaPeca({ t: nome, p: { [c.lista!]: [item, item] }, f: [] })
    })
    expect(semTabela).toEqual([])
  })
  it('a planilha abre certa no Excel em português, e a tabela cola na planilha', () => {
    const t = { colunas: ['Item', 'Valor'], linhas: [['Pix; crédito', 1234.5], ['Diz "oi"', 2]] as Array<Array<string | number>> }
    expect(emCsv(t)).toBe('\uFEFFItem;Valor\r\n"Pix; crédito";1234,5\r\n"Diz ""oi""";2')
    expect(emTsv(t)).toBe('Item\tValor\nPix; crédito\t1234.5\nDiz "oi"\t2')
    expect(nomeDoArquivo('Custo parado por modelo, em reais', 'csv')).toBe('custo-parado-por-modelo-em-reais.csv')
  })
})

describe('o menu da peça', () => {
  let copiado = ''
  beforeEach(() => { copiado = ''; Object.assign(navigator, { clipboard: { writeText: vi.fn(async (t: string) => { copiado = t }) } }) })
  afterEach(() => vi.restoreAllMocks())
  const abrir = (nome: RegExp) => { fireEvent.click(screen.getByRole('button', { name: nome })); return screen.getByRole('menu') }

  it('toda peça de dado inteira tem o menu; a que ainda chega e a de dentro de outra, não', () => {
    const { container, rerender } = ver('<box titulo="Fora">\n<bars titulo="Dentro" dados={[{rotulo:"A", valor:1}]}/>\n</box>\n\n<numbers titulo="N" dados={[{rotulo:"X", valor:2}]}/>')
    expect([...container.querySelectorAll('.c5-ui-menu-da-peca')].map((b) => b.getAttribute('aria-label'))).toEqual(['Ações: Fora', 'Ações: N'])
    rerender(<MemoryRouter><InterfaceDaResposta texto={'<bars titulo="Vindo" dados={[{rotulo:"A", valor:1}'} aoVivo /></MemoryRouter>)
    expect(container.querySelector('.c5-ui-menu-da-peca')).toBeNull()
  })
  it('copia em texto, com o título, e como tabela', async () => {
    ver('<bars titulo="Custo" sub="em reais" dados={[{rotulo:"Vestido", valor:8064},{rotulo:"Blazer", valor:6216}]}/>')
    fireEvent.click(within(abrir(/Ações: Custo/)).getByRole('menuitem', { name: 'Copiar texto' }))
    await vi.waitFor(() => expect(copiado).toMatch(/^\*\*Custo\*\* \(em reais\)\n- Vestido: R\$\s8\.064/))
    fireEvent.click(within(abrir(/Ações: Custo/)).getByRole('menuitem', { name: 'Copiar como tabela' }))
    await vi.waitFor(() => expect(copiado).toBe('Item\tValor\nVestido\t8064\nBlazer\t6216'))
  })
  it('a mensagem e a caixa não têm planilha; a imagem e o texto, sim', () => {
    ver('<box titulo="Caixa">\n<text>Oi</text>\n</box>')
    expect(within(abrir(/Ações: Caixa/)).getAllByRole('menuitem').map((b) => b.textContent)).toEqual(['Ampliar', 'Copiar texto', 'Baixar imagem'])
  })
  it('ampliar abre a mesma peça numa janela, sem oferecer ampliar de novo', () => {
    ver('<bars titulo="Custo" dados={[{rotulo:"Vestido", valor:8064}]}/>')
    fireEvent.click(within(abrir(/Ações: Custo/)).getByRole('menuitem', { name: 'Ampliar' }))
    const janela = screen.getByRole('dialog', { name: 'Custo' })
    expect(within(janela).getByText('Vestido')).toBeInTheDocument()
    fireEvent.click(within(janela).getByRole('button', { name: /Ações: Custo/ }))
    expect(screen.getAllByRole('menuitem').map((b) => b.textContent)).not.toContain('Ampliar')
  })
})

describe('a foto para o Dashboard', () => {
  const agora = new Date('2026-12-22T15:00:00-03:00')
  const codigo = (t: string) => codigoDaFoto(peca(t), agora)!
  it('barras, números e linha usam os desenhos do kit, com os dados congelados e o rodapé com a data', () => {
    expect(codigo('<bars titulo="Custo" sub="em reais" formato="reais" dados={[{rotulo:"Vestido", valor:8064}]}/>')).toContain('oryon.ui.barras(document.getElementById("c0"), {"itens":[{"rotulo":"Vestido","valor":8064}],"unidade":"currency"}, {"titulo":"Custo","fonte":"em reais · foto de 22/12/2026, não atualiza"})')
    const n = codigo('<numbers comparado="outubro" dados={[{rotulo:"Vendas", valor:12, antes:10},{rotulo:"Espera", valor:420, formato:"segundos", melhor:"menor"}]}/>')
    expect(n.match(/oryon\.ui\.numero/g)).toHaveLength(2)
    expect(n).toContain('"sentido":"menor_melhor"')
    expect(n).toContain('class="cartao col-6"')
    expect(codigo('<line dados={[{rotulo:"Jan", valor:3, antes:2},{rotulo:"Fev", valor:5, antes:4}]}/>')).toContain('"anterior":[{"x":"Jan","y":2},{"x":"Fev","y":4}]')
  })
  it('o que o kit não desenha vai como tabela; o que não tem dado, não vira foto', () => {
    expect(codigo('<schedule titulo="Semana" dados={[{dia:"Seg", turnos:[{hora:"8h", quem:["Ana"]}]}]}/>')).toContain('oryon.ui.tabela(')
    expect(codigoDaFoto(peca('<box titulo="Só texto">\n<text>oi</text>\n</box>'), agora)).toBeNull()
  })
  it('nada do que veio da resposta fecha o script', () => {
    expect(codigo('<bars titulo="</script><script>alert(1)</script>" dados={[{rotulo:"A", valor:1}]}/>')).not.toMatch(/<\/script><script>alert/)
  })
})
