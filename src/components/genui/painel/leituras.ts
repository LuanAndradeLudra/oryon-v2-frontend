// As leituras REAIS de cada bloco do painel (só leitura). Cada fonte lê o período do painel (7, 30 ou
// 90 dias, com o período anterior de mesma duração), e as leituras que vários blocos usam vão à rede
// uma vez só. Onde não há fonte, o bloco diz "sem dado" e por quê — nunca um número inventado. Nomes de
// contato sempre mascarados ("Luiz F.").
//
// Os números saem daqui; a descrição do painel (TelaSpec) só guarda a referência (fonte + representação).
// Na versão final isto mora no backend com a permissão de quem vê; aqui roda sobre as rotas do app.

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { api, dealsApi, pipelineAnalyticsApi, pipelinesApi } from '@/services/api'
import { getDefaultPipeline } from '@/lib/utils'
import { diaMenos, hojeEmBrasilia } from '@/lib/periodoDoPainel'
import type { MetasDoPainel } from '@/lib/metasDoPainel'
import { apoioDoNegocio, type MetricaDoServidor, type RespostaDasMetricas, type RespostaDoCatalogo } from '@/lib/metricasDoNegocio'
import type { Deal, HomeStats, Pipeline } from '@/types'
import type { HeatmapCell } from '@/types/dashboard'
import { mascararNome, reais, textoDaEspera } from '../regras'
import type { BlocoDoPainel as BlocoDaDirecao, ConteudoDoBloco, EstadoDoBloco } from '../direcoes/dados'
import {
  fraseDaLinha, fraseDaRosca, fraseDoComparativo, fraseDoMapa, fraseDoNumero, formatarNumero, variacaoVsAnterior,
  type FormatoDoNumero, type Sentido,
} from '../direcoes/variacao'
import { fonteDoBloco, type FonteDoPainel, type VisualDoBloco } from './fontesDoPainel'

export type { ConteudoDoBloco, EstadoDoBloco }

/** O que a leitura de um bloco devolve: o estado, o conteúdo para desenhar e as frases. */
export type LeituraDoBloco = Omit<BlocoDaDirecao, 'id' | 'grupo' | 'faixa' | 'titulo' | 'peso'>

export interface ContextoDeLeitura {
  /** A mesma leitura pedida por vários blocos vai à rede uma vez só. */
  umaVez<T>(chave: string, ler: () => Promise<T>): Promise<T>
  agora: Date
}

export function criarContextoDeLeitura(agora: () => Date = () => new Date()): ContextoDeLeitura {
  const memo = new Map<string, Promise<unknown>>()
  return {
    get agora() { return agora() },
    umaVez<T>(chave: string, ler: () => Promise<T>) {
      let p = memo.get(chave) as Promise<T> | undefined
      if (!p) { p = ler(); memo.set(chave, p) }
      return p
    },
  }
}

// ─── Ajudantes ───────────────────────────────────────────────────────────────

const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const statusDe = (e: unknown) => (e as { response?: { status?: number } })?.response?.status

type Lido<T> = { ok: true; dado: T } | { ok: false; semPermissao: boolean }

async function ler<T>(p: () => Promise<T>): Promise<Lido<T>> {
  try { return { ok: true, dado: await p() } } catch (e) { return { ok: false, semPermissao: statusDe(e) === 401 || statusDe(e) === 403 } }
}

const DIA = 86_400_000
const DDMM = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })

/** Os últimos `dias` dias de Brasília (hoje incluso) e os `dias` anteriores. */
export function janelasDoPeriodo(dias: number, agora = new Date()) {
  const hoje = hojeEmBrasilia(agora)
  return {
    atual: { from: diaMenos(hoje, dias - 1), to: hoje },
    anterior: { from: diaMenos(hoje, 2 * dias - 1), to: diaMenos(hoje, dias) },
  }
}

interface Textos { periodo: string; comparadoCom: string; vsOs: string }
const textos = (dias: number): Textos => ({ periodo: `últimos ${dias} dias`, comparadoCom: `aos ${dias} dias anteriores`, vsOs: `vs os ${dias} dias anteriores` })

const falhou = (l: { semPermissao: boolean }, fonte: string, titulo: string, quemVe = 'Seu papel não vê este número.'): LeituraDoBloco =>
  l.semPermissao
    ? { estado: 'sem_permissao', motivo: quemVe, frase: quemVe, fonte, passo: `${titulo}: seu papel não vê; deixei o aviso.` }
    : { estado: 'erro', motivo: 'Não foi possível ler agora.', frase: 'A leitura falhou; tente de novo em instantes.', fonte, passo: `${titulo}: a leitura falhou.` }

const semDado = (motivo: string, fonte: string, passo: string): LeituraDoBloco => ({ estado: 'sem_dado', motivo, frase: motivo, fonte, passo })

