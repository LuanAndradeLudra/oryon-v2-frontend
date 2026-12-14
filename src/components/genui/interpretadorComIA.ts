// O pedido de tela entendido pelo Copiloto Rápido (desenho v2 §16: "IA (Rápido) + regras de reserva").
//
// `POST /copiloto/tela/interpretar` no gateway do Copiloto, contrato versão 2 (no agent-server,
// `src/copiloto/gateway/tela/contrato.ts`). Vai só o resumo da tela, sem dado: os blocos (id, fonte,
// representação, grupo, título, intenções), o bloco selecionado, as fontes que esta conta oferece e, na
// campanha, as etiquetas, as etapas, os modelos aprovados (nome e corpo) e o pedido já montado. Volta um
// plano de operações no MESMO vocabulário do app, já conferido pelo gateway contra o que foi mandado.
//
// O plano ainda passa pelo validador do app (`aplicarOperacoes`): o que ele recusa, e o que o gateway
// descartou, volta como mensagem. Qualquer falha (recusa do gateway, rede, prazo, resposta fora do
// formato) é uma exceção: quem chama (`interpretarPedido`) cai nas regras.

import { copilotoApi } from '@/components/copiloto/api'
import type { ContextoDoPedido, Interpretador, Plano } from './interpretador'
import { fontesDoPainel, type FonteDoPainel, type VisualDoBloco } from './painel/fontesDoPainel'
import {
  MAX_BLOCOS, MAX_PAINEIS, aplicarOperacoes, blocosDe, ehPeriodo, montarBloco,
  type IntencaoDePosicao, type Operacao, type TelaSpec,
} from './tela'
import {
  descreverQuando, interpretarPedidoDeCampanha, tipoDaCampanha,
  type PedidoDeCampanha, type PublicoDoPedido, type QuandoDaCampanha, type SecaoDaCampanha,
} from './campanha/pedidoDeCampanha'

export const VERSAO_DO_CONTRATO = 2
/** O gateway desiste em 12 s; aqui, um pouco mais, para a recusa dele chegar antes do nosso corte. */
export const PRAZO_DA_IA_MS = 15_000

/** Os limites da entrada do gateway: passar deles recusa o pedido inteiro, então o resumo já sai cortado. */
const LIMITES = { fontes: 80, etiquetas: 200, etapas: 100, modelos: 50, nome: 120, corpo: 1_024, objetivo: 200, palavras: 12, palavra: 30, titulo: 60 } as const
const ID = /^[\w:.-]{1,80}$/
const SECOES: SecaoDaCampanha[] = ['objetivo', 'publico', 'mensagem', 'quando', 'custo', 'revisao']
const INTENCOES: IntencaoDePosicao[] = ['destaque', 'topo', 'normal']

/** A IA não deu um plano que se possa usar: `interpretarPedido` cai nas regras. */
export class PlanoDaIAInvalido extends Error {}

type Bruto = Record<string, unknown>
const objeto = (v: unknown): v is Bruto => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const idValido = (v: unknown): v is string => typeof v === 'string' && ID.test(v)

// ─── O resumo da tela que vai ao gateway ─────────────────────────────────────

function resumoDoPainel(ctx: ContextoDoPedido) {
  const spec = ctx.spec
  const blocos = spec ? blocosDe(spec) : []
  const fontes = fontesDoPainel(ctx.catalogo).filter((f) => idValido(f.id)).slice(0, LIMITES.fontes)
  return {
    ...(spec ? {
      spec: {
        titulo: spec.titulo,
        periodo: spec.parametros.periodo,
        blocos: blocos.slice(0, MAX_BLOCOS).map((b) => ({
          id: b.id, fonte: b.fonte, visual: b.visual, grupo: b.grupo, titulo: b.titulo,
          ...(b.destaque ? { destaque: true } : {}), ...(b.topo ? { topo: true } : {}), ...(b.par ? { par: b.par } : {}),
        })),
      },
    } : {}),
    ...(ctx.selecionado && blocos.some((b) => b.id === ctx.selecionado) ? { selecionado: ctx.selecionado } : {}),
    fontes: fontes.map((f) => ({ id: f.id, nome: f.rotulo.slice(0, LIMITES.nome), grupo: f.grupo, visuais: Object.keys(f.visuais), deAgora: Boolean(f.deAgora) })),
    paineis: (ctx.titulosDosPaineis ?? []).filter((t) => t.trim()).slice(0, MAX_PAINEIS),
  }
}

