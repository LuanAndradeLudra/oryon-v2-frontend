import { describe, expect, it } from 'vitest'
import { IA_LIGADA, interpretarComIA, interpretarPedido, type ContextoDoPedido, type Plano } from './interpretador'
import { FONTES_FIXAS } from './painel/fontesDoPainel'
import { aplicarOperacoes, blocosDe, montarBloco, novoPainel, type Operacao, type TelaSpec } from './tela'
import { escolherModeloPeloAssunto, interpretarPedidoDeCampanha, lerDiasSemConversa, variaveisDoModelo } from './campanha/pedidoDeCampanha'

const catalogo = [{ chave: 'appointments_confirmed', rotulo: 'Agendamentos confirmados', unidade: 'count' as const }]
const ctx = (spec: TelaSpec | null, extra: Partial<ContextoDoPedido> = {}): ContextoDoPedido => ({
  tela: 'dashboard', spec, selecionado: null, catalogo, titulosDosPaineis: [], novoIdDePainel: () => 'p-novo', ...extra,
})
const fonte = (id: string) => FONTES_FIXAS.find((f) => f.id === id)!
const painel = (...ids: Array<[string, string?]>) => aplicarOperacoes(novoPainel('p1', 'Meu dia', 'u1'), ids.map(([id, visual]) => ({
  op: 'adicionar' as const, bloco: montarBloco(fonte(id), { id: `b-${id}${visual ? `-${visual}` : ''}`, ...(visual ? { visual: visual as never } : {}) })!,
}))).spec!
const ops = (p: Plano) => (p.tipo === 'painel' ? p.operacoes : [])
const aplicar = (spec: TelaSpec | null, p: Plano) => aplicarOperacoes(spec, ops(p)).spec!
const pedir = (texto: string, c: ContextoDoPedido) => interpretarPedido(texto, c)

describe('interpretador por regras: painéis', () => {
  it('“Monte o meu dia” cria o painel padrão (três grupos, 30 dias) direto', async () => {
    const p = await pedir('Monte o meu dia', ctx(null))
    expect(p.entendeu).toBe(true)
    const s = aplicar(null, p)
    expect(s.titulo).toBe('Meu dia')
    expect(s.parametros.periodo).toBe('30d')
    expect(new Set(blocosDe(s).map((b) => b.grupo))).toEqual(new Set(['atendimento', 'agenda', 'ia']))
    expect(blocosDe(s).length).toBe(16)
  })

  it('monta só o que foi pedido, com a representação dita em cada pedaço e o período', async () => {
    const p = await pedir('Monte um painel com a fila, agendamentos por dia e negócios parados em tabela, últimos 7 dias', ctx(null))
    const s = aplicar(null, p)
    expect(s.parametros.periodo).toBe('7d')
    expect(blocosDe(s).map((b) => [b.fonte, b.visual])).toEqual([['fila', 'numero'], ['agendamentos', 'linha'], ['parados', 'tabela']])
  })

  it('grupos citados: “painel de atendimento e IA”', async () => {
    const s = aplicar(null, await pedir('Crie um painel de atendimento e IA', ctx(null)))
    expect(new Set(blocosDe(s).map((b) => b.grupo))).toEqual(new Set(['atendimento', 'ia']))
  })

  it('pedidos de posição: destaque, topo do grupo e lado a lado', async () => {
    const base = painel(['conversas'], ['tempo'], ['agendamentos'], ['agendamentos', 'linha'], ['funil'])
    const d = await pedir('Ponha o tempo de resposta em destaque', ctx(base))
    expect(ops(d)).toEqual([{ op: 'posicionar', blocoId: 'b-tempo', intencao: 'destaque' }])
    const t = await pedir('Leve o funil para o topo do grupo', ctx(base))
    expect(ops(t)).toEqual([{ op: 'posicionar', blocoId: 'b-funil', intencao: 'topo' }])
    const l = await pedir('Ponha agendamentos e agendamentos em linha lado a lado', ctx(base))
    expect(ops(l)).toEqual([{ op: 'lado_a_lado', blocoIds: ['b-agendamentos', 'b-agendamentos-linha'] }])
    const n = await pedir('Tire o destaque do tempo de resposta', ctx(base))
    expect(ops(n)).toEqual([{ op: 'posicionar', blocoId: 'b-tempo', intencao: 'normal' }])
  })

  it('o bloco selecionado é o contexto: “troque isto para barras”, “tire isto”', async () => {
    const base = painel(['funil'], ['mensagens'])
    const p = await pedir('Troque isto para barras', ctx(base, { selecionado: 'b-funil' }))
    expect(ops(p)).toEqual([{ op: 'trocar_visual', blocoId: 'b-funil', visual: 'barras' }])
    const r = await pedir('tire isto', ctx(base, { selecionado: 'b-mensagens' }))
    expect(ops(r)).toEqual([{ op: 'remover', blocoId: 'b-mensagens' }])
    // Sem seleção, o pronome pede que a pessoa escolha o bloco (nunca chuta).
    const sem = await pedir('Troque isto para barras', ctx(base))
    expect(sem).toMatchObject({ tipo: 'nada', entendeu: false, resposta: expect.stringContaining('Clique no bloco') })
  })

  it('representação que a fonte não tem: a recusa volta como mensagem', async () => {
    const base = painel(['fila'])
    const p = await pedir('Mostre a fila em mapa de calor', ctx(base))
    expect(p).toMatchObject({ entendeu: false, resposta: expect.stringContaining('não se mostra como mapa de calor') })
  })

  it('acrescentar com o número já no painel vira bloco novo, não troca', async () => {
    const base = painel(['agendamentos'])
    const p = await pedir('Acrescente agendamentos por dia', ctx(base))
    expect(ops(p)).toEqual([{ op: 'adicionar', bloco: expect.objectContaining({ fonte: 'agendamentos', visual: 'linha' }) }])
  })

  it('período do painel e métricas do catálogo da empresa', async () => {
    const base = painel(['conversas'])
    expect(ops(await pedir('Últimos 90 dias', ctx(base)))).toEqual([{ op: 'periodo', periodo: '90d' }])
    const m = await pedir('Acrescente os agendamentos confirmados', ctx(base))
    expect(ops(m)).toEqual([{ op: 'adicionar', bloco: expect.objectContaining({ fonte: 'metrica:appointments_confirmed', args: { chave: 'appointments_confirmed', rotulo: 'Agendamentos confirmados', unidade: 'count' } }) }])
  })

  it('não entendido: diz que não entendeu e o que sabe fazer (nenhuma operação)', async () => {
    const p = await pedir('Faça um bolo de chocolate', ctx(painel(['fila'])))
    expect(p).toMatchObject({ tipo: 'nada', entendeu: false })
    expect(p.resposta).toMatch(/Não entendi/)
    const c = await pedir('Crie uma campanha de retorno', ctx(painel(['fila'])))
    expect(c.resposta).toMatch(/Campanhas se montam na tela de Campanhas/)
  })

  it('comandos: desfazer, refazer e voltar para antes do pedido', async () => {
    expect(await pedir('desfaça', ctx(painel(['fila'])))).toMatchObject({ tipo: 'comando', comando: 'desfazer' })
    expect(await pedir('refaz', ctx(painel(['fila'])))).toMatchObject({ tipo: 'comando', comando: 'refazer' })
    expect(await pedir('volte como estava antes do pedido', ctx(painel(['fila'])))).toMatchObject({ tipo: 'comando', comando: 'antes_do_pedido' })
  })

  it('o encaixe da IA existe e está desligado (nada é chamado)', () => {
    expect(IA_LIGADA).toBe(false)
    expect(interpretarComIA).toBeNull()
  })

  it('toda operação do plano passa no validador', async () => {
    const base = painel(['conversas'], ['funil'])
    for (const texto of ['Troque o funil para barras', 'Acrescente o mapa de calor das mensagens em destaque', 'Renomeie o painel para Segunda']) {
      const p = await pedir(texto, ctx(base))
      expect(aplicarOperacoes(base, ops(p) as Operacao[]).recusadas).toEqual([])
    }
  })
})