function numero(
  t: Textos, titulo: string, fonte: string, valor: number | null, anterior: number | null, formato: FormatoDoNumero, sentido: Sentido,
  extra: { detalhe?: string; semAnterior?: string; zero?: string; semDado?: string; meta?: Extract<ConteudoDoBloco, { tipo: 'numero' }>['meta'] } = {},
): LeituraDoBloco {
  if (valor === null) {
    const motivo = extra.semDado ?? 'O servidor não mandou este número para o período.'
    return semDado(motivo, fonte, `${titulo}: sem dado; deixei o motivo.`)
  }
  const v = variacaoVsAnterior(valor, anterior, formato, sentido, extra.semAnterior)
  const conteudo: ConteudoDoBloco = { tipo: 'numero', valor, anterior, formato, variacao: v, detalhe: extra.detalhe, meta: extra.meta }
  const comparacao = v.tipo === 'comparada' ? `, ${v.texto} ${t.vsOs}` : ''
  if (valor === 0 && extra.zero) return { estado: 'zero', motivo: extra.zero, frase: extra.zero, fonte, passo: `${titulo}: zero de verdade${comparacao}.`, conteudo }
  return { estado: 'ok', frase: fraseDoNumero(v, t.comparadoCom), fonte, passo: `Li ${titulo.toLowerCase()}: ${formatarNumero(valor, formato)}${comparacao}.`, conteudo }
}

// ─── As leituras de base (compartilhadas entre os blocos) ────────────────────

type StatsCru = HomeStats & Record<string, unknown>
interface FilaAgora { esperando: number; semDono: number; maiorEsperaMin: number | null }
type SnapshotCru = { heatmap?: HeatmapCell[]; handoffHeatmap?: HeatmapCell[] } | null
type Desfecho = { resolvedByAiOnly: number; resolvedWithTeam: number; archived: number; open: number }
type Origem = { operator: number; ai: number; rule: number; campaign: number }

const base = {
  stats: (ctx: ContextoDeLeitura, dias: number) => ctx.umaVez(`stats:${dias}`, () => ler(() =>
    api.get<StatsCru>('/home/stats', { params: { ...janelasDoPeriodo(dias, ctx.agora).atual, compare: 1 } }).then((r) => r.data))),
  statsAnterior: (ctx: ContextoDeLeitura, dias: number) => ctx.umaVez(`stats-ant:${dias}`, () => ler(() =>
    api.get<StatsCru>('/home/stats', { params: janelasDoPeriodo(dias, ctx.agora).anterior }).then((r) => r.data))),
  snapshot: (ctx: ContextoDeLeitura, dias: number) => ctx.umaVez(`snap:${dias}`, () => ler(() =>
    api.get<SnapshotCru>('/home/snapshot', { params: { ...janelasDoPeriodo(dias, ctx.agora).atual, compare: 1 } }).then((r) => r.data))),
  fila: (ctx: ContextoDeLeitura) => ctx.umaVez('fila', () => ler(() => api.get<FilaAgora>('/home/queue').then((r) => r.data))),
  metas: (ctx: ContextoDeLeitura) => ctx.umaVez('metas', () => ler(() => api.get<MetasDoPainel>('/home/goals').then((r) => r.data ?? {}))),
  funil: (ctx: ContextoDeLeitura) => ctx.umaVez('funil', () => ler(async (): Promise<{ funil: Pipeline; negocios: Deal[] } | null> => {
    const { data } = await pipelinesApi.list()
    const funil = getDefaultPipeline(Array.isArray(data) ? data : [])
    if (!funil) return null
    const negocios = await dealsApi.board(funil.id)
    return { funil, negocios: Array.isArray(negocios.data) ? negocios.data : [] }
  })),
  resumo: (ctx: ContextoDeLeitura) => ctx.umaVez('resumo-funis', () => ler(() => pipelineAnalyticsApi.summary().then((r) => (Array.isArray(r.data) ? r.data : [])))),
  catalogo: (ctx: ContextoDeLeitura) => ctx.umaVez('catalogo', () => ler(() => api.get<RespostaDoCatalogo>('/home/metrics/catalog').then((r) => r.data?.metricas ?? []))),
  metrica: (ctx: ContextoDeLeitura, chave: string, dias: number) => ctx.umaVez(`metrica:${chave}:${dias}`, () => ler(() =>
    api.get<RespostaDasMetricas>('/home/metrics', { params: { ...janelasDoPeriodo(dias, ctx.agora).atual, keys: chave } })
      .then((r) => (r.data?.metricas ?? []).find((m) => m.chave === chave) ?? null))),
}

/** A métrica de agendamentos do catálogo (a mesma do cartão do Dashboard), se a empresa tiver. */
async function metricaDeAgendamentos(ctx: ContextoDeLeitura, dias: number): Promise<Lido<MetricaDoServidor | null>> {
  const cat = await base.catalogo(ctx)
  if (!cat.ok) return cat
  const m = cat.dado.find((x) => x.chave === 'appointments_scheduled')
    ?? cat.dado.find((x) => x.unidade === 'count' && /agend/i.test(`${x.chave} ${x.rotulo}`) && !/cancel|confirm/i.test(`${x.chave} ${x.rotulo}`))
  if (!m) return { ok: true, dado: null }
  return base.metrica(ctx, m.chave, dias)
}

const desde = (d: Deal) => d.stageEnteredAt ?? d.updatedAt ?? d.createdAt

