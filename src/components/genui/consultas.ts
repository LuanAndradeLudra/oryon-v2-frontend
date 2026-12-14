// As leituras REAIS da prévia — o "motor de dados por bloco". Cada consulta usa uma rota que o app já
// usa (somente leitura) e devolve as props de um componente do catálogo com a proveniência.
//
// Regra: nenhum número inventado. Onde não há fonte, o bloco diz "[sem dado nesta prévia]".

import {
  api,
  campaignsApi,
  cannedResponsesApi,
  contactsApi,
  conversationsApi,
  dealsApi,
  messagesApi,
  pipelineAnalyticsApi,
  pipelinesApi,
  practitionersApi,
  templatesApi,
  usersApi,
} from '@/services/api'
import { regrasDaEmpresaApi, textoDaJanela } from '@/components/copiloto/regrasDaEmpresa'
import { getDefaultPipeline } from '@/lib/utils'
import type { MetasDoPainel } from '@/lib/metasDoPainel'
import { apoioDoNegocio, type RespostaDasMetricas } from '@/lib/metricasDoNegocio'
import { variacao } from '@/lib/snapshotDoPainel'
import type { CampaignSegment, Contact, Conversation, ConversationFilters, Deal, HomeStats, Message, Pipeline } from '@/types'
import type {
  AlertaProps, BarrasProps, FichaProps, Formato, HorariosProps, ListaProps, MensagemProps, MetricaProps,
  ProximoPassoProps, PublicoProps, ResumoProps, SugestoesProps,
} from './props'
import { ROTULO_DO_PERIODO, ehPeriodo, paramsDoPeriodo, type PeriodoDoPainel } from './fontes'
import {
  ROTULO_DA_INTENCAO, dataDeBrasilia, dataHoraDeBrasilia, detectarIntencao, escolherModelo, escolherRespostas,
  haQuanto, mascararNome, mascararTelefone, proporHorario, proximoPasso, reais, resumirPorRegras, textoDaEspera,
  textoDaMensagem, type PlanoDeCampanha,
} from './regras'
import type { AcaoDoBloco, Consulta, ContextoDaConsulta, ResultadoDoBloco } from './tipos'

// ─── Ajudantes ───────────────────────────────────────────────────────────────

// A fonte vai em linguagem de gente ("Conversas", "Métrica agendamentos") e o recorte diz de quando é o dado
// ("agora", "ontem", "este mês"). Nunca a rota técnica.
const ok = (props: object, fonte: string, ctx: ContextoDaConsulta, conferido = true, recorte?: string): ResultadoDoBloco =>
  ({ estado: 'ok', props: props as Record<string, unknown>, proveniencia: { fonte, lidoEm: ctx.agora(), conferido, ...(recorte ? { recorte } : {}) } })

const vazio = (mensagem: string, fonte: string, ctx: ContextoDaConsulta, recorte?: string): ResultadoDoBloco =>
  ({ estado: 'vazio', mensagem, proveniencia: { fonte, lidoEm: ctx.agora(), conferido: true, ...(recorte ? { recorte } : {}) } })

const texto = (v: unknown) => (typeof v === 'string' ? v : '')

/** O painel de atendimento num período (o dia é o de Brasília). */
function lerStats(ctx: ContextoDaConsulta, periodo: PeriodoDoPainel): Promise<HomeStats> {
  const params = paramsDoPeriodo(periodo, ctx.agora())
  return ctx.umaVez(`stats:${JSON.stringify(params)}`, () => api.get<HomeStats>('/home/stats', { params }).then((r) => r.data))
}

/** As leituras compartilhadas da visão (a mesma rota pedida por vários blocos vai à rede uma vez). */
const ler = {
  mensagens: (ctx: ContextoDaConsulta, id: string) =>
    ctx.umaVez(`msgs:${id}`, () => messagesApi.list(id, 1, 50).then((r) => (Array.isArray(r.data?.data) ? r.data.data : []) as Message[])),
  conversa: (ctx: ContextoDaConsulta, id: string) => ctx.umaVez(`conv:${id}`, () => conversationsApi.get(id).then((r) => r.data as Conversation)),
  contato: (ctx: ContextoDaConsulta, id: string) => ctx.umaVez(`contato:${id}`, () => contactsApi.get(id).then((r) => r.data as Contact)),
  fila: (ctx: ContextoDaConsulta) => ctx.umaVez('fila', () => api.get<FilaDoServidor>('/home/queue').then((r) => r.data)),
  statsDoMes: (ctx: ContextoDaConsulta) => lerStats(ctx, 'mes'),
  stats: (ctx: ContextoDaConsulta, periodo: PeriodoDoPainel) => lerStats(ctx, periodo),
  funilPadrao: (ctx: ContextoDaConsulta) => ctx.umaVez('funil:padrao', async () => {
    const { data } = await pipelinesApi.list()
    const funil = getDefaultPipeline(Array.isArray(data) ? data : [])
    if (!funil) return null
    const negocios = await dealsApi.board(funil.id)
    return { funil, negocios: Array.isArray(negocios.data) ? negocios.data : [] } as { funil: Pipeline; negocios: Deal[] }
  }),
  disponiveis: (ctx: ContextoDaConsulta) => ctx.umaVez('disponiveis', () => usersApi.available().then((r) => (Array.isArray(r.data) ? r.data : []))),
}

interface FilaDoServidor {
  horizonteDias?: number
  esperando: number
  semDono: number
  comDonoSemResposta?: number
  paradas?: number
  maiorEsperaMin: number | null
  janelaFechando?: number
  janelaFechada?: number
  itens?: Array<{ id: string; desde: string; semDono: boolean }>
}

const nomeDe = (u: { firstName: string; lastName: string | null }) => [u.firstName, u.lastName].filter(Boolean).join(' ')

// ─── Conversas ───────────────────────────────────────────────────────────────

const intencaoDaConversa = async (ctx: ContextoDaConsulta, id: string) => {
  const msgs = await ler.mensagens(ctx, id)
  const falas = [...msgs]
    .filter((m) => m.direction === 'inbound')
    .sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
    .slice(-10)
    .map(textoDaMensagem)
    .filter(Boolean)
  return { ...detectarIntencao(falas), msgs }
}

