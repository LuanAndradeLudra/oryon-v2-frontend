import { beforeEach, describe, expect, it, vi } from 'vitest'
import { contraste } from '@/components/settings/sections/contrasteDoRelatorio'
import { copilotoApi } from './api'
import { lerDocumento } from './documentos'
import { exportarPdf, paginar, paletaDoPapel } from './documentoPdf'

/**
 * Onda 6, §4 e §7 #3: o PDF sai do próprio app, com o kit da marca. O desenho em canvas e o arquivo ficam por conta do
 * `html2canvas` e do `jspdf` (trocados aqui por imitações: o jsdom não desenha); o teste confere a distribuição pelas
 * páginas, o que vai em cada uma, a limpeza do palco e o aviso quando o kit não pôde ser lido.
 */

const pdf = vi.hoisted(() => ({ addPage: vi.fn(), addImage: vi.fn(), setPage: vi.fn(), setFontSize: vi.fn(), text: vi.fn(), save: vi.fn() }))
const html2canvas = vi.hoisted(() => vi.fn())
const marca = vi.hoisted(() => ({ ler: vi.fn(), baixarLogo: vi.fn() }))
vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('jspdf', () => ({ jsPDF: vi.fn(function () { return pdf }) }))
vi.mock('html2canvas', () => ({ default: html2canvas }))
vi.mock('@/services/marcaDaEmpresa', async (original) => ({ ...(await original<object>()), marcaDaEmpresaApi: marca }))

const canvas = (height: number) => ({ width: 1360, height, toDataURL: () => 'data:image/jpeg;base64,AAAA' })
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const doc = lerDocumento({
  documentoId: '11111111-1111-4111-8111-111111111111', versao: 3, baseVersao: 2, autor: 'pessoa', titulo: 'Resumo da semana', deFora: false,
  blocos: [
    { id: id(1), tipo: 'titulo', texto: 'Resumo da semana', nivel: 1 },
    { id: id(2), tipo: 'paragrafo', texto: 'Subiu.' },
    { id: id(3), tipo: 'barras', titulo: 'Por canal', formato: 'numero', itens: [{ rotulo: 'a', valor: 3 }, { rotulo: 'b', valor: null }] },
  ],
})!

beforeEach(() => {
  Object.values(pdf).forEach((f) => f.mockReset())
  html2canvas.mockReset()
  html2canvas.mockImplementation(async () => canvas(300))
  marca.ler.mockReset()
  marca.baixarLogo.mockReset()
  marca.ler.mockResolvedValue({ cores: { primaria: '#1D4ED8', secundaria: '#9CA3AF', destaque: '#0F766E' }, fonte: 'Lato', estilo: 'moderno', tom: null, rodape: { telefone: '(21) 3333-4444' }, rodapeDoPerfil: null, logo: null, atualizadoEm: null })
})

describe('a distribuição pelas páginas', () => {
  it('um bloco que cabe não é cortado: se não cabe no que sobra, vai para a página seguinte', () => {
    const l = paginar([100, 100, 100], 262, 3)
    expect(l.map((x) => [x.bloco, x.pagina, x.y])).toEqual([[0, 0, 0], [1, 0, 103], [2, 1, 0]])
    expect(l.every((x) => x.de === 0)).toBe(true)
  })

  it('um bloco mais alto que a página é fatiado em páginas inteiras, e o seguinte vem depois', () => {
    const l = paginar([50, 600, 20], 262, 3)
    expect(l.filter((x) => x.bloco === 1).map((x) => [x.pagina, x.de, x.ate])).toEqual([[1, 0, 262], [2, 262, 524], [3, 524, 600]])
    expect(l.find((x) => x.bloco === 2)).toMatchObject({ pagina: 3, y: 79 })
    // Cada fatia cabe na página.
    expect(l.every((x) => x.y + (x.ate - x.de) <= 262)).toBe(true)
  })

  it('sem blocos ou com altura zero não gera nada', () => {
    expect(paginar([])).toEqual([])
    expect(paginar([0, 0])).toEqual([])
  })
})

describe('as cores do papel', () => {
  it('só entram as da marca que dão 3 para 1 no branco; as fixas completam', () => {
    const p = paletaDoPapel({ primaria: '#FFFF00', secundaria: '#111111', destaque: '#CCCCCC' })
    expect(p.serie).toHaveLength(6)
    expect(p.serie.every((c) => contraste(c, '#FFFFFF') >= 3)).toBe(true)
    expect(p.serie).toContain('#111111')
    expect(p.serie).not.toContain('#FFFF00')
  })
})

