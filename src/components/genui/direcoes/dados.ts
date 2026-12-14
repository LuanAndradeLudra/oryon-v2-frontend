// As leituras REAIS das direções visuais (só leitura). O painel "Meu dia" lê o período dos últimos DIAS dias
// com o período anterior de mesma duração (`compare=1`), a fila de agora, as metas, o catálogo de
// métricas e o funil padrão. Onde não há fonte, o bloco diz "sem dado" e por quê — nunca um número
// inventado. Nomes de contato sempre mascarados ("Luiz F.").

import { api, campaignsApi, contactsApi, dealsApi, pipelineAnalyticsApi, pipelinesApi, templatesApi } from '@/services/api'
import { regrasDaEmpresaApi, textoDaJanela } from '@/components/copiloto/regrasDaEmpresa'
import { getDefaultPipeline } from '@/lib/utils'
import { diaMenos, hojeEmBrasilia } from '@/lib/periodoDoPainel'
import type { MetasDoPainel } from '@/lib/metasDoPainel'
import { apoioDoNegocio, type MetricaDoServidor, type RespostaDasMetricas, type RespostaDoCatalogo } from '@/lib/metricasDoNegocio'
import type { Contact, Deal, HomeStats, Pipeline, WhatsAppTemplate } from '@/types'
import type { HeatmapCell } from '@/types/dashboard'
import { dataHoraDeBrasilia, escolherModelo, mascararNome, mascararTelefone, proporHorario, reais, textoDaEspera } from '../regras'
import type { Faixa } from './layout'
import {
  fraseDaLinha, fraseDaRosca, fraseDoComparativo, fraseDoMapa, fraseDoNumero, formatarNumero, variacaoVsAnterior,
  type FormatoDoNumero, type Sentido, type Variacao,
} from './variacao'

// ─── Modelo ──────────────────────────────────────────────────────────────────

/** Os três estados distintos do §16 (zero, sem dado com motivo, sem permissão), mais o ok e a falha de leitura. */
export type EstadoDoBloco = 'ok' | 'zero' | 'sem_dado' | 'sem_permissao' | 'erro'

export type ConteudoDoBloco =
  | { tipo: 'numero'; valor: number; anterior: number | null; formato: FormatoDoNumero; variacao: Variacao; detalhe?: string; meta?: { alvo: number; progresso: number; atingida: boolean; texto: string } }
  | { tipo: 'mapa'; celulas: HeatmapCell[] }
  | { tipo: 'linha'; pontos: Array<{ rotulo: string; valor: number }> }
  | { tipo: 'rosca'; fatias: Array<{ rotulo: string; valor: number; detalhe?: string }> }
  | { tipo: 'tabela'; colunas: string[]; linhas: Array<{ id: string; celulas: string[] }>; total: number }
  | { tipo: 'comparativo'; itens: Array<{ rotulo: string; atual: number; anterior: number | null }> }
  | { tipo: 'metas'; itens: Array<{ rotulo: string; valorTexto: string; metaTexto: string; progresso: number; atingida: boolean }> }
  | { tipo: 'barras'; itens: Array<{ rotulo: string; valor: number }> }

export interface BlocoDoPainel {
  id: string
  grupo: 'atendimento' | 'agenda' | 'ia'
  faixa: Faixa
  peso?: number
  titulo: string
  estado: EstadoDoBloco
  /** Zero, sem dado, sem permissão ou erro: o porquê em linguagem de gente. */
  motivo?: string
  /** Uma frase de destaque por bloco (regra sobre os números; sem IA nesta rodada). */
  frase: string
  /** Proveniência legível ("Conversas, agora"). */
  fonte: string
  /** O que o Copiloto diz no painel lateral quando conclui este bloco. */
  passo: string
  conteudo?: ConteudoDoBloco
}

export const GRUPOS = [
  { id: 'atendimento', titulo: 'Atendimento', descricao: 'Quem chegou, quanto esperou e quando a procura aperta.' },
  { id: 'agenda', titulo: 'Agenda e vendas', descricao: 'O que virou agendamento e os negócios que pedem empurrão.' },
  { id: 'ia', titulo: 'IA', descricao: 'O que a IA resolveu sozinha e quando ela chama a equipe.' },
] as const

// Janela da prévia: 30 dias (a conta da homologação tem pouco movimento numa semana só).
export const DIAS = 30
export const PERIODO = { rotulo: `Últimos ${DIAS} dias`, comparadoCom: `aos ${DIAS} dias anteriores` }

// ─── Ajudantes ───────────────────────────────────────────────────────────────

const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const status = (e: unknown) => (e as { response?: { status?: number } })?.response?.status

