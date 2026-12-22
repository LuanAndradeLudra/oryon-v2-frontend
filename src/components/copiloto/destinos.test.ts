// A navegação do Copiloto (22/12): cada endereço passa pelo leitor da própria tela. Se uma tela mudar o que lê da URL,
// estes testes acusam antes de o Copiloto levar a pessoa a um lugar errado.
import { describe, expect, it } from 'vitest'
import { lerFiltros } from '@/lib/filtrosDaInbox'
import { lerFiltrosDeContatos } from '@/lib/filtrosDeContatos'
import { lerPeriodo } from '@/lib/periodoDoPainel'
import { lerAbaDoPainel } from '@/lib/abaDoPainel'
import { enderecoDoDestino, lerDestino, type Destino } from './destinos'

const ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6'
const abrir = (d: Destino) => {
  const e = enderecoDoDestino(d)!
  const url = new URL(e.href, 'http://x')
  return { ...e, rota: url.pathname, q: url.searchParams }
}

describe('Conversas', () => {
  it('"a fila dos que esperam resposta nos últimos 7 dias": a caixa lê fila, aguardando e o período em instantes de Brasília', () => {
    const { rota, q, semAplicar } = abrir({ tela: 'conversas', filtros: { aba: 'fila', aguardando_resposta: true }, periodo: { de: '2026-12-16', ate: '2026-12-22' } })
    expect([rota, semAplicar]).toEqual(['/conversations', []])
    expect(lerFiltros(q)).toMatchObject({ assignedTo: 'unassigned', status: 'pending', awaitingReply: true, startDate: '2026-12-16T03:00:00.000Z', endDate: '2026-12-23T03:00:00.000Z' })
  })
  it('situação, responsável, etiqueta, linha, IA e busca; "eu" é a aba Minhas; "sem_responsavel" é sem dono', () => {
    const { q } = abrir({ tela: 'conversas', filtros: { situacao: 'resolvidas', responsavel: ID, etiqueta: ID, linha: ID, ia: 'pausada', busca: 'boleto', nao_lidas: true } })
    expect(lerFiltros(q)).toMatchObject({ status: 'resolved', assignedTo: ID, tagId: ID, whatsappNumberId: ID, aiHandling: 'paused', search: 'boleto', unreadOnly: true })
    expect(lerFiltros(abrir({ tela: 'conversas', filtros: { responsavel: 'eu' } }).q).assignedTo).toBe('me')
    expect(lerFiltros(abrir({ tela: 'conversas', filtros: { responsavel: 'sem_responsavel' } }).q).assignedTo).toBe('unassigned')
  })
  it('a conversa pelo id; valor que a caixa não tem fica de fora, dito', () => {
    expect(abrir({ tela: 'conversas', item: ID }).q.get('id')).toBe(ID)
    expect(abrir({ tela: 'conversas', filtros: { situacao: 'arquivadas', cor: 'azul', etiqueta: 'VIP' } }).semAplicar).toEqual(['situação', 'cor', 'etiqueta'])
  })
})

describe('Contatos', () => {
  it('etapa, etiqueta, origem e último contato pelo leitor da tela; o contato abre na ficha', () => {
    const { rota, q } = abrir({ tela: 'contatos', filtros: { etapa: 'lead', etiqueta: ID, origem: 'instagram', ultimo_contato: 'nunca' } })
    expect(rota).toBe('/contacts')
    expect(lerFiltrosDeContatos(q)).toMatchObject({ stage: ['lead'], tagId: [ID], source: 'instagram', lastContact: 'none' })
    expect(abrir({ tela: 'contatos', item: ID }).rota).toBe(`/contacts/${ID}`)
  })
  it('a tela de Contatos não tem filtro de data: o período fica de fora, dito', () => {
    expect(abrir({ tela: 'contatos', periodo: { de: '2026-12-01', ate: '2026-12-07' } }).semAplicar).toEqual(['período'])
  })
})

describe('Painel, Funis, Campanhas, Modelos e o resto', () => {
  it('Painel: Relatórios no período personalizado, com a comparação do ano; Agora é o padrão', () => {
    const { rota, q } = abrir({ tela: 'painel', filtros: { comparar: 'ano' }, periodo: { de: '2026-11-01', ate: '2026-11-30' } })
    expect(rota).toBe('/dashboard')
    expect(lerAbaDoPainel(q.get('aba'))).toBe('relatorios')
    expect(lerPeriodo(q, new Date('2026-12-22T12:00:00Z'))).toEqual({ tipo: 'personalizado', de: '2026-11-01', ate: '2026-11-30', comparar: 'ano_anterior' })
    expect(enderecoDoDestino({ tela: 'painel', filtros: { aba: 'agora' } })).toEqual({ href: '/dashboard', semAplicar: [] })
  })
  it('Funis: o funil no caminho, o negócio aberto por cima, busca e responsável', () => {
    expect(enderecoDoDestino({ tela: 'funis', funil: ID, item: ID, filtros: { busca: 'implante', responsavel: 'sem_responsavel' } })!.href)
      .toBe(`/pipelines/${ID}?deal=${ID}&q=implante&resp=none`)
  })
  it('Campanhas: o relatório e a situação; Modelos: a aba, o modelo aberto e a situação', () => {
    expect(enderecoDoDestino({ tela: 'campanhas', item: ID })!.href).toBe(`/campaigns?report=${ID}`)
    expect(enderecoDoDestino({ tela: 'campanhas', filtros: { situacao: 'sent' } })!.href).toBe('/campaigns?status=sent')
    expect(enderecoDoDestino({ tela: 'modelos', item: ID, filtros: { situacao: 'aprovados' } })!.href).toBe(`/campaigns?tab=templates&modelo=${ID}&status=APPROVED`)
  })
  it('agente (com a seção), configurações (na seção), planos e as telas sem filtro', () => {
    expect(enderecoDoDestino({ tela: 'agentes', item: ID, secao: 'conhecimento' })!.href).toBe(`/agents/${ID}/conhecimento`)
    expect(enderecoDoDestino({ tela: 'configuracoes', secao: 'cobranca' })!.href).toBe('/settings/cobranca')
    expect(enderecoDoDestino({ tela: 'configuracoes', secao: '../fora' })!.href).toBe('/settings')
    expect(enderecoDoDestino({ tela: 'planos', item: ID })!.href).toBe(`/planos/${ID}`)
    expect(enderecoDoDestino({ tela: 'equipe' })!.href).toBe('/team')
    expect(enderecoDoDestino({ tela: 'inicio', item: 'x' })!.semAplicar).toEqual(['o registro'])
  })
})

describe('o pedido que chega na trilha', () => {
  it('tela fora da lista não vale; filtro com chave estranha ou valor que não é texto sai; período só no formato', () => {
    expect(lerDestino({ tela: 'cobranca' })).toBeNull()
    expect(lerDestino({ tela: 'conversas', filtros: { 'a b': 'x', situacao: 'abertas', n: 3 }, periodo: { de: 'ontem', ate: '2026-12-01' } }))
      .toEqual({ tela: 'conversas', item: null, funil: null, secao: null, periodo: null, filtros: { situacao: 'abertas' } })
  })
})