describe('exportar o PDF', () => {
  it('desenha o cabeçalho e cada bloco, põe o rodapé da marca em todas as páginas e baixa com o número da versão', async () => {
    const andou: Array<[number, number]> = []
    const r = await exportarPdf(doc, (f, t) => andou.push([f, t]))
    // Cabeçalho + 3 blocos + rodapé.
    expect(html2canvas).toHaveBeenCalledTimes(5)
    expect(andou.at(-1)).toEqual([4, 4])
    expect(pdf.save).toHaveBeenCalledWith('resumo-da-semana-v3.pdf')
    expect(r).toEqual({ semMarca: false, paginas: 1 })
    // Quatro imagens de conteúdo e o rodapé.
    expect(pdf.addImage).toHaveBeenCalledTimes(5)
    expect(pdf.text).toHaveBeenCalledWith('1 / 1', expect.any(Number), expect.any(Number), { align: 'right' })
    // O palco saiu da página.
    expect(document.querySelector('[data-pdf]')).toBeNull()
  })

  it('o papel é claro e leva as cores e a fonte do kit (o gráfico com cores fixas, sem variável de tema)', async () => {
    let papel: HTMLElement | null = null
    html2canvas.mockImplementation(async (el: HTMLElement) => { papel ??= el.closest('.c5-papel'); return canvas(300) })
    await exportarPdf(doc)
    const p = papel as unknown as HTMLElement
    expect(p.closest('[data-theme="light"]')).not.toBeNull()
    expect(p.style.fontFamily).toContain('Lato')
  })

  it('várias páginas: o rodapé e o número saem em todas', async () => {
    html2canvas.mockImplementation(async () => canvas(1_500))
    const r = await exportarPdf(doc)
    expect(r.paginas).toBeGreaterThan(1)
    expect(pdf.addPage).toHaveBeenCalledTimes(r.paginas - 1)
    expect(pdf.text).toHaveBeenCalledTimes(r.paginas)
  })

  it('sem o kit da marca sai no padrão neutro e o resultado diz que faltou', async () => {
    marca.ler.mockRejectedValue(new Error('rede'))
    const r = await exportarPdf(doc)
    expect(r.semMarca).toBe(true)
    expect(pdf.save).toHaveBeenCalled()
  })

  it('se o desenho falha no meio, o erro sobe e o palco é limpo (nada fica no corpo da página)', async () => {
    html2canvas.mockRejectedValueOnce(new Error('canvas'))
    await expect(exportarPdf(doc)).rejects.toThrow('canvas')
    expect(pdf.save).not.toHaveBeenCalled()
    expect(document.querySelector('[data-pdf]')).toBeNull()
    expect(document.body.querySelector('div[aria-hidden="true"]')).toBeNull()
  })
})

describe('paleta e imagem no PDF', () => {
  const comNovos = () => lerDocumento({
    documentoId: '11111111-1111-4111-8111-111111111111', versao: 1, baseVersao: null, autor: 'copiloto', titulo: 'Site', deFora: false,
    blocos: [
      { id: id(1), tipo: 'paleta', titulo: 'Cores', cores: [{ hex: '#0f766e', nome: 'Verde', uso: 'Botões' }] },
      { id: id(2), tipo: 'imagem', titulo: 'Topo', captura: id(8), legenda: 'Topo do site' },
    ],
  })!

  it('a paleta sai com o código em texto e a imagem vai embutida (buscada antes de desenhar)', async () => {
    vi.spyOn(copilotoApi, 'baixarCaptura').mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
    let html = ''
    html2canvas.mockImplementation(async (el: HTMLElement) => { html += el.outerHTML; return canvas(300) })
    await exportarPdf(comNovos(), undefined, 'c1')
    expect(copilotoApi.baixarCaptura).toHaveBeenCalledWith('c1', id(8))
    expect(html).toContain('#0F766E')
    expect(html).toMatch(/<img alt="Topo do site"[^>]* src="data:image\/jpeg/)
  })

  it('imagem que não vem: o PDF sai com a legenda e o aviso, sem quebrar', async () => {
    vi.spyOn(copilotoApi, 'baixarCaptura').mockRejectedValue(new Error('404'))
    let html = ''
    html2canvas.mockImplementation(async (el: HTMLElement) => { html += el.outerHTML; return canvas(300) })
    await exportarPdf(comNovos(), undefined, 'c1')
    expect(html).toContain('Topo do site')
    expect(html).toContain('Não consegui abrir esta imagem')
    expect(pdf.save).toHaveBeenCalled()
  })
})
