import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { lerDocumento } from './documentos'
import { documentoEmMarkdown, documentoWord, paginaHtml, textoSimples } from './formatosDeDownload'
import { exportarPdfDoTexto } from './documentoPdf'
import { OpcoesDeDownload } from './OpcoesDeDownload'

/**
 * Pedido do João (18/12): o artefato sai nos formatos que o Claude oferece (PDF com a marca, Word, página da web,
 * Markdown, texto e, das tabelas, planilha), cada um quando serve ao tipo do conteúdo. Tudo no navegador, sem IA.
 */

const pdf = vi.hoisted(() => ({ addPage: vi.fn(), addImage: vi.fn(), setPage: vi.fn(), setFontSize: vi.fn(), text: vi.fn(), save: vi.fn() }))
const html2canvas = vi.hoisted(() => vi.fn())
const marca = vi.hoisted(() => ({ ler: vi.fn(), baixarLogo: vi.fn() }))
vi.mock('jspdf', () => ({ jsPDF: vi.fn(function () { return pdf }) }))
vi.mock('html2canvas', () => ({ default: html2canvas }))
vi.mock('@/services/marcaDaEmpresa', async (original) => ({ ...(await original<object>()), marcaDaEmpresaApi: marca }))

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const doc = lerDocumento({
  documentoId: '11111111-1111-4111-8111-111111111111', versao: 2, baseVersao: 1, autor: 'copiloto', titulo: 'Resumo | semana', deFora: false,
  blocos: [
    { id: id(1), tipo: 'titulo', texto: 'Resumo | semana', nivel: 1 },
    { id: id(2), tipo: 'paragrafo', texto: 'Subiu bem.' },
    { id: id(3), tipo: 'barras', titulo: 'Por canal', formato: 'numero', itens: [{ rotulo: 'WhatsApp', valor: 30 }, { rotulo: 'Site', valor: null }] },
    { id: id(4), tipo: 'tabela', titulo: 'Equipe', colunas: ['Nome', 'Nota'], linhas: [['Ana | B.', 9], ['Rui', null]] },
    { id: id(5), tipo: 'recomendacao', acao: 'Responder antes das 10h', responsavel: 'Recepção', prazo: 'sexta' },
  ],
})!

const RELATORIO = '## Visão geral\n\nForam **42** conversas.\n\n| Canal | Conversas |\n| --- | ---: |\n| WhatsApp | 30 |\n| Site | 12 |\n\n- Primeiro\n- Segundo'

beforeEach(() => {
  Object.values(pdf).forEach((f) => f.mockReset())
  html2canvas.mockReset()
  html2canvas.mockImplementation(async () => ({ width: 1360, height: 200, toDataURL: () => 'data:image/jpeg;base64,AAAA' }))
  marca.ler.mockReset()
  marca.baixarLogo.mockReset()
  marca.ler.mockResolvedValue({ cores: { primaria: '#1D4ED8', secundaria: '#9CA3AF', destaque: '#0F766E' }, fonte: 'Lato', estilo: 'moderno', tom: null, rodape: { telefone: null }, rodapeDoPerfil: null, logo: null, atualizadoEm: null })
})

describe('o documento em blocos vira Markdown', () => {
  it('título, parágrafo e recomendação em texto; o gráfico vira tabela com os números; a barra da célula é protegida', () => {
    const md = documentoEmMarkdown(doc)
    expect(md).toContain('# Resumo | semana')
    expect(md).toContain('Subiu bem.')
    expect(md).toContain('### Por canal\n\n| Item | Valor |\n| --- | --- |\n| WhatsApp | 30 |\n| Site | sem dado |')
    expect(md).toContain('| Ana \\| B. | 9 |')
    expect(md).toContain('| Rui | — |')
    expect(md).toContain('- **Responder antes das 10h** · responsável: Recepção · prazo: sexta')
  })
})

