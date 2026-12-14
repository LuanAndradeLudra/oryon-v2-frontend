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
import type { CampaignSegment, Contact, Conversation, ConversationFilters, Deal, HomeStats, Message, Pipeline } from '@/types'
import type {
  AlertaProps, BarrasProps, FichaProps, HorariosProps, ListaProps, MensagemProps, MetricaProps,
  ProximoPassoProps, PublicoProps, ResumoProps, SugestoesProps,
} from './props'
import {
  ROTULO_DA_INTENCAO, dataDeBrasilia, dataHoraDeBrasilia, detectarIntencao, escolherModelo, escolherRespostas,
  haQuanto, mascararNome, mascararTelefone, proporHorario, proximoPasso, reais, resumirPorRegras, textoDaEspera,
  textoDaMensagem, type PlanoDeCampanha,
} from './regras'
import type { AcaoDoBloco, Consulta, ContextoDaConsulta, ResultadoDoBloco } from './tipos'

// ─── Ajudantes ───────────────────────────────────────────────────────────────

const ok = (props: object, fonte: string, ctx: ContextoDaConsulta, conferido = true): ResultadoDoBloco =>
  ({ estado: 'ok', props: props as Record<string, unknown>, proveniencia: { fonte, lidoEm: ctx.agora(), conferido } })

const vazio = (mensagem: string, fonte: string, ctx: ContextoDaConsulta): ResultadoDoBloco =>
  ({ estado: 'vazio', mensagem, proveniencia: { fonte, lidoEm: ctx.agora(), conferido: true } })

const texto = (v: unknown) => (typeof v === 'string' ? v : '')

/** As leituras compartilhadas da visão (a mesma rota pedida por vários blocos vai à rede uma vez). */
const ler = {
  mensagens: (ctx: ContextoDaConsulta, id: string) =>
    ctx.umaVez(`msgs:${id}`, () => messagesApi.list(id, 1, 50).then((r) => (Array.isArray(r.data?.data) ? r.data.data : []) as Message[])),
  conversa: (ctx: ContextoDaConsulta, id: string) => ctx.umaVez(`conv:${id}`, () => conversationsApi.get(id).then((r) => r.data as Conversation)),
  contato: (ctx: ContextoDaConsulta, id: string) => ctx.umaVez(`contato:${id}`, () => contactsApi.get(id).then((r) => r.data as Contact)),
  fila: (ctx: ContextoDaConsulta) => ctx.umaVez('fila', () => api.get<FilaDoServidor>('/home/queue').then((r) => r.data)),
  statsDoMes: (ctx: ContextoDaConsulta) => ctx.umaVez('stats:month', () => api.get<HomeStats>('/home/stats', { params: { range: 'month' } }).then((r) => r.data)),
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
  if (!msgs.length) return vazio('Ainda não há mensagens nesta conversa.', 'GET /conversations/:id/messages', ctx)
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
  return ok(props, `Últimas ${msgs.length} mensagens · regras simples, sem IA`, ctx, false)
}

const conversaIntencao: Consulta = async (args, ctx) => {
  const { intencao, palavras } = await intencaoDaConversa(ctx, texto(args.conversationId))
  const props: AlertaProps = intencao === 'nenhuma'
    ? { tom: 'neutro', titulo: 'Sem intenção clara', texto: 'As últimas mensagens do contato não trazem um pedido reconhecível.' }
    : { tom: 'neutro', titulo: ROTULO_DA_INTENCAO[intencao], texto: `Pelas palavras: ${palavras.map((p) => `“${p}”`).join(', ')}.` }
  return ok(props, 'Palavras-chave nas falas do contato · sem IA', ctx, false)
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
  return ok(props, 'GET /contacts/:id · GET /deals', ctx)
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
  return ok(props, 'Mensagens e estado da conversa · regras simples, sem IA', ctx, false)
}

const agendaHorarios: Consulta = async (args, ctx) => {
  const { intencao } = await intencaoDaConversa(ctx, texto(args.conversationId))
  if (intencao !== 'agendar' && intencao !== 'remarcar') {
    return vazio('Nenhum pedido de horário nas últimas mensagens.', 'Palavras-chave nas falas do contato', ctx)
  }
  const profissionais = await practitionersApi.list().then((r) => r.data.filter((p) => p.active).map((p) => (p.category ? `${p.name} · ${p.category}` : p.name))).catch(() => [])
  const props: HorariosProps = { ligada: false, profissionais: profissionais.slice(0, 4) }
  return ok(props, 'GET /practitioners · agenda não ligada', ctx)
}