const conversaResumo: Consulta = async (args, ctx) => {
  const id = texto(args.conversationId)
  const contactId = texto(args.contactId)
  const [msgs, contato] = await Promise.all([ler.mensagens(ctx, id), contactId ? ler.contato(ctx, contactId).catch(() => null) : null])
  if (!msgs.length) return vazio('Ainda não há mensagens nesta conversa.', 'Mensagens da conversa', ctx, 'agora')
  const r = resumirPorRegras(msgs, ctx.agora())
  const props: ResumoProps = {
    frase: r.frase,
    contagens: [
      { rotulo: 'do contato', valor: r.doContato },
      { rotulo: 'da equipe', valor: r.daEquipe },
      { rotulo: 'da IA', valor: r.daIA },
    ],
    falas: r.ultimasDoContato,
    resumoDaIA: contato?.aiSummary ? { texto: contato.aiSummary, em: contato.aiUpdatedAt } : null,
    esperandoResposta: r.esperandoResposta,
  }
  // Sem IA: a frase sai de regras sobre as mensagens reais (por isso sem o selo "Conferido").
  return ok(props, `Últimas ${msgs.length} mensagens da conversa, por regras simples, sem IA`, ctx, false)
}

const conversaIntencao: Consulta = async (args, ctx) => {
  const { intencao, palavras } = await intencaoDaConversa(ctx, texto(args.conversationId))
  const props: AlertaProps = intencao === 'nenhuma'
    ? { tom: 'neutro', titulo: 'Sem intenção clara', texto: 'As últimas mensagens do contato não trazem um pedido reconhecível.' }
    : { tom: 'neutro', titulo: ROTULO_DA_INTENCAO[intencao], texto: `Pelas palavras: ${palavras.map((p) => `“${p}”`).join(', ')}.` }
  return ok(props, 'Falas do contato, por palavras-chave, sem IA', ctx, false)
}

const contatoFicha: Consulta = async (args, ctx) => {
  const id = texto(args.contactId)
  const [c, negocios] = await Promise.all([ler.contato(ctx, id), dealsApi.list(id).then((r) => r.data).catch(() => [] as Deal[])])
  const campos: FichaProps['campos'] = []
  if (c.stage) campos.push({ rotulo: 'Etapa', valor: c.stage })
  if (typeof c.conversationCount === 'number') campos.push({ rotulo: 'Conversas', valor: c.conversationCount.toLocaleString('pt-BR') })
  if (c.firstContactedAt) campos.push({ rotulo: 'Primeiro contato', valor: dataDeBrasilia(c.firstContactedAt) })
  if (c.lastContactedAt) campos.push({ rotulo: 'Último contato', valor: haQuanto(c.lastContactedAt, ctx.agora()) })
  if (c.city) campos.push({ rotulo: 'Cidade', valor: [c.city, c.state].filter(Boolean).join(' / ') })
  for (const f of (c.customFields ?? []).filter((x) => x.value).slice(0, 4)) campos.push({ rotulo: f.label, valor: f.value })
  const abertos = (Array.isArray(negocios) ? negocios : []).filter((d) => d.status === 'open')
  if (abertos.length) {
    const d = abertos[0]
    campos.push({ rotulo: abertos.length > 1 ? `Negócios abertos (${abertos.length})` : 'Negócio aberto', valor: d.amountCents ? `${d.title} · ${reais(d.amountCents)}` : d.title })
  }
  if (typeof c.optIn === 'boolean') campos.push({ rotulo: 'Aceita marketing', valor: c.optIn ? 'Sim' : 'Não' })
  const props: FichaProps = {
    nome: c.displayName || 'Sem nome',
    campos,
    etiquetas: (c.tags ?? []).map((t) => t.name),
    link: { rotulo: 'Abrir a ficha', para: `/contacts/${c.id}` },
  }
  return ok(props, 'Ficha do contato e negócios', ctx, true, 'agora')
}

const acao = (a: AcaoDoBloco) => a

const conversaProximo: Consulta = async (args, ctx) => {
  const id = texto(args.conversationId)
  const [{ intencao, msgs }, conversa] = await Promise.all([intencaoDaConversa(ctx, id), ler.conversa(ctx, id)])
  const r = resumirPorRegras(msgs, ctx.agora())
  const passo = proximoPasso({
    intencao,
    esperandoResposta: r.esperandoResposta,
    temDono: !!conversa.assignedUser,
    janelaFechada: conversa.janela?.estado === 'fechada',
  })
  const nome = conversa.contact?.displayName || 'o contato'
  const props: ProximoPassoProps = { titulo: passo.titulo, porque: passo.porque }
  const enviar = acao({
    id: 'enviar', rotulo: 'Enviar mensagem', ferramenta: conversa.janela?.estado === 'fechada' ? 'preparar_envio_de_modelo' : 'preparar_envio_de_texto',
    resumo: `Enviar uma mensagem para ${nome}.`,
    detalhes: [{ rotulo: 'Conversa', valor: nome }, { rotulo: 'Janela de 24 h', valor: conversa.janela?.estado ?? '[sem dado nesta prévia]' }],
  })
  const transferir = acao({
    id: 'transferir', rotulo: 'Transferir', ferramenta: 'transferir_conversa',
    resumo: `Transferir a conversa de ${nome} para alguém da equipe.`,
    detalhes: [{ rotulo: 'Dono atual', valor: conversa.assignedUser ? nomeDe(conversa.assignedUser) : 'Ninguém' }],
  })
  if (passo.tipo === 'agendar') {
    props.acao = acao({
      id: 'agendar', rotulo: intencao === 'remarcar' ? 'Preparar remarcação' : 'Preparar agendamento', principal: true, ferramenta: 'preparar_agendamento',
      resumo: `Preparar ${intencao === 'remarcar' ? 'a remarcação' : 'o agendamento'} de ${nome}.`,
      detalhes: [{ rotulo: 'Contato', valor: nome }, { rotulo: 'Horário', valor: '[sem dado nesta prévia]: agenda não ligada' }],
    })
    props.alternativas = [enviar, transferir]
  } else if (passo.tipo === 'transferir') {
    const pessoas = await ler.disponiveis(ctx).catch(() => [])
    props.disponiveis = pessoas
      .slice()
      .sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || a.activeConversations - b.activeConversations)
      .slice(0, 3)
      .map((p) => ({ nome: nomeDe(p), online: p.isOnline, carga: p.activeConversations }))
    const primeiro = props.disponiveis[0]
    props.acao = { ...transferir, principal: true, detalhes: [...(transferir.detalhes ?? []), { rotulo: 'Sugestão', valor: primeiro ? `${primeiro.nome} (${primeiro.online ? 'online' : 'offline'}, ${primeiro.carga} em andamento)` : '[sem dado nesta prévia]' }] }
    props.alternativas = [enviar]
  } else if (passo.tipo === 'mensagem') {
    props.acao = { ...enviar, principal: true }
    props.alternativas = [transferir]
  } else {
    props.alternativas = [enviar, transferir]
  }
  return ok(props, 'Mensagens e estado da conversa, por regras simples, sem IA', ctx, false)
}