function paradosDoFunil(negocios: Deal[], agora: Date) {
  const limite = agora.getTime() - 7 * DIA
  return negocios
    .filter((d) => d.status === 'open')
    .filter((d) => { const x = desde(d); return x ? new Date(x).getTime() < limite : false })
    .sort((a, b) => String(desde(a) ?? '').localeCompare(String(desde(b) ?? '')))
}

// ─── Cada fonte ──────────────────────────────────────────────────────────────

type Leitor = (ctx: ContextoDeLeitura, dias: number, visual: VisualDoBloco, titulo: string, fonte: FonteDoPainel) => Promise<LeituraDoBloco>

/** Número que sai do /home/stats, com o período anterior do próprio /home/stats. */
const doStats = (
  campo: string, formato: FormatoDoNumero, sentido: Sentido, rotuloDaFonte: (t: Textos) => string,
  extra: (s: StatsCru, t: Textos) => Parameters<typeof numero>[7] = () => ({}),
): Leitor => async (ctx, dias, _v, titulo) => {
  const t = textos(dias)
  const fonte = rotuloDaFonte(t)
  const stats = await base.stats(ctx, dias)
  if (!stats.ok) return falhou(stats, fonte, titulo)
  const s = stats.dado
  const ant = (s.previousPeriod as { values?: Record<string, unknown> } | undefined)?.values ?? null
  return numero(t, titulo, fonte, n(s[campo]), n(ant?.[campo]), formato, sentido, {
    semAnterior: ant ? undefined : 'o servidor não mandou o período anterior',
    ...extra(s, t),
  })
}

const MOTIVO_DO_MAPA = 'O servidor não mandou a grade de horários.'

async function mapaOuBarras(ctx: ContextoDeLeitura, dias: number, visual: VisualDoBloco, titulo: string, campo: 'heatmap' | 'handoffHeatmap', oQue: { singular: string; plural: string }, fonte: string): Promise<LeituraDoBloco> {
  const snap = await base.snapshot(ctx, dias)
  if (!snap.ok) return falhou(snap, fonte, titulo)
  const celulas = Array.isArray(snap.dado?.[campo]) ? snap.dado![campo]! : null
  if (!celulas || !celulas.length) return semDado(campo === 'heatmap' ? MOTIVO_DO_MAPA : 'O servidor não mandou os horários dos repasses.', fonte, `${titulo}: sem a grade de horários.`)
  const total = celulas.reduce((t, c) => t + c.value, 0)
  const nada = `Nenhum${oQue.singular === 'mensagem' ? 'a' : ''} ${oQue.singular} nos últimos ${dias} dias.`
  if (visual === 'mapa') {
    if (!total) return { estado: 'zero', motivo: nada, frase: nada, fonte, passo: `${titulo}: nada no período.`, conteudo: { tipo: 'mapa', celulas } }
    return { estado: 'ok', frase: fraseDoMapa(celulas, oQue.singular), fonte, passo: `Cruzei ${total.toLocaleString('pt-BR')} ${oQue.plural} por dia e hora.`, conteudo: { tipo: 'mapa', celulas } }
  }
  const porHora = Array.from({ length: 24 }, (_, h) => ({ rotulo: `${h}h`, valor: celulas.filter((c) => c.hour === h).reduce((t, c) => t + c.value, 0) }))
  if (!total) return { estado: 'zero', motivo: nada, frase: nada, fonte, passo: `${titulo}: nada no período.`, conteudo: { tipo: 'barras', itens: porHora } }
  const pico = porHora.reduce((a, b) => (b.valor > a.valor ? b : a))
  const fora = porHora.filter((_, h) => h < 8 || h >= 18).reduce((t, i) => t + i.valor, 0)
  return {
    estado: 'ok',
    frase: `Mais ${oQue.plural} às ${pico.rotulo.replace('h', ' h')} (${pico.valor.toLocaleString('pt-BR')}); ${Math.round((fora / total) * 100)}% fora das 8 h às 18 h.`,
    fonte, passo: `Agrupei ${total.toLocaleString('pt-BR')} ${oQue.plural} por hora do dia.`, conteudo: { tipo: 'barras', itens: porHora },
  }
}