/** O resultado de uma leitura: o dado, ou o motivo de não ter (403 vira "sem permissão"). */
type Lido<T> = { ok: true; dado: T } | { ok: false; semPermissao: boolean }

async function ler<T>(p: Promise<T>): Promise<Lido<T>> {
  try {
    return { ok: true, dado: await p }
  } catch (e) {
    return { ok: false, semPermissao: status(e) === 403 }
  }
}

const falhou = (l: { semPermissao: boolean }, base: Pick<BlocoDoPainel, 'id' | 'grupo' | 'faixa' | 'titulo' | 'fonte' | 'peso'>, quemVe = 'Seu papel não vê este número.'): BlocoDoPainel =>
  l.semPermissao
    ? { ...base, estado: 'sem_permissao', motivo: quemVe, frase: quemVe, passo: `${base.titulo}: seu papel não vê, deixei o aviso.` }
    : { ...base, estado: 'erro', motivo: 'Não foi possível ler agora.', frase: 'A leitura falhou; tente de novo em instantes.', passo: `${base.titulo}: a leitura falhou.` }

function numero(
  base: Pick<BlocoDoPainel, 'id' | 'grupo' | 'titulo' | 'fonte'>,
  valor: number | null,
  anterior: number | null,
  formato: FormatoDoNumero,
  sentido: Sentido,
  extra: { detalhe?: string; semAnterior?: string; zero?: string; semDado?: string; meta?: Extract<ConteudoDoBloco, { tipo: 'numero' }>['meta'] } = {},
): BlocoDoPainel {
  const b = { ...base, faixa: 'numero' as const }
  if (valor === null) {
    const motivo = extra.semDado ?? 'O servidor não mandou este número para o período.'
    return { ...b, estado: 'sem_dado', motivo, frase: motivo, passo: `${base.titulo}: sem dado, deixei o motivo.` }
  }
  const v = variacaoVsAnterior(valor, anterior, formato, sentido, extra.semAnterior)
  const texto = formatarNumero(valor, formato)
  const conteudo: ConteudoDoBloco = { tipo: 'numero', valor, anterior, formato, variacao: v, detalhe: extra.detalhe, meta: extra.meta }
  const comparacao = v.tipo === 'comparada' ? `, ${v.texto} ${PERIODO.comparadoCom.replace(/^aos /, 'vs os ')}` : ''
  if (valor === 0 && extra.zero) {
    return { ...b, estado: 'zero', motivo: extra.zero, frase: extra.zero, passo: `${base.titulo}: zero de verdade${comparacao}.`, conteudo }
  }
  return { ...b, estado: 'ok', frase: fraseDoNumero(v, PERIODO.comparadoCom), passo: `Li ${base.titulo.toLowerCase()}: ${texto}${comparacao}.`, conteudo }
}

// ─── Leituras ────────────────────────────────────────────────────────────────

interface FilaAgora { esperando: number; semDono: number; maiorEsperaMin: number | null }
type Anterior = Record<string, unknown>
type Desfecho = { resolvedByAiOnly: number; resolvedWithTeam: number; archived: number; open: number }
type SnapshotCru = { heatmap?: HeatmapCell[]; handoffHeatmap?: HeatmapCell[] } | null

/** Últimos DIAS dias de Brasília (hoje incluso) e os DIAS anteriores. */
export function janelasDoPeriodo(agora = new Date()) {
  const hoje = hojeEmBrasilia(agora)
  return {
    atual: { from: diaMenos(hoje, DIAS - 1), to: hoje },
    anterior: { from: diaMenos(hoje, 2 * DIAS - 1), to: diaMenos(hoje, DIAS) },
  }
}

const DDMM = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const DIA = 86_400_000

async function funilPadrao(): Promise<{ funil: Pipeline; negocios: Deal[] } | null> {
  const { data } = await pipelinesApi.list()
  const funil = getDefaultPipeline(Array.isArray(data) ? data : [])
  if (!funil) return null
  const negocios = await dealsApi.board(funil.id)
  return { funil, negocios: Array.isArray(negocios.data) ? negocios.data : [] }
}

/** A métrica de agendamentos do catálogo (a mesma que manda no cartão do Dashboard), se houver. */
async function metricaDeAgendamentos(params: Record<string, string | number>): Promise<MetricaDoServidor | null> {
  const { data } = await api.get<RespostaDoCatalogo>('/home/metrics/catalog')
  const cat = (data?.metricas ?? []).find((m) => m.chave === 'appointments_scheduled')
    ?? (data?.metricas ?? []).find((m) => m.unidade === 'count' && /agend/i.test(`${m.chave} ${m.rotulo}`) && !/cancel|confirm/i.test(`${m.chave} ${m.rotulo}`))
  if (!cat) return null
  const r = await api.get<RespostaDasMetricas>('/home/metrics', { params: { ...params, keys: cat.chave } })
  return (r.data?.metricas ?? []).find((m) => m.chave === cat.chave) ?? null
}