const agendaHorarios: Consulta = async (args, ctx) => {
  const { intencao } = await intencaoDaConversa(ctx, texto(args.conversationId))
  if (intencao !== 'agendar' && intencao !== 'remarcar') {
    return vazio('Nenhum pedido de horário nas últimas mensagens.', 'Falas do contato', ctx)
  }
  const profissionais = await practitionersApi.list().then((r) => r.data.filter((p) => p.active).map((p) => (p.category ? `${p.name} · ${p.category}` : p.name))).catch(() => [])
  const props: HorariosProps = { ligada: false, profissionais: profissionais.slice(0, 4) }
  return ok(props, 'Profissionais cadastrados (agenda não ligada)', ctx)
}

const conversaSugestoes: Consulta = async (args, ctx) => {
  const id = texto(args.conversationId)
  const [{ intencao }, conversa] = await Promise.all([intencaoDaConversa(ctx, id), ler.conversa(ctx, id)])
  const respostas = await ctx.umaVez('respostas-prontas', () => cannedResponsesApi.fetchAll())
  const escolhidas = escolherRespostas(respostas, intencao, 4)
  if (!escolhidas.length) {
    return vazio(respostas.length ? 'Nenhuma resposta pronta combina com esta conversa.' : 'A empresa ainda não tem respostas prontas.', 'Respostas prontas da empresa', ctx)
  }
  const nome = conversa.contact?.displayName || 'o contato'
  const props: SugestoesProps = {
    chips: escolhidas.map((r) => ({
      id: r.id,
      rotulo: r.title,
      acao: { id: `resposta-${r.id}`, rotulo: 'Enviar', ferramenta: 'preparar_envio_de_texto', resumo: `Enviar a resposta pronta “${r.title}” para ${nome}.`, mensagem: r.body },
    })),
  }
  return ok(props, 'Respostas prontas da empresa, escolhidas pela intenção', ctx)
}

// ─── Início ──────────────────────────────────────────────────────────────────

const filaAgora: Consulta = async (_args, ctx) => {
  const f = await ler.fila(ctx)
  const props: MetricaProps = {
    itens: [
      { rotulo: 'Esperando resposta', valor: f.esperando ?? 0, tom: (f.esperando ?? 0) > 0 ? 'atencao' : 'bom' },
      { rotulo: 'Sem dono', valor: f.semDono ?? 0, tom: (f.semDono ?? 0) > 0 ? 'atencao' : 'neutro' },
      {
        rotulo: 'A mais antiga espera',
        valor: typeof f.maiorEsperaMin === 'number' ? f.maiorEsperaMin : null,
        formato: 'minutos',
        tom: typeof f.maiorEsperaMin === 'number' && f.maiorEsperaMin >= 60 ? 'critico' : 'neutro',
        detalhe: typeof f.maiorEsperaMin === 'number' ? undefined : 'ninguém esperando',
      },
    ],
    link: { rotulo: 'Abrir a fila', para: '/conversations?aba=fila' },
  }
  if (f.paradas) props.itens.push({ rotulo: `Paradas há mais de ${f.horizonteDias ?? 7} dias`, valor: f.paradas, detalhe: 'fora da fila' })
  return ok(props, 'Conversas', ctx, true, 'agora')
}

const filaMaisAntigas: Consulta = async (args, ctx) => {
  const f = await ler.fila(ctx)
  const itens = (f.itens ?? []).slice().sort((a, b) => a.desde.localeCompare(b.desde)).slice(0, Number(args.limite) || 4)
  if (!itens.length) return vazio('Ninguém esperando resposta agora.', 'Conversas', ctx, 'agora')
  const conversas = await Promise.all(itens.map((i) => ler.conversa(ctx, i.id).catch(() => null)))
  const props: ListaProps = {
    total: f.esperando,
    rotuloDoTotal: 'esperando',
    itens: itens.map((i, k) => {
      const c = conversas[k]
      const min = (ctx.agora() - new Date(i.desde).getTime()) / 60_000
      return {
        id: i.id,
        titulo: c?.contact?.displayName || 'Conversa',
        subtitulo: i.semDono ? 'Sem dono' : c?.assignedUser ? `Com ${nomeDe(c.assignedUser)}` : 'Com dono, sem resposta',
        lateral: textoDaEspera(min),
        tom: min >= 60 ? 'critico' : min >= 15 ? 'atencao' : 'neutro',
        para: `/conversations?id=${i.id}`,
      }
    }),
    link: { rotulo: 'Ver a fila inteira', para: '/conversations?aba=fila' },
  }
  return ok(props, 'Conversas', ctx, true, 'agora')
}

const DIA = 86_400_000

