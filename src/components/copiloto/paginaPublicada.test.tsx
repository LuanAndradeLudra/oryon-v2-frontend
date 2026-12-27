import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PreviaDaAcao } from './api'
import { CartaoAprovacao } from './CartaoAprovacao'
import type { AprovacaoNaTela } from './estado'
import { PaginasDaResposta } from './PaginaPublicada'
import { enderecosNoTexto, lerPagina } from './paginas'
import { lerPreviaParaAprovar } from './previas'
import { qrDoTexto } from './qr'
import { revisar } from './revisarNosTestes'

/** 26/12: publicar uma página pela conversa — o cartão de aprovação com o Wi-Fi e o cartão "no ar" com o QR code. */

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), patch: vi.fn() }))
vi.mock('@/services/api', () => ({ api: http }))
vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))

const ID = '3f2b8c1e-5a4d-4c6b-9e7f-0a1b2c3d4e5f'
const ID2 = '4f2b8c1e-5a4d-4c6b-9e7f-0a1b2c3d4e5f'
const previa = (pagina: unknown): PreviaDaAcao => ({
  ferramenta: 'preparar_publicacao_de_pagina', titulo: 'Publicar a página "Wi-Fi"', efeito: 'Qualquer pessoa com o link abre a página.', alvo: 'Wi-Fi',
  campos: [{ rotulo: 'Etiqueta', valor: 'Wi-Fi Recepção' }], mudancas: [], texto: null, itens: null, semVolta: false, expiraEm: null, pagina,
})
const aprovacao: AprovacaoNaTela = { acaoId: 'a1', seq: 2, nome: 'confirmar_acao', entrada: {}, risco: 'high', classe: 'comum', critica: true, contaminada: false, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null }
const decidir = vi.fn(async () => {})
const cartao = (...paginas: unknown[]) => { render(<CartaoAprovacao a={aprovacao} aoBuscarPrevia={vi.fn()} aoDecidir={decidir} previa={{ fase: 'pronta', previas: paginas.map(previa), hash: 'h1', atualizada: false }} />); revisar() }
const publicar = () => screen.getByRole('button', { name: /^(Publicar|Confirmar)/ }) as HTMLButtonElement
const digitar = (rotulo: string, value: string, i = 0) => fireEvent.change(screen.getAllByLabelText(rotulo)[i], { target: { value } })

beforeEach(() => {
  http.get.mockReset().mockResolvedValue({ data: { titulo: 'Wi-Fi', html: '<!doctype html><p>Olá</p>' } })
  http.put.mockReset().mockResolvedValue({ data: '' })
  http.patch.mockReset()
  decidir.mockClear()
})
afterEach(() => { vi.restoreAllMocks() })

