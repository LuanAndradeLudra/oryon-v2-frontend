import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CopilotProvider } from '@/contexts/CopilotContext'
import { lerBlocoSse, type EventoDaTrilha, type PreviaDaAcao, type ResumoDaConversa } from './api'
import { CartaoAprovacao } from './CartaoAprovacao'
import { CopilotoPagina } from './CopilotoPagina'
import { aplicarEventos, estadoVazio, type AprovacaoNaTela } from './estado'
import { gatewayFalso } from './gatewayFalso'
import { corDoTextoSobre, lerKit } from './KitDaMarca'

/** Onda 5, lote 2: cartão da marca (§5.4), ramo na lista, `quadro` sem seq e `marca_extraida`. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { firstName: 'João', role: 'business_admin' } }) }))
vi.mock('@/hooks/useAccountState', () => ({ useModuleAccess: () => () => true }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const kit = (extra: Record<string, unknown> = {}) => ({
  antes: { cores: { primaria: '#111111', secundaria: '#222222', destaque: '#333333' }, fonte: 'Inter', logo: { tipo: 'image/png', tamanho: 2048 } },
  depois: { cores: { primaria: '#0d9488', secundaria: '#f8fafc', destaque: '#f59e0b' }, fonte: 'Poppins', logo: { tipo: 'image/png', tamanho: 4096, base64: PNG } },
  coresDaPagina: [{ hex: '#0d9488', uso: 'botão' }, { hex: '#f59e0b', uso: 'título' }],
  endereco: 'https://exemplo.com.br', dominioDaConta: true, ...extra,
})
const previa = (k: unknown, campos: PreviaDaAcao['campos'] = []): PreviaDaAcao => ({
  ferramenta: 'preparar_kit_da_marca', titulo: 'Guardar a identidade visual da empresa', efeito: 'O Copiloto passa a usar estas cores.', alvo: 'Kit da marca',
  campos: [{ rotulo: 'Tirado de', valor: 'https://exemplo.com.br' }, ...campos, { rotulo: 'Ficou de fora', valor: 'Mais 2 cores' }],
  mudancas: [{ rotulo: 'Cores', antes: 'Primária #111111', depois: 'Primária #0d9488' }, { rotulo: 'Fonte', antes: 'Inter', depois: 'Poppins' }, { rotulo: 'Outra', antes: 'a', depois: 'b' }],
  texto: null, itens: null, semVolta: false, expiraEm: null, kit: k,
})
const aprovacao: AprovacaoNaTela = { acaoId: 'a1', seq: 2, nome: 'preparar_kit_da_marca', entrada: {}, risco: 'medium', classe: 'comum', critica: false, contaminada: true, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null }
const cartao = (k: unknown, campos?: PreviaDaAcao['campos']) => render(<CartaoAprovacao a={aprovacao} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} previa={{ fase: 'pronta', previas: [previa(k, campos)], hash: 'h', atualizada: false }} />)

describe('o cartão da marca', () => {
  it('mostra o título, as amostras antes → depois, a fonte, o logo e as cores da página', () => {
    const { container } = cartao(kit())
    expect(screen.getByRole('heading', { name: 'Encontrei estas cores, fonte e logo — uso e guardo?' })).toBeTruthy()
    const amostras = [...container.querySelectorAll('.c5-amostra')].map((x) => x.textContent)
    for (const hex of ['#111111', '#0d9488', '#f8fafc', '#f59e0b']) expect(amostras.some((t) => t?.includes(hex))).toBe(true)
    expect(container.textContent).toContain('Inter')
    expect(container.textContent).toContain('Poppins')
    expect(container.textContent).toContain('botão')
    expect(container.textContent).toContain('Tirado de')
    expect(container.textContent).toContain('Ficou de fora')
    expect(container.textContent).toContain('Outra') // o que o kit não mostra continua na lista comum
    expect(container.textContent).not.toContain('Primária #111111') // e o que ele mostra não repete
  })

  it('o logo é <img> com data:image/png e mais nada; sem script, sem HTML', () => {
    const { container } = cartao(kit())
    const imgs = container.querySelectorAll('img')
    expect(imgs).toHaveLength(1)
    expect(imgs[0].getAttribute('src')).toBe(`data:image/png;base64,${PNG}`)
    expect(container.querySelector('svg image, object, embed, iframe, script')).toBeNull()
  })

  it('SVG, WebP, base64 torto e tipo desconhecido não viram imagem', () => {
    for (const logo of [{ tipo: 'image/svg+xml', tamanho: 10, base64: PNG }, { tipo: 'image/webp', tamanho: 10, base64: PNG }, { tipo: 'image/png', tamanho: 10, base64: '"><script>x</script>' }, { tipo: 'text/html', tamanho: 10, base64: PNG }]) {
      const { container, unmount } = cartao(kit({ depois: { ...kit().depois, logo } }))
      expect(container.querySelector('img')).toBeNull()
      unmount()
    }
  })

  it('JPEG também vale', () => {
    expect(lerKit(kit({ depois: { ...kit().depois, logo: { tipo: 'image/jpeg', tamanho: 5, base64: PNG } } }))!.depois.logo!.src).toBe(`data:image/jpeg;base64,${PNG}`)
  })

  it('domínio que não é o da conta avisa com o texto da prévia; o da conta não avisa; sem site, avisa de outro jeito', () => {
    const { container, unmount } = cartao(kit({ dominioDaConta: false }), [{ rotulo: 'Atenção', valor: 'A página (outra.com) não é do site da empresa (exemplo.com.br): confira.' }])
    expect(screen.getByRole('alert').textContent).toContain('outra.com')
    expect([...container.querySelectorAll('dt')].some((d) => d.textContent === 'Atenção')).toBe(false)
    unmount()
    const ok = cartao(kit({ dominioDaConta: true }))
    expect(ok.container.querySelector('[role="alert"]')).toBeNull()
    ok.unmount()
    cartao(kit({ dominioDaConta: null }))
    expect(screen.getByRole('alert').textContent).toMatch(/não tem site nem Instagram/)
  })

  it('cor torta e kit sem os dois lados não quebram: cai na prévia comum', () => {
    expect(lerKit({ antes: {} })).toBeNull()
    const k = lerKit(kit({ depois: { ...kit().depois, cores: { primaria: 'red', secundaria: '#fff', destaque: '#000' } }, coresDaPagina: [{ hex: 'url(x)', uso: 'a' }] }))!
    expect(k.depois.cores).toBeNull()
    expect(k.coresDaPagina).toEqual([])
    cartao(null)
    expect(screen.getByRole('heading').textContent).toBe('Guardar a identidade visual da empresa')
  })

  it('o texto sobre cada amostra tem contraste de pelo menos 4,5', () => {
    const luz = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0)
    for (const fundo of ['#000000', '#ffffff', '#0d9488', '#f59e0b', '#777777', '#767676', '#808080', '#ff0000', '#00ff00', '#1e3a8a', '#fde68a']) {
      const [a, b] = [luz(fundo), luz(corDoTextoSobre(fundo))].sort((x, y) => y - x)
      expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('o ramo na lista', () => {
  const conversa = (id: string, titulo: string | null, extra: Partial<ResumoDaConversa> = {}): ResumoDaConversa => ({ id, nivel: 'auto', estado: 'livre', titulo, atualizadaEm: '2026-12-16T12:00:00.000Z', ...extra })
  it('entra com o título da original, não "Conversa sem pedido"; versão e conversa sem título ficam como vieram', async () => {
    gatewayFalso((c) => {
      if (c.metodo === 'GET' && c.caminho === '/conversas/esperando') return { corpo: { conversas: [] } }
      if (c.metodo === 'GET' && c.caminho === '/conversas') return { corpo: { conversas: [conversa('c2', null, { origem: { id: 'c1', seq: 3, tipo: 'ramo' } }), conversa('c1', 'Campanha de dezembro'), conversa('c3', null)], proximo: null } }
      return { corpo: { propostas: [] } }
    })
    render(<MemoryRouter initialEntries={['/copilot?aba=pendencias']}><CopilotProvider><CopilotoPagina /></CopilotProvider></MemoryRouter>)
    await waitFor(() => expect(screen.getAllByText('Campanha de dezembro')).toHaveLength(2))
    expect(screen.getAllByText('Conversa sem pedido')).toHaveLength(1)
  })
})

describe('eventos novos da trilha', () => {
  it('`quadro` sem seq passa pela trilha; `marca_extraida` (com `tipo` no corpo) vira uma linha e nada mais', () => {
    expect(lerBlocoSse('event: quadro\ndata: {"imagem":"AAAA","endereco":"https://exemplo.com.br"}')).toMatchObject({ tipo: 'quadro', seq: 0 })
    const bloco = lerBlocoSse('id: 5\nevent: marca_extraida\ndata: {"seq":5,"id":"m1","tipo":"image/png"}')!
    expect(bloco).toMatchObject({ tipo: 'marca_extraida', seq: 5, id: 'm1' })
    const e = aplicarEventos(estadoVazio(), [{ seq: 1, tipo: 'turno', em: '', pedido: 'x' } as EventoDaTrilha, bloco])
    expect(e.turnos[0].itens).toEqual([{ tipo: 'passo', seq: 5, texto: 'Li a marca do site' }])
    expect(JSON.stringify(e)).not.toContain('m1')
  })
})