const negociosParados: Consulta = async (args, ctx) => {
  const dias = Number(args.dias) || 7
  const r = await parados(ctx, dias)
  if (!r) return { estado: 'sem_dado', mensagem: 'A empresa ainda não tem funil.' }
  if (!r.parados.length) return vazio(`Nenhum negócio parado há ${dias} dias ou mais em “${r.funil.name}”.`, `Funil “${r.funil.name}”`, ctx, 'agora')
  const etapas = new Map(r.funil.stages.map((s) => [s.id, s]))
  const props: ListaProps = {
    total: r.parados.length,
    rotuloDoTotal: `parados há ${dias}+ dias`,
    itens: r.parados.slice(0, 5).map((d) => ({
      id: d.id,
      titulo: d.contact?.displayName || d.title,
      subtitulo: `${etapas.get(d.stageId)?.label ?? 'Etapa'}${d.amountCents ? ` · ${reais(d.amountCents)}` : ''}`,
      lateral: haQuanto(d.stageEnteredAt ?? d.updatedAt ?? d.createdAt ?? ctx.agora(), ctx.agora()).replace('há ', ''),
      tom: 'atencao',
      para: `/pipelines/${r.funil.id}`,
    })),
    link: { rotulo: `Abrir “${r.funil.name}”`, para: `/pipelines/${r.funil.id}` },
  }
  return ok(props, `Funil “${r.funil.name}”`, ctx, true, 'agora')
}

const metricasDoMes: Consulta = async (_args, ctx) => {
  const s = await ler.statsDoMes(ctx)
  const props: MetricaProps = {
    itens: [
      { rotulo: 'Conversas novas no mês', valor: typeof s.newConversations === 'number' ? s.newConversations : null },
      { rotulo: 'Resolvidas no mês', valor: typeof s.resolvedInPeriod === 'number' ? s.resolvedInPeriod : null },
      { rotulo: 'Agendamentos no mês', valor: typeof s.appointmentsScheduled === 'number' ? s.appointmentsScheduled : null },
      { rotulo: 'Resolvidas pela IA', valor: typeof s.botDeflectionRate === 'number' ? s.botDeflectionRate : null, formato: 'percentual' },
    ],
    link: { rotulo: 'Abrir o painel', para: '/dashboard' },
  }
  return ok(props, 'Painel de atendimento', ctx, true, 'este mês')
}

const metasProgresso: Consulta = async (_args, ctx) => {
  const [metas, s] = await Promise.all([
    ctx.umaVez('metas', () => api.get<MetasDoPainel>('/home/goals').then((r) => r.data ?? {})),
    ler.statsDoMes(ctx),
  ])
  const itens: MetricaProps['itens'] = []
  const menorMelhor = (rotulo: string, valorMin: number | null | undefined, metaMin: number | null | undefined) => {
    if (typeof metaMin !== 'number' || metaMin <= 0) return
    const v = typeof valorMin === 'number' ? valorMin : null
    itens.push({
      rotulo, valor: v, formato: 'minutos', detalhe: `meta: até ${textoDaEspera(metaMin)}`,
      tom: v === null ? 'neutro' : v <= metaMin ? 'bom' : 'atencao',
      progresso: v === null ? undefined : Math.min(1, metaMin / Math.max(v, 0.01)),
    })
  }
  const maiorMelhor = (rotulo: string, valorPct: number | null | undefined, metaPct: number | null | undefined) => {
    if (typeof metaPct !== 'number' || metaPct <= 0) return
    const v = typeof valorPct === 'number' ? valorPct : null
    itens.push({
      rotulo, valor: v, formato: 'percentual', detalhe: `meta: ${metaPct.toLocaleString('pt-BR')}% ou mais`,
      tom: v === null ? 'neutro' : v >= metaPct ? 'bom' : 'atencao',
      progresso: v === null ? undefined : Math.min(1, v / metaPct),
    })
  }
  const mediana = typeof s.medianResponseSeconds === 'number' ? s.medianResponseSeconds / 60 : s.medianResponseMinutes
  menorMelhor('Tempo de resposta (mediana)', mediana, metas.tempoRespostaMin)
  menorMelhor('1ª resposta humana (mediana)', s.humanFirstResponseMedianMinutes, metas.primeiraRespostaHumanaMin)
  maiorMelhor('Resolvidas pela IA', s.botDeflectionRate, metas.resolucaoIA)
  if (!itens.length) {
    const temOutras = Object.values(metas ?? {}).some((v) => typeof v === 'number')
    return vazio(temOutras ? 'As metas definidas não têm número do mês nesta prévia.' : 'Nenhuma meta definida. Defina no Painel, em Personalizar.', 'Metas do painel', ctx)
  }
  return ok({ itens, link: { rotulo: 'Ver no painel', para: '/dashboard' } } satisfies MetricaProps, 'Metas do painel', ctx, true, 'este mês')
}

const iaVerificar: Consulta = async (_args, ctx) => {
  const { data } = await conversationsApi.list({ needsReview: true } as ConversationFilters, 1, 5)
  const lista = Array.isArray(data?.data) ? data.data : []
  const total = data?.total ?? lista.length
  const props: AlertaProps = total
    ? {
        tom: 'atencao',
        titulo: `A IA passou ${total} ${total === 1 ? 'conversa' : 'conversas'} para a equipe conferir`,
        texto: 'Ela disse ter feito algo que o sistema não confirmou e transferiu. Ninguém conferiu ainda.',
        itens: lista.slice(0, 4).map((c) => ({ rotulo: c.contact?.displayName || 'Conversa', valor: c.lastAnomalyAt ? haQuanto(c.lastAnomalyAt, ctx.agora()) : haQuanto(c.lastMessageAt, ctx.agora()) })),
        link: { rotulo: 'Abrir as que pedem verificação', para: '/conversations?verificar=1' },
      }
    : { tom: 'bom', titulo: 'Nenhuma conversa pedindo verificação', texto: 'A IA não transferiu nada por ação não confirmada.' }
  return ok(props, 'Conversas que pedem verificação', ctx, true, 'agora')
}

const funilPorEtapa: Consulta = async (_args, ctx) => {
  const r = await ler.funilPadrao(ctx)
  if (!r) return { estado: 'sem_dado', mensagem: 'A empresa ainda não tem funil.' }
  const abertos = r.negocios.filter((d) => d.status === 'open')
  if (!abertos.length) return vazio(`Nenhum negócio aberto em “${r.funil.name}”.`, `Funil “${r.funil.name}”`, ctx, 'agora')
  const barras: BarrasProps['barras'] = r.funil.stages
    .filter((s) => !s.isWon && !s.isLost)
    .sort((a, b) => a.order - b.order)
    .map((s) => {
      const da = abertos.filter((d) => d.stageId === s.id)
      const soma = da.reduce((t, d) => t + (d.amountCents || 0), 0)
      return { rotulo: s.label, valor: da.length, detalhe: soma ? reais(soma) : undefined }
    })
  return ok({ barras, legenda: `Negócios abertos por etapa em “${r.funil.name}”`, link: { rotulo: 'Abrir o funil', para: `/pipelines/${r.funil.id}` } } satisfies BarrasProps, `Funil “${r.funil.name}”`, ctx, true, 'agora')
}