const LEITORES: Record<string, Leitor> = {
  conversas: doStats('newConversations', 'numero', 'maior_melhor', (t) => `Conversas, ${t.periodo}`, (s, t) => ({
    detalhe: n(s.reopenedConversations) !== null ? `${n(s.reopenedConversations)!.toLocaleString('pt-BR')} reabertas` : undefined,
    zero: `Nenhuma conversa nova nos ${t.periodo}.`,
  })),
  resolvidas: doStats('resolvedInPeriod', 'numero', 'maior_melhor', (t) => `Conversas resolvidas, ${t.periodo}`, (_s, t) => ({
    semDado: 'O servidor não mandou as resoluções do período.',
    zero: `Nenhuma conversa resolvida nos ${t.periodo}.`,
  })),
  contatos_novos: doStats('newContactsInPeriod', 'numero', 'maior_melhor', (t) => `Contatos, ${t.periodo}`, (_s, t) => ({
    semDado: 'O servidor não mandou os contatos novos do período.',
    zero: `Nenhum contato novo nos ${t.periodo}.`,
  })),
  ia: doStats('botDeflectionRate', 'percentual', 'maior_melhor', (t) => `Conversas resolvidas, ${t.periodo}`, (s) => ({
    semDado: 'Nenhuma conversa resolvida no período: não há taxa para calcular.',
    detalhe: n(s.botResolved) !== null ? `${n(s.botResolved)!.toLocaleString('pt-BR')} conversas sem pessoa` : undefined,
  })),
  repasses: doStats('handoffsCount', 'numero', 'neutro', (t) => `Conversas, ${t.periodo}`, (s) => ({
    detalhe: n(s.handoffRate) !== null ? `${formatarNumero(n(s.handoffRate)!, 'percentual')} dos atendimentos iniciados` : undefined,
    zero: 'A IA não passou nenhuma conversa para a equipe.',
  })),

  tempo: async (ctx, dias, _v, titulo) => {
    const [r, metas] = await Promise.all([
      doStats('medianResponseSeconds', 'segundos', 'menor_melhor', (t) => `Conversas, mediana dos ${t.periodo}`, () => ({
        semDado: 'Nenhuma resposta registrada no período: não há tempo para medir.',
        detalhe: 'mediana da 1ª resposta',
      }))(ctx, dias, 'numero', titulo, null as unknown as FonteDoPainel),
      base.metas(ctx),
    ])
    const metaMin = metas.ok ? n(metas.dado.tempoRespostaMin) : null
    if (metaMin && r.conteudo?.tipo === 'numero') {
      const tempo = r.conteudo.valor
      r.conteudo = { ...r.conteudo, meta: { alvo: metaMin * 60, progresso: Math.min(1, (metaMin * 60) / Math.max(tempo, 1)), atingida: tempo <= metaMin * 60, texto: `meta: até ${textoDaEspera(metaMin)}` } }
    }
    return r
  },

  creditos: async (ctx, dias, _v, titulo) => {
    const t = textos(dias)
    const fonte = `Consumo da empresa, ${t.periodo}`
    const quemVe = 'Só a gestão da empresa vê o consumo de créditos.'
    const stats = await base.stats(ctx, dias)
    if (!stats.ok) return falhou(stats, fonte, titulo, quemVe)
    if (stats.dado.escopo === 'minhas') return { estado: 'sem_permissao', motivo: quemVe, frase: quemVe, fonte, passo: `${titulo}: o seu papel não vê; deixei o aviso.` }
    return doStats('aiCreditsConsumed', 'numero', 'neutro', () => fonte, () => ({
      semDado: 'O servidor não mandou o consumo de créditos.', zero: 'Nenhum crédito de IA usado no período.',
    }))(ctx, dias, 'numero', titulo, null as unknown as FonteDoPainel)
  },

  fila: async (ctx, _dias, _v, titulo) => {
    const fonte = 'Fila de conversas, agora'
    const fila = await base.fila(ctx)
    if (!fila.ok) return falhou(fila, fonte, titulo)
    const f = fila.dado
    return numero(textos(_dias), titulo, fonte, n(f.esperando) ?? 0, null, 'numero', 'menor_melhor', {
      semAnterior: 'retrato de agora: a fila não tem período anterior',
      detalhe: [`${(f.semDono ?? 0).toLocaleString('pt-BR')} sem dono`, typeof f.maiorEsperaMin === 'number' ? `a mais antiga há ${textoDaEspera(f.maiorEsperaMin)}` : null].filter(Boolean).join(' · '),
      zero: 'Ninguém esperando resposta agora.',
    })
  },

  mensagens: (ctx, dias, visual, titulo) => mapaOuBarras(ctx, dias, visual, titulo, 'heatmap', { singular: 'mensagem', plural: 'mensagens' }, `Mensagens recebidas, últimos ${dias} dias (horário de Brasília)`),
  horas_repasse: (ctx, dias, visual, titulo) => mapaOuBarras(ctx, dias, visual, titulo, 'handoffHeatmap', { singular: 'repasse', plural: 'repasses' }, `Repasses da IA, últimos ${dias} dias (horário de Brasília)`),

  metas: async (ctx, dias, _v, titulo) => {
    const t = textos(dias)
    const fonte = `Metas da empresa e conversas, ${t.periodo}`
    const [metas, stats] = await Promise.all([base.metas(ctx), base.stats(ctx, dias)])
    if (!metas.ok) return falhou(metas, fonte, titulo)
    const m = metas.dado
    const s = stats.ok ? stats.dado : null
    const itens: Extract<ConteudoDoBloco, { tipo: 'metas' }>['itens'] = []
    const menor = (rotulo: string, seg: number | null, metaMin: number | null | undefined) => {
      if (typeof metaMin !== 'number' || metaMin <= 0 || seg === null) return
      itens.push({ rotulo, valorTexto: formatarNumero(seg, 'segundos'), metaTexto: `até ${textoDaEspera(metaMin)}`, progresso: Math.min(1, (metaMin * 60) / Math.max(seg, 1)), atingida: seg <= metaMin * 60 })
    }
    const maior = (rotulo: string, pct: number | null, metaPct: number | null | undefined) => {
      if (typeof metaPct !== 'number' || metaPct <= 0 || pct === null) return
      itens.push({ rotulo, valorTexto: formatarNumero(pct, 'percentual'), metaTexto: `${metaPct.toLocaleString('pt-BR')}% ou mais`, progresso: Math.min(1, pct / metaPct), atingida: pct >= metaPct })
    }
    menor('Tempo de resposta', s ? n(s.medianResponseSeconds) : null, m.tempoRespostaMin)
    menor('1ª resposta de pessoa', s ? n(s.humanFirstResponseMedianSeconds) : null, m.primeiraRespostaHumanaMin)
    maior('Resolvidas pela IA', s ? n(s.botDeflectionRate) : null, m.resolucaoIA)
    maior('Taxa de resolução', s ? n(s.attendanceResolutionRate) ?? n(s.resolutionRate) : null, m.taxaResolucao)
    if (!itens.length) {
      const algumaMeta = Object.values(m).some((v) => typeof v === 'number')
      const motivo = algumaMeta ? 'As metas definidas não têm número neste período.' : 'A empresa ainda não definiu metas. Elas se definem no Dashboard, em Personalizar.'
      return semDado(motivo, fonte, 'Metas: nenhuma meta com número; deixei o motivo.')
    }
    const ok = itens.filter((i) => i.atingida).length
    return { estado: 'ok', frase: `${ok} de ${itens.length} ${itens.length === 1 ? 'meta atingida' : 'metas atingidas'} no período.`, fonte, passo: `Comparei ${itens.length} ${itens.length === 1 ? 'meta' : 'metas'} com o período: ${ok} no alvo.`, conteudo: { tipo: 'metas', itens } }
  },

  agendamentos: async (ctx, dias, visual, titulo) => {
    const t = textos(dias)
    const lida = await metricaDeAgendamentos(ctx, dias)
    const metrica = lida.ok ? lida.dado : null
    if (visual === 'linha') {
      const fonte = `Métrica de agendamentos, ${t.periodo}`
      if (!lida.ok) return falhou(lida, fonte, titulo)
      const pontos = (metrica?.serie?.pontos ?? []).filter((p) => p.valor !== null)
      if (pontos.length >= 2) {
        const serie = pontos.map((p) => ({ rotulo: DDMM.format(new Date(`${p.data.slice(0, 10)}T12:00:00Z`)), valor: p.valor ?? 0 }))
        return { estado: 'ok', frase: fraseDaLinha(serie, 'agendamentos'), fonte, passo: `Tracei ${serie.length} ${metrica?.serie?.granularidade === 'semana' ? 'semanas' : 'dias'} de agendamentos.`, conteudo: { tipo: 'linha', pontos: serie } }
      }
      return semDado(metrica
        ? 'A métrica de agendamentos não trouxe série por dia neste período.'
        : 'Não há série diária de agendamentos: nenhuma métrica de agendamentos está publicada no catálogo desta empresa.', fonte, 'Linha de agendamentos: sem série por dia; deixei o motivo.')
    }
    const fonte = `Agenda, ${t.periodo}`
    if (metrica && (metrica.estado === 'erro' || metrica.estado === 'tempo_esgotado')) {
      const motivo = apoioDoNegocio(metrica) ?? 'Não foi possível calcular agora.'
      return { estado: 'erro', motivo, frase: 'A leitura falhou.', fonte, passo: 'Agendamentos: a métrica falhou agora.' }
    }
    if (metrica) {
      return numero(t, titulo, fonte, n(metrica.valor), metrica.comparavel ? n(metrica.anterior) : null, 'numero', 'maior_melhor', {
        semAnterior: 'a métrica não tem período anterior comparável',
        semDado: apoioDoNegocio(metrica) ?? 'A métrica de agendamentos não tem dado neste período.',
        zero: `Nenhum agendamento nos ${t.periodo}.`,
      })
    }
    const [stats, statsAnt] = await Promise.all([base.stats(ctx, dias), base.statsAnterior(ctx, dias)])
    if (!stats.ok) return falhou(stats, fonte, titulo)
    const s = stats.dado
    return numero(t, titulo, fonte, n(s.appointmentsScheduled), statsAnt.ok ? n(statsAnt.dado.appointmentsScheduled) : null, 'numero', 'maior_melhor', {
      semDado: s.escopo === 'minhas' ? 'Agendamentos são números da empresa; o seu papel vê só as suas conversas.' : 'A agenda não mandou agendamentos para o período.',
      detalhe: n(s.appointmentsConfirmed) !== null ? `${n(s.appointmentsConfirmed)!.toLocaleString('pt-BR')} confirmados · ${(n(s.appointmentsCancelled) ?? 0).toLocaleString('pt-BR')} cancelados` : undefined,
      zero: `Nenhum agendamento nos ${t.periodo}.`,
    })
  },

  valor: async (ctx, dias, _v, titulo) => {
    const [funil, resumo] = await Promise.all([base.funil(ctx), base.resumo(ctx)])
    const pad = funil.ok ? funil.dado : null
    const fonte = pad ? `Funil “${pad.funil.name}”, agora` : 'Funil padrão, agora'
    if (!resumo.ok) return falhou(resumo, fonte, titulo)
    const doPadrao = pad ? resumo.dado.find((p) => p.pipelineId === pad.funil.id) : resumo.dado.find((p) => p.isDefault)
    return numero(textos(dias), titulo, fonte, doPadrao ? doPadrao.open.amountCents / 100 : null, null, 'reais', 'maior_melhor', {
      semAnterior: 'retrato de agora: o funil não guarda o valor de antes',
      semDado: 'A empresa ainda não tem funil padrão.',
      detalhe: doPadrao ? `${doPadrao.open.count.toLocaleString('pt-BR')} ${doPadrao.open.count === 1 ? 'negócio aberto' : 'negócios abertos'}` : undefined,
      zero: 'Nenhum valor em aberto no funil padrão.',
    })
  },

  parados: async (ctx, dias, visual, titulo) => {
    const funil = await base.funil(ctx)
    const pad = funil.ok ? funil.dado : null
    const fonte = pad ? `Funil “${pad.funil.name}”, agora` : 'Funil padrão, agora'
    if (!funil.ok) return falhou(funil, fonte, titulo)
    if (!pad) return semDado('A empresa ainda não tem funil padrão.', fonte, `${titulo}: a empresa não tem funil padrão.`)
    const agora = ctx.agora
    const parados = paradosDoFunil(pad.negocios, agora)
    if (visual === 'tabela') {
      if (!parados.length) { const m = 'Nenhum negócio parado há 7 dias ou mais.'; return { estado: 'zero', motivo: m, frase: m, fonte, passo: 'Tabela de parados: nenhum parado.' } }
      const etapa = new Map(pad.funil.stages.map((e) => [e.id, e.label]))
      const diasParado = (d: Deal) => Math.floor((agora.getTime() - new Date(desde(d) ?? agora).getTime()) / DIA)
      return {
        estado: 'ok',
        frase: `O mais antigo está parado há ${diasParado(parados[0])} dias, em ${etapa.get(parados[0].stageId) ?? 'uma etapa'}.`,
        fonte,
        passo: `Listei os ${Math.min(6, parados.length)} parados mais antigos (de ${parados.length}).`,
        conteudo: {
          tipo: 'tabela', colunas: ['Contato', 'Etapa', 'Valor', 'Parado há'], total: parados.length,
          linhas: parados.slice(0, 6).map((d) => ({ id: d.id, celulas: [d.contact?.displayName ? mascararNome(d.contact.displayName) : 'Sem contato', etapa.get(d.stageId) ?? '—', d.amountCents ? reais(d.amountCents) : '—', `${diasParado(d)} dias`] })),
        },
      }
    }
    const soma = parados.reduce((t, d) => t + (d.amountCents || 0), 0)
    return numero(textos(dias), titulo, fonte, parados.length, null, 'numero', 'menor_melhor', {
      semAnterior: 'retrato de agora: parados há 7 dias ou mais',
      detalhe: soma ? `${reais(soma)} parados há 7+ dias` : 'há 7 dias ou mais na mesma etapa',
      zero: 'Nenhum negócio parado há 7 dias ou mais.',
    })
  },

  funil: async (ctx, _dias, visual, titulo) => {
    const funil = await base.funil(ctx)
    const pad = funil.ok ? funil.dado : null
    const fonte = pad ? `Funil “${pad.funil.name}”, agora` : 'Funil padrão, agora'
    if (!funil.ok) return falhou(funil, fonte, titulo)
    if (!pad) return semDado('A empresa ainda não tem funil padrão.', fonte, 'Funil: a empresa não tem funil padrão.')
    const abertos = pad.negocios.filter((d) => d.status === 'open')
    const etapas = pad.funil.stages.filter((e) => !e.isWon && !e.isLost).sort((a, b) => a.order - b.order)
    const fatias = etapas.map((e) => {
      const da = abertos.filter((d) => d.stageId === e.id)
      const soma = da.reduce((t, d) => t + (d.amountCents || 0), 0)
      return { rotulo: e.label, valor: da.length, detalhe: soma ? reais(soma) : undefined }
    }).filter((f) => f.valor > 0)
    if (!fatias.length) { const m = `Nenhum negócio aberto em “${pad.funil.name}”.`; return { estado: 'zero', motivo: m, frase: m, fonte, passo: 'Funil: nenhum negócio aberto.' } }
    const frase = fraseDaRosca(fatias, 'negócios abertos')
    const passo = `Separei ${abertos.length} negócios abertos em ${fatias.length} etapas.`
    if (visual === 'barras') return { estado: 'ok', frase, fonte, passo, conteudo: { tipo: 'comparativo', itens: fatias.map((f) => ({ rotulo: f.rotulo, atual: f.valor, anterior: null })) } }
    return { estado: 'ok', frase, fonte, passo, conteudo: { tipo: 'rosca', fatias } }
  },

  desfecho: async (ctx, dias, visual, titulo) => {
    const t = textos(dias)
    const fonte = `Atendimentos, ${t.periodo} e os ${dias} anteriores`
    const stats = await base.stats(ctx, dias)
    if (!stats.ok) return falhou(stats, fonte, titulo)
    const s = stats.dado
    const ant = (s.previousPeriod as { values?: Record<string, unknown> } | undefined)?.values ?? null
    const d = (s.attendanceOutcome ?? null) as Desfecho | null
    const dAnt = (ant?.attendanceOutcome ?? null) as Desfecho | null
    if (!d) return semDado('O servidor não mandou como terminaram os atendimentos.', fonte, 'Desfecho dos atendimentos: sem dado.')
    const itens = [
      { rotulo: 'Só a IA resolveu', atual: d.resolvedByAiOnly, anterior: dAnt?.resolvedByAiOnly ?? null },
      { rotulo: 'A equipe entrou', atual: d.resolvedWithTeam, anterior: dAnt?.resolvedWithTeam ?? null },
      { rotulo: 'Arquivados', atual: d.archived, anterior: dAnt?.archived ?? null },
      { rotulo: 'Ainda abertos', atual: d.open, anterior: dAnt?.open ?? null },
    ]
    const total = itens.reduce((x, i) => x + i.atual, 0)
    if (!total) return { estado: 'zero', motivo: 'Nenhum atendimento no período.', frase: 'Nenhum atendimento no período.', fonte, passo: 'Desfecho: nenhum atendimento.', conteudo: { tipo: 'comparativo', itens } }
    const passo = `Comparei como terminaram ${total.toLocaleString('pt-BR')} atendimentos com o período anterior.`
    if (visual === 'rosca') return { estado: 'ok', frase: fraseDaRosca(itens.map((i) => ({ rotulo: i.rotulo, valor: i.atual })), 'atendimentos'), fonte, passo, conteudo: { tipo: 'rosca', fatias: itens.map((i) => ({ rotulo: i.rotulo, valor: i.atual })).filter((f) => f.valor > 0) } }
    return { estado: 'ok', frase: fraseDoComparativo(itens), fonte, passo, conteudo: { tipo: 'comparativo', itens } }
  },

  origem: async (ctx, dias, visual, titulo) => {
    const t = textos(dias)
    const fonte = `Mensagens enviadas, ${t.periodo}`
    const stats = await base.stats(ctx, dias)
    if (!stats.ok) return falhou(stats, fonte, titulo)
    const s = stats.dado
    const ant = (s.previousPeriod as { values?: Record<string, unknown> } | undefined)?.values ?? null
    const o = (s.messagesSentBy ?? null) as Origem | null
    const oAnt = (ant?.messagesSentBy ?? null) as Origem | null
    if (!o) return semDado('O servidor não mandou quem enviou as mensagens.', fonte, 'Quem respondeu: sem dado.')
    const itens = [
      { rotulo: 'Equipe', atual: o.operator, anterior: oAnt?.operator ?? null },
      { rotulo: 'IA', atual: o.ai, anterior: oAnt?.ai ?? null },
      { rotulo: 'Regras automáticas', atual: o.rule, anterior: oAnt?.rule ?? null },
      { rotulo: 'Campanhas', atual: o.campaign, anterior: oAnt?.campaign ?? null },
    ]
    const total = itens.reduce((x, i) => x + i.atual, 0)
    if (!total) { const m = `Nenhuma mensagem enviada nos ${t.periodo}.`; return { estado: 'zero', motivo: m, frase: m, fonte, passo: 'Quem respondeu: nenhuma mensagem.' } }
    const maior = itens.reduce((a, b) => (b.atual > a.atual ? b : a))
    const frase = `${maior.rotulo}: ${Math.round((maior.atual / total) * 100)}% das ${total.toLocaleString('pt-BR')} mensagens enviadas.`
    const passo = `Separei ${total.toLocaleString('pt-BR')} mensagens enviadas por quem respondeu.`
    if (visual === 'comparativo') return { estado: 'ok', frase, fonte, passo, conteudo: { tipo: 'comparativo', itens } }
    return { estado: 'ok', frase, fonte, passo, conteudo: { tipo: 'rosca', fatias: itens.map((i) => ({ rotulo: i.rotulo, valor: i.atual })).filter((f) => f.valor > 0) } }
  },
}