const conversaSugestoes: Consulta = async (args, ctx) => {
  const id = texto(args.conversationId)
  const [{ intencao }, conversa] = await Promise.all([intencaoDaConversa(ctx, id), ler.conversa(ctx, id)])
  const respostas = await ctx.umaVez('respostas-prontas', () => cannedResponsesApi.fetchAll())
  const escolhidas = escolherRespostas(respostas, intencao, 4)
  if (!escolhidas.length) {
    return vazio(respostas.length ? 'Nenhuma resposta pronta combina com esta conversa.' : 'A empresa ainda não tem respostas prontas.', 'GET /canned-responses', ctx)
  }
  const nome = conversa.contact?.displayName || 'o contato'
  const props: SugestoesProps = {
    chips: escolhidas.map((r) => ({
      id: r.id,
      rotulo: r.title,
      acao: { id: `resposta-${r.id}`, rotulo: 'Enviar', ferramenta: 'preparar_envio_de_texto', resumo: `Enviar a resposta pronta “${r.title}” para ${nome}.`, mensagem: r.body },
    })),
  }
  return ok(props, 'GET /canned-responses · escolhidas pela intenção', ctx)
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
  return ok(props, 'GET /home/queue', ctx)
}

const filaMaisAntigas: Consulta = async (args, ctx) => {
  const f = await ler.fila(ctx)
  const itens = (f.itens ?? []).slice().sort((a, b) => a.desde.localeCompare(b.desde)).slice(0, Number(args.limite) || 4)
  if (!itens.length) return vazio('Ninguém esperando resposta agora.', 'GET /home/queue', ctx)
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
  return ok(props, 'GET /home/queue · GET /conversations/:id', ctx)
}

const DIA = 86_400_000

const negociosParados: Consulta = async (args, ctx) => {
  const dias = Number(args.dias) || 7
  const r = await ler.funilPadrao(ctx)
  if (!r) return { estado: 'sem_dado', mensagem: 'A empresa ainda não tem funil.' }
  const limite = ctx.agora() - dias * DIA
  const etapas = new Map(r.funil.stages.map((s) => [s.id, s]))
  const parados = r.negocios
    .filter((d) => d.status === 'open')
    .filter((d) => { const desde = d.stageEnteredAt ?? d.updatedAt ?? d.createdAt; return desde ? new Date(desde).getTime() < limite : false })
    .sort((a, b) => String(a.stageEnteredAt ?? a.updatedAt ?? '').localeCompare(String(b.stageEnteredAt ?? b.updatedAt ?? '')))
  if (!parados.length) return vazio(`Nenhum negócio parado há ${dias} dias ou mais em “${r.funil.name}”.`, 'GET /deals?pipelineId=', ctx)
  const props: ListaProps = {
    total: parados.length,
    rotuloDoTotal: `parados há ${dias}+ dias`,
    itens: parados.slice(0, 5).map((d) => ({
      id: d.id,
      titulo: d.contact?.displayName || d.title,
      subtitulo: `${etapas.get(d.stageId)?.label ?? 'Etapa'}${d.amountCents ? ` · ${reais(d.amountCents)}` : ''}`,
      lateral: haQuanto(d.stageEnteredAt ?? d.updatedAt ?? d.createdAt ?? ctx.agora(), ctx.agora()).replace('há ', ''),
      tom: 'atencao',
      para: `/pipelines/${r.funil.id}`,
    })),
    link: { rotulo: `Abrir “${r.funil.name}”`, para: `/pipelines/${r.funil.id}` },
  }
  return ok(props, 'GET /settings/pipelines · GET /deals?pipelineId=', ctx)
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
  return ok(props, 'GET /home/stats?range=month', ctx)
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
    return vazio(temOutras ? 'As metas definidas não têm número do mês nesta prévia.' : 'Nenhuma meta definida. Defina no Painel, em Personalizar.', 'GET /home/goals', ctx)
  }
  return ok({ itens, link: { rotulo: 'Ver no painel', para: '/dashboard' } } satisfies MetricaProps, 'GET /home/goals · GET /home/stats?range=month', ctx)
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
  return ok(props, 'GET /conversations?needsReview=true', ctx)
}

