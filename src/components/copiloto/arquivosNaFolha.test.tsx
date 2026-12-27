import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FolhaDoArquivo, paginaIsolada } from './Artefatos'
import { cacheDeArquivos, visualizadorDoArquivo, type ArquivoDoCopiloto } from './arquivosGerados'
import { aplicarEventos, estadoVazio } from './estado'
import type { EventoDaTrilha } from './api'
import { Turno } from './Turno'

/** Contrato MARCA-E-RELATORIOS, Frente 1: os arquivos gerados abrem na folha ao lado. */

// O jsdom não implementa URL de blob: cada criação devolve uma URL nova e fica registrada.
let criadas: Blob[] = []
const criar = vi.fn((b: Blob) => { criadas.push(b); return `blob:oryon/${criadas.length}` })
const revogar = vi.fn()
beforeEach(() => {
  criadas = []
  criar.mockClear()
  revogar.mockClear()
  Object.assign(URL, { createObjectURL: criar, revokeObjectURL: revogar })
})
afterEach(() => vi.restoreAllMocks())

const arq = (nome: string, tipo: string): ArquivoDoCopiloto => ({ id: `id-${nome}`, nome, tipo, tamanho: 120 * 1024 })
// O título do arquivo também está no topo da folha (<b title>): o visor é o iframe.
const visor = (nome: string) => waitFor(() => {
  const el = document.querySelector<HTMLIFrameElement>(`iframe[title="${nome}"]`)
  if (!el) throw new Error(`sem iframe de ${nome}`)
  return el
})
const folha = (a: ArquivoDoCopiloto, obterBlob: (id: string) => Promise<Blob>) => (
  <FolhaDoArquivo key={a.id} arquivo={a} obterBlob={obterBlob} aoBaixar={vi.fn()} aoFechar={vi.fn()} />
)

describe('qual visualizador cada arquivo usa', () => {
  it('PDF, HTML e imagem têm prévia; o resto só baixa', () => {
    expect(visualizadorDoArquivo('application/pdf', 'r.pdf')).toEqual({ tipo: 'pdf', mime: 'application/pdf' })
    expect(visualizadorDoArquivo('text/html; charset=utf-8', 'r.html')).toEqual({ tipo: 'html', mime: 'text/html' })
    expect(visualizadorDoArquivo('image/png', 'g.png')).toEqual({ tipo: 'imagem', mime: 'image/png' })
    expect(visualizadorDoArquivo('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'p.xlsx')).toBeNull()
  })

  it('mime vazio ou genérico: a extensão decide', () => {
    expect(visualizadorDoArquivo('application/octet-stream', 'relatorio.HTML')?.tipo).toBe('html')
    expect(visualizadorDoArquivo('', 'grafico.jpg')).toEqual({ tipo: 'imagem', mime: 'image/jpeg' })
    expect(visualizadorDoArquivo('application/octet-stream', 'dados.csv')).toBeNull()
  })
})

describe('cache do blob por arquivo', () => {
  it('abrir e baixar o mesmo arquivo baixa uma vez só; a falha não fica guardada', async () => {
    const baixar = vi.fn().mockRejectedValueOnce(new Error('rede')).mockResolvedValue(new Blob(['x']))
    const cache = cacheDeArquivos(baixar)
    await expect(cache.obter('a')).rejects.toThrow('rede')
    await cache.obter('a')
    await cache.obter('a')
    expect(baixar).toHaveBeenCalledTimes(2)
  })
})

describe('a folha do arquivo', () => {
  it('PDF: iframe com URL de blob tipado como application/pdf; fechar libera a URL', async () => {
    const { unmount } = render(folha(arq('relatorio.pdf', 'application/pdf'), async () => new Blob(['%PDF-1.7'], { type: 'application/octet-stream' })))
    const iframe = await visor('relatorio.pdf')
    // Na largura do painel, sem a coluna de miniaturas.
    expect(iframe.getAttribute('src')).toBe('blob:oryon/1#view=FitH&navpanes=0')
    expect(criadas[0].type).toBe('application/pdf')
    expect(screen.getByRole('button', { name: 'Baixar o arquivo' })).toBeTruthy()
    unmount()
    expect(revogar).toHaveBeenCalledWith('blob:oryon/1')
  })

  it('HTML: srcdoc num iframe com sandbox só de scripts (sem allow-same-origin) e sem URL de blob', async () => {
    const html = '<!doctype html><h1>Relatório</h1><script>document.title = "ok"</script>'
    render(folha(arq('relatorio.html', 'text/html'), async () => new Blob([html], { type: 'text/html' })))
    const iframe = await visor('relatorio.html')
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(iframe.getAttribute('srcdoc')).toBe(paginaIsolada(html, true)) // a página, com a política e as barras de rolagem do Copiloto
    expect(iframe.hasAttribute('src')).toBe(false)
    expect(criar).not.toHaveBeenCalled()
  })

  it('imagem: <img> com a URL de blob', async () => {
    render(folha(arq('grafico.png', 'image/png'), async () => new Blob(['png'], { type: 'image/png' })))
    const img = await screen.findByRole('img', { name: 'grafico.png' })
    expect(img.getAttribute('src')).toBe('blob:oryon/1')
  })

  it('trocar de arquivo libera a URL do anterior', async () => {
    const obter = async () => new Blob(['%PDF'], { type: 'application/pdf' })
    const { rerender } = render(folha(arq('a.pdf', 'application/pdf'), obter))
    await visor('a.pdf')
    rerender(folha(arq('b.pdf', 'application/pdf'), obter))
    await visor('b.pdf')
    expect(revogar).toHaveBeenCalledWith('blob:oryon/1')
    expect(revogar).not.toHaveBeenCalledWith('blob:oryon/2')
  })

  it('falhou ao abrir: avisa e tenta de novo', async () => {
    const obter = vi.fn().mockRejectedValueOnce(new Error('rede')).mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
    render(folha(arq('grafico.png', 'image/png'), obter))
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('img', { name: 'grafico.png' })).toBeTruthy()
    expect(obter).toHaveBeenCalledTimes(2)
  })

  it('iPhone/iPad: o PDF abre em tela cheia pela URL de blob', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null)
    render(folha(arq('relatorio.pdf', 'application/pdf'), async () => new Blob(['%PDF'], { type: 'application/pdf' })))
    fireEvent.click(await screen.findByRole('button', { name: /Abrir em tela cheia/ }))
    expect(abrir).toHaveBeenCalledWith('blob:oryon/1', '_blank')
    expect(document.querySelector('iframe')).toBeNull()
  })
})