const FORMATO_DA_UNIDADE: Record<string, FormatoDoNumero> = { count: 'numero', percent: 'percentual', currency: 'reais' }
const naUnidade = (unidade: string, v: number | null | undefined) => (typeof v === 'number' ? (unidade === 'currency' ? v / 100 : v) : null)

/** As métricas do catálogo da empresa (número e linha por dia). */
const lerMetrica: Leitor = async (ctx, dias, visual, titulo, f) => {
  const t = textos(dias)
  const chave = f.args?.chave ?? ''
  const fonte = `Métrica “${f.rotulo}”, ${t.periodo}`
  const lida = await base.metrica(ctx, chave, dias)
  if (!lida.ok) return falhou(lida, fonte, titulo)
  const m = lida.dado
  if (!m) return semDado(`A métrica “${f.rotulo}” não está publicada para esta empresa.`, fonte, `${titulo}: métrica não publicada.`)
  if (m.estado === 'erro' || m.estado === 'tempo_esgotado') return { estado: 'erro', motivo: apoioDoNegocio(m) ?? 'Não foi possível calcular agora.', frase: 'A leitura falhou.', fonte, passo: `${titulo}: a métrica falhou agora.` }
  const formato = FORMATO_DA_UNIDADE[m.unidade] ?? 'numero'
  if (visual === 'linha') {
    const pontos = (m.serie?.pontos ?? []).filter((p) => p.valor !== null)
    if (pontos.length < 2) return semDado(`“${f.rotulo}” não trouxe série por dia neste período.`, fonte, `${titulo}: sem série por dia.`)
    const serie = pontos.map((p) => ({ rotulo: DDMM.format(new Date(`${p.data.slice(0, 10)}T12:00:00Z`)), valor: naUnidade(m.unidade, p.valor) ?? 0 }))
    return { estado: 'ok', frase: fraseDaLinha(serie, f.rotulo.toLowerCase()), fonte, passo: `Tracei ${serie.length} pontos de ${f.rotulo.toLowerCase()}.`, conteudo: { tipo: 'linha', pontos: serie } }
  }
  return numero(t, titulo, fonte, naUnidade(m.unidade, m.valor), m.comparavel ? naUnidade(m.unidade, m.anterior) : null, formato, 'maior_melhor', {
    semAnterior: 'a métrica não tem período anterior comparável',
    semDado: apoioDoNegocio(m) ?? `“${f.rotulo}” não tem dado neste período.`,
  })
}