// ─── O painel ────────────────────────────────────────────────────────────────

export async function carregarPainel(agora = new Date()): Promise<BlocoDoPainel[]> {
  const { atual, anterior } = janelasDoPeriodo(agora)
  const params = { ...atual, compare: 1 }
  const [stats, snap, fila, metas, funil, resumo, agMetrica, statsAnt] = await Promise.all([
    ler(api.get<HomeStats>('/home/stats', { params }).then((r) => r.data as HomeStats & Record<string, unknown>)),
    ler(api.get<SnapshotCru>('/home/snapshot', { params }).then((r) => r.data)),
    ler(api.get<FilaAgora>('/home/queue').then((r) => r.data)),
    ler(api.get<MetasDoPainel>('/home/goals').then((r) => r.data ?? {})),
    ler(funilPadrao()),
    ler(pipelineAnalyticsApi.summary().then((r) => (Array.isArray(r.data) ? r.data : []))),
    ler(metricaDeAgendamentos(atual)),
    // Agendamentos não vêm no `previousPeriod` do /home/stats: o mesmo intervalo anterior, pedido à parte.
    ler(api.get<HomeStats>('/home/stats', { params: anterior }).then((r) => r.data)),
  ])

  const s = stats.ok ? stats.dado : null
  const ant: Anterior | null = (s?.previousPeriod as { values?: Anterior } | undefined)?.values ?? null
  const soMinhas = s?.escopo === 'minhas'
  const blocos: BlocoDoPainel[] = []
  const semAnt = ant ? undefined : 'o servidor não mandou o período anterior'

  // ── Atendimento ──
  const baseConv = { id: 'conversas', grupo: 'atendimento' as const, titulo: 'Conversas novas', fonte: `Conversas, últimos ${DIAS} dias` }
  blocos.push(s ? numero(baseConv, n(s.newConversations), n(ant?.newConversations), 'numero', 'maior_melhor', {
    semAnterior: semAnt,
    detalhe: n(s.reopenedConversations) !== null ? `${n(s.reopenedConversations)!.toLocaleString('pt-BR')} reabertas` : undefined,
    zero: `Nenhuma conversa nova nos últimos ${DIAS} dias.`,
  }) : falhou(stats as { semPermissao: boolean }, { ...baseConv, faixa: 'numero' }))

  const baseTempo = { id: 'tempo', grupo: 'atendimento' as const, titulo: 'Tempo de resposta', fonte: `Conversas, mediana dos últimos ${DIAS} dias` }
  const metaTempo = metas.ok ? n(metas.dado.tempoRespostaMin) : null
  const tempo = s ? n(s.medianResponseSeconds) : null
  blocos.push(s ? numero(baseTempo, tempo, n(ant?.medianResponseSeconds), 'segundos', 'menor_melhor', {
    semAnterior: semAnt,
    semDado: 'Nenhuma resposta registrada no período: não há tempo para medir.',
    detalhe: 'mediana da 1ª resposta',
    meta: metaTempo && tempo !== null
      ? { alvo: metaTempo * 60, progresso: Math.min(1, (metaTempo * 60) / Math.max(tempo, 1)), atingida: tempo <= metaTempo * 60, texto: `meta: até ${textoDaEspera(metaTempo)}` }
      : undefined,
  }) : falhou(stats as { semPermissao: boolean }, { ...baseTempo, faixa: 'numero' }))

  const baseFila = { id: 'fila', grupo: 'atendimento' as const, titulo: 'Esperando resposta', fonte: 'Fila de conversas, agora' }
  blocos.push(fila.ok ? numero(baseFila, n(fila.dado.esperando) ?? 0, null, 'numero', 'menor_melhor', {
    semAnterior: 'retrato de agora: a fila não tem período anterior',
    detalhe: [
      `${(fila.dado.semDono ?? 0).toLocaleString('pt-BR')} sem dono`,
      typeof fila.dado.maiorEsperaMin === 'number' ? `a mais antiga há ${textoDaEspera(fila.dado.maiorEsperaMin)}` : null,
    ].filter(Boolean).join(' · '),
    zero: 'Ninguém esperando resposta agora.',
  }) : falhou(fila, { ...baseFila, faixa: 'numero' }))

  const baseMapa = { id: 'mapa', grupo: 'atendimento' as const, faixa: 'grafico' as const, peso: 2, titulo: 'Mensagens recebidas por horário', fonte: `Mensagens recebidas, últimos ${DIAS} dias (horário de Brasília)` }
  if (!snap.ok) blocos.push(falhou(snap, baseMapa))
  else {
    const celulas = Array.isArray(snap.dado?.heatmap) ? snap.dado!.heatmap! : []
    const total = celulas.reduce((t, c) => t + c.value, 0)
    if (!celulas.length) blocos.push({ ...baseMapa, estado: 'sem_dado', motivo: 'O servidor não mandou a grade de horários.', frase: 'O servidor não mandou a grade de horários.', passo: 'Mapa de calor: sem a grade de horários.' })
    else if (!total) blocos.push({ ...baseMapa, estado: 'zero', motivo: `Nenhuma mensagem recebida nos últimos ${DIAS} dias.`, frase: `Nenhuma mensagem recebida nos últimos ${DIAS} dias.`, passo: 'Mapa de calor: nenhuma mensagem no período.', conteudo: { tipo: 'mapa', celulas } })
    else blocos.push({ ...baseMapa, estado: 'ok', frase: fraseDoMapa(celulas, 'mensagem'), passo: `Cruzei ${total.toLocaleString('pt-BR')} mensagens recebidas por dia e hora.`, conteudo: { tipo: 'mapa', celulas } })
  }

  const baseMetas = { id: 'metas', grupo: 'atendimento' as const, faixa: 'grafico' as const, titulo: 'Metas do período', fonte: `Metas da empresa e conversas, últimos ${DIAS} dias` }
  if (!metas.ok) blocos.push(falhou(metas, baseMetas))
  else {
    const m = metas.dado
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
      const motivo = algumaMeta
        ? 'As metas definidas não têm número neste período.'
        : 'A empresa ainda não definiu metas. Elas se definem no Dashboard, em Personalizar.'
      blocos.push({ ...baseMetas, estado: 'sem_dado', motivo, frase: motivo, passo: 'Metas: nenhuma meta com número; deixei o motivo.' })
    } else {
      const ok = itens.filter((i) => i.atingida).length
      blocos.push({ ...baseMetas, estado: 'ok', frase: `${ok} de ${itens.length} ${itens.length === 1 ? 'meta atingida' : 'metas atingidas'} no período.`, passo: `Comparei ${itens.length} ${itens.length === 1 ? 'meta' : 'metas'} com o período: ${ok} no alvo.`, conteudo: { tipo: 'metas', itens } })
    }
  }

  // ── Agenda e vendas ──
  const baseAg = { id: 'agendamentos', grupo: 'agenda' as const, titulo: 'Agendamentos', fonte: `Agenda, últimos ${DIAS} dias` }
  const metrica = agMetrica.ok ? agMetrica.dado : null
  if (metrica && (metrica.estado === 'erro' || metrica.estado === 'tempo_esgotado')) {
    blocos.push({ ...baseAg, faixa: 'numero', estado: 'erro', motivo: apoioDoNegocio(metrica) ?? 'Não foi possível calcular agora.', frase: 'A leitura falhou.', passo: 'Agendamentos: a métrica falhou agora.' })
  } else if (metrica) {
    // A métrica do catálogo manda no cartão (é a mesma do Dashboard); base pequena ou período curto ainda trazem valor.
    blocos.push(numero(baseAg, n(metrica.valor), metrica.comparavel ? n(metrica.anterior) : null, 'numero', 'maior_melhor', {
      semAnterior: 'a métrica não tem período anterior comparável',
      semDado: apoioDoNegocio(metrica) ?? 'A métrica de agendamentos não tem dado neste período.',
      zero: `Nenhum agendamento nos últimos ${DIAS} dias.`,
    }))
  } else if (s) {
    const sAnt = statsAnt.ok ? n(statsAnt.dado.appointmentsScheduled) : null
    blocos.push(numero(baseAg, n(s.appointmentsScheduled), sAnt, 'numero', 'maior_melhor', {
      semDado: soMinhas ? 'Agendamentos são números da empresa; o seu papel vê só as suas conversas.' : 'A agenda não mandou agendamentos para o período.',
      detalhe: n(s.appointmentsConfirmed) !== null ? `${n(s.appointmentsConfirmed)!.toLocaleString('pt-BR')} confirmados · ${(n(s.appointmentsCancelled) ?? 0).toLocaleString('pt-BR')} cancelados` : undefined,
      zero: `Nenhum agendamento nos últimos ${DIAS} dias.`,
    }))
  } else blocos.push(falhou(stats as { semPermissao: boolean }, { ...baseAg, faixa: 'numero' }))

  const funilPad = funil.ok ? funil.dado : null
  const abertos = funilPad ? funilPad.negocios.filter((d) => d.status === 'open') : []
  const baseValor = { id: 'valor', grupo: 'agenda' as const, titulo: 'Valor em aberto', fonte: funilPad ? `Funil “${funilPad.funil.name}”, agora` : 'Funil padrão, agora' }
  if (!resumo.ok) blocos.push(falhou(resumo, { ...baseValor, faixa: 'numero' }))
  else {
    const doPadrao = funilPad ? resumo.dado.find((p) => p.pipelineId === funilPad.funil.id) : resumo.dado.find((p) => p.isDefault)
    blocos.push(numero(baseValor, doPadrao ? doPadrao.open.amountCents / 100 : null, null, 'reais', 'maior_melhor', {
      semAnterior: 'retrato de agora: o funil não guarda o valor de antes',
      semDado: 'A empresa ainda não tem funil padrão.',
      detalhe: doPadrao ? `${doPadrao.open.count.toLocaleString('pt-BR')} ${doPadrao.open.count === 1 ? 'negócio aberto' : 'negócios abertos'}` : undefined,
      zero: 'Nenhum valor em aberto no funil padrão.',
    }))
  }

  const limite = agora.getTime() - 7 * DIA
  const desde = (d: Deal) => d.stageEnteredAt ?? d.updatedAt ?? d.createdAt
  const parados = abertos
    .filter((d) => { const x = desde(d); return x ? new Date(x).getTime() < limite : false })
    .sort((a, b) => String(desde(a) ?? '').localeCompare(String(desde(b) ?? '')))
  const baseParados = { id: 'parados', grupo: 'agenda' as const, titulo: 'Negócios parados', fonte: baseValor.fonte }
  if (!funil.ok) blocos.push(falhou(funil, { ...baseParados, faixa: 'numero' }))
  else {
    const soma = parados.reduce((t, d) => t + (d.amountCents || 0), 0)
    blocos.push(numero(baseParados, funilPad ? parados.length : null, null, 'numero', 'menor_melhor', {
      semAnterior: 'retrato de agora: parados há 7 dias ou mais',
      semDado: 'A empresa ainda não tem funil padrão.',
      detalhe: soma ? `${reais(soma)} parados há 7+ dias` : 'há 7 dias ou mais na mesma etapa',
      zero: 'Nenhum negócio parado há 7 dias ou mais.',
    }))
  }

  const baseLinha = { id: 'linha', grupo: 'agenda' as const, faixa: 'grafico' as const, peso: 2, titulo: 'Agendamentos por dia', fonte: `Métrica de agendamentos, últimos ${DIAS} dias` }
  const pontos = (metrica?.serie?.pontos ?? []).filter((p) => p.valor !== null)
  if (pontos.length >= 2) {
    const serie = pontos.map((p) => ({ rotulo: DDMM.format(new Date(`${p.data.slice(0, 10)}T12:00:00Z`)), valor: p.valor ?? 0 }))
    blocos.push({ ...baseLinha, estado: 'ok', frase: fraseDaLinha(serie, 'agendamentos'), passo: `Tracei ${serie.length} dias de agendamentos.`, conteudo: { tipo: 'linha', pontos: serie } })
  } else {
    const motivo = metrica
      ? 'A métrica de agendamentos não trouxe série por dia neste período.'
      : 'Não há série diária de agendamentos: o painel conta o total do período, e nenhuma métrica de agendamentos está publicada no catálogo desta empresa.'
    blocos.push({ ...baseLinha, estado: 'sem_dado', motivo, frase: motivo, passo: 'Linha de agendamentos: sem série por dia, deixei o motivo.' })
  }

  const baseRosca = { id: 'rosca', grupo: 'agenda' as const, faixa: 'grafico' as const, titulo: 'Negócios abertos por etapa', fonte: baseValor.fonte }
  if (!funil.ok) blocos.push(falhou(funil, baseRosca))
  else if (!funilPad) blocos.push({ ...baseRosca, estado: 'sem_dado', motivo: 'A empresa ainda não tem funil padrão.', frase: 'A empresa ainda não tem funil padrão.', passo: 'Funil: a empresa não tem funil padrão.' })
  else {
    const etapas = funilPad.funil.stages.filter((e) => !e.isWon && !e.isLost).sort((a, b) => a.order - b.order)
    const fatias = etapas.map((e) => {
      const da = abertos.filter((d) => d.stageId === e.id)
      const soma = da.reduce((t, d) => t + (d.amountCents || 0), 0)
      return { rotulo: e.label, valor: da.length, detalhe: soma ? reais(soma) : undefined }
    }).filter((f) => f.valor > 0)
    if (!fatias.length) blocos.push({ ...baseRosca, estado: 'zero', motivo: `Nenhum negócio aberto em “${funilPad.funil.name}”.`, frase: `Nenhum negócio aberto em “${funilPad.funil.name}”.`, passo: 'Funil: nenhum negócio aberto.' })
    else blocos.push({ ...baseRosca, estado: 'ok', frase: fraseDaRosca(fatias, 'negócios abertos'), passo: `Separei ${abertos.length} negócios abertos em ${fatias.length} etapas.`, conteudo: { tipo: 'rosca', fatias } })
  }

  const baseTabela = { id: 'tabela', grupo: 'agenda' as const, faixa: 'lista' as const, titulo: 'Negócios parados há 7 dias ou mais', fonte: baseValor.fonte }
  if (!funil.ok) blocos.push(falhou(funil, baseTabela))
  else if (!funilPad) blocos.push({ ...baseTabela, estado: 'sem_dado', motivo: 'A empresa ainda não tem funil padrão.', frase: 'A empresa ainda não tem funil padrão.', passo: 'Tabela de parados: sem funil.' })
  else if (!parados.length) blocos.push({ ...baseTabela, estado: 'zero', motivo: 'Nenhum negócio parado há 7 dias ou mais.', frase: 'Nenhum negócio parado há 7 dias ou mais.', passo: 'Tabela de parados: nenhum parado.' })
  else {
    const etapa = new Map(funilPad.funil.stages.map((e) => [e.id, e.label]))
    const dias = (d: Deal) => Math.floor((agora.getTime() - new Date(desde(d) ?? agora).getTime()) / DIA)
    blocos.push({
      ...baseTabela,
      estado: 'ok',
      frase: `O mais antigo está parado há ${dias(parados[0])} dias, em ${etapa.get(parados[0].stageId) ?? 'uma etapa'}.`,
      passo: `Listei os ${Math.min(6, parados.length)} parados mais antigos (de ${parados.length}).`,
      conteudo: {
        tipo: 'tabela',
        colunas: ['Contato', 'Etapa', 'Valor', 'Parado há'],
        total: parados.length,
        linhas: parados.slice(0, 6).map((d) => ({
          id: d.id,
          celulas: [d.contact?.displayName ? mascararNome(d.contact.displayName) : 'Sem contato', etapa.get(d.stageId) ?? '—', d.amountCents ? reais(d.amountCents) : '—', `${dias(d)} dias`],
        })),
      },
    })
  }

  // ── IA ──
  const baseIa = { id: 'ia', grupo: 'ia' as const, titulo: 'Resolvidas só pela IA', fonte: `Conversas resolvidas, últimos ${DIAS} dias` }
  blocos.push(s ? numero(baseIa, n(s.botDeflectionRate), n(ant?.botDeflectionRate), 'percentual', 'maior_melhor', {
    semAnterior: semAnt,
    semDado: 'Nenhuma conversa resolvida no período: não há taxa para calcular.',
    detalhe: n(s.botResolved) !== null ? `${n(s.botResolved)!.toLocaleString('pt-BR')} conversas sem pessoa` : undefined,
  }) : falhou(stats as { semPermissao: boolean }, { ...baseIa, faixa: 'numero' }))

  const baseRep = { id: 'repasses', grupo: 'ia' as const, titulo: 'Passadas para a equipe', fonte: `Conversas, últimos ${DIAS} dias` }
  blocos.push(s ? numero(baseRep, n(s.handoffsCount), n(ant?.handoffsCount), 'numero', 'neutro', {
    semAnterior: semAnt,
    detalhe: n(s.handoffRate) !== null ? `${formatarNumero(n(s.handoffRate)!, 'percentual')} dos atendimentos iniciados` : undefined,
    zero: 'A IA não passou nenhuma conversa para a equipe.',
  }) : falhou(stats as { semPermissao: boolean }, { ...baseRep, faixa: 'numero' }))

  const baseCred = { id: 'creditos', grupo: 'ia' as const, titulo: 'Créditos de IA usados', fonte: `Consumo da empresa, últimos ${DIAS} dias` }
  if (s && soMinhas) {
    const motivo = 'Só a gestão da empresa vê o consumo de créditos.'
    blocos.push({ ...baseCred, faixa: 'numero', estado: 'sem_permissao', motivo, frase: motivo, passo: 'Créditos de IA: o seu papel não vê; deixei o aviso.' })
  } else {
    blocos.push(s ? numero(baseCred, n(s.aiCreditsConsumed), n(ant?.aiCreditsConsumed), 'numero', 'neutro', {
      semAnterior: semAnt,
      semDado: 'O servidor não mandou o consumo de créditos.',
      zero: 'Nenhum crédito de IA usado no período.',
    }) : falhou(stats as { semPermissao: boolean }, { ...baseCred, faixa: 'numero' }, 'Só a gestão da empresa vê o consumo de créditos.'))
  }

  const baseDesf = { id: 'desfecho', grupo: 'ia' as const, faixa: 'grafico' as const, titulo: 'IA sozinha × com a equipe', fonte: `Atendimentos, últimos ${DIAS} dias e os ${DIAS} anteriores` }
  const d = (s?.attendanceOutcome ?? null) as Desfecho | null
  const dAnt = (ant?.attendanceOutcome ?? null) as Desfecho | null
  if (!s) blocos.push(falhou(stats as { semPermissao: boolean }, baseDesf))
  else if (!d) blocos.push({ ...baseDesf, estado: 'sem_dado', motivo: 'O servidor não mandou como terminaram os atendimentos.', frase: 'O servidor não mandou como terminaram os atendimentos.', passo: 'Desfecho dos atendimentos: sem dado.' })
  else {
    const itens = [
      { rotulo: 'Só a IA resolveu', atual: d.resolvedByAiOnly, anterior: dAnt?.resolvedByAiOnly ?? null },
      { rotulo: 'A equipe entrou', atual: d.resolvedWithTeam, anterior: dAnt?.resolvedWithTeam ?? null },
      { rotulo: 'Arquivados', atual: d.archived, anterior: dAnt?.archived ?? null },
      { rotulo: 'Ainda abertos', atual: d.open, anterior: dAnt?.open ?? null },
    ]
    const total = itens.reduce((t, i) => t + i.atual, 0)
    blocos.push(total
      ? { ...baseDesf, estado: 'ok', frase: fraseDoComparativo(itens), passo: `Comparei como terminaram ${total.toLocaleString('pt-BR')} atendimentos com a semana anterior.`, conteudo: { tipo: 'comparativo', itens } }
      : { ...baseDesf, estado: 'zero', motivo: 'Nenhum atendimento no período.', frase: 'Nenhum atendimento no período.', passo: 'Desfecho: nenhum atendimento.', conteudo: { tipo: 'comparativo', itens } })
  }

  const baseHoras = { id: 'horas', grupo: 'ia' as const, faixa: 'grafico' as const, titulo: 'Quando a IA chama a equipe', fonte: `Repasses da IA, últimos ${DIAS} dias (horário de Brasília)` }
  if (!snap.ok) blocos.push(falhou(snap, baseHoras))
  else {
    const celulas = Array.isArray(snap.dado?.handoffHeatmap) ? snap.dado!.handoffHeatmap! : null
    if (!celulas) blocos.push({ ...baseHoras, estado: 'sem_dado', motivo: 'O servidor não mandou os horários dos repasses.', frase: 'O servidor não mandou os horários dos repasses.', passo: 'Horários dos repasses: sem dado.' })
    else {
      const porHora = Array.from({ length: 24 }, (_, h) => ({ rotulo: `${h}h`, valor: celulas.filter((c) => c.hour === h).reduce((t, c) => t + c.value, 0) }))
      const total = porHora.reduce((t, i) => t + i.valor, 0)
      const pico = porHora.reduce((a, b) => (b.valor > a.valor ? b : a))
      const fora = porHora.filter((_, h) => h < 8 || h >= 18).reduce((t, i) => t + i.valor, 0)
      blocos.push(total
        ? { ...baseHoras, estado: 'ok', frase: `Mais repasses às ${pico.rotulo.replace('h', ' h')} (${pico.valor}); ${Math.round((fora / total) * 100)}% fora das 8 h às 18 h.`, passo: `Agrupei ${total.toLocaleString('pt-BR')} repasses por hora do dia.`, conteudo: { tipo: 'barras', itens: porHora } }
        : { ...baseHoras, estado: 'zero', motivo: 'A IA não passou nenhuma conversa para a equipe no período.', frase: 'A IA não passou nenhuma conversa para a equipe no período.', passo: 'Horários dos repasses: nenhum repasse.', conteudo: { tipo: 'barras', itens: porHora } })
    }
  }

  return blocos
}