describe('o cartão do arquivo no turno', () => {
  let seq = 0
  const ev = (tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq: ++seq, tipo, em: new Date().toISOString(), ...dados })

  it('PDF abre na folha (e continua com Baixar); planilha só baixa', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'Monte o relatório' }),
      ev('arquivo', { id: 'p1', nome: 'relatorio.pdf', mime: 'application/pdf', tamanho: 80 * 1024 }),
      ev('arquivo', { id: 'x1', nome: 'dados.xlsx', mime: 'application/vnd.ms-excel', tamanho: 9 * 1024 }),
      ev('fim_turno', { motivo: 'end_turn' }),
    ])
    const abrirArquivo = vi.fn()
    const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, baixarArquivo: vi.fn(async () => {}), abrirArquivo }
    render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} arquivoAberto="p1" /></MemoryRouter>)
    const abrir = screen.getByRole('button', { name: 'Abrir relatorio.pdf na folha ao lado' })
    expect(abrir.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(abrir)
    expect(abrirArquivo).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', tipo: 'application/pdf' }))
    expect(screen.queryByRole('button', { name: /Abrir dados.xlsx/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: /Baixar/ })).toHaveLength(2)
  })

  it('a imagem gerada aparece no cartão da entrega, antes do texto: a capa carrega e abre na folha; a planilha não tem capa', async () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'Crie um post do Outubro Rosa' }),
      ev('arquivo', { id: 'i1', nome: 'outubro-rosa-post.png', mime: 'image/png', tamanho: 900 * 1024 }),
      ev('arquivo', { id: 'x1', nome: 'dados.xlsx', mime: 'application/vnd.ms-excel', tamanho: 9 * 1024 }),
      ev('fim_turno', { motivo: 'end_turn' }),
    ])
    const abrirArquivo = vi.fn()
    const obterArquivo = vi.fn(async () => new Blob(['png'], { type: 'image/png' }))
    const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, baixarArquivo: vi.fn(async () => {}), abrirArquivo, obterArquivo }
    const { unmount } = render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    // 26/12: o arquivo com prévia sobe para o cartão da entrega; a capa é o botão que abre a folha.
    const capa = await screen.findByRole('button', { name: 'Abrir outubro-rosa-post.png' })
    await waitFor(() => expect(capa.querySelector('img')).not.toBeNull())
    const img = capa.querySelector('img')!
    expect(img.getAttribute('src')).toMatch(/^blob:oryon\//)
    expect(obterArquivo).toHaveBeenCalledTimes(1)
    expect(obterArquivo).toHaveBeenCalledWith('i1')
    fireEvent.click(capa)
    expect(abrirArquivo).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1' }))
    expect(screen.queryByRole('button', { name: /Abrir dados/ })).toBeNull()
    unmount()
    expect(revogar).toHaveBeenCalledWith(img.getAttribute('src'))
  })
})
