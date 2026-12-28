import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArquivoDoCopiloto } from './arquivosGerados'
import { CartaoDaEntrega } from './Entregas'
import type { Publicacao } from './publicar'

/** 28/12: a publicação manual na web. O botão Publicar abre o painel; com o servidor antigo, nada muda. */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
const etiquetas = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }))
vi.mock('@/services/api', async (original) => ({ ...(await original<typeof import('@/services/api')>()), api: http, tagsApi: etiquetas }))

const PAGINA = '<form><input data-oryon-campo="nome"><input data-oryon-campo="telefone"><input type="checkbox" data-oryon-campo="aceite"></form>'
const arq = (id: string): ArquivoDoCopiloto => ({ id, nome: 'wifi.html', tipo: 'text/html', tamanho: 2000, versao: 1, guardado: true } as ArquivoDoCopiloto)
const LINK = 'https://paginas.exemplo.com/p/wifi-da-recepcao-k7m2qd'

/** A página como o servidor devolve. `arquivoId`: de qual versão do arquivo ela foi publicada. */
const noServidor = (conversaId: string, arquivoId: string, extra: Record<string, unknown> = {}) => ({
  id: 'p1', endereco: 'wifi-da-recepcao-k7m2qd', link: LINK, titulo: 'Wi-Fi da recepção', situacao: 'no_ar', versao: 1, etiquetaIds: [], origem: '', mensagemFinal: '',
  temEntrega: false, atualizadoEm: '2026-12-28T12:00:00.000Z', envios: { total: 3, conferir: 0, ultimoEm: null }, arquivo: { id: arquivoId, nome: 'wifi.html', conversaId }, ...extra,
})
const conferida = (extra: Record<string, unknown> = {}) => ({
  titulo: 'Wi-Fi da recepção', html: PAGINA, pedeWifi: false, origem: 'Página do Wi-Fi', mensagemFinal: 'Pronto!', avisos: [], nomeNoLink: 'wifi-da-recepcao', comecoDoLink: 'https://paginas.exemplo.com/p/',
  campos: [{ chave: 'nome', rotulo: 'Nome', obrigatorio: true }, { chave: 'telefone', rotulo: 'Telefone', obrigatorio: true }, { chave: 'aceite', rotulo: 'Li e aceito', obrigatorio: true }], ...extra,
})
const erro = (status: number) => Object.assign(new Error(`http ${status}`), { response: { status, data: { message: 'Não encontrado' } } })

/**
 * O servidor de mentira. `paginas`: as páginas da conversa, ou o estado do erro da rota nova (404 = servidor antigo).
 * Publicar e tirar do ar mudam a lista, como no servidor de verdade.
 */
function servidor(conversaId: string, paginas: Array<Record<string, unknown>> | number, conferencia: unknown = conferida()) {
  let lista = typeof paginas === 'number' ? [] : paginas
  http.get.mockImplementation(async (url: string) => {
    if (url === `/paginas/da-conversa/${conversaId}`) {
      if (typeof paginas === 'number') throw erro(paginas)
      return { status: 200, data: lista }
    }
    if (url.startsWith('/paginas/do-copiloto/')) return { status: 200, data: conferencia }
    throw erro(404)
  })
  http.post.mockImplementation(async (url: string) => {
    const arquivoId = /^\/paginas\/do-copiloto\/([^/]+)\/publicar$/.exec(url)?.[1]
    if (!arquivoId) throw erro(404)
    const jaExistia = lista.length > 0
    const pagina = noServidor(conversaId, arquivoId, { versao: jaExistia ? 2 : 1 })
    lista = [pagina]
    return { status: jaExistia ? 200 : 201, data: pagina }
  })
  http.patch.mockImplementation(async (_url: string, corpo: { situacao: string }) => {
    lista = lista.map((p) => ({ ...p, situacao: corpo.situacao }))
    return { status: 200, data: lista[0] }
  })
}

// Cada caso usa uma conversa: o que a tela sabe das páginas fica guardado por conversa.
const pub = (conversaId: string): Publicacao => ({ de: () => ({ fase: 'publicar' }), pedir: vi.fn(), verLink: vi.fn(), ocupada: false, conversaId })
const mostrar = (p: Publicacao, a = arq('1')) => render(<CartaoDaEntrega a={a} aberto={false} aoAbrir={vi.fn()} obter={async () => ({ text: async () => PAGINA }) as unknown as Blob} publicacao={p} />)
/** O botão do cartão, já com a resposta do servidor (até ela chegar, ele espera desabilitado). */
const botaoDoCartao = async (nome: string): Promise<HTMLButtonElement> => {
  await waitFor(() => expect((screen.getByRole('button', { name: nome }) as HTMLButtonElement).disabled).toBe(false))
  return screen.getByRole('button', { name: nome }) as HTMLButtonElement
}
const abrirOPainel = async (nomeDoBotao: string): Promise<HTMLElement> => {
  fireEvent.click(await botaoDoCartao(nomeDoBotao))
  return screen.findByRole('dialog', { name: 'Publicar wifi.html' })
}
const botao = (painel: HTMLElement, nome: string | RegExp) => within(painel).getByRole('button', { name: nome }) as HTMLButtonElement

beforeEach(() => {
  http.get.mockReset()
  http.post.mockReset()
  http.patch.mockReset()
  etiquetas.list.mockReset().mockResolvedValue({ data: [] })
  etiquetas.create.mockReset()
})