// ─── A campanha ──────────────────────────────────────────────────────────────

export interface CampanhaCarregada {
  pedido: string
  dias: number
  /** Contatos que aceitam mensagens (a base de onde o público sai). */
  base: number
  publico: number
  /** O teto da leitura foi atingido: o número é "pelo menos". */
  publicoNoTeto: boolean
  amostra: Array<{ id: string; nome: string; telefone: string; ultimo: string }>
  modelo: { nome: string; categoria: string; corpo: string; cabecalho?: string; rodape?: string; botoes: string[]; primeiroNome: string | null } | null
  modelosAprovados: number
  quando: { pedido: string; proposto: string; conflito: string | null; regras: number }
  previsao: { taxa: number; campanhas: number } | null
  nome: string
}

const JANELAS_DO_PUBLICO = [180, 120, 90, 60, 30]
const PAGINAS_MAX = 10

/**
 * Quem aceita mensagens e não conversa há N dias. O segmento de campanha não filtra por "último contato",
 * então a leitura vai pela lista de contatos ordenada do mais antigo para o mais recente (até 1.000).
 * O pedido de exemplo usa a maior janela com ao menos 5 pessoas — escolhido pelo que existe na conta.
 */
async function lerPublico(agora: number) {
  const vistos: Contact[] = []
  let base = 0
  let noTeto = false
  for (let pagina = 1; pagina <= PAGINAS_MAX; pagina++) {
    const { data } = await contactsApi.list({ optIn: true, sortBy: 'lastContactedAt', sortDir: 'asc' }, pagina, 100)
    const lista = Array.isArray(data?.data) ? data.data : []
    base = data?.total ?? base
    vistos.push(...lista)
    const ultimo = lista[lista.length - 1]?.lastContactedAt
    const recente = !ultimo || new Date(ultimo).getTime() > agora - 30 * DIA
    if (lista.length < 100 || recente) break
    if (pagina === PAGINAS_MAX) noTeto = true
  }
  const antigos = (dias: number) => vistos.filter((c) => c.lastContactedAt && new Date(c.lastContactedAt).getTime() < agora - dias * DIA)
  const dias = JANELAS_DO_PUBLICO.find((j) => antigos(j).length >= 5) ?? 180
  return { base, dias, lista: antigos(dias), noTeto }
}

