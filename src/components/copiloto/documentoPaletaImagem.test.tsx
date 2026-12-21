import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { copilotoApi } from './api'
import { BlocoDoDocumentoView } from './BlocosDoDocumento'
import { EditorDoBloco } from './EditorDoBloco'
import { lerBloco, type BlocoEditavel } from './documentos'
import { conteudoDoRascunho, rascunhoDoBloco } from './edicaoDeBloco'

/** Internet (§6 do contrato): os blocos `paleta` e `imagem` na folha e no editor. O PDF tem os seus em `documentoPdf.test.tsx`. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const CAPTURA = id(9)
const paleta = lerBloco({ id: id(1), tipo: 'paleta', titulo: 'Cores do site', cores: [{ hex: '#ffffff', nome: 'Branco', uso: 'Fundo da página' }, { hex: '#0f766e', nome: 'Verde', uso: 'Botões' }] }) as BlocoEditavel
const imagem = lerBloco({ id: id(2), tipo: 'imagem', titulo: 'Página inicial', captura: CAPTURA, legenda: 'Topo da página inicial no computador' }) as BlocoEditavel

describe('paleta na folha', () => {
  it('mostra amostra, nome, código e uso fora da amostra; o código copia com um clique', async () => {
    const escrever = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: escrever } })
    render(<BlocoDoDocumentoView b={paleta} />)
    expect(screen.getByRole('heading', { name: 'Cores do site' })).toBeTruthy()
    expect(screen.getByText('Branco')).toBeTruthy()
    expect(screen.getByText('Fundo da página')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Amostra da cor Branco' })).toBeTruthy()
    // A amostra clara tem borda e o texto nunca está dentro dela.
    expect(screen.getByRole('img', { name: 'Amostra da cor Branco' }).textContent).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Copiar o código #FFFFFF' }))
    expect(escrever).toHaveBeenCalledWith('#FFFFFF')
    await waitFor(() => expect(screen.getByText('Copiado')).toBeTruthy())
  })
})

describe('imagem na folha', () => {
  it('reserva o espaço, busca com a conversa e mostra a legenda como texto alternativo; solta o endereço ao sair', async () => {
    const baixar = vi.spyOn(copilotoApi, 'baixarCaptura').mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
    const criar = vi.fn(() => 'blob:local-1')
    const soltar = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: criar, revokeObjectURL: soltar }))
    const { unmount } = render(<BlocoDoDocumentoView b={imagem} conversaId="c1" />)
    expect(screen.getByRole('status', { name: 'Carregando a imagem' })).toBeTruthy()
    const img = await screen.findByRole('img', { name: 'Topo da página inicial no computador' })
    expect(img.getAttribute('src')).toBe('blob:local-1')
    expect(baixar).toHaveBeenCalledWith('c1', CAPTURA)
    unmount()
    expect(soltar).toHaveBeenCalledWith('blob:local-1')
  })

  it('se a busca falha, mostra um aviso curto e a legenda', async () => {
    vi.spyOn(copilotoApi, 'baixarCaptura').mockRejectedValue(new Error('404'))
    render(<BlocoDoDocumentoView b={imagem} conversaId="c1" />)
    expect((await screen.findByRole('alert')).textContent).toContain('Não consegui abrir esta imagem')
    expect(screen.getByText('Topo da página inicial no computador')).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
  })
})

describe('editar paleta e imagem', () => {
  it('a paleta salva nomes, usos e códigos; um código inválido é recusado e nada é salvo', async () => {
    const salvar = vi.fn(async () => null)
    render(<EditorDoBloco bloco={paleta} aviso={null} aoSalvar={salvar} aoCancelar={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Código da cor 2'), { target: { value: '#12345' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect((await screen.findByRole('alert')).textContent).toContain('#rrggbb')
    expect(salvar).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Código da cor 2'), { target: { value: '#0a0b0c' } })
    fireEvent.change(screen.getByLabelText('Nome da cor 1'), { target: { value: 'Branco puro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith({ tipo: 'paleta', titulo: 'Cores do site', cores: [{ hex: '#FFFFFF', nome: 'Branco puro', uso: 'Fundo da página' }, { hex: '#0A0B0C', nome: 'Verde', uso: 'Botões' }] }))
  })

  it('a imagem muda título e legenda; a captura não se troca e a legenda não pode ficar vazia', () => {
    const r = rascunhoDoBloco(imagem)
    expect(conteudoDoRascunho(imagem, { ...r, campos: { titulo: 'Nova', legenda: ' Outra legenda ' } })).toEqual({ ok: true, conteudo: { tipo: 'imagem', titulo: 'Nova', captura: CAPTURA, legenda: 'Outra legenda' } })
    expect(conteudoDoRascunho(imagem, { ...r, campos: { titulo: 'Nova', legenda: ' ' } })).toEqual({ ok: false, erro: 'Preencha a legenda.' })
  })
})
