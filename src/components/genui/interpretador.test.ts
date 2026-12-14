import { describe, expect, it } from 'vitest'
import { interpretarPedido, type ContextoDoPedido } from './interpretador'
import { aplicarOperacoes, blocosDe, type Operacao, type TelaSpec } from './tela'

const CATALOGO = [{ chave: 'appointments_scheduled', rotulo: 'Agendamentos marcados', unidade: 'count' as const }]
const ctx = (extra: Partial<ContextoDoPedido> = {}): ContextoDoPedido => ({ catalogo: [], novoIdDePainel: () => 'p1', ...extra })

const MONTE = 'Monte um painel com agendamentos de ontem, fila agora, quanto a IA resolveu sozinha e negócios parados'

/** O painel que o pedido de montar deixa (as operações aplicadas, como a montagem faz). */
function montado(c: ContextoDoPedido = ctx()): TelaSpec {
  const r = interpretarPedido(MONTE, null, c)
  const { spec, recusadas } = aplicarOperacoes(null, r.operacoes, { dono: 'u1' })
  expect(recusadas).toEqual([])
  return spec!
}

const resumo = (ops: Operacao[]) => ops.map((o) => (o.op === 'adicionar' ? `adicionar:${o.bloco.fonte}:${o.bloco.periodo ?? '-'}` : o.op))

describe('interpretarPedido: o pedido vira operações, sem IA', () => {
  it('“Monte um painel com …” cria o painel e acrescenta os quatro blocos, cada um com o seu período', () => {
    const r = interpretarPedido(MONTE, null, ctx())
    expect(r.entendeu).toBe(true)
    expect(r.operacoes[0]).toEqual({ op: 'criar_painel', painel: 'p1', titulo: 'Meu dia', periodo: '7d' })
    expect(resumo(r.operacoes)).toEqual([
      'criar_painel',
      'adicionar:agendamentos:ontem',
      'adicionar:fila:-',
      'adicionar:ia:7d',
      'adicionar:parados:-',
    ])
    expect(r.resposta).toBe('Montei “Meu dia” com agendamentos de ontem, fila agora, resolvidas pela IA · últimos 7 dias e negócios parados.')
  })

  it('a métrica do catálogo REAL da empresa vence a leitura fixa com o mesmo nome', () => {
    const r = interpretarPedido(MONTE, null, ctx({ catalogo: CATALOGO }))
    const ag = r.operacoes[1]
    expect(ag.op === 'adicionar' && ag.bloco).toMatchObject({ fonte: 'metrica:appointments_scheduled', periodo: 'ontem', dados: { consulta: 'metrica.valor', args: { chave: 'appointments_scheduled', periodo: 'ontem' } } })
  })

  it('“Coloque as unidades lado a lado” abre por unidade só o que tem número por unidade', () => {
    const spec = montado(ctx({ catalogo: CATALOGO }))
    const r = interpretarPedido('Coloque as unidades lado a lado', spec, ctx({ catalogo: CATALOGO, rede: { unidades: ['Centro', 'Sul'] } }))
    expect(r.operacoes).toEqual([{ op: 'configurar', blocoId: 'b-metrica-appointments-scheduled', mudancas: { porUnidade: true, colunas: 12 } }])
    expect(r.resposta).toContain('Pus as 2 unidades lado a lado')
    expect(r.resposta).toContain('não têm número por unidade')
  })

  it('conta que não é rede: diz que não há unidades, sem inventar', () => {
    const r = interpretarPedido('Coloque as unidades lado a lado', montado(), ctx({ rede: null }))
    expect(r).toMatchObject({ operacoes: [], entendeu: false })
    expect(r.resposta).toContain('não é uma rede')
  })

  it('“Troque para barras” troca os números que têm barras e deixa o resto', () => {
    const r = interpretarPedido('Troque para barras', montado(), ctx())
    expect(r.operacoes).toEqual([
      { op: 'configurar', blocoId: 'b-fila', mudancas: { tipo: 'barras' } },
      { op: 'configurar', blocoId: 'b-ia', mudancas: { tipo: 'barras', colunas: 6 } },
    ])
  })

  it('“Tire a fila” remove o bloco da fila', () => {
    expect(interpretarPedido('Tire a fila', montado(), ctx()).operacoes).toEqual([{ op: 'remover', blocoId: 'b-fila' }])
  })

  it('“Só este mês” muda o período só de quem segue período e avisa quem é de agora', () => {
    const r = interpretarPedido('Só este mês', montado(), ctx())
    expect(r.operacoes).toEqual([
      { op: 'configurar', blocoId: 'b-agendamentos', mudancas: { periodo: 'mes' } },
      { op: 'configurar', blocoId: 'b-ia', mudancas: { periodo: 'mes' } },
    ])
    expect(r.resposta).toContain('“Fila agora” e “Negócios parados” são de agora')
  })

  it('“Ponha negócios parados no topo” move o bloco para a posição 0', () => {
    expect(interpretarPedido('Ponha negócios parados no topo', montado(), ctx()).operacoes).toEqual([{ op: 'mover', blocoId: 'b-parados', posicao: 0 }])
  })

  it('renomeia o painel', () => {
    const r = interpretarPedido('Renomeie o painel para Reunião de segunda', montado(), ctx())
    expect(r.operacoes).toEqual([{ op: 'renomear', alvo: 'painel', titulo: 'Reunião de segunda' }])
  })

  it('“Deixe a fila com largura inteira” ajusta só a fila', () => {
    expect(interpretarPedido('Deixe a fila com largura inteira', montado(), ctx()).operacoes).toEqual([{ op: 'configurar', blocoId: 'b-fila', mudancas: { colunas: 12 } }])
  })

  it('pedido não entendido: nenhuma operação e o Copiloto diz que não entendeu', () => {
    const r = interpretarPedido('Qual a previsão do tempo amanhã?', montado(), ctx())
    expect(r).toMatchObject({ operacoes: [], entendeu: false })
    expect(r.resposta).toMatch(/^Não entendi/)
  })

  it('o que não existe na conta não vira bloco: monta o resto e diz o que não achou', () => {
    const r = interpretarPedido('Monte um painel com a fila e o faturamento dos unicórnios', null, ctx())
    expect(resumo(r.operacoes)).toEqual(['criar_painel', 'adicionar:fila:-'])
    expect(r.resposta).toContain('Não achei “o faturamento dos unicórnios” entre os números da conta.')
  })

  it('sem painel aberto, mudar algo pede para abrir ou montar um', () => {
    const r = interpretarPedido('Tire a fila', null, ctx())
    expect(r.operacoes).toEqual([])
    expect(r.resposta).toContain('Abra um dos seus painéis')
  })

  it('“fila” não confunde com “filial”', () => {
    const r = interpretarPedido('Monte um painel com a filial', null, ctx())
    expect(resumo(r.operacoes)).toEqual(['criar_painel'])
  })

  it('o painel montado tem os blocos na ordem pedida', () => {
    expect(blocosDe(montado()).map((b) => b.titulo)).toEqual(['Agendamentos de ontem', 'Fila agora', 'Resolvidas pela IA · últimos 7 dias', 'Negócios parados'])
  })
})