export async function carregarCampanha(agora = Date.now()): Promise<CampanhaCarregada> {
  const [pub, modelos, regras, enviadas] = await Promise.all([
    lerPublico(agora),
    templatesApi.list('APPROVED').then((r) => (Array.isArray(r.data) ? r.data : []).filter((t) => t.status === 'APPROVED')).catch(() => [] as WhatsAppTemplate[]),
    regrasDaEmpresaApi.ler().catch(() => ({ semDisparo: [], descontoMaximoPct: null })),
    campaignsApi.list('sent').then((r) => r.data).catch(() => []),
  ])
  // A prévia da mensagem usa o primeiro nome de quem está na amostra; sem ninguém, o marcador do campo.
  const primeiro = pub.lista[0]?.displayName?.trim().split(/\s+/)[0] || null
  const marketing = modelos.filter((m) => m.category === 'MARKETING')
  const m = escolherModelo(marketing.length ? marketing : modelos, ['saudade', 'retorno', 'volta', 'voltar', 'consulta', 'revisao', 'lembrete', 'novidade', 'sumiu'])
  const quando = proporHorario({ pedido: 'dia', dia: 2, hora: 9, descricao: 'terça, às 09:00' }, regras.semDisparo, agora)
  const comEntrega = (Array.isArray(enviadas) ? enviadas : []).filter((c) => c.stats && c.stats.delivered > 0).slice(0, 5)
  const taxa = comEntrega.length
    ? comEntrega.reduce((t, c) => t + (c.stats.replied ?? 0), 0) / comEntrega.reduce((t, c) => t + c.stats.delivered, 0)
    : null
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date(agora))
  return {
    pedido: `Monte uma campanha para quem não conversa com a gente há ${pub.dias} dias, convidando para voltar. Terça de manhã.`,
    dias: pub.dias,
    base: pub.base,
    publico: pub.lista.length,
    publicoNoTeto: pub.noTeto,
    amostra: pub.lista.slice(0, 4).map((c) => ({
      id: c.id,
      nome: mascararNome(c.displayName),
      telefone: mascararTelefone(c.waId),
      ultimo: `há ${Math.floor((agora - new Date(c.lastContactedAt!).getTime()) / DIA)} dias`,
    })),
    modelo: m ? {
      nome: m.name,
      categoria: m.category === 'MARKETING' ? 'Marketing' : m.category === 'UTILITY' ? 'Utilidade' : 'Autenticação',
      corpo: m.body,
      cabecalho: m.headerType === 'TEXT' ? m.headerText : undefined,
      rodape: m.footer,
      botoes: (m.buttons ?? []).map((b) => b.text).filter(Boolean),
      primeiroNome: primeiro,
    } : null,
    modelosAprovados: modelos.length,
    quando: {
      pedido: dataHoraDeBrasilia(quando.pedidoEm),
      proposto: dataHoraDeBrasilia(quando.propostoEm),
      conflito: quando.conflito ? textoDaJanela(quando.conflito) : null,
      regras: regras.semDisparo.length,
    },
    previsao: taxa === null ? null : { taxa, campanhas: comEntrega.length },
    nome: `Reativação ${pub.dias} dias · ${mes}`,
  }
}
