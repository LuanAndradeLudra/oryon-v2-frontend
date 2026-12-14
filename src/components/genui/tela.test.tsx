import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { antesDoPonto, chaveDosPaineis, chaveDosPaineisV2, lerPaineis, usePaineis } from './armazenamento'
import { FONTES_FIXAS } from './painel/fontesDoPainel'
import { comporGrupo, comporPainel, ordemDeLeitura } from './painel/organizador'
import { aplicarOperacao, aplicarOperacoes, blocosDe, migrarDaV2, montarBloco, novoPainel, validarTela, type BlocoDaTela, type TelaSpec } from './tela'

const fonte = (id: string) => FONTES_FIXAS.find((f) => f.id === id)!
const bloco = (id: string, extra: Partial<Parameters<typeof montarBloco>[1]> = {}) => montarBloco(fonte(id), { id: `b-${id}${extra.visual ? `-${extra.visual}` : ''}`, ...extra })!
const vazio = () => novoPainel('p1', 'Meu dia', 'u1')
const com = (...blocos: BlocoDaTela[]) => aplicarOperacoes(vazio(), blocos.map((b) => ({ op: 'adicionar' as const, bloco: b }))).spec!
const soma = (l: { itens: Array<{ colunas: number }> }) => l.itens.reduce((t, i) => t + i.colunas, 0)

describe('operações na TelaSpec v3', () => {
  it('o bloco nasce com papel e grupo da fonte, e a prioridade segue a ordem de chegada', () => {
    const s = com(bloco('conversas'), bloco('tempo'), bloco('mensagens'), bloco('parados', { visual: 'tabela' }))
    const [a, b, c, d] = blocosDe(s)
    expect(a).toMatchObject({ papel: 'numero', grupo: 'atendimento', prioridade: 1 })
    expect(b).toMatchObject({ papel: 'numero', prioridade: 2 })
    expect(c).toMatchObject({ visual: 'mapa', papel: 'grafico', prioridade: 1 })
    expect(d).toMatchObject({ visual: 'tabela', papel: 'lista', grupo: 'agenda' })
  })

  it('trocar a representação muda o papel (faixa) e o título, sem trocar o bloco', () => {
    const s = com(bloco('agendamentos'))
    const r = aplicarOperacao(s, { op: 'trocar_visual', blocoId: 'b-agendamentos', visual: 'linha' })
    expect(r.ok && blocosDe(r.spec)[0]).toMatchObject({ id: 'b-agendamentos', visual: 'linha', papel: 'grafico', titulo: 'Agendamentos por dia' })
  })

  it('o validador recusa o que a fonte não tem e diz por quê', () => {
    const s = com(bloco('fila'))
    const r = aplicarOperacao(s, { op: 'trocar_visual', blocoId: 'b-fila', visual: 'mapa' })
    expect(r).toEqual({ ok: false, motivo: expect.stringContaining('não se mostra como mapa de calor') })
    expect(aplicarOperacao(s, { op: 'adicionar', bloco: { ...bloco('ia'), fonte: 'inventada' } })).toEqual({ ok: false, motivo: 'leitura fora do registro: inventada' })
    expect(aplicarOperacao(s, { op: 'adicionar', bloco: { ...bloco('ia'), papel: 'lista' } })).toEqual({ ok: false, motivo: 'papel que não combina com a representação' })
    expect(aplicarOperacao(s, { op: 'adicionar', bloco: bloco('fila') })).toMatchObject({ ok: false })
  })

  it('mover leva o bloco para antes do alvo (até em outro grupo), mas não entre faixas', () => {
    const s = com(bloco('conversas'), bloco('tempo'), bloco('ia'), bloco('mensagens'))
    const r = aplicarOperacao(s, { op: 'mover', blocoId: 'b-ia', antesDe: 'b-conversas' })
    expect(r.ok && blocosDe(r.spec).filter((b) => b.papel === 'numero').sort((a, b) => a.prioridade - b.prioridade).map((b) => b.id)).toEqual(['b-ia', 'b-conversas', 'b-tempo'])
    expect(r.ok && blocosDe(r.spec).find((b) => b.id === 'b-ia')!.grupo).toBe('atendimento')
    expect(aplicarOperacao(s, { op: 'mover', blocoId: 'b-mensagens', antesDe: 'b-tempo' })).toMatchObject({ ok: false })
  })

  it('período do painel só 7, 30 ou 90 dias', () => {
    expect(vazio().parametros.periodo).toBe('30d')
    const r = aplicarOperacao(vazio(), { op: 'periodo', periodo: '7d' })
    expect(r.ok && r.spec.parametros.periodo).toBe('7d')
    expect(aplicarOperacao(vazio(), { op: 'periodo', periodo: 'hoje' as never })).toMatchObject({ ok: false })
  })
})