/** Lê um bloco. Nunca rejeita: uma falha vira o estado "erro" com o motivo. */
export async function lerBloco(b: { fonte: string; visual: VisualDoBloco; titulo: string; args?: Record<string, string> }, dias: number, ctx: ContextoDeLeitura): Promise<LeituraDoBloco> {
  const f = fonteDoBloco(b)
  if (!f) return semDado('Esta leitura não está no registro.', 'Registro de leituras', `${b.titulo}: leitura fora do registro.`)
  const leitor = f.id.startsWith('metrica:') ? lerMetrica : LEITORES[f.id]
  if (!leitor) return semDado('Esta leitura não está no registro.', 'Registro de leituras', `${b.titulo}: leitura fora do registro.`)
  try {
    return await leitor(ctx, dias, b.visual, b.titulo, f)
  } catch (e) {
    return falhou({ semPermissao: statusDe(e) === 401 || statusDe(e) === 403 }, f.rotulo, b.titulo)
  }
}

// ─── O cache das leituras (compartilhado por todos os painéis abertos) ───────

/** A chave de uma leitura: a mesma fonte, representação e período dão o mesmo dado. */
export const chaveDaLeitura = (b: { fonte: string; visual: VisualDoBloco; args?: Record<string, string> }, dias: number) =>
  `${b.fonte}|${b.visual}|${dias}|${b.args?.chave ?? ''}`