const comNome = <T,>(itens: T[], id: (x: T) => string, nome: (x: T) => string, max: number) =>
  itens.filter((x) => idValido(id(x)) && nome(x).trim()).slice(0, max).map((x) => ({ id: id(x), nome: nome(x).trim().slice(0, LIMITES.nome) }))

function publicoParaOGateway(p: PublicoDoPedido) {
  if (p.tipo === 'sumidos') return { tipo: 'sumidos', dias: p.dias, diasDito: p.diasDito }
  if (p.tipo === 'filtro') return { tipo: 'filtro', etiquetas: p.etiquetas.map((e) => e.id), etapas: p.etapas.map((e) => e.key) }
  return { tipo: 'todos' }
}

function resumoDaCampanha(ctx: ContextoDoPedido) {
  const cat = ctx.campanha ?? { etiquetas: [], etapas: [], atual: null }
  const etiquetas = comNome(cat.etiquetas, (e) => e.id, (e) => e.name, LIMITES.etiquetas)
  const etapas = comNome(cat.etapas, (e) => e.key, (e) => e.label, LIMITES.etapas)
  const modelos = (cat.modelos ?? []).filter((m) => idValido(m.id) && m.name.trim() && m.body.trim()).slice(0, LIMITES.modelos)
    .map((m) => ({ id: m.id, nome: m.name.trim().slice(0, LIMITES.nome), corpo: m.body.trim().slice(0, LIMITES.corpo) }))
  const a = cat.atual
  // O público atual só vai se as etiquetas e etapas dele ainda estão na lista (o gateway recusa as que não estão).
  const daLista = !a || a.publico.tipo !== 'filtro'
    || (a.publico.etiquetas.every((e) => etiquetas.some((x) => x.id === e.id)) && a.publico.etapas.every((e) => etapas.some((x) => x.id === e.key)))
  return {
    etiquetas, etapas, modelos,
    ...(a && daLista ? {
      atual: {
        nome: a.nome.slice(0, LIMITES.titulo),
        objetivo: a.objetivo.slice(0, LIMITES.objetivo),
        publico: publicoParaOGateway(a.publico),
        assunto: a.assunto.filter((p) => p.length <= LIMITES.palavra).slice(0, LIMITES.palavras),
        quando: { pedido: a.quando.pedido, ...(a.quando.pedido === 'dia' ? { dia: a.quando.dia ?? 0 } : {}), ...(a.quando.hora !== undefined ? { hora: a.quando.hora } : {}) },
      },
    } : {}),
  }
}

/** O corpo do pedido ao gateway (exportado para o teste conferir que nenhum dado vai junto). */
export function corpoDoPedido(pedido: string, ctx: ContextoDoPedido) {
  return {
    versao: VERSAO_DO_CONTRATO,
    tela: ctx.tela,
    pedido: pedido.replace(/\s+/g, ' ').trim(),
    contexto: ctx.tela === 'dashboard' ? resumoDoPainel(ctx) : resumoDaCampanha(ctx),
  }
}

// ─── O plano que volta ───────────────────────────────────────────────────────

interface Envelope { operacoes: unknown[]; resposta: string; entendeu: boolean; faltou: string; descartadas: string[] }

function lerEnvelope(v: unknown): Envelope {
  if (!objeto(v) || v.versao !== VERSAO_DO_CONTRATO || typeof v.entendeu !== 'boolean' || !Array.isArray(v.operacoes)) {
    throw new PlanoDaIAInvalido('o plano do Copiloto veio fora do formato')
  }
  const descartadas = Array.isArray(v.descartadas) ? v.descartadas.map((d) => (objeto(d) ? texto(d.motivo, 200) : '')).filter(Boolean) : []
  return { operacoes: v.operacoes, resposta: texto(v.resposta, 400), entendeu: v.entendeu, faltou: texto(v.faltou, 200), descartadas }
}

const naoDeu = (motivos: string[]) => motivos.map((m) => `Não deu: ${m.replace(/\.$/, '')}.`)
const juntar = (...partes: Array<string | string[]>) => partes.flat().filter(Boolean).join(' ')