describe('publicar uma página, no cartão', () => {
  it('mostra a página como vai ficar, num iframe sem permissão nenhuma', async () => {
    cartao({ arquivoId: ID, nova: true, wifi: null })
    const f = await screen.findByTitle('Como a página vai ficar')
    // O cartão e a folha usam a mesma leitura; a miniatura também não executa nada.
    expect(http.get).toHaveBeenCalledTimes(1)
    expect(screen.getByTitle('Miniatura da página').getAttribute('sandbox')).toBe('')
    expect(f.getAttribute('sandbox')).toBe('')
    expect(f.getAttribute('srcdoc')).toContain('<p>Olá</p>')
    expect(http.get).toHaveBeenCalledWith(`/paginas/do-copiloto/${ID}`)
    expect(screen.queryByLabelText('Nome da rede')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver inteira' }))
    expect(screen.getByRole('button', { name: 'Reduzir' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('com Wi-Fi: só publica com a rede e a senha, e guarda antes de aprovar', async () => {
    const ordem: string[] = []
    http.put.mockImplementation(async () => { ordem.push('wifi') })
    decidir.mockImplementation(async () => { ordem.push('aprovar') })
    cartao({ arquivoId: ID, nova: true, wifi: 'pedir' })
    expect(publicar().disabled).toBe(true)
    await screen.findByText('Preencha a rede e a senha do Wi-Fi para publicar.')
    digitar('Nome da rede', ' Visitantes ')
    expect(publicar().disabled).toBe(true)
    digitar('Senha do Wi-Fi', 'exemplo-1234')
    await waitFor(() => expect(publicar().disabled).toBe(false))
    fireEvent.click(publicar())
    await waitFor(() => expect(ordem).toEqual(['wifi', 'aprovar']))
    expect(http.put).toHaveBeenCalledWith(`/paginas/do-copiloto/${ID}/wifi`, { rede: 'Visitantes', senha: 'exemplo-1234' })
    // A decisão não leva a senha: ela não passa pela conversa.
    expect(decidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h1' })
  })

  it('ninguém publica o que não viu: espera a página abrir, e se ela não abre, não publica', async () => {
    http.get.mockRejectedValueOnce(new Error('fora'))
    cartao({ arquivoId: ID, nova: true, wifi: null })
    expect(publicar().disabled).toBe(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(publicar().disabled).toBe(false))
  })

  it('se a senha não for guardada, avisa e não aprova', async () => {
    http.put.mockRejectedValue(new Error('fora'))
    cartao({ arquivoId: ID, nova: true, wifi: 'pedir' })
    digitar('Nome da rede', 'Visitantes'); digitar('Senha do Wi-Fi', 'exemplo-1234')
    await waitFor(() => expect(publicar().disabled).toBe(false))
    fireEvent.click(publicar())
    expect((await screen.findByText(/Nada foi publicado/)).getAttribute('role')).toBe('alert')
    expect(decidir).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Senha do Wi-Fi') as HTMLInputElement).value).toBe('exemplo-1234')
  })

  it('duas páginas numa aprovação: cada uma com o seu Wi-Fi; a que mantém a senha não pede', async () => {
    cartao({ arquivoId: ID, nova: true, wifi: 'pedir' }, { arquivoId: ID2, nova: false, wifi: 'manter' })
    expect(screen.getAllByLabelText('Nome da rede')).toHaveLength(1)
    digitar('Nome da rede', 'R'); digitar('Senha do Wi-Fi', 'S')
    await waitFor(() => expect(publicar().disabled).toBe(false))
    fireEvent.click(publicar())
    await waitFor(() => expect(decidir).toHaveBeenCalledTimes(1))
    expect(http.put).toHaveBeenCalledTimes(1)
  })

  it('prévia com a página torta não pode ser aprovada', () => {
    const corpo = (pagina: unknown) => ({ previas: [previa(pagina)], completa: true, hash: 'h' })
    expect(lerPreviaParaAprovar(corpo({ arquivoId: ID, nova: true, wifi: 'pedir' })).fase).toBe('pronta')
    for (const p of [{ arquivoId: '../x', nova: true, wifi: null }, { arquivoId: ID, nova: true, wifi: 'talvez' }, 'x']) {
      expect(lerPagina(p)).toBeNull()
      expect(lerPreviaParaAprovar(corpo(p)).fase).toBe('incompleta')
    }
  })
})

describe('a página no ar, na resposta', () => {
  it('acha os endereços no texto; lista grande não vira cartão', () => {
    expect(enderecosNoTexto('No ar: https://p.oryon.com/p/wifi-k2x9. Leia **https://p.oryon.com/p/wifi-k2x9**')).toEqual(['wifi-k2x9'])
    expect(enderecosNoTexto('[abrir](https://p.oryon.com/p/wifi-k2x9)')).toEqual(['wifi-k2x9'])
    expect(enderecosNoTexto('https://site.com/a/p/x1 https://site.com/p/Maiuscula https://site.com/p/aa/bb')).toEqual([])
    expect(enderecosNoTexto(['aa', 'bb', 'cc'].map((x) => `https://p.oryon.com/p/${x}`).join(' '))).toEqual([])
  })

  it('usa o link do servidor, nunca o do texto, e desenha o QR dele', async () => {
    http.get.mockResolvedValue({ data: { link: 'https://paginas.exemplo.test/p/wifi-k2x9', titulo: 'Wi-Fi Recepção', situacao: 'no_ar' } })
    render(<PaginasDaResposta texto="Pronto: https://falso.com/p/wifi-k2x9" />)
    const link = await screen.findByRole('link')
    expect(link.getAttribute('href')).toBe('https://paginas.exemplo.test/p/wifi-k2x9')
    expect(screen.getByRole('img', { name: 'QR code da página' })).toBeTruthy()
    expect(screen.queryByText('Pausada')).toBeNull()
  })

  it('pausa e volta ao ar pelo cartão, direto no servidor, sem passar pelo Copiloto', async () => {
    http.get.mockResolvedValue({ data: { id: ID, link: 'https://paginas.exemplo.test/p/wifi-k2x9', titulo: 'Wi-Fi Recepção', situacao: 'no_ar' } })
    http.patch.mockResolvedValueOnce({ data: { situacao: 'pausada' } }).mockResolvedValueOnce({ data: { situacao: 'no_ar' } })
    render(<PaginasDaResposta texto="Pronto: https://p.oryon.com/p/wifi-k2x9" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Pausar' }))
    await screen.findByText('Pausada')
    expect(http.patch).toHaveBeenLastCalledWith(`/paginas/${ID}`, { situacao: 'pausada' })
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao ar' }))
    await waitFor(() => expect(screen.queryByText('Pausada')).toBeNull())
    expect(http.patch).toHaveBeenLastCalledWith(`/paginas/${ID}`, { situacao: 'no_ar' })
  })

  it('se o servidor recusa a pausa, o cartão não diz que pausou; sem o id da página, não há botão', async () => {
    http.get.mockResolvedValue({ data: { id: ID, link: 'https://paginas.exemplo.test/p/wifi-k2x9', titulo: 'Wi-Fi Recepção', situacao: 'no_ar' } })
    http.patch.mockRejectedValue({ response: { status: 500 } })
    const { unmount } = render(<PaginasDaResposta texto="https://p.oryon.com/p/wifi-k2x9" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Pausar' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalled())
    await waitFor(() => expect((screen.getByRole('button', { name: 'Pausar' }) as HTMLButtonElement).disabled).toBe(false))
    expect(screen.queryByText('Pausada')).toBeNull()
    unmount()
    http.get.mockResolvedValue({ data: { link: 'https://paginas.exemplo.test/p/wifi-k2x9', titulo: 'Wi-Fi Recepção', situacao: 'no_ar' } })
    render(<PaginasDaResposta texto="https://p.oryon.com/p/wifi-k2x9" />)
    await screen.findByRole('link')
    expect(screen.queryByRole('button', { name: 'Pausar' })).toBeNull()
  })

  it('o que não é da empresa, ou a pessoa não pode ver, não vira cartão', async () => {
    http.get.mockRejectedValue({ response: { status: 404 } })
    const { container } = render(<PaginasDaResposta texto="https://p.oryon.com/p/de-outra" />)
    await waitFor(() => expect(http.get).toHaveBeenCalled())
    expect(container.innerHTML).toBe('')
  })
})

describe('o QR code', () => {
  // Os 213 tamanhos foram lidos com um leitor independente (jsQR) em 26/12; aqui, o desenho não pode mudar.
  it('desenha sempre igual e recusa o que não cabe', async () => {
    const m = qrDoTexto('https://paginas.exemplo.com.br/p/wifi-recepcao')!
    expect(m).toHaveLength(33)
    const resumo = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m.map((l) => l.map(Number).join('')).join('')))
    expect([...new Uint8Array(resumo)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('')).toBe('810cbe3337f3')
    expect(qrDoTexto('a'.repeat(214))).toBeNull()
  })
})
