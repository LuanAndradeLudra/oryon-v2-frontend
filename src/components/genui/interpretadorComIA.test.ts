import { beforeEach, describe, expect, it, vi } from 'vitest'

// O gateway do Copiloto é simulado: nenhuma chamada sai daqui (nem paga, nem de rede).
const gateway = vi.hoisted(() => ({ interpretarTela: vi.fn() }))
vi.mock('@/components/copiloto/api', () => ({ copilotoApi: gateway }))

import {
  IA_LIGADA, LINHA_DA_IA, LINHA_DO_AJUSTE, interpretarComIA, interpretarPedido, interpretarPorRegras,
  type ContextoDoPedido, type Plano,
} from './interpretador'
import { FONTES_FIXAS } from './painel/fontesDoPainel'
import { aplicarOperacoes, blocosDe, montarBloco, novoPainel, type TelaSpec } from './tela'
import { interpretarPedidoDeCampanha } from './campanha/pedidoDeCampanha'

const catalogo = [{ chave: 'appointments_confirmed', rotulo: 'Agendamentos confirmados', unidade: 'count' as const }]
const fonte = (id: string) => FONTES_FIXAS.find((f) => f.id === id)!
const painel = (...ids: Array<[string, string?]>) => aplicarOperacoes(novoPainel('p1', 'Meu dia', 'u1'), ids.map(([id, visual]) => ({
  op: 'adicionar' as const, bloco: montarBloco(fonte(id), { id: `b-${id}${visual ? `-${visual}` : ''}`, ...(visual ? { visual: visual as never } : {}) })!,
}))).spec!
const ctx = (spec: TelaSpec | null, extra: Partial<ContextoDoPedido> = {}): ContextoDoPedido => ({
  tela: 'dashboard', spec, selecionado: null, catalogo, titulosDosPaineis: ['Meu dia'], novoIdDePainel: () => 'p-novo', ...extra,
})
const resposta = (operacoes: unknown[], extra: Record<string, unknown> = {}) => ({
  versao: 2, entendeu: true, resposta: 'Pronto.', faltou: '', operacoes, descartadas: [], modelo: 'claude-haiku-5-5', ...extra,
})
const ops = (p: Plano) => (p.tipo === 'painel' ? p.operacoes : [])
const erro = (status: number, codigo?: string) => Object.assign(new Error('recusado'), { status, codigo })

beforeEach(() => { gateway.interpretarTela.mockReset() })