/**
 * As leituras guardadas por chave. `ler` devolve a promessa da leitura (a mesma para quem pedir de novo):
 * o Copiloto espera por ela para dar o passo por concluído; a tela assina as mudanças.
 */
export class CacheDeLeituras {
  private feitas = new Map<string, LeituraDoBloco>()
  private emCurso = new Map<string, Promise<LeituraDoBloco>>()
  private ouvintes = new Set<() => void>()
  private ctx: ContextoDeLeitura
  private versao = 0
  private readonly leitor: typeof lerBloco
  private readonly novoContexto: () => ContextoDeLeitura

  constructor(leitor: typeof lerBloco = lerBloco, novoContexto: () => ContextoDeLeitura = () => criarContextoDeLeitura()) {
    this.leitor = leitor
    this.novoContexto = novoContexto
    this.ctx = novoContexto()
  }

  obter = (chave: string) => this.feitas.get(chave)

  ler(b: Parameters<typeof lerBloco>[0], dias: number): Promise<LeituraDoBloco> {
    const chave = chaveDaLeitura(b, dias)
    const pronta = this.feitas.get(chave)
    if (pronta) return Promise.resolve(pronta)
    const atual = this.emCurso.get(chave)
    if (atual) return atual
    const versao = this.versao
    const p = this.leitor(b, dias, this.ctx).then((r) => {
      if (versao === this.versao) {
        this.feitas.set(chave, r)
        this.emCurso.delete(chave)
        this.avisar()
      }
      return r
    })
    this.emCurso.set(chave, p)
    return p
  }