describe('a publicação manual da página, na web', () => {
  it('servidor antigo (404 na rota nova): o botão continua pedindo ao Copiloto', async () => {
    servidor('conversa-antiga', 404)
    const p = pub('conversa-antiga')
    mostrar(p)
    fireEvent.click(await botaoDoCartao('Publicar wifi.html'))
    expect(http.get).toHaveBeenCalledWith('/paginas/da-conversa/conversa-antiga')
    expect(p.pedir).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), false)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(http.post).not.toHaveBeenCalled()
  })

  it('não publicada: o painel vem preenchido, e Publicar manda a conversa, o arquivo e o nome do link', async () => {
    servidor('conversa-nova', [])
    const p = pub('conversa-nova')
    mostrar(p)
    const painel = await abrirOPainel('Publicar wifi.html')
    await waitFor(() => expect((within(painel).getByLabelText('Nome da página no link') as HTMLInputElement).value).toBe('wifi-da-recepcao'))
    expect(within(painel).getByText('paginas.exemplo.com/p/')).toBeTruthy()
    expect(within(painel).getByText('Endereço válido')).toBeTruthy()
    expect(within(painel).getByText('Formulário conferido')).toBeTruthy()
    expect(within(painel).getByText('Nome, telefone e aceite')).toBeTruthy()
    expect(botao(painel, 'Publicar').disabled).toBe(false)
    fireEvent.click(botao(painel, 'Publicar'))
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1))
    const [url, corpo] = http.post.mock.calls[0]
    expect(url).toBe('/paginas/do-copiloto/1/publicar')
    expect(corpo).toMatchObject({ conversaId: 'conversa-nova', arquivoNome: 'wifi.html', nomeNoLink: 'wifi-da-recepcao' })
    expect(corpo).not.toHaveProperty('paginaId')
    expect(corpo).not.toHaveProperty('entrega')
    // No ar: o link inteiro do servidor, no painel; e o cartão passa a dizer em que pé a página está.
    await within(painel).findByText('Sua página está no ar')
    expect(within(painel).getByText(LINK.replace('https://', ''))).toBeTruthy()
    expect(screen.getByRole('button', { name: 'wifi.html está no ar. Ver o link' })).toBeTruthy()
    expect(screen.getByText(/ · no ar$/)).toBeTruthy()
    expect(p.pedir).not.toHaveBeenCalled()
  })

  it('no ar com arquivo mais novo: o botão ganha o ponto e o painel publica as alterações na mesma página', async () => {
    servidor('conversa-alterada', [noServidor('conversa-alterada', '0')])
    mostrar(pub('conversa-alterada'))
    const doCartao = await botaoDoCartao('wifi.html está no ar, com alterações para publicar')
    expect(doCartao.querySelector('.c5-pub-pto')).not.toBeNull()
    fireEvent.click(doCartao)
    const painel = await screen.findByRole('dialog', { name: 'Publicar wifi.html' })
    await waitFor(() => expect(botao(painel, 'Publicar alterações').disabled).toBe(false))
    fireEvent.click(botao(painel, 'Publicar alterações'))
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1))
    expect(http.post.mock.calls[0][0]).toBe('/paginas/do-copiloto/1/publicar')
    expect(http.post.mock.calls[0][1]).toEqual({ conversaId: 'conversa-alterada', arquivoNome: 'wifi.html', paginaId: 'p1' })
    // Publicadas as alterações, o ponto some.
    const depois = await screen.findByRole('button', { name: 'wifi.html está no ar. Ver o link' })
    expect(depois.querySelector('.c5-pub-pto')).toBeNull()
  })

  it('tirar do ar: o menu "⋯" pede a confirmação, e só ela chama o servidor', async () => {
    servidor('conversa-no-ar', [noServidor('conversa-no-ar', '1')])
    mostrar(pub('conversa-no-ar'))
    const painel = await abrirOPainel('wifi.html está no ar. Ver o link')
    fireEvent.click(botao(painel, 'Mais opções da publicação'))
    fireEvent.click(within(painel).getByRole('menuitem', { name: /^Tirar do ar/ }))
    expect(within(painel).getByText('Tirar a página do ar?')).toBeTruthy()
    expect(http.patch).not.toHaveBeenCalled()
    fireEvent.click(botao(painel, 'Tirar do ar'))
    await waitFor(() => expect(http.patch).toHaveBeenCalledWith('/paginas/p1', { situacao: 'pausada' }))
    await within(painel).findByText('Página fora do ar')
    expect(botao(painel, 'Colocar no ar de novo')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'wifi.html está fora do ar. Ver as opções' })).toBeTruthy()
  })

  it('a página pede o Wi-Fi: sem a rede e a senha, Publicar fica desabilitado; com elas, vão só no corpo da chamada', async () => {
    servidor('conversa-wifi', [], conferida({ pedeWifi: true }))
    mostrar(pub('conversa-wifi'))
    const painel = await abrirOPainel('Publicar wifi.html')
    await within(painel).findByText('Falta a rede e a senha')
    expect(botao(painel, 'Publicar').disabled).toBe(true)
    fireEvent.click(botao(painel, /Wi-Fi dos visitantes/))
    fireEvent.change(within(painel).getByLabelText('Nome da rede'), { target: { value: ' Visitantes ' } })
    const senha = within(painel).getByLabelText('Senha do Wi-Fi') as HTMLInputElement
    expect(senha.type).toBe('password')
    fireEvent.change(senha, { target: { value: 'segredo-123' } })
    fireEvent.click(botao(painel, 'Concluir'))
    expect(botao(painel, 'Publicar').disabled).toBe(false)
    fireEvent.click(botao(painel, 'Publicar'))
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1))
    expect(http.post.mock.calls[0][1]).toMatchObject({ conversaId: 'conversa-wifi', arquivoNome: 'wifi.html', entrega: { rede: 'Visitantes', senha: 'segredo-123' } })
    // A senha não fica na tela depois de publicar: nem em texto, nem em atributo.
    await within(painel).findByText('Sua página está no ar')
    expect(document.body.innerHTML).not.toContain('segredo-123')
  })
})
