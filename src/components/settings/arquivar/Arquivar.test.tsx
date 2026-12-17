import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BotaoArquivar, SecaoDeArquivados } from './Arquivar'
import { emUso } from '@/lib/arquivados'

/** Onda 5, §8.2 (FER-19): Arquivar, Desarquivar e "Arquivados" nas telas de cadastro; seletores sem os arquivados. */

const { post, get, toast } = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), toast: vi.fn() }))
vi.mock('@/services/api', () => ({ api: { post, get } }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ toast }) }))

beforeEach(() => { post.mockReset(); get.mockReset(); toast.mockReset() })

describe('os seletores', () => {
  it('emUso tira os arquivados e guarda a ordem', () => {
    expect(emUso([{ id: 'a' }, { id: 'b', archivedAt: '2026-12-15T10:00:00Z' }, { id: 'c', archivedAt: null }]).map((x) => x.id)).toEqual(['a', 'c'])
  })
})

describe('Arquivar', () => {
  it('o botão arquiva pela rota do cadastro, avisa o que muda e atualiza a lista', async () => {
    post.mockResolvedValue({ data: {} })
    const aoFeito = vi.fn()
    render(<BotaoArquivar tipo="etiqueta" alvo={{ id: 't1' }} nome="VIP" aoFeito={aoFeito} />)
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar VIP' }))
    await waitFor(() => expect(aoFeito).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith('/tags/t1/arquivar')
    expect(toast.mock.calls[0][0]).toContain('Quem já tem a etiqueta continua com ela')
  })

  it('a etapa do funil usa o funil na rota; o campo usa a chave', async () => {
    post.mockResolvedValue({ data: {} })
    render(<><BotaoArquivar tipo="etapa_do_funil" alvo={{ id: 's1', funilId: 'f1' }} nome="Proposta" aoFeito={vi.fn()} /><BotaoArquivar tipo="campo" alvo={{ id: 'convenio' }} nome="Convênio" aoFeito={vi.fn()} /></>)
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar Proposta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar Convênio' }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
    expect(post.mock.calls.map((c) => c[0])).toEqual(['/settings/pipelines/f1/stages/s1/arquivar', '/settings/custom-fields/convenio/arquivar'])
  })

  it('o 422 do servidor (setor que atende linha) aparece como o motivo, sem atualizar a lista', async () => {
    post.mockRejectedValue({ response: { data: { message: 'O setor atende conversas de 2 linhas.' } } })
    const aoFeito = vi.fn()
    render(<BotaoArquivar tipo="setor" alvo={{ id: 'd1' }} nome="Vendas" aoFeito={aoFeito} />)
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar Vendas' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('O setor atende conversas de 2 linhas.', 'error'))
    expect(aoFeito).not.toHaveBeenCalled()
  })
})

describe('"Arquivados"', () => {
  it('fechada não lê nada; aberta lista só os arquivados com "Desarquivar", que devolve o cadastro ao uso', async () => {
    get.mockResolvedValue({ data: [{ id: 'a', name: 'Antiga', archivedAt: '2026-12-01T00:00:00Z' }, { id: 'b', name: 'Em uso' }] })
    post.mockResolvedValue({ data: {} })
    const recarregar = vi.fn()
    render(<SecaoDeArquivados<{ id: string; name: string; archivedAt?: string | null }> tipo="etiqueta" nomeDe={(x) => x.name} idDe={(x) => x.id} recarregarLista={recarregar} />)
    expect(get).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Ver arquivados/ }))
    expect(await screen.findByText('Antiga')).toBeTruthy()
    expect(screen.queryByText('Em uso')).toBeNull()
    expect(get.mock.calls[0][1]).toMatchObject({ params: { incluirArquivados: true } })
    fireEvent.click(screen.getByRole('button', { name: 'Desarquivar Antiga' }))
    await waitFor(() => expect(recarregar).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith('/tags/a/desarquivar')
  })

  const tela = () => render(<SecaoDeArquivados<{ id: string; name: string; archivedAt?: string | null }> tipo="etiqueta" nomeDe={(x) => x.name} idDe={(x) => x.id} recarregarLista={vi.fn()} />)

  it('lê todas as páginas (`hasMore`): o arquivado do fim da lista também aparece', async () => {
    get.mockImplementation(async (_c: string, o: { params: { page?: number } }) => (o.params.page ?? 1) === 1
      ? { data: { data: [{ id: 'a', name: 'Antiga' }], hasMore: true } }
      : { data: { data: [{ id: 'z', name: 'Zebra', archivedAt: '2026-12-01T00:00:00Z' }], hasMore: false } })
    tela()
    fireEvent.click(screen.getByRole('button', { name: /Ver arquivados/ }))
    expect(await screen.findByText('Zebra')).toBeTruthy()
    expect(get).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/pode haver mais/)).toBeNull()
  })

  it('passou do teto de páginas: mostra o que leu e avisa que pode haver mais', async () => {
    get.mockImplementation(async (_c: string, o: { params: { page?: number } }) => ({ data: { data: [{ id: `x${o.params.page}`, name: `Item ${o.params.page}`, archivedAt: '2026-12-01T00:00:00Z' }], hasMore: true } }))
    tela()
    fireEvent.click(screen.getByRole('button', { name: /Ver arquivados/ }))
    expect(await screen.findByText('Item 1')).toBeTruthy()
    expect(get).toHaveBeenCalledTimes(10)
    expect(screen.getByText(/pode haver mais arquivados/)).toBeTruthy()
  })
})