describe('texto simples', () => {
  it('sai sem marcação: nada de #, **, régua da tabela; as colunas separadas por tabulação', () => {
    const t = textoSimples(`# Relatório\n\n${RELATORIO}`)
    expect(t).not.toMatch(/[#*]|---/)
    expect(t).toContain('Foram 42 conversas.')
    expect(t).toContain('Canal\tConversas')
    expect(t).toContain('WhatsApp\t30')
  })
})

describe('página da web e Word', () => {
  it('a página é um arquivo só, com título escapado, a tabela e o rodapé; HTML vindo do texto não vira código', async () => {
    const html = await paginaHtml('Relatório <de> novembro', `${RELATORIO}\n\n<script>alert(1)</script>`, 'Resumo do mês')
    expect(html).toMatch(/^<!doctype html>/)
    expect(html).toContain('<title>Relatório &lt;de&gt; novembro</title>')
    expect(html).toContain('<table')
    expect(html).toContain('WhatsApp')
    expect(html).toContain('Resumo do mês')
    expect(html).toContain('Gerado pelo Copiloto da Oryon')
    expect(html).not.toContain('<script>')
  })

  it('o Word recebe o mesmo conteúdo com as marcas que o fazem abrir como documento', async () => {
    const word = await documentoWord('Relatório', RELATORIO)
    expect(word).toContain('urn:schemas-microsoft-com:office:word')
    expect(word).toContain('<h1>Relatório</h1>')
    expect(word).toContain('<table')
  })
})

describe('PDF do artefato em texto', () => {
  it('desenha o título e cada parte do texto no papel da marca e salva com o nome do título', async () => {
    const r = await exportarPdfDoTexto('Relatório de novembro', RELATORIO)
    expect(pdf.save).toHaveBeenCalledWith('relatorio-de-novembro.pdf')
    // cabeçalho + título + 4 partes do texto (título da seção, parágrafo, tabela, lista)
    expect(html2canvas.mock.calls.length).toBeGreaterThanOrEqual(5)
    expect(r.semMarca).toBe(false)
    expect(document.querySelector('.c5-papel')).toBeNull()
  })
})

describe('o menu Baixar', () => {
  const baixados: Array<{ nome: string; tipo: string }> = []
  beforeEach(() => {
    baixados.length = 0
    URL.createObjectURL = vi.fn((b: Blob) => { baixados.push({ nome: '', tipo: b.type }); return 'blob:x' })
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { baixados[baixados.length - 1].nome = this.download })
  })

  it('mostra os cinco formatos com para que servem, e a planilha de cada tabela', () => {
    render(<div role="menu"><OpcoesDeDownload titulo="Relatório" markdown={() => RELATORIO} aoFechar={() => {}} planilhas={[{ rotulo: 'Tabela 1', aoBaixar: () => {} }]} /></div>)
    const itens = screen.getAllByRole('menuitem').map((b) => b.textContent)
    expect(itens).toHaveLength(6)
    expect(itens[0]).toContain('PDF')
    expect(itens[0]).toContain('com a marca da empresa')
    expect(itens.join(' ')).toMatch(/Word.*Página da web.*Markdown.*Texto simples.*Planilha/)
  })

  it('a campanha (uma mensagem) não oferece PDF nem Word', () => {
    render(<div role="menu"><OpcoesDeDownload titulo="Campanha" markdown={() => 'Oi!'} aoFechar={() => {}} semPdf /></div>)
    const itens = screen.getAllByRole('menuitem').map((b) => b.textContent ?? '')
    expect(itens.some((t) => t.includes('PDF') || t.includes('Word'))).toBe(false)
    expect(itens).toHaveLength(3)
  })

  it('cada formato baixa o arquivo certo e fecha o menu', async () => {
    const aoFechar = vi.fn()
    render(<div role="menu"><OpcoesDeDownload titulo="Relatório de novembro" sub="Resumo" markdown={() => RELATORIO} aoFechar={aoFechar} /></div>)
    for (const [rotulo, nome, tipo] of [
      ['Markdown', 'relatorio-de-novembro.md', 'text/markdown;charset=utf-8'],
      ['Texto simples', 'relatorio-de-novembro.txt', 'text/plain;charset=utf-8'],
      ['Página da web', 'relatorio-de-novembro.html', 'text/html;charset=utf-8'],
      ['Word', 'relatorio-de-novembro.doc', 'application/msword'],
    ] as const) {
      fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(rotulo) }))
      await waitFor(() => expect(baixados.at(-1)).toEqual({ nome, tipo }))
    }
    expect(aoFechar).toHaveBeenCalledTimes(4)
  })

  it('o documento em blocos usa o PDF dele (com a versão), não o do texto', async () => {
    const aoPdf = vi.fn(async () => {})
    render(<div role="menu"><OpcoesDeDownload titulo="Resumo" markdown={() => ''} aoFechar={() => {}} aoPdf={aoPdf} /></div>)
    fireEvent.click(screen.getByRole('menuitem', { name: /PDF/ }))
    await waitFor(() => expect(aoPdf).toHaveBeenCalled())
    expect(pdf.save).not.toHaveBeenCalled()
  })
})