/** Uma operação do gateway → a do app (o bloco novo é montado pela fonte do registro do app). */
function operacaoDoApp(o: unknown, fontes: FonteDoPainel[], ctx: ContextoDoPedido): Operacao | string {
  if (!objeto(o)) return 'operação sem formato'
  const id = (v: unknown) => (typeof v === 'string' ? v : '')
  switch (o.op) {
    case 'criar_painel':
      return { op: 'criar_painel', painel: ctx.novoIdDePainel?.() ?? id(o.painel), titulo: texto(o.titulo, LIMITES.titulo), ...(ehPeriodo(o.periodo) ? { periodo: o.periodo } : {}) }
    case 'adicionar': {
      const b = objeto(o.bloco) ? o.bloco : {}
      const fonte = fontes.find((f) => f.id === b.fonte)
      if (!fonte) return `fonte fora do registro: ${id(b.fonte)}`
      const bloco = montarBloco(fonte, {
        id: id(b.id), visual: b.visual as VisualDoBloco,
        ...(typeof b.titulo === 'string' ? { titulo: texto(b.titulo, LIMITES.titulo) } : {}),
        ...(b.destaque === true ? { destaque: true } : {}), ...(b.topo === true ? { topo: true } : {}),
      })
      return bloco ? { op: 'adicionar', bloco } : `“${fonte.rotulo}” não se mostra assim`
    }
    case 'remover': return { op: 'remover', blocoId: id(o.blocoId) }
    case 'mover': return { op: 'mover', blocoId: id(o.blocoId), antesDe: typeof o.antesDe === 'string' ? o.antesDe : null }
    case 'trocar_visual': return { op: 'trocar_visual', blocoId: id(o.blocoId), visual: o.visual as VisualDoBloco }
    case 'posicionar':
      // O validador do app trata intenção desconhecida como "normal": aqui ela não passa.
      return INTENCOES.includes(o.intencao as IntencaoDePosicao) ? { op: 'posicionar', blocoId: id(o.blocoId), intencao: o.intencao as IntencaoDePosicao } : `intenção desconhecida: ${id(o.intencao)}`
    case 'lado_a_lado': return { op: 'lado_a_lado', blocoIds: Array.isArray(o.blocoIds) ? o.blocoIds.map(id) : [] }
    case 'renomear': return { op: 'renomear', alvo: id(o.alvo), titulo: texto(o.titulo, LIMITES.titulo) }
    case 'periodo': return ehPeriodo(o.periodo) ? { op: 'periodo', periodo: o.periodo } : 'período que o painel não tem (7, 30 ou 90 dias)'
    default: return `operação desconhecida: ${id(o.op)}`
  }
}

function planoDoPainel(e: Envelope, ctx: ContextoDoPedido): Plano {
  const fontes = fontesDoPainel(ctx.catalogo)
  const traduzidas = e.operacoes.map((o) => operacaoDoApp(o, fontes, ctx))
  const motivos = traduzidas.filter((o): o is string => typeof o === 'string')
  const ops = traduzidas.filter((o): o is Operacao => typeof o !== 'string')
  // O mesmo validador da edição por clique e das regras: o recusado sai do plano e o motivo vai na resposta.
  const base: TelaSpec | null = ops[0]?.op === 'criar_painel' ? null : ctx.spec
  const { recusadas } = aplicarOperacoes(base, ops)
  const fora = new Set(recusadas.map((r) => r.op))
  const avisos = naoDeu([...e.descartadas, ...motivos, ...recusadas.map((r) => r.motivo)])
  return { tipo: 'painel', operacoes: ops.filter((o) => !fora.has(o)), resposta: juntar(e.resposta, avisos), entendeu: true }
}

function publicoDoApp(o: Bruto, ctx: ContextoDoPedido): PublicoDoPedido | string {
  const p = objeto(o.publico) ? o.publico : {}
  if (p.tipo === 'todos') return { tipo: 'todos' }
  if (p.tipo === 'sumidos') {
    const dias = typeof p.dias === 'number' && Number.isInteger(p.dias) ? Math.max(1, Math.min(730, p.dias)) : 90
    return { tipo: 'sumidos', dias, diasDito: p.diasDito === true }
  }
  if (p.tipo !== 'filtro') return 'público sem tipo'
  const cat = ctx.campanha ?? { etiquetas: [], etapas: [] }
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  const etiquetas = ids(p.etiquetas).flatMap((id) => cat.etiquetas.filter((e) => e.id === id).map((e) => ({ id: e.id, nome: e.name })))
  const etapas = ids(p.etapas).flatMap((key) => cat.etapas.filter((e) => e.key === key).map((e) => ({ key: e.key, rotulo: e.label })))
  if (!etiquetas.length && !etapas.length) return 'público sem etiqueta nem etapa desta conta'
  return { tipo: 'filtro', etiquetas, etapas }
}

const QUANDO = ['hoje', 'amanha', 'semana', 'dia', 'livre'] as const