const funilPorEtapa: Consulta = async (_args, ctx) => {
  const r = await ler.funilPadrao(ctx)
  if (!r) return { estado: 'sem_dado', mensagem: 'A empresa ainda não tem funil.' }
  const abertos = r.negocios.filter((d) => d.status === 'open')
  if (!abertos.length) return vazio(`Nenhum negócio aberto em “${r.funil.name}”.`, 'GET /deals?pipelineId=', ctx)
  const barras: BarrasProps['barras'] = r.funil.stages
    .filter((s) => !s.isWon && !s.isLost)
    .sort((a, b) => a.order - b.order)
    .map((s) => {
      const da = abertos.filter((d) => d.stageId === s.id)
      const soma = da.reduce((t, d) => t + (d.amountCents || 0), 0)
      return { rotulo: s.label, valor: da.length, detalhe: soma ? reais(soma) : undefined }
    })
  return ok({ barras, legenda: `Negócios abertos por etapa em “${r.funil.name}”`, link: { rotulo: 'Abrir o funil', para: `/pipelines/${r.funil.id}` } } satisfies BarrasProps, 'GET /deals?pipelineId=', ctx)
}

const funilValorAberto: Consulta = async (_args, ctx) => {
  const { data } = await pipelineAnalyticsApi.summary()
  const lista = Array.isArray(data) ? data : []
  if (!lista.length) return vazio('Sem funis com negócios abertos.', 'GET /analytics/pipelines/summary', ctx)
  const props: MetricaProps = {
    itens: lista.slice(0, 4).map((p) => ({
      rotulo: p.name,
      valor: p.open.amountCents / 100,
      formato: 'reais' as const,
      detalhe: `${p.open.count.toLocaleString('pt-BR')} ${p.open.count === 1 ? 'aberto' : 'abertos'}`,
    })),
  }
  return ok(props, 'GET /analytics/pipelines/summary', ctx)
}

const mensagensPorOrigem: Consulta = async (_args, ctx) => {
  const s = await ler.statsDoMes(ctx)
  const m = s.messagesSentBy
  if (!m) return { estado: 'sem_dado', mensagem: 'O servidor não separou as mensagens por origem.' }
  const barras: BarrasProps['barras'] = [
    { rotulo: 'Equipe', valor: m.operator },
    { rotulo: 'IA', valor: m.ai },
    { rotulo: 'Regras', valor: m.rule },
    { rotulo: 'Campanhas', valor: m.campaign },
  ]
  return ok({ barras, legenda: 'Mensagens enviadas no mês, por origem' } satisfies BarrasProps, 'GET /home/stats?range=month', ctx)
}

const equipeAgora: Consulta = async (_args, ctx) => {
  const pessoas = await ler.disponiveis(ctx)
  if (!pessoas.length) return vazio('Ninguém da equipe encontrado.', 'GET /users/available', ctx)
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
  return ok(props, 'GET /users/available', ctx)
}

const STATUS_DA_CAMPANHA: Record<string, string> = {
  draft: 'Rascunho', scheduled: 'Agendada', sending: 'Enviando', sent: 'Enviada', failed: 'Falhou', cancelled: 'Cancelada', stopped: 'Parada', paused: 'Pausada',
}

const campanhasRecentes: Consulta = async (_args, ctx) => {
  const { data } = await campaignsApi.list()
  const lista = (Array.isArray(data) ? data : []).slice().sort((a, b) => String(b.sentAt ?? b.createdAt).localeCompare(String(a.sentAt ?? a.createdAt)))
  if (!lista.length) return vazio('Nenhuma campanha ainda.', 'GET /campaigns', ctx)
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
  return ok(props, 'GET /campaigns', ctx)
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
  if (!contagem) return vazio(`Nenhum contato em: ${props.descricao.toLowerCase()}.`, 'POST /campaigns/segment-count', ctx)
  return ok(props, 'POST /campaigns/segment-count · POST /campaigns/segment-preview', ctx)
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
  return ok(props, `GET /templates?status=APPROVED · ${modelos.length} aprovados`, ctx)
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
  return ok(props, 'GET /regras-da-empresa', ctx)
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
  return ok(props, 'POST /campaigns/segment-count · GET /campaigns?status=sent', ctx)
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
  'mensagens.porOrigem': mensagensPorOrigem,
  'equipe.agora': equipeAgora,
  'campanhas.recentes': campanhasRecentes,
  'campanha.publico': campanhaPublico,
  'campanha.mensagem': campanhaMensagem,
  'campanha.quando': campanhaQuando,
  'campanha.custo': campanhaCusto,
}