const funilValorAberto: Consulta = async (_args, ctx) => {
  const { data } = await pipelineAnalyticsApi.summary()
  const lista = Array.isArray(data) ? data : []
  if (!lista.length) return vazio('Sem funis com negócios abertos.', 'Funis', ctx, 'agora')
  const props: MetricaProps = {
    itens: lista.slice(0, 4).map((p) => ({
      rotulo: p.name,
      valor: p.open.amountCents / 100,
      formato: 'reais' as const,
      detalhe: `${p.open.count.toLocaleString('pt-BR')} ${p.open.count === 1 ? 'aberto' : 'abertos'}`,
    })),
  }
  return ok(props, 'Funis', ctx, true, 'agora')
}

const periodoDe = (args: Record<string, unknown>, padrao: PeriodoDoPainel = '7d'): PeriodoDoPainel => (ehPeriodo(args.periodo) ? args.periodo : padrao)

const mensagensPorOrigem: Consulta = async (args, ctx) => {
  const periodo = periodoDe(args, 'mes')
  const s = await ler.stats(ctx, periodo)
  const m = s.messagesSentBy
  if (!m) return { estado: 'sem_dado', mensagem: 'O servidor não separou as mensagens por origem.' }
  const barras: BarrasProps['barras'] = [
    { rotulo: 'Equipe', valor: m.operator },
    { rotulo: 'IA', valor: m.ai },
    { rotulo: 'Regras', valor: m.rule },
    { rotulo: 'Campanhas', valor: m.campaign },
  ]
  return ok({ barras, legenda: 'Mensagens enviadas, por quem respondeu' } satisfies BarrasProps, 'Mensagens enviadas', ctx, true, ROTULO_DO_PERIODO[periodo])
}

// ─── Painel montável (desenho v2): números por período, métricas do catálogo, comparativos ─────

const CAMPOS_DO_PAINEL: Record<string, { rotulo: string; formato?: Formato; valor: (s: HomeStats) => number | null | undefined; detalhe?: (s: HomeStats) => string | undefined }> = {
  agendamentos: {
    rotulo: 'Agendamentos',
    valor: (s) => s.appointmentsScheduled,
    detalhe: (s) => [
      typeof s.appointmentsConfirmed === 'number' ? `${s.appointmentsConfirmed.toLocaleString('pt-BR')} confirmados` : null,
      typeof s.appointmentsCancelled === 'number' ? `${s.appointmentsCancelled.toLocaleString('pt-BR')} cancelados` : null,
    ].filter(Boolean).join(' · ') || undefined,
  },
  conversas_novas: { rotulo: 'Conversas novas', valor: (s) => s.newConversations },
  resolvidas: { rotulo: 'Conversas resolvidas', valor: (s) => s.resolvedInPeriod },
  tempo_resposta: {
    rotulo: 'Tempo de resposta',
    formato: 'minutos',
    valor: (s) => (typeof s.medianResponseSeconds === 'number' ? s.medianResponseSeconds / 60 : s.medianResponseMinutes),
    detalhe: () => 'mediana',
  },
  contatos_novos: { rotulo: 'Contatos novos', valor: (s) => s.newContactsInPeriod },
}

const statsValor: Consulta = async (args, ctx) => {
  const campo = CAMPOS_DO_PAINEL[texto(args.campo)]
  if (!campo) return { estado: 'sem_dado', mensagem: 'Número que o painel não tem.' }
  const periodo = periodoDe(args)
  const s = await ler.stats(ctx, periodo)
  const v = campo.valor(s)
  const props: MetricaProps = {
    itens: [{
      rotulo: campo.rotulo,
      valor: typeof v === 'number' ? v : null,
      formato: campo.formato,
      detalhe: typeof v === 'number' ? campo.detalhe?.(s) : 'o servidor não mandou este número',
    }],
  }
  return ok(props, `${campo.rotulo} no painel de atendimento`, ctx, true, ROTULO_DO_PERIODO[periodo])
}

const iaResolveu: Consulta = async (args, ctx) => {
  const periodo = periodoDe(args)
  const s = await ler.stats(ctx, periodo)
  const taxa = typeof s.botDeflectionRate === 'number' ? s.botDeflectionRate : null
  const props: MetricaProps = {
    itens: [{
      rotulo: 'Resolvidas pela IA',
      valor: taxa,
      formato: 'percentual',
      detalhe: taxa === null ? 'nenhuma conversa resolvida no período' : typeof s.botResolved === 'number' ? `${s.botResolved.toLocaleString('pt-BR')} ${s.botResolved === 1 ? 'conversa' : 'conversas'} sem pessoa` : undefined,
    }],
  }
  return ok(props, 'Conversas resolvidas', ctx, true, ROTULO_DO_PERIODO[periodo])
}

const filaBarras: Consulta = async (_args, ctx) => {
  const f = await ler.fila(ctx)
  const barras: BarrasProps['barras'] = [
    { rotulo: 'Esperando resposta', valor: f.esperando ?? 0 },
    { rotulo: 'Sem dono', valor: f.semDono ?? 0 },
    ...(typeof f.comDonoSemResposta === 'number' ? [{ rotulo: 'Com dono, sem resposta', valor: f.comDonoSemResposta }] : []),
    ...(f.paradas ? [{ rotulo: `Paradas há ${f.horizonteDias ?? 7}+ dias`, valor: f.paradas }] : []),
  ]
  return ok({ barras, link: { rotulo: 'Abrir a fila', para: '/conversations?aba=fila' } } satisfies BarrasProps, 'Conversas', ctx, true, 'agora')
}