function quandoDoApp(o: Bruto): QuandoDaCampanha | string {
  const q = objeto(o.quando) ? o.quando : {}
  const pedido = QUANDO.find((x) => x === q.pedido)
  if (!pedido) return 'horário sem pedido'
  const dia = pedido === 'dia' && typeof q.dia === 'number' && q.dia >= 0 && q.dia <= 6 ? q.dia : undefined
  if (pedido === 'dia' && dia === undefined) return 'dia da semana inválido'
  const hora = typeof q.hora === 'number' && q.hora >= 0 && q.hora <= 23 ? q.hora : undefined
  return { pedido, ...(dia !== undefined ? { dia } : {}), hora, descricao: descreverQuando({ pedido, dia, hora }) }
}

function planoDaCampanha(e: Envelope, pedido: string, ctx: ContextoDoPedido): Plano {
  const cat = ctx.campanha ?? { etiquetas: [], etapas: [], atual: null }
  // Ajuste: parte do pedido atual. Campanha nova: parte da leitura das regras (o nome do mês, o texto), e a IA sobrescreve.
  const atual = cat.atual
  let p: PedidoDeCampanha = atual ?? interpretarPedidoDeCampanha(pedido, cat)!
  const mexidas = new Set<SecaoDaCampanha>()
  const motivos: string[] = []
  for (const o of e.operacoes) {
    if (!objeto(o)) { motivos.push('operação sem formato'); continue }
    switch (o.op) {
      case 'objetivo': {
        const objetivo = texto(o.objetivo, LIMITES.objetivo)
        if (objetivo) { p = { ...p, objetivo }; mexidas.add('objetivo') } else motivos.push('objetivo vazio')
        break
      }
      case 'publico': {
        const publico = publicoDoApp(o, ctx)
        if (typeof publico === 'string') { motivos.push(publico); break }
        p = { ...p, publico, tipo: tipoDaCampanha(publico) }
        mexidas.add('publico').add('custo')
        break
      }
      case 'assunto': {
        const palavras = Array.isArray(o.palavras) ? o.palavras.filter((x): x is string => typeof x === 'string' && x.length >= 3).slice(0, 8) : []
        if (palavras.length) { p = { ...p, assunto: palavras }; mexidas.add('mensagem') } else motivos.push('assunto sem palavras')
        break
      }
      case 'quando': {
        const quando = quandoDoApp(o)
        if (typeof quando === 'string') { motivos.push(quando); break }
        p = { ...p, quando, quandoDito: o.dito === true }
        mexidas.add('quando')
        break
      }
      case 'nome': {
        const nome = texto(o.nome, LIMITES.titulo)
        if (nome) { p = { ...p, nome }; mexidas.add('objetivo') } else motivos.push('nome vazio')
        break
      }
      default:
        motivos.push(`operação desconhecida: ${String(o.op)}`)
    }
  }
  const avisos = naoDeu([...e.descartadas, ...motivos])
  if (atual && !mexidas.size) return { tipo: 'nada', resposta: juntar(e.resposta || 'Nada mudou na campanha.', avisos), entendeu: false }
  const secoes = atual ? SECOES.filter((s) => mexidas.has(s) || s === 'revisao') : SECOES
  return { tipo: 'campanha', pedido: { ...p, texto: atual ? p.texto : pedido.trim() }, secoes, resposta: juntar(e.resposta, avisos), entendeu: true }
}

/** O plano do gateway → o plano do app. Fora do formato: `PlanoDaIAInvalido` (cai nas regras). */
export function planoDaIA(resposta: unknown, pedido: string, ctx: ContextoDoPedido): Plano {
  const e = lerEnvelope(resposta)
  if (!e.entendeu) return { tipo: 'nada', resposta: juntar(e.resposta || 'Não entendi esse pedido.', e.faltou ? `(${e.faltou.replace(/\.$/, '')}.)` : ''), entendeu: false }
  return ctx.tela === 'dashboard' ? planoDoPainel(e, ctx) : planoDaCampanha(e, pedido, ctx)
}

/** O encaixe do modelo Rápido: a mesma assinatura das regras. Falhou: lança (quem chama cai nas regras). */
export const interpretarPelaIA: Interpretador = async (pedido, ctx) => {
  const ctl = new AbortController()
  const relogio = setTimeout(() => ctl.abort(), PRAZO_DA_IA_MS)
  try {
    return planoDaIA(await copilotoApi.interpretarTela(corpoDoPedido(pedido, ctx), ctl.signal), pedido, ctx)
  } finally {
    clearTimeout(relogio)
  }
}