describe('organizador híbrido', () => {
  const painel = () => com(
    bloco('conversas'), bloco('tempo'), bloco('fila'), bloco('resolvidas'), bloco('contatos_novos'),
    bloco('mensagens'), bloco('metas'),
    bloco('agendamentos'), bloco('valor'), bloco('agendamentos', { visual: 'linha' }), bloco('funil'), bloco('parados', { visual: 'tabela' }),
  )

  it('grupos na ordem fixa, faixas números → gráficos → listas, e nenhuma linha com buraco', () => {
    const s = painel()
    for (const colunas of [12, 6, 2]) {
      const grupos = comporPainel(blocosDe(s), colunas)
      expect(grupos.map((g) => g.grupo)).toEqual(['atendimento', 'agenda'])
      for (const g of grupos) for (const l of g.linhas) expect(soma(l)).toBe(colunas)
      const agenda = grupos[1].linhas.map((l) => l.tipo)
      expect(agenda.indexOf('numero')).toBeLessThan(agenda.indexOf('grafico'))
      expect(agenda.indexOf('grafico')).toBeLessThan(agenda.indexOf('lista'))
    }
  })

  it('cinco números viram 3 + 2, não 4 + 1', () => {
    const linhas = comporGrupo(blocosDe(painel()).filter((b) => b.grupo === 'atendimento'), 12)
    expect(linhas.filter((l) => l.tipo === 'numero').map((l) => l.itens.length)).toEqual([3, 2])
  })

  it('"em destaque": primeiro da faixa e mais largo; o resto se reorganiza', () => {
    const s = aplicarOperacao(painel(), { op: 'posicionar', blocoId: 'b-fila', intencao: 'destaque' })
    const linhas = comporGrupo(blocosDe(s.ok ? s.spec : painel()).filter((b) => b.grupo === 'atendimento'), 12)
    const primeira = linhas[0]
    expect(primeira.itens[0].id).toBe('b-fila')
    expect(primeira.itens[0].colunas).toBeGreaterThan(primeira.itens[1].colunas)
    expect(soma(primeira)).toBe(12)
  })

  it('"no topo do grupo": um gráfico abre o grupo, antes dos números, com a largura inteira', () => {
    const r = aplicarOperacao(painel(), { op: 'posicionar', blocoId: 'b-funil', intencao: 'topo' })
    const linhas = comporGrupo(blocosDe(r.ok ? r.spec : painel()).filter((b) => b.grupo === 'agenda'), 12)
    expect(linhas[0]).toEqual({ tipo: 'topo', itens: [{ id: 'b-funil', colunas: 12 }] })
    expect(linhas[1].tipo).toBe('numero')
  })

  it('"lado a lado": o par divide uma linha; no celular cada um volta à sua faixa', () => {
    const r = aplicarOperacao(painel(), { op: 'lado_a_lado', blocoIds: ['b-agendamentos', 'b-agendamentos-linha'] })
    const blocos = blocosDe(r.ok ? r.spec : painel())
    const linhas = comporGrupo(blocos.filter((b) => b.grupo === 'agenda'), 12)
    const par = linhas.find((l) => l.tipo === 'par')!
    expect(par.itens).toEqual([{ id: 'b-agendamentos', colunas: 4 }, { id: 'b-agendamentos-linha', colunas: 8 }])
    expect(comporGrupo(blocos.filter((b) => b.grupo === 'agenda'), 2).some((l) => l.tipo === 'par')).toBe(false)
    // Tirar um do par desfaz o par.
    const sem = aplicarOperacao(r.ok ? r.spec : painel(), { op: 'remover', blocoId: 'b-agendamentos-linha' })
    expect(sem.ok && blocosDe(sem.spec).find((b) => b.id === 'b-agendamentos')!.par).toBeUndefined()
  })

  it('celular: números de dois em dois, o resto um por linha, na ordem de leitura', () => {
    const s = painel()
    const grupos = comporPainel(blocosDe(s), 2)
    for (const g of grupos) for (const l of g.linhas) if (l.tipo !== 'numero') expect(l.itens).toHaveLength(1)
    expect(ordemDeLeitura(blocosDe(s), 2).slice(0, 2)).toEqual(['b-conversas', 'b-tempo'])
  })
})