/** Os negócios abertos parados há `dias` ou mais no funil padrão (ordem: o mais antigo primeiro). */
async function parados(ctx: ContextoDaConsulta, dias: number) {
  const r = await ler.funilPadrao(ctx)
  if (!r) return null
  const limite = ctx.agora() - dias * DIA
  const desde = (d: Deal) => d.stageEnteredAt ?? d.updatedAt ?? d.createdAt
  const lista = r.negocios
    .filter((d) => d.status === 'open')
    .filter((d) => { const x = desde(d); return x ? new Date(x).getTime() < limite : false })
    .sort((a, b) => String(desde(a) ?? '').localeCompare(String(desde(b) ?? '')))
  return { ...r, parados: lista }
}

const negociosParadosPorEtapa: Consulta = async (args, ctx) => {
  const dias = Number(args.dias) || 7
  const r = await parados(ctx, dias)
  if (!r) return { estado: 'sem_dado', mensagem: 'A empresa ainda não tem funil.' }
  if (!r.parados.length) return vazio(`Nenhum negócio parado há ${dias} dias ou mais em “${r.funil.name}”.`, `Funil “${r.funil.name}”`, ctx, 'agora')
  const barras: BarrasProps['barras'] = r.funil.stages
    .filter((s) => !s.isWon && !s.isLost)
    .sort((a, b) => a.order - b.order)
    .map((s) => {
      const da = r.parados.filter((d) => d.stageId === s.id)
      const soma = da.reduce((t, d) => t + (d.amountCents || 0), 0)
      return { rotulo: s.label, valor: da.length, detalhe: soma ? reais(soma) : undefined }
    })
    .filter((b) => b.valor > 0)
  return ok({ barras, legenda: `Parados há ${dias}+ dias, por etapa`, link: { rotulo: 'Abrir o funil', para: `/pipelines/${r.funil.id}` } } satisfies BarrasProps, `Funil “${r.funil.name}”`, ctx, true, 'agora')
}

const negociosParadosTotal: Consulta = async (args, ctx) => {
  const dias = Number(args.dias) || 7
  const r = await parados(ctx, dias)
  if (!r) return { estado: 'sem_dado', mensagem: 'A empresa ainda não tem funil.' }
  const soma = r.parados.reduce((t, d) => t + (d.amountCents || 0), 0)
  const props: MetricaProps = {
    itens: [
      { rotulo: `Parados há ${dias}+ dias`, valor: r.parados.length, tom: r.parados.length ? 'atencao' : 'neutro' },
      { rotulo: 'Valor parado', valor: soma / 100, formato: 'reais' },
    ],
    link: { rotulo: `Abrir “${r.funil.name}”`, para: `/pipelines/${r.funil.id}` },
  }
  return ok(props, `Funil “${r.funil.name}”`, ctx, true, 'agora')
}

const FORMATO_DA_UNIDADE: Record<string, Formato> = { count: 'numero', percent: 'percentual', currency: 'reais' }
const naUnidade = (unidade: string, v: number | null | undefined) => (typeof v === 'number' ? (unidade === 'currency' ? v / 100 : v) : null)

interface MetricaDaRede { chave: string; rotulo: string; unidade: string; porUnidade?: Array<{ nome: string; valor: number | null; estado: string }> }

/** A métrica por unidade da rede. 403 = a conta não é uma rede. */
async function metricaDaRede(ctx: ContextoDaConsulta, chave: string, periodo: PeriodoDoPainel) {
  const params = { ...paramsDoPeriodo(periodo, ctx.agora()), keys: chave }
  try {
    const r = await ctx.umaVez(`rede:${JSON.stringify(params)}`, () => api.get<{ metricas?: MetricaDaRede[] }>('/network/home/metrics', { params }).then((x) => x.data))
    return (r?.metricas ?? []).find((m) => m.chave === chave) ?? null
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status
    if (status === 403) return 'nao_e_rede' as const
    throw e
  }
}

async function metricaDaEmpresa(ctx: ContextoDaConsulta, chave: string, periodo: PeriodoDoPainel) {
  const params = { ...paramsDoPeriodo(periodo, ctx.agora()), keys: chave }
  const r = await ctx.umaVez(`metricas:${JSON.stringify(params)}`, () => api.get<RespostaDasMetricas>('/home/metrics', { params }).then((x) => x.data))
  return (r?.metricas ?? []).find((m) => m.chave === chave) ?? null
}

const NAO_E_REDE: ResultadoDoBloco = { estado: 'sem_dado', mensagem: 'Esta conta não é uma rede de unidades.' }
const SEM_METRICA: ResultadoDoBloco = { estado: 'sem_dado', mensagem: 'Esta métrica não está publicada para o seu papel.' }

const metricaValor: Consulta = async (args, ctx) => {
  const chave = texto(args.chave)
  const periodo = periodoDe(args)
  const recorte = ROTULO_DO_PERIODO[periodo]
  const fonte = `Métrica ${texto(args.rotulo).toLowerCase() || chave}`
  if (args.porUnidade) {
    const m = await metricaDaRede(ctx, chave, periodo)
    if (m === 'nao_e_rede') return NAO_E_REDE
    if (!m?.porUnidade?.length) return SEM_METRICA
    const props: MetricaProps = {
      itens: m.porUnidade.slice(0, 8).map((u) => ({
        rotulo: u.nome,
        valor: naUnidade(m.unidade, u.valor),
        formato: FORMATO_DA_UNIDADE[m.unidade],
        detalhe: u.valor === null ? (u.estado === 'sem_metrica' ? 'a unidade não tem esta métrica' : 'sem dado no período') : undefined,
      })),
    }
    return ok(props, `${fonte}, por unidade`, ctx, true, recorte)
  }
  const m = await metricaDaEmpresa(ctx, chave, periodo)
  if (!m) return SEM_METRICA
  if (m.estado === 'erro' || m.estado === 'tempo_esgotado') return { estado: 'erro', mensagem: apoioDoNegocio(m) ?? 'Não foi possível calcular agora.' }
  const valor = naUnidade(m.unidade, m.valor)
  const anterior = m.comparavel ? naUnidade(m.unidade, m.anterior) : null
  const v = variacao(valor, anterior, m.unidade)
  const comparacao = v.trend === null ? null
    : `${v.trend > 0 ? '+' : ''}${v.trend.toLocaleString('pt-BR')}${v.trendUnit === 'pp' ? ' p.p.' : '%'} em relação ao período anterior`
  const props: MetricaProps = {
    itens: [{
      rotulo: m.rotulo,
      valor,
      formato: FORMATO_DA_UNIDADE[m.unidade],
      detalhe: valor === null ? apoioDoNegocio(m) ?? 'sem dado no período' : comparacao ?? apoioDoNegocio(m) ?? undefined,
    }],
  }
  return ok(props, fonte, ctx, true, recorte)
}

