// ORY-131 (A e B) — "Encerrar sem resposta" no Resolver ▾ do chamado da empresa, a escolha do
// chamado principal (abertos da mesma empresa) e o "Encerrado sem resposta" no painel.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LayerProvider } from '@/contexts/LayerContext'
import { adminSupportApi } from '@/services/supportApi'
import type { ItemDaFila } from '@/types/support'
import { ResolverDaFila } from './ResolverDaFila'
import { candidatosAPrincipal } from './principalDoDuplicado'
import { EncerradoSemResposta } from './PainelDoChamado'

vi.mock('@/services/supportApi', () => ({ adminSupportApi: { listar: vi.fn() } }))

const api = vi.mocked(adminSupportApi)

const item = (id: string, extra: Partial<ItemDaFila> = {}) =>
  ({ id, numero: `SUP-00${id.replace(/\D/g, '').padStart(2, '0')}`, kind: 'sup', status: 'triaged', tenantId: 't1', descricao: `Relato ${id}`, ...extra }) as ItemDaFila

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
})

function abrirMenu() {
  fireEvent.click(screen.getByRole('button', { name: /Resolver/ }))
}

describe('Resolver ▾ do chamado (ORY-131)', () => {
  it('tem a causa nova e a seção "Encerrar sem resposta" com engano, teste e spam', () => {
    const onEscolher = vi.fn()
    render(<LayerProvider><ResolverDaFila interno={false} onEscolher={onEscolher} /></LayerProvider>)
    abrirMenu()
    expect(screen.getByText('Dúvida esclarecida')).toBeInTheDocument()
    expect(screen.getByText(/Encerrar sem resposta/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Aberto por engano'))
    expect(onEscolher).toHaveBeenCalledWith(expect.objectContaining({ encerrar: { motivo: 'engano', duplicadoDe: null }, causa: null }))
    // Sem a empresa (`duplicado`), não oferece o duplicado.
    abrirMenu()
    expect(screen.queryByText('Duplicado de outro chamado…')).not.toBeInTheDocument()
  })

  it('ocorrência interna não tem "Encerrar sem resposta"', () => {
    render(<LayerProvider><ResolverDaFila interno onEscolher={vi.fn()} /></LayerProvider>)
    fireEvent.click(screen.getByRole('button', { name: /Encerrar/ }))
    expect(screen.queryByText(/Encerrar sem resposta/)).not.toBeInTheDocument()
    expect(screen.queryByText('Aberto por engano')).not.toBeInTheDocument()
  })

  it('"Duplicado de outro chamado…" lista os abertos da MESMA empresa e envia o principal escolhido', async () => {
    api.listar.mockResolvedValue({
      itens: [item('c1'), item('c12'), item('c13', { status: 'resolved' }), item('c14', { kind: 'oco', numero: 'OCO-0014' })],
      proximoCursor: null,
    })
    const onEscolher = vi.fn()
    render(<LayerProvider>
      <ResolverDaFila interno={false} onEscolher={onEscolher} duplicado={{ tenantId: 't1', tenantNome: 'Empresa Serra', excluir: ['c1'] }} />
    </LayerProvider>)
    abrirMenu()
    fireEvent.click(screen.getByText('Duplicado de outro chamado…'))
    expect(api.listar).toHaveBeenCalledWith({ empresa: 't1', situacao: 'abertos', limite: 100 })
    expect(await screen.findByText('SUP-0012')).toBeInTheDocument()
    expect(screen.getByText('Empresa Serra')).toBeInTheDocument()
    // Ele mesmo, o resolvido e a ocorrência interna não podem ser o principal.
    expect(screen.queryByText('SUP-0001')).not.toBeInTheDocument()
    expect(screen.queryByText('SUP-0013')).not.toBeInTheDocument()
    expect(screen.queryByText('OCO-0014')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('SUP-0012'))
    expect(onEscolher).toHaveBeenCalledWith(expect.objectContaining({
      titulo: 'Duplicado de SUP-0012', encerrar: { motivo: 'duplicado', duplicadoDe: { id: 'c12', numero: 'SUP-0012' } },
    }))
    await waitFor(() => expect(screen.queryByText('Duplicado de qual chamado?')).not.toBeInTheDocument())
  })

  it('sem outro chamado aberto, diz isso', async () => {
    api.listar.mockResolvedValue({ itens: [item('c1')], proximoCursor: null })
    render(<LayerProvider>
      <ResolverDaFila interno={false} onEscolher={vi.fn()} duplicado={{ tenantId: 't1', tenantNome: 'Empresa Serra', excluir: ['c1'] }} />
    </LayerProvider>)
    abrirMenu()
    fireEvent.click(screen.getByText('Duplicado de outro chamado…'))
    expect(await screen.findByText('Esta empresa não tem outro chamado em aberto.')).toBeInTheDocument()
  })
})

describe('candidatosAPrincipal', () => {
  it('só SUP em aberto, fora os que vão ser encerrados, com busca por número ou relato', () => {
    const itens = [item('c1'), item('c2', { descricao: 'A IA não respondeu' }), item('c3', { status: 'closed' }), item('c4', { kind: 'oco' })]
    expect(candidatosAPrincipal(itens, ['c1']).map((x) => x.id)).toEqual(['c2'])
    expect(candidatosAPrincipal(itens, [], 'não respondeu').map((x) => x.id)).toEqual(['c2'])
    expect(candidatosAPrincipal(itens, [], 'sup-0001').map((x) => x.id)).toEqual(['c1'])
  })
})

describe('Encerrado sem resposta, no painel', () => {
  it('mostra o motivo', () => {
    render(<EncerradoSemResposta encerramento={{ motivo: 'teste', duplicadoDe: null }} onAbrir={vi.fn()} />)
    expect(screen.getByText(/Encerrado sem resposta:/)).toHaveTextContent('Encerrado sem resposta: chamado de teste')
  })

  it('no duplicado, o link abre o principal', () => {
    const onAbrir = vi.fn()
    render(<EncerradoSemResposta encerramento={{ motivo: 'duplicado', duplicadoDe: { id: 'p1', numero: 'SUP-0012' } }} onAbrir={onAbrir} />)
    expect(screen.getByText(/Encerrado sem resposta:/)).toHaveTextContent('Encerrado sem resposta: duplicado de SUP-0012')
    fireEvent.click(screen.getByRole('button', { name: 'SUP-0012' }))
    expect(onAbrir).toHaveBeenCalledWith('p1')
  })
})