  /** Esquece tudo e relê ao vivo (o botão "Atualizar"). */
  limpar() {
    this.versao++
    this.feitas.clear()
    this.emCurso.clear()
    this.ctx = this.novoContexto()
    this.avisar()
  }

  assinar = (f: () => void) => { this.ouvintes.add(f); return () => { this.ouvintes.delete(f) } }
  retrato = () => this.versaoDosDados
  private versaoDosDados = 0
  private avisar() { this.versaoDosDados++; for (const f of this.ouvintes) f() }
}

/** As leituras dos blocos de uma descrição: o estado de cada um (undefined = lendo). */
export function useLeituras(cache: CacheDeLeituras, blocos: Array<{ id: string; fonte: string; visual: VisualDoBloco; titulo: string; args?: Record<string, string> }>, dias: number) {
  const versao = useSyncExternalStore(cache.assinar, cache.retrato, cache.retrato)
  const chaves = blocos.map((b) => chaveDaLeitura(b, dias)).join('\n')
  useEffect(() => {
    for (const b of blocos) void cache.ler(b, dias)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, chaves, dias, versao])
  return useMemo(() => {
    const r: Record<string, LeituraDoBloco | undefined> = {}
    for (const b of blocos) r[b.id] = cache.obter(chaveDaLeitura(b, dias))
    return r
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, chaves, dias, versao])
}