describe('interpretador por regras: campanha', () => {
  const cat = { etiquetas: [{ id: 't1', name: 'Ortopedia' }], etapas: [{ key: 'proposta', label: 'Proposta' }] }
  const cctx = (extra: Partial<ContextoDoPedido> = {}): ContextoDoPedido => ({ ...ctx(null), tela: 'campanha', campanha: { ...cat, atual: null }, ...extra })

  it('“quem não conversa há 90 dias, terça de manhã” vira reativação com dias, horário e assunto', async () => {
    const p = await pedir('Monte uma campanha para quem não conversa com a gente há 90 dias, convidando para voltar. Terça de manhã.', cctx())
    expect(p.tipo).toBe('campanha')
    if (p.tipo !== 'campanha') return
    expect(p.pedido.publico).toEqual({ tipo: 'sumidos', dias: 90, diasDito: true })
    expect(p.pedido.quando).toMatchObject({ pedido: 'dia', dia: 2, hora: 9 })
    expect(p.pedido.assunto).toEqual(expect.arrayContaining(['volta', 'retorno']))
    expect(lerDiasSemConversa('quem sumiu ha 6 meses')).toEqual({ dias: 180, dito: true })
  })

  it('etiquetas e etapas reais viram o público', async () => {
    const p = await pedir('Campanha para quem tem Ortopedia e está em Proposta', cctx())
    expect(p.tipo === 'campanha' && p.pedido.publico).toEqual({ tipo: 'filtro', etiquetas: [{ id: 't1', nome: 'Ortopedia' }], etapas: [{ key: 'proposta', rotulo: 'Proposta' }] })
  })

  it('ajuste mexe só na seção dele', async () => {
    const atual = interpretarPedidoDeCampanha('Campanha para quem não conversa há 90 dias', cat)!
    const p = await pedir('quinta às 14h', cctx({ campanha: { ...cat, atual } }))
    expect(p).toMatchObject({ tipo: 'campanha', secoes: ['quando', 'revisao'] })
    expect(p.tipo === 'campanha' && p.pedido.publico).toEqual(atual.publico)
  })

  it('pedido de painel na tela de campanha: diz onde se faz', async () => {
    expect(await pedir('Monte um painel com a fila', cctx())).toMatchObject({ tipo: 'nada', resposta: expect.stringContaining('Dashboard') })
  })

  it('o modelo vem pelo assunto; sem nada em comum, nenhum (não o mais recente)', () => {
    const modelos = [
      { name: 'promo_black_friday', body: 'Ofertas de {{1}} só hoje', updatedAt: '2026-12-10' },
      { name: 'retorno_consulta', body: 'Olá {{1}}, sentimos sua falta! Que tal voltar?', updatedAt: '2026-01-01' },
    ]
    expect(escolherModeloPeloAssunto(modelos, ['voltar', 'retorno'])?.modelo.name).toBe('retorno_consulta')
    expect(escolherModeloPeloAssunto(modelos, ['aniversario'])).toBeNull()
    expect(variaveisDoModelo({ body: 'Olá {{1}}, {{2}}', bodyVariables: ['nome do paciente', 'clínica'] })).toEqual([
      { posicao: 1, nome: 'nome do paciente', campo: 'displayName', rotulo: 'nome do contato' },
      { posicao: 2, nome: 'clínica', campo: null, rotulo: null },
    ])
  })
})