describe('migração da versão 2', () => {
  const v2 = {
    tela: 'dashboard', painel: 'p-velho', titulo: 'Reunião', escopo: { tipo: 'pessoal', dono: 'u1' }, versaoDoSchema: 2,
    parametros: { periodo: '7d', unidade: null },
    zonas: { principal: { tipo: 'livre', blocos: [
      { id: 'b-fila', tipo: 'metrica', fonte: 'fila', titulo: 'Fila agora', colunas: 8, dados: { consulta: 'fila.agora', args: {} } },
      { id: 'b-parados', tipo: 'lista', fonte: 'parados', titulo: 'Negócios parados', colunas: 8, dados: { consulta: 'negocios.parados', args: { dias: 7 } } },
      { id: 'b-equipe', tipo: 'lista', fonte: 'equipe', titulo: 'Equipe agora', colunas: 6, dados: { consulta: 'equipe.agora', args: {} } },
      { id: 'b-ag', tipo: 'metrica', fonte: 'metrica:appointments_scheduled', titulo: 'Agendamentos · últimos 7 dias', colunas: 4, dados: { consulta: 'metrica.valor', args: { chave: 'appointments_scheduled', rotulo: 'Agendamentos', unidade: 'count', periodo: '7d' } } },
      { id: 'b-conf', tipo: 'barras', fonte: 'metrica:appointments_confirmed', titulo: 'Confirmados', colunas: 6, dados: { consulta: 'metrica.barras', args: { chave: 'appointments_confirmed', rotulo: 'Confirmados', unidade: 'count' } } },
    ] } },
  }

  it('cada bloco ganha fonte, representação, papel, grupo e prioridade; o que não tem equivalente sai avisado', () => {
    const m = migrarDaV2(v2)!
    expect(m.spec.versaoDoSchema).toBe(3)
    expect(m.spec.parametros.periodo).toBe('7d')
    expect(blocosDe(m.spec).map((b) => [b.id, b.fonte, b.visual, b.papel])).toEqual([
      ['b-fila', 'fila', 'numero', 'numero'],
      ['b-parados', 'parados', 'tabela', 'lista'],
      ['b-ag', 'agendamentos', 'numero', 'numero'],
      ['b-conf', 'metrica:appointments_confirmed', 'linha', 'grafico'],
    ])
    expect(m.descartados).toEqual(['Equipe agora'])
  })

  it('o armazenamento migra a chave v2 na primeira leitura e grava a v3', () => {
    localStorage.clear()
    localStorage.setItem(chaveDosPaineisV2('u1'), JSON.stringify({ versao: 2, paineis: [v2], historico: {} }))
    const g = lerPaineis('u1')
    expect(g.versao).toBe(3)
    expect(g.paineis[0].painel).toBe('p-velho')
    expect(g.migracao).toEqual({ descartados: ['Equipe agora'] })
    expect(JSON.parse(localStorage.getItem(chaveDosPaineis('u1'))!).versao).toBe(3)
  })

  it('descrição v3 com bloco fora do registro: o bloco sai, o painel fica', () => {
    const s = com(bloco('fila'))
    const sujo: TelaSpec = { ...s, zonas: { principal: { tipo: 'livre', blocos: [...blocosDe(s), { ...bloco('ia'), visual: 'mapa' }] } } }
    expect(validarTela(sujo).descartados).toEqual([{ id: 'b-ia', motivo: expect.stringContaining('não se mostra') }])
  })
})

describe('desfazer, refazer e voltar para antes do pedido', () => {
  beforeEach(() => localStorage.clear())

  it('desfaz e refaz; mudança nova depois de desfazer apaga o refazer', () => {
    const { result } = renderHook(() => usePaineis('u1'))
    const p = com(bloco('fila'))
    act(() => result.current.salvar(p, { versao: 'criado', desfazer: true }))
    act(() => result.current.salvar(aplicarOperacoes(p, [{ op: 'adicionar', bloco: bloco('ia') }]).spec!, { desfazer: true }))
    expect(blocosDe(result.current.paineis[0])).toHaveLength(2)
    act(() => { result.current.desfazer() })
    expect(blocosDe(result.current.paineis[0])).toHaveLength(1)
    expect(result.current.podeRefazer).toBe(true)
    act(() => { result.current.refazer() })
    expect(blocosDe(result.current.paineis[0])).toHaveLength(2)
    act(() => { result.current.desfazer() })
    act(() => result.current.salvar(aplicarOperacoes(p, [{ op: 'renomear', alvo: 'painel', titulo: 'Outro' }]).spec!, { desfazer: true }))
    expect(result.current.podeRefazer).toBe(false)
  })

  it('cada pedido vira um ponto: voltar devolve o painel de antes (e o que o pedido criou sai)', () => {
    const { result } = renderHook(() => usePaineis('u1'))
    const antes = com(bloco('fila'))
    act(() => result.current.salvar(antes, { versao: 'criado' }))
    let id = ''
    act(() => { id = result.current.marcarPonto({ painel: 'p1', pedido: 'acrescente a IA', antes }).id })
    act(() => result.current.salvar(aplicarOperacoes(antes, [{ op: 'adicionar', bloco: bloco('ia') }]).spec!))
    expect(result.current.pontos('p1')[0]).toMatchObject({ pedido: 'acrescente a IA' })
    act(() => { result.current.voltarAoPonto(id) })
    expect(blocosDe(result.current.paineis[0]).map((b) => b.id)).toEqual(['b-fila'])
    // E voltar também se desfaz.
    act(() => { result.current.desfazer() })
    expect(blocosDe(result.current.paineis[0])).toHaveLength(2)
    expect(antesDoPonto({ versao: 3, paineis: [antes], historico: {}, pontos: [] }, { id: 'x', em: 0, pedido: 'monte', painel: 'p1', antes: null }).paineis).toEqual([])
  })
})
