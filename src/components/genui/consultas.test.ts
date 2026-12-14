import { beforeEach, describe, expect, it, vi } from 'vitest'

const get = vi.fn()
vi.mock('@/services/api', () => ({
  api: { get: (...a: unknown[]) => get(...a) },
  pipelinesApi: { list: vi.fn() },
  dealsApi: { board: vi.fn(), list: vi.fn() },
  campaignsApi: { countSegment: vi.fn(), previewSegment: vi.fn(), list: vi.fn() },
  templatesApi: { list: vi.fn() },
  messagesApi: { list: vi.fn() },
  conversationsApi: { get: vi.fn(), list: vi.fn() },
  contactsApi: { get: vi.fn() },
  usersApi: { available: vi.fn() },
  cannedResponsesApi: { fetchAll: vi.fn() },
  practitionersApi: { list: vi.fn() },
  pipelineAnalyticsApi: { summary: vi.fn() },
}))
vi.mock('@/components/copiloto/regrasDaEmpresa', () => ({
  regrasDaEmpresaApi: { ler: vi.fn() },
  textoDaJanela: () => 'Sem disparo aos domingos',
}))

import { campaignsApi, dealsApi, pipelinesApi } from '@/services/api'
import { CONSULTAS, segmentoDoPlano } from './consultas'
import { criarContexto } from './motor'

const AGORA = Date.parse('2026-12-14T15:00:00Z')
const ctx = () => criarContexto(() => AGORA)
const dias = (n: number) => new Date(AGORA - n * 86_400_000).toISOString()

beforeEach(() => vi.clearAllMocks())

describe('leituras reais', () => {
  it('fila agora: números do /home/queue, sem dado quando não há espera', async () => {
    get.mockResolvedValueOnce({ data: { esperando: 5, semDono: 2, maiorEsperaMin: null } })
    const r = await CONSULTAS['fila.agora']({}, ctx())
    expect(get).toHaveBeenCalledWith('/home/queue')
    expect(r.estado).toBe('ok')
    const itens = (r as unknown as { props: { itens: Array<{ rotulo: string; valor: number | null }> } }).props.itens
    expect(itens.map((i) => i.valor)).toEqual([5, 2, null])
  })

  it('negócios parados: só os abertos na etapa há 7+ dias, do funil padrão', async () => {
    vi.mocked(pipelinesApi.list).mockResolvedValue({ data: [{ id: 'f1', name: 'Vendas', isDefault: true, isArchived: false, stages: [{ id: 's1', label: 'Proposta', order: 1 }] }] } as never)
    vi.mocked(dealsApi.board).mockResolvedValue({ data: [
      { id: 'd1', status: 'open', stageId: 's1', title: 'A', amountCents: 50000, stageEnteredAt: dias(10), contact: { displayName: 'Ana' } },
      { id: 'd2', status: 'open', stageId: 's1', title: 'B', amountCents: 0, stageEnteredAt: dias(2) },
      { id: 'd3', status: 'won', stageId: 's1', title: 'C', amountCents: 0, stageEnteredAt: dias(30) },
    ] } as never)
    const r = await CONSULTAS['negocios.parados']({ dias: 7 }, ctx())
    expect(r.estado).toBe('ok')
    const p = (r as unknown as { props: { total: number; itens: Array<{ titulo: string; subtitulo: string }> } }).props
    expect(p.total).toBe(1)
    expect(p.itens[0].titulo).toBe('Ana')
    expect(p.itens[0].subtitulo.replace(/\s/g, ' ')).toBe('Proposta · R$ 500,00')
  })

  it('público: contagem e amostra pela prévia de segmento, com máscara', async () => {
    vi.mocked(campaignsApi.countSegment).mockResolvedValue({ data: { count: 312 } } as never)
    vi.mocked(campaignsApi.previewSegment).mockResolvedValue({ data: { data: [{ id: 'c', displayName: 'Ana Maria Ferreira', waId: '5521998765412', stage: null }] } } as never)
    const segmento = segmentoDoPlano({ etiquetas: [{ id: 't1', nome: 'Retorno' }], etapas: [], semConversa: false, todos: false, descricao: '' })
    expect(segmento).toEqual({ type: 'filter', filterOptIn: true, filterTagIds: ['t1'] })
    const r = await CONSULTAS['campanha.publico']({ segmento, descricao: 'Retorno' }, ctx())
    const p = (r as unknown as { props: { total: number; amostra: Array<{ nome: string; telefone: string }> } }).props
    expect(p.total).toBe(312)
    expect(p.amostra[0]).toEqual({ nome: 'Ana F.', telefone: '+55 21 9••••-••12', etapa: null })
  })

  it('custo: o preço não é inventado; a previsão vem das campanhas enviadas', async () => {
    vi.mocked(campaignsApi.countSegment).mockResolvedValue({ data: { count: 200 } } as never)
    vi.mocked(campaignsApi.list).mockResolvedValue({ data: [{ stats: { delivered: 100, replied: 10 } }] } as never)
    const r = await CONSULTAS['campanha.custo']({ segmento: { type: 'filter', filterOptIn: true } }, ctx())
    const itens = (r as unknown as { props: { itens: Array<{ rotulo: string; valor: number | null }> } }).props.itens
    expect(itens.find((i) => i.rotulo === 'Custo estimado')?.valor).toBeNull()
    expect(itens.find((i) => i.rotulo === 'Respostas previstas')?.valor).toBe(20)
  })
})