describe('IA (Rápido) + regras de reserva: a política', () => {
  it('a IA está ligada pelo encaixe', () => {
    expect(IA_LIGADA).toBe(true)
    expect(typeof interpretarComIA).toBe('function')
  })

  it('ajustes curtos que as regras entendem com certeza não chamam a IA', async () => {
    const base = painel(['fila'], ['funil'], ['conversas'])
    for (const texto of ['desfaça', 'Mude para 90 dias', 'Tire a fila', 'Renomeie o painel para Vendas e agenda', 'Troque o funil para barras', 'Ponha a fila em destaque']) {
      const p = await interpretarPedido(texto, ctx(base))
      expect(p.origem, texto).toEqual({ por: 'regras', linha: LINHA_DO_AJUSTE })
      expect(p.entendeu, texto).toBe(true)
    }
    expect(gateway.interpretarTela).not.toHaveBeenCalled()
  })

  it('o resto vai à IA: pedido emendado, acrescentar, criar painel, pedido que as regras não entendem', async () => {
    gateway.interpretarTela.mockResolvedValue(resposta([]))
    const base = painel(['fila'], ['funil'])
    for (const texto of ['Tire a fila e o funil', 'Acrescente o mapa de calor das mensagens', 'Monte um painel da agenda', 'Quero ver como a recepção está indo']) {
      await interpretarPedido(texto, ctx(base))
    }
    expect(gateway.interpretarTela).toHaveBeenCalledTimes(4)
  })

  it('sucesso: o plano da IA passa pelo validador do app, e o passo diz que foi a IA; vai só o resumo, sem dado', async () => {
    const base = painel(['conversas'], ['fila'])
    gateway.interpretarTela.mockResolvedValue(resposta([
      { op: 'adicionar', bloco: { id: 'b-funil-rosca', fonte: 'funil', visual: 'rosca' } },
      { op: 'adicionar', bloco: { id: 'b-agendamentos-linha', fonte: 'agendamentos', visual: 'linha', destaque: true } },
      { op: 'lado_a_lado', blocoIds: ['b-conversas', 'b-fila'] },
      { op: 'periodo', periodo: '7d' },
    ], { resposta: 'Pus o funil e a linha de agendamentos em destaque.' }))
    const p = await interpretarPedido('Quero o funil e a evolução dos agendamentos em destaque, conversas ao lado da fila, na semana', ctx(base, { selecionado: 'b-fila' }))

    expect(p).toMatchObject({ tipo: 'painel', entendeu: true, resposta: 'Pus o funil e a linha de agendamentos em destaque.', origem: { por: 'ia', linha: LINHA_DA_IA } })
    const r = aplicarOperacoes(base, ops(p))
    expect(r.recusadas).toEqual([])
    expect(blocosDe(r.spec!).find((b) => b.id === 'b-agendamentos-linha')).toMatchObject({ visual: 'linha', papel: 'grafico', grupo: 'agenda', destaque: true })
    expect(r.spec!.parametros.periodo).toBe('7d')

    const [corpo, sinal] = gateway.interpretarTela.mock.calls[0]
    expect(sinal).toBeInstanceOf(AbortSignal)
    expect(corpo).toMatchObject({ versao: 2, tela: 'dashboard', contexto: { selecionado: 'b-fila', paineis: ['Meu dia'], spec: { titulo: 'Meu dia', periodo: '30d' } } })
    expect(corpo.contexto.spec.blocos[0]).toEqual({ id: 'b-conversas', fonte: 'conversas', visual: 'numero', grupo: 'atendimento', titulo: 'Conversas novas' })
    expect(corpo.contexto.fontes).toContainEqual({ id: 'metrica:appointments_confirmed', nome: 'Agendamentos confirmados', grupo: 'agenda', visuais: ['numero', 'linha'], deAgora: false })
    expect(corpo.contexto.fontes).toContainEqual({ id: 'fila', nome: 'Esperando resposta', grupo: 'atendimento', visuais: ['numero'], deAgora: true })
  })

  it('plano com operação que o app recusa: ela sai e o motivo vira mensagem (com o que o gateway descartou)', async () => {
    const base = painel(['conversas'], ['fila'])
    gateway.interpretarTela.mockResolvedValue(resposta([
      { op: 'adicionar', bloco: { id: 'b-x', fonte: 'faturamento', visual: 'numero' } },
      { op: 'trocar_visual', blocoId: 'b-conversas', visual: 'linha' },
      { op: 'posicionar', blocoId: 'b-fila', intencao: 'gigante' },
      { op: 'remover', blocoId: 'b-fantasma' },
      { op: 'remover', blocoId: 'b-fila' },
    ], { resposta: 'Tirei a fila.', descartadas: [{ indice: 5, op: 'periodo', motivo: 'período que o painel não tem: “mes”' }] }))
    const p = await interpretarPedido('Tire a fila, mostre o faturamento e as conversas em linha', ctx(base))
    expect(ops(p)).toEqual([{ op: 'remover', blocoId: 'b-fila' }])
    expect(p.origem?.por).toBe('ia')
    for (const trecho of [
      'Tirei a fila.',
      'Não deu: período que o painel não tem: “mes”.',
      'Não deu: fonte fora do registro: faturamento.',
      'Não deu: intenção desconhecida: gigante.',
      'não se mostra como linha no tempo',
      'Não deu: esse bloco não está no painel.',
    ]) expect(p.resposta).toContain(trecho)
  })

  it('a IA diz que não entendeu: nada muda e o que faltou vai na resposta', async () => {
    gateway.interpretarTela.mockResolvedValue(resposta([], { entendeu: false, resposta: 'Não achei faturamento nesta conta.', faltou: 'não há fonte de faturamento' }))
    const p = await interpretarPedido('Mostre o faturamento do mês', ctx(painel(['fila'])))
    expect(p).toMatchObject({ tipo: 'nada', entendeu: false, resposta: 'Não achei faturamento nesta conta. (não há fonte de faturamento.)', origem: { por: 'ia' } })
  })

  it('recusa ou falha da IA (402, 429, 502, 503, 504, rede, formato): vale o plano das regras e o passo diz numa linha', async () => {
    const base = painel(['fila'])
    const texto = 'Acrescente o funil e os agendamentos'
    const regras = await interpretarPorRegras(texto, ctx(base))
    const casos: Array<[unknown, RegExp]> = [
      [erro(402, 'franquia_esgotada'), /franquia do Copiloto deste mês acabou/],
      [erro(402), /não está liberado/],
      [erro(429, 'muitos_pedidos'), /muitos pedidos seguidos/],
      [erro(502, 'ia_indisponivel'), /a IA não respondeu agora/],
      [erro(503, 'plataforma_cheia'), /a IA não respondeu agora/],
      [erro(504, 'tempo_esgotado'), /demorou/],
      [erro(0), /a IA não respondeu agora/],
    ]
    for (const [e, linha] of casos) {
      gateway.interpretarTela.mockRejectedValueOnce(e)
      const p = await interpretarPedido(texto, ctx(base))
      expect(p).toMatchObject({ ...regras, origem: { por: 'regras', linha: expect.stringMatching(linha) } })
      expect(p.origem?.linha).toMatch(/^Entendido pelas regras desta tela: /)
    }
    // Resposta de outra versão do contrato, ou sem forma: também valem as regras.
    for (const ruim of [resposta([], { versao: 1 }), { ok: true }, null]) {
      gateway.interpretarTela.mockResolvedValueOnce(ruim)
      expect(await interpretarPedido(texto, ctx(base))).toMatchObject({ ...regras, origem: { por: 'regras' } })
    }
  })
})