const DDMM = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })

const metricaBarras: Consulta = async (args, ctx) => {
  const chave = texto(args.chave)
  const periodo = periodoDe(args)
  const recorte = ROTULO_DO_PERIODO[periodo]
  const fonte = `Métrica ${texto(args.rotulo).toLowerCase() || chave}`
  if (args.porUnidade) {
    const m = await metricaDaRede(ctx, chave, periodo)
    if (m === 'nao_e_rede') return NAO_E_REDE
    if (!m?.porUnidade?.length) return SEM_METRICA
    const barras = m.porUnidade.filter((u) => u.valor !== null).map((u) => ({ rotulo: u.nome, valor: naUnidade(m.unidade, u.valor) ?? 0 }))
    if (!barras.length) return vazio('Nenhuma unidade tem dado no período.', `${fonte}, por unidade`, ctx, recorte)
    return ok({ barras, formato: FORMATO_DA_UNIDADE[m.unidade], legenda: `${m.rotulo}, por unidade` } satisfies BarrasProps, `${fonte}, por unidade`, ctx, true, recorte)
  }
  const m = await metricaDaEmpresa(ctx, chave, periodo)
  if (!m) return SEM_METRICA
  const formato = FORMATO_DA_UNIDADE[m.unidade]
  const pontos = (m.serie?.pontos ?? []).filter((p) => p.valor !== null).slice(-14)
  if (pontos.length >= 2) {
    const barras = pontos.map((p) => ({ rotulo: DDMM.format(new Date(`${p.data.slice(0, 10)}T12:00:00Z`)), valor: naUnidade(m.unidade, p.valor) ?? 0 }))
    return ok({ barras, formato, legenda: `${m.rotulo}, por ${m.serie?.granularidade === 'semana' ? 'semana' : 'dia'}` } satisfies BarrasProps, fonte, ctx, true, recorte)
  }
  const quebra = (m.quebra ?? []).filter((q) => q.valor !== null)
  if (quebra.length) {
    const barras = quebra.slice(0, 8).map((q) => ({ rotulo: q.rotulo, valor: naUnidade(m.unidade, q.valor) ?? 0 }))
    return ok({ barras, formato, legenda: m.rotulo } satisfies BarrasProps, fonte, ctx, true, recorte)
  }
  return { estado: 'sem_dado', mensagem: `“${m.rotulo}” não tem série nem partes neste período para virar barras.` }
}

const equipeAgora: Consulta = async (_args, ctx) => {
  const pessoas = await ler.disponiveis(ctx)
  if (!pessoas.length) return vazio('Ninguém da equipe encontrado.', 'Equipe', ctx, 'agora')
  const online = pessoas.filter((p) => p.isOnline).length
  const props: ListaProps = {
    total: online,
    rotuloDoTotal: 'online agora',
    itens: pessoas.slice(0, 6).map((p) => ({
      id: p.id,
      titulo: nomeDe(p),
      subtitulo: p.isOnline ? 'Online' : 'Offline',
      lateral: `${p.activeConversations} em andamento`,
      tom: p.isOnline ? 'bom' : 'neutro',
    })),
  }
  return ok(props, 'Equipe', ctx, true, 'agora')
}

const STATUS_DA_CAMPANHA: Record<string, string> = {
  draft: 'Rascunho', scheduled: 'Agendada', sending: 'Enviando', sent: 'Enviada', failed: 'Falhou', cancelled: 'Cancelada', stopped: 'Parada', paused: 'Pausada',
}

const campanhasRecentes: Consulta = async (_args, ctx) => {
  const { data } = await campaignsApi.list()
  const lista = (Array.isArray(data) ? data : []).slice().sort((a, b) => String(b.sentAt ?? b.createdAt).localeCompare(String(a.sentAt ?? a.createdAt)))
  if (!lista.length) return vazio('Nenhuma campanha ainda.', 'Campanhas', ctx)
  const props: ListaProps = {
    total: lista.length,
    rotuloDoTotal: 'campanhas',
    itens: lista.slice(0, 5).map((c) => {
      const st = c.stats
      const resposta = st && st.delivered ? `${Math.round(((st.replied ?? 0) / st.delivered) * 100)}% responderam` : undefined
      return {
        id: c.id,
        titulo: c.name,
        subtitulo: [STATUS_DA_CAMPANHA[c.status] ?? c.status, c.sentAt ? dataDeBrasilia(c.sentAt) : null].filter(Boolean).join(' · '),
        lateral: resposta ?? (st ? `${st.total.toLocaleString('pt-BR')} contatos` : undefined),
        tom: c.status === 'failed' || c.status === 'stopped' ? 'critico' : 'neutro',
        para: '/campaigns',
      }
    }),
    link: { rotulo: 'Abrir Campanhas', para: '/campaigns' },
  }
  return ok(props, 'Campanhas', ctx)
}

// ─── Campanhas por intenção ──────────────────────────────────────────────────

/** O segmento que a prévia de público do backend entende, a partir do plano. */
export function segmentoDoPlano(p: PlanoDeCampanha['publico']): CampaignSegment {
  if (p.todos) return { type: 'filter', filterOptIn: true }
  return {
    type: 'filter',
    filterOptIn: true,
    ...(p.etiquetas.length ? { filterTagIds: p.etiquetas.map((e) => e.id) } : {}),
    ...(p.etapas.length ? { filterStages: p.etapas.map((e) => e.key) } : {}),
    ...(p.semConversa ? { filterHasConversations: false } : {}),
  }
}

