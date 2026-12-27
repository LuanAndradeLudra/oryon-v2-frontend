import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import type { PreviaDaAcao } from './api'
import { CartaoAprovacao } from './CartaoAprovacao'
import type { AprovacaoNaTela } from './estado'
import { lerKit, TITULO_DO_KIT } from './KitDaMarca'
import { revisar } from './revisarNosTestes'

/** Onda 6, lote da tela: o logo do kit vem por id (`kit.depois.logo = { id, tipo, tamanho }`) e a tela o busca com o login da pessoa. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const lado = (logo?: unknown) => ({ cores: { primaria: '#0d9488', secundaria: '#f8fafc', destaque: '#f59e0b' }, fonte: 'Poppins', ...(logo ? { logo } : {}) })
const kit = (logo?: unknown) => ({ antes: lado({ tipo: 'image/png', tamanho: 2048 }), depois: lado(logo), coresDaPagina: [], endereco: 'https://exemplo.com.br', dominioDaConta: true })
const previa = (k: unknown): PreviaDaAcao => ({
  ferramenta: 'preparar_kit_da_marca', titulo: 'Guardar a identidade visual da empresa', efeito: 'O Copiloto passa a usar estas cores.', alvo: 'Kit da marca',
  campos: [], mudancas: [], texto: null, itens: null, semVolta: false, expiraEm: null, kit: k,
})
const aprovacao: AprovacaoNaTela = { acaoId: 'a1', seq: 2, nome: 'preparar_kit_da_marca', entrada: {}, risco: 'medium', classe: 'comum', critica: false, contaminada: true, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null }
/** O cartão com a folha de revisão aberta: a marca aparece nela, fora do cartão. */
const cartao = (k: unknown) => {
  const { unmount } = render(<CartaoAprovacao a={aprovacao} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} previa={{ fase: 'pronta', previas: [previa(k)], hash: 'h', atualizada: false }} />)
  revisar()
  return { container: document.body, unmount }
}

/** O gateway devolvendo o logo; `corpo` e `tipo` são o que ele manda. */
function logoNoGateway(tipo = 'image/png', status = 200) {
  const pedidos: Array<{ url: string; auth: string | undefined }> = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    pedidos.push({ url: String(url), auth: (init.headers as Record<string, string> | undefined)?.Authorization })
    return new Response(status === 200 ? new Blob(['bytes'], { type: tipo }) : '{}', { status, headers: { 'Content-Type': tipo } })
  }))
  return pedidos
}
const objetos = () => {
  const criadas: Blob[] = []
  const revogadas: string[] = []
  Object.assign(URL, { createObjectURL: (b: Blob) => { criadas.push(b); return `blob:oryon/${criadas.length}` }, revokeObjectURL: (u: string) => { revogadas.push(u) } })
  return { criadas, revogadas }
}

describe('o logo do kit, por id', () => {
  it('lê só id, tipo e tamanho (nada de bytes na prévia)', () => {
    const k = lerKit(kit({ id: 'lg1', tipo: 'image/webp', tamanho: 4096 }))!
    expect(k.depois.logo).toMatchObject({ id: 'lg1', tipo: 'image/webp', tamanho: 4096 })
  })

  it('busca pela rota do gateway com o login da pessoa e mostra a imagem; solta o endereço ao sair', async () => {
    const { criadas, revogadas } = objetos()
    const pedidos = logoNoGateway('image/png')
    const { container, unmount } = cartao(kit({ id: 'lg1', tipo: 'image/png', tamanho: 4096 }))
    await waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:oryon/1'))
    expect(pedidos).toHaveLength(1)
    expect(pedidos[0].url).toMatch(/\/copiloto\/logos\/lg1$/)
    expect(pedidos[0].auth).toBe('Bearer token-de-teste')
    expect(criadas[0].type).toBe('image/png')
    unmount()
    expect(revogadas).toEqual(['blob:oryon/1'])
  })

  it('JPEG e WebP valem; SVG, HTML e tipo desconhecido nem são buscados', async () => {
    objetos()
    for (const tipo of ['image/jpeg', 'image/webp']) {
      logoNoGateway(tipo)
      const { container, unmount } = cartao(kit({ id: 'lg1', tipo, tamanho: 10 }))
      await waitFor(() => expect(container.querySelector('img')).not.toBeNull())
      unmount()
    }
    for (const tipo of ['image/svg+xml', 'text/html', 'image/gif', '']) {
      const pedidos = logoNoGateway()
      const { container, unmount } = cartao(kit({ id: 'lg1', tipo, tamanho: 10 }))
      await new Promise((r) => setTimeout(r, 20))
      expect(container.querySelector('img')).toBeNull()
      expect(pedidos).toHaveLength(0)
      unmount()
    }
  })

  it('id torto não vira endereço; a resposta que não é imagem de verdade não aparece; erro não quebra o cartão', async () => {
    objetos()
    const a = logoNoGateway()
    const um = cartao(kit({ id: '../x?y=1', tipo: 'image/png', tamanho: 10 }))
    await new Promise((r) => setTimeout(r, 20))
    expect(a).toHaveLength(0)
    expect(um.container.querySelector('img')).toBeNull()
    um.unmount()
    // O gateway manda HTML com o tipo de imagem pedido: não vale.
    logoNoGateway('text/html')
    const dois = cartao(kit({ id: 'lg1', tipo: 'image/png', tamanho: 10 }))
    await new Promise((r) => setTimeout(r, 20))
    expect(dois.container.querySelector('img')).toBeNull()
    dois.unmount()
    logoNoGateway('image/png', 404)
    const tres = cartao(kit({ id: 'lg1', tipo: 'image/png', tamanho: 10 }))
    await new Promise((r) => setTimeout(r, 20))
    expect(tres.container.querySelector('img')).toBeNull()
    expect(screen.getByRole('heading', { level: 4, name: TITULO_DO_KIT })).toBeTruthy()
  })

  it('sem logo novo, diz isso', () => {
    cartao(kit())
    expect(screen.getByText('sem logo novo')).toBeTruthy()
  })
})