describe('IA na campanha (fluxo novo)', () => {
  const cat = { etiquetas: [{ id: 't1', name: 'Ortopedia' }], etapas: [{ key: 'proposta', label: 'Proposta' }] }
  const modelos = [{ id: 'm1', name: 'retorno_consulta', body: 'Olá {{1}}, sentimos sua falta!' }]
  const cctx = (atual: ReturnType<typeof interpretarPedidoDeCampanha> = null): ContextoDoPedido => ({
    ...ctx(null), tela: 'campanha', campanha: { ...cat, atual, modelos },
  })

  it('campanha nova: os campos da IA viram o pedido do fluxo, com todas as seções; o corpo leva modelos e a lista', async () => {
    gateway.interpretarTela.mockResolvedValue(resposta([
      { op: 'objetivo', objetivo: 'Chamar de volta os pacientes de ortopedia.' },
      { op: 'publico', publico: { tipo: 'filtro', etiquetas: ['t1', 't-sumiu'], etapas: [] } },
      { op: 'assunto', palavras: ['retorno', 'falta'] },
      { op: 'quando', quando: { pedido: 'dia', dia: 4, hora: 14 }, dito: true },
      { op: 'nome', nome: 'Retorno · Ortopedia' },
    ], { resposta: 'Montei a campanha para quem tem Ortopedia.' }))
    const p = await interpretarPedido('Chama de volta o pessoal da ortopedia que sumiu, quinta à tarde', cctx())
    expect(p.tipo).toBe('campanha')
    if (p.tipo !== 'campanha') return
    expect(p.origem?.por).toBe('ia')
    expect(p.secoes).toEqual(['objetivo', 'publico', 'mensagem', 'quando', 'custo', 'revisao'])
    expect(p.pedido).toMatchObject({
      objetivo: 'Chamar de volta os pacientes de ortopedia.',
      tipo: 'Segmento',
      publico: { tipo: 'filtro', etiquetas: [{ id: 't1', nome: 'Ortopedia' }], etapas: [] },
      assunto: ['retorno', 'falta'],
      quando: { pedido: 'dia', dia: 4, hora: 14, descricao: 'quinta, às 14:00' },
      quandoDito: true,
      nome: 'Retorno · Ortopedia',
    })
    const [corpo] = gateway.interpretarTela.mock.calls[0]
    expect(corpo).toMatchObject({
      versao: 2, tela: 'campanha',
      contexto: { etiquetas: [{ id: 't1', nome: 'Ortopedia' }], etapas: [{ id: 'proposta', nome: 'Proposta' }], modelos: [{ id: 'm1', nome: 'retorno_consulta', corpo: 'Olá {{1}}, sentimos sua falta!' }] },
    })
    expect(corpo.contexto).not.toHaveProperty('atual')
  })

  it('ajuste: só as seções que mudaram; horário curto e nome vão sem IA', async () => {
    const atual = interpretarPedidoDeCampanha('Campanha para quem não conversa há 90 dias, terça de manhã', cat)!
    gateway.interpretarTela.mockResolvedValue(resposta([{ op: 'publico', publico: { tipo: 'sumidos', dias: 180, diasDito: true } }], { resposta: 'Agora são 180 dias.' }))
    const p = await interpretarPedido('na verdade quem sumiu faz meio ano', cctx(atual))
    expect(p).toMatchObject({ tipo: 'campanha', secoes: ['publico', 'custo', 'revisao'], resposta: 'Agora são 180 dias.' })
    if (p.tipo !== 'campanha') return
    expect(p.pedido.publico).toEqual({ tipo: 'sumidos', dias: 180, diasDito: true })
    expect(p.pedido.quando).toEqual(atual.quando)
    const [corpo] = gateway.interpretarTela.mock.calls[0]
    expect(corpo.contexto.atual).toMatchObject({ publico: { tipo: 'sumidos', dias: 90, diasDito: true }, quando: { pedido: 'dia', dia: 2, hora: 9 } })

    gateway.interpretarTela.mockClear()
    expect(await interpretarPedido('quinta às 14h', cctx(atual))).toMatchObject({ tipo: 'campanha', secoes: ['quando', 'revisao'], origem: { linha: LINHA_DO_AJUSTE } })
    expect(await interpretarPedido('Mude o nome para Volta de dezembro', cctx(atual))).toMatchObject({ tipo: 'campanha', secoes: ['objetivo', 'revisao'], origem: { linha: LINHA_DO_AJUSTE } })
    expect(gateway.interpretarTela).not.toHaveBeenCalled()
  })
})