const campanhaPublico: Consulta = async (args, ctx) => {
  const segmento = args.segmento as CampaignSegment
  const chave = JSON.stringify(segmento)
  const [contagem, amostra] = await Promise.all([
    ctx.umaVez(`segcount:${chave}`, () => campaignsApi.countSegment(segmento).then((r) => r.data.count)),
    campaignsApi.previewSegment(segmento, 1, 5).then((r) => r.data.data ?? []),
  ])
  const props: PublicoProps = {
    total: contagem,
    descricao: texto(args.descricao) || 'Contatos que aceitam mensagens',
    amostra: amostra.map((c) => ({ nome: mascararNome(c.displayName), telefone: mascararTelefone(c.waId), etapa: c.stage })),
  }
  if (!contagem) return vazio(`Nenhum contato em: ${props.descricao.toLowerCase()}.`, 'Contatos do público', ctx, 'agora')
  return ok(props, 'Contatos do público', ctx, true, 'agora')
}

const campanhaMensagem: Consulta = async (args, ctx) => {
  const modelos = await ctx.umaVez('modelos-aprovados', () => templatesApi.list('APPROVED').then((r) => (Array.isArray(r.data) ? r.data : []).filter((t) => t.status === 'APPROVED')))
  const palavras = Array.isArray(args.palavras) ? (args.palavras as string[]) : []
  const m = escolherModelo(modelos, palavras)
  if (!m) return { estado: 'sem_dado', mensagem: 'Não há modelo aprovado pela Meta nesta conta.' }
  const props: MensagemProps = {
    nome: m.name,
    categoria: m.category,
    idioma: m.language,
    cabecalho: m.headerType === 'TEXT' ? m.headerText : m.headerType ? `[${m.headerType === 'IMAGE' ? 'imagem' : m.headerType === 'VIDEO' ? 'vídeo' : 'documento'}]` : undefined,
    corpo: m.body,
    rodape: m.footer,
    botoes: (m.buttons ?? []).map((b) => (b as { text?: string }).text ?? '').filter(Boolean),
    variaveis: m.bodyVariables,
  }
  return ok(props, `Modelos aprovados pela Meta (${modelos.length})`, ctx)
}

const campanhaQuando: Consulta = async (args, ctx) => {
  const quando = args.quando as PlanoDeCampanha['quando']
  const regras = await regrasDaEmpresaApi.ler()
  const h = proporHorario(quando, regras.semDisparo, ctx.agora())
  const itens: NonNullable<AlertaProps['itens']> = [{ rotulo: 'Pedido', valor: quando.descricao }]
  if (h.conflito) itens.push({ rotulo: 'Regra da empresa', valor: textoDaJanela(h.conflito), tom: 'atencao' })
  itens.push({ rotulo: h.conflito ? 'Proposto (primeiro horário livre)' : 'Proposto', valor: dataHoraDeBrasilia(h.propostoEm), tom: h.conflito ? 'atencao' : 'bom' })
  const props: AlertaProps = {
    tom: h.conflito ? 'atencao' : 'bom',
    titulo: h.conflito ? 'O horário pedido cai numa janela sem disparo' : 'Horário dentro das regras da empresa',
    texto: regras.semDisparo.length
      ? `${regras.semDisparo.length} ${regras.semDisparo.length === 1 ? 'regra' : 'regras'} sem disparo conferidas (horário de Brasília).`
      : 'A empresa não tem janelas sem disparo.',
    itens,
  }
  return ok(props, 'Regras de envio da empresa', ctx)
}

const campanhaCusto: Consulta = async (args, ctx) => {
  const segmento = args.segmento as CampaignSegment
  const chave = JSON.stringify(segmento)
  const [contagem, campanhas] = await Promise.all([
    ctx.umaVez(`segcount:${chave}`, () => campaignsApi.countSegment(segmento).then((r) => r.data.count)),
    ctx.umaVez('campanhas-enviadas', () => campaignsApi.list('sent').then((r) => r.data).catch(() => [])),
  ])
  const comEntrega = campanhas.filter((c) => c.stats && c.stats.delivered > 0).slice(0, 5)
  const taxa = comEntrega.length
    ? comEntrega.reduce((t, c) => t + (c.stats.replied ?? 0), 0) / comEntrega.reduce((t, c) => t + c.stats.delivered, 0)
    : null
  const props: MetricaProps = {
    itens: [
      { rotulo: 'Contatos', valor: contagem },
      // Sem fonte de preço por conversa da Meta no app: o número não é inventado.
      { rotulo: 'Custo estimado', valor: null, detalhe: 'preço por conversa da Meta não ligado' },
      {
        rotulo: 'Respostas previstas',
        valor: taxa === null ? null : Math.round(contagem * taxa),
        detalhe: taxa === null ? 'sem campanha enviada para comparar' : `média de ${Math.round(taxa * 100)}% nas últimas ${comEntrega.length} campanhas`,
      },
    ],
  }
  return ok(props, 'Contatos do público e campanhas já enviadas', ctx)
}

/** O registro: só o que está aqui pode ser referenciado por uma spec. */
export const CONSULTAS: Record<string, Consulta> = {
  'conversa.resumo': conversaResumo,
  'conversa.intencao': conversaIntencao,
  'contato.ficha': contatoFicha,
  'conversa.proximo': conversaProximo,
  'agenda.horarios': agendaHorarios,
  'conversa.sugestoes': conversaSugestoes,
  'fila.agora': filaAgora,
  'fila.maisAntigas': filaMaisAntigas,
  'negocios.parados': negociosParados,
  'metricas.mes': metricasDoMes,
  'metas.progresso': metasProgresso,
  'ia.verificar': iaVerificar,
  'funil.porEtapa': funilPorEtapa,
  'funil.valorAberto': funilValorAberto,
  'ia.porOrigem': mensagensPorOrigem,
  'ia.resolveu': iaResolveu,
  'stats.valor': statsValor,
  'fila.barras': filaBarras,
  'negocios.paradosPorEtapa': negociosParadosPorEtapa,
  'negocios.paradosTotal': negociosParadosTotal,
  'metrica.valor': metricaValor,
  'metrica.barras': metricaBarras,
  'equipe.agora': equipeAgora,
  'campanhas.recentes': campanhasRecentes,
  'campanha.publico': campanhaPublico,
  'campanha.mensagem': campanhaMensagem,
  'campanha.quando': campanhaQuando,
  'campanha.custo': campanhaCusto,
}
