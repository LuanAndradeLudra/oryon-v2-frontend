// O pedido em texto → um PLANO (operações na tela, ou o pedido de campanha), atrás de UMA interface:
//
//   interpretarPedido(pedido, contexto) => Promise<Plano>
//
// O contexto leva a tela, a descrição atual, o bloco selecionado e o catálogo. Duas versões atrás da
// mesma interface (desenho v2 §16, "IA (Rápido) + regras de reserva"):
//   - REGRAS (custo zero): as métricas são reconhecidas pelo catálogo real da empresa e pelas fontes
//     registradas. Nunca inventam bloco nem número; as recusas do validador voltam na resposta.
//   - IA (o Copiloto Rápido, `interpretadorComIA.ts`): o gateway devolve as MESMAS operações, que passam
//     pelo mesmo validador (`aplicarOperacoes`).
// Política (custo zero primeiro): o ajuste curto que as regras entendem com certeza (desfazer, período,
// tirar ou renomear um bloco, trocar a representação, pôr em destaque) não chama a IA; o resto vai à IA;
// se ela recusar ou falhar, vale o plano das regras, e o passo diz numa linha que foram as regras.

import { normalizar } from './regras'
import { interpretarPelaIA } from './interpretadorComIA'
import {
  FAIXA_DO_VISUAL, GRUPOS_DO_PAINEL, NOME_DO_VISUAL, PAINEL_PADRAO, acharFontes, fonteDoBloco, fontesDoPainel,
  type FonteDoPainel, type GrupoDoPainel, type MetricaDoCatalogo, type VisualDoBloco,
} from './painel/fontesDoPainel'
import {
  DIAS_DO_PERIODO, MAX_BLOCOS, PERIODO_PADRAO, aplicarOperacoes, blocosDe, montarBloco, nomeNaFrase,
  type BlocoDaTela, type Operacao, type PeriodoDoPainel, type TelaSpec,
} from './tela'
import {
  ajustarPedidoDeCampanha, interpretarPedidoDeCampanha,
  type CatalogoDoPedido, type PedidoDeCampanha, type SecaoDaCampanha,
} from './campanha/pedidoDeCampanha'

// ─── A interface ─────────────────────────────────────────────────────────────

export interface ContextoDoPedido {
  tela: 'dashboard' | 'campanha'
  /** O painel aberto (null = Agora, Relatórios ou nenhum). */
  spec: TelaSpec | null
  /** O bloco que a pessoa clicou: vai como contexto ("troque isto para barras"). */
  selecionado: string | null
  /** As métricas do catálogo da empresa (`GET /home/metrics/catalog`). */
  catalogo: MetricaDoCatalogo[]
  titulosDosPaineis?: string[]
  novoIdDePainel?: () => string
  /**
   * Na tela de campanha: etiquetas e etapas reais, o pedido já em andamento (para ajustes) e os modelos
   * aprovados (nome e corpo: a IA escolhe as palavras do assunto por eles).
   */
  campanha?: CatalogoDoPedido & { atual: PedidoDeCampanha | null; modelos?: Array<{ id: string; name: string; body: string }> }
}

/** Quem entendeu o pedido, e a linha discreta que o passo "Lendo o pedido" mostra. */
export interface OrigemDoPlano { por: 'ia' | 'regras'; linha: string }

export type Plano = (
  /** `ressalvas`: as regras deixaram parte do pedido de fora (o motivo está na resposta). */
  | { tipo: 'painel'; operacoes: Operacao[]; resposta: string; entendeu: boolean; ressalvas?: boolean }
  | { tipo: 'campanha'; pedido: PedidoDeCampanha; secoes: SecaoDaCampanha[]; resposta: string; entendeu: true }
  | { tipo: 'comando'; comando: 'desfazer' | 'refazer' | 'antes_do_pedido'; resposta: string; entendeu: true }
  | { tipo: 'nada'; resposta: string; entendeu: false }
) & { origem?: OrigemDoPlano }

export type Interpretador = (pedido: string, contexto: ContextoDoPedido) => Promise<Plano>

/** A IA (Rápido) entende o que não é ajuste simples; as regras ficam de reserva. */
export const IA_LIGADA: boolean = true

/** O encaixe do modelo Rápido (mesma assinatura): chama `POST /copiloto/tela/interpretar`. */
export const interpretarComIA: Interpretador | null = interpretarPelaIA

export const LINHA_DA_IA = 'Entendido pelo Copiloto Rápido (IA).'
export const LINHA_DO_AJUSTE = 'Ajuste simples: entendido sem IA.'

/** A linha de quando a IA recusou ou falhou e valeram as regras (sem termo técnico). */
export function linhaDaReserva(erro: unknown): string {
  const e = (erro ?? {}) as { status?: unknown; codigo?: unknown }
  const motivo = e.codigo === 'franquia_esgotada' ? 'a franquia do Copiloto deste mês acabou'
    : e.status === 402 ? 'o Copiloto com IA não está liberado nesta conta'
      : e.status === 429 ? 'foram muitos pedidos seguidos'
        : e.codigo === 'tempo_esgotado' || e.status === 504 ? 'a IA demorou para responder'
          : 'a IA não respondeu agora'
  return `Entendido pelas regras desta tela: ${motivo}.`
}

/** Um ajuste curto tem uma frase só, sem emendar outro pedido. */
const MAX_PALAVRAS_DO_AJUSTE = 8
const AJUSTES_SIMPLES = new Set<Operacao['op']>(['periodo', 'remover', 'renomear', 'trocar_visual', 'posicionar'])
const curto = (t: string) => t.split(/\s+/).filter(Boolean).length <= MAX_PALAVRAS_DO_AJUSTE && !/[,;]|\b(e|depois|tambem|mas|alem|com)\b/.test(t)

/**
 * O pedido é um ajuste que as regras entendem com certeza? Então vai sem IA (custo zero). Certeza: um
 * comando (desfazer, refazer, antes do pedido); uma renomeação; ou um pedido curto de um tipo só de
 * ajuste (período, tirar, trocar a representação, posição) que as regras aplicaram inteiro. Na
 * campanha, só o horário (curto) ou o nome de uma campanha já montada. O resto vai à IA.
 */
export function ajusteSimples(pedido: string, ctx: ContextoDoPedido, regras: Plano): boolean {
  if (regras.tipo === 'comando') return true
  const t = normalizar(pedido).trim()
  if (regras.tipo === 'painel') {
    const ops = regras.operacoes
    if (!regras.entendeu || regras.ressalvas || !ops.length || !ops.every((o) => AJUSTES_SIMPLES.has(o.op))) return false
    // O nome novo pode ter qualquer palavra ("Vendas e agenda"): basta ser uma renomeação só.
    if (ops.length === 1 && ops[0].op === 'renomear') return true
    return new Set(ops.map((o) => o.op)).size === 1 && curto(t)
  }
  if (regras.tipo === 'campanha' && ctx.campanha?.atual) {
    const secoes = regras.secoes.filter((s) => s !== 'revisao')
    return secoes.length === 1 && (secoes[0] === 'quando' ? curto(t) : secoes[0] === 'objetivo')
  }
  return false
}

/** O ponto único de entrada: ajuste simples pelas regras; o resto pela IA, com as regras de reserva. */
export const interpretarPedido: Interpretador = async (pedido, contexto) => {
  const regras = await interpretarPorRegras(pedido, contexto)
  if (!IA_LIGADA || !interpretarComIA || !pedido.trim()) return regras
  if (ajusteSimples(pedido, contexto, regras)) return { ...regras, origem: { por: 'regras', linha: LINHA_DO_AJUSTE } }
  try {
    return { ...(await interpretarComIA(pedido, contexto)), origem: { por: 'ia', linha: LINHA_DA_IA } }
  } catch (e) {
    return { ...regras, origem: { por: 'regras', linha: linhaDaReserva(e) } }
  }
}

export const interpretarPorRegras: Interpretador = async (pedido, contexto) => interpretarPorRegrasAgora(pedido, contexto)

// ─── Vocabulário ─────────────────────────────────────────────────────────────

const NAO_ENTENDI_PAINEL =
  'Não entendi esse pedido. Aqui eu monto e mudo painéis com conversas, tempo de resposta, fila, mensagens por horário, metas, ' +
  'agendamentos, valor em aberto, negócios parados, funil, o que a IA resolveu, repasses e créditos; troco a representação ' +
  '(número, linha, barras, tabela, rosca, mapa de calor, comparativo), ponho em destaque, no topo do grupo ou lado a lado, ' +
  'mudo o período (7, 30 ou 90 dias), o nome, e tiro blocos.'

const VERBO_CRIAR = /\b(monte|monta|montar|crie|cria|criar|faca|faz|fazer|novo|nova)\b/
const VERBO_RENOMEAR = /\b(renomei\w*|renomear|chame|chama|chamar|mude o nome|muda o nome|troque o nome|troca o nome)\b/
const VERBO_REMOVER = /\b(tire|tira|tirar|remova|remove|remover|apague|apaga|apagar|esconda|esconde|esconder|exclua|exclui|retire)\b/
const LADO_A_LADO = /\b(lado a lado|ao lado d[eoa]s?|junto d[eoa]s?|juntos|juntas|na mesma linha)\b/
const DESTAQUE = /\b(em destaque|destaque|destaca|destacar|mais importante|maior)\b/
const TOPO = /\b(no topo|pro topo|para o topo|em cima|no alto|no inicio|no comeco|la em cima|abrir o grupo|abre o grupo|primeiro)\b/
const NORMAL = /\b(tire o destaque|tira o destaque|sem destaque|volte ao normal|volta ao normal|de volta ao lugar|ao lugar dele|ao lugar dela|tamanho normal|desfaca o lado a lado|separe|separa)\b/
const VERBO_ACRESCENTAR = /\b(acrescente|acrescenta|adicione|adiciona|inclua|inclui|coloque|coloca|ponha|poe|bote|quero ver|mostre tambem)\b/
const PRONOME = /\b(isto|isso|este bloco|esse bloco|esse grafico|este grafico|esse numero|este numero|esta tabela|essa tabela|aqui|ele|ela)\b/

/** Período dito no texto (7, 30 ou 90 dias). */
export function lerPeriodo(t: string): PeriodoDoPainel | null {
  if (/\b(90|noventa) dias\b|\btrimestre\b|\btres meses\b/.test(t)) return '90d'
  if (/\b(30|trinta) dias\b|\bmes\b|\bmensal\b/.test(t)) return '30d'
  if (/\b(7|sete) dias\b|\bsemana\b|\bsemanal\b/.test(t)) return '7d'
  return null
}

/** A representação pedida no texto; "grafico" = a primeira representação gráfica da fonte. */
function visualPedido(t: string): VisualDoBloco | 'grafico' | null {
  if (/\bmapa de calor\b|\bmapa\b|\bcalor\b|\bdia e hora\b/.test(t)) return 'mapa'
  if (/\brosca\b|\bpizza\b|\bdonut\b|\bfatias?\b/.test(t)) return 'rosca'
  if (/\btabela\b|\blista\b/.test(t)) return 'tabela'
  if (/\bcomparativo\b|\bcomparacao\b|\bcomparar\b/.test(t)) return 'comparativo'
  if (/\blinha\b|\bno tempo\b|\bpor dia\b|\bdia a dia\b|\bevolucao\b|\btendencia\b/.test(t)) return 'linha'
  if (/\bbarras?\b|\bcolunas?\b|\bpor hora\b/.test(t)) return 'barras'
  if (/\b(numero|cartao|so o total|o total)\b/.test(t)) return 'numero'
  if (/\bgrafico\b/.test(t)) return 'grafico'
  return null
}

const visualDaFonte = (f: FonteDoPainel, v: VisualDoBloco | 'grafico' | null): VisualDoBloco | null => {
  if (!v) return null
  if (v === 'grafico') return (Object.keys(f.visuais) as VisualDoBloco[]).find((x) => FAIXA_DO_VISUAL[x] === 'grafico') ?? null
  return f.visuais[v] ? v : null
}

interface Segmento { ini: number; fim: number; texto: string }

/** Corta o texto em pedaços (vírgula, ponto e vírgula, "e", "com", "mais", "também"). */
function segmentos(t: string): Segmento[] {
  const out: Segmento[] = []
  const re = /,|;|\.|:|\b(e|com|mais|tambem)\b/g
  let ini = 0
  for (let m = re.exec(t); m; m = re.exec(t)) {
    out.push({ ini, fim: m.index, texto: t.slice(ini, m.index) })
    ini = m.index + m[0].length
  }
  out.push({ ini, fim: t.length, texto: t.slice(ini) })
  return out.filter((s) => s.texto.trim())
}

const VAZIAS = new Set([
  'monte', 'monta', 'montar', 'crie', 'cria', 'criar', 'faca', 'faz', 'fazer', 'novo', 'nova', 'painel', 'quero', 'queria', 'ver', 'veja', 'mostre', 'mostra',
  'mostrar', 'coloque', 'coloca', 'colocar', 'ponha', 'poe', 'por', 'acrescente', 'acrescenta', 'adicione', 'adiciona', 'inclua', 'inclui', 'agora', 'quanto',
  'quantos', 'quantas', 'quantidade', 'numero', 'numeros', 'dados', 'tambem', 'chamado', 'para', 'pra', 'pro', 'com', 'sem', 'uma', 'umas', 'uns', 'dos', 'das',
  'que', 'meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'aqui', 'isso', 'esse', 'essa', 'este', 'esta', 'tudo', 'todos', 'todas', 'semana', 'dias', 'mes',
  'ultimos', 'ultimas', 'sete', 'trinta', 'noventa', 'apenas', 'favor', 'tela', 'dashboard', 'blocos', 'bloco', 'comparando', 'anteriores', 'anterior',
  'grupo', 'grupos', 'destaque', 'topo', 'lado', 'grafico', 'graficos', 'linha', 'barras', 'tabela', 'rosca', 'mapa', 'calor', 'comparativo', 'resolveu',
])
const temAssunto = (s: string) => s.split(/[^a-z0-9]+/).some((p) => p.length >= 3 && !VAZIAS.has(p) && !/^\d+$/.test(p))

/** O nome dado ao painel: "chamado X", "com o nome X" ou "para a reunião de segunda". */
function tituloDoPedido(original: string): { titulo: string; ini: number; fim: number } | null {
  const t = normalizar(original)
  const m = /\b(chamado|com o nome|de nome)\s+["“']?([^,"”'.:]+)/.exec(t) ?? /\bpara (a |o )?(reuniao [^,.:]+)/.exec(t)
  if (!m) return null
  const ini = m.index + m[0].length - m[2].length
  const bruto = original.slice(ini, m.index + m[0].length).replace(/\s+com\s+.*$/i, '').trim()
  if (!bruto) return null
  return { titulo: bruto.charAt(0).toUpperCase() + bruto.slice(1), ini: m.index, fim: ini + bruto.length }
}

function proximoTitulo(existentes: string[] = []): string {
  if (!existentes.includes('Meu dia')) return 'Meu dia'
  for (let k = 2; ; k++) if (!existentes.includes(`Painel ${k}`)) return `Painel ${k}`
}

const idDoBloco = (f: FonteDoPainel, v: VisualDoBloco, usados: Set<string>) => {
  const base = `b-${f.id.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${v}`
  let id = base
  for (let k = 2; usados.has(id); k++) id = `${base}-${k}`
  usados.add(id)
  return id
}

const lista = (nomes: string[]) => (nomes.length <= 1 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`)
const aspas = (b: Pick<BlocoDaTela, 'titulo'>) => `“${b.titulo}”`
const comAvisos = (frase: string, avisos: string[]) => [frase, ...avisos].filter(Boolean).join(' ')

/**
 * Os blocos do painel citados no texto: pela fonte (com a representação, se dita, para escolher entre
 * "agendamentos" número e linha) ou pelo nome que a pessoa deu.
 */
function blocosCitados(t: string, blocos: BlocoDaTela[]): BlocoDaTela[] {
  const fontes = [...new Map(blocos.map((b) => [b.fonte, fonteDoBloco(b)])).values()].filter((f): f is FonteDoPainel => !!f)
  const achados = acharFontes(t, fontes, true)
  const out: BlocoDaTela[] = []
  achados.forEach((a, i) => {
    const daFonte = blocos.filter((b) => b.fonte === a.fonte.id)
    // A representação dita logo depois do nome ("agendamentos em linha", "parados em tabela"), até o próximo nome.
    const ate = Math.min(t.length, a.fim + 24, achados[i + 1]?.ini ?? t.length)
    const v = visualPedido(t.slice(a.fim, ate))
    const certo = v ? daFonte.filter((b) => b.visual === visualDaFonte(a.fonte, v)) : daFonte.filter((b) => b.visual === Object.keys(a.fonte.visuais)[0])
    for (const b of certo.length ? certo : daFonte) if (!out.includes(b)) out.push(b)
  })
  for (const b of blocos) if (b.tituloProprio && t.includes(normalizar(b.titulo)) && !out.includes(b)) out.push(b)
  return out
}

/** As fontes pedidas, cada uma com a representação dita no pedaço em que aparece. */
function fontesPedidas(t: string, original: string, fontes: FonteDoPainel[], ignorar?: { ini: number; fim: number }) {
  const achados = acharFontes(t, fontes).filter((a) => !ignorar || a.fim <= ignorar.ini || a.ini >= ignorar.fim)
  const pedidas: Array<{ fonte: FonteDoPainel; visual: VisualDoBloco | null }> = []
  const naoAchei: string[] = []
  for (const s of segmentos(t)) {
    if (ignorar && s.ini < ignorar.fim && ignorar.ini < s.fim) continue
    const dentro = achados.filter((a) => a.ini >= s.ini && a.fim <= s.fim)
    const v = visualPedido(s.texto)
    for (const a of dentro) pedidas.push({ fonte: a.fonte, visual: visualDaFonte(a.fonte, v) })
    if (!dentro.length && !lerPeriodo(s.texto) && temAssunto(s.texto) && !achados.some((a) => a.ini < s.fim && s.ini < a.fim)) {
      naoAchei.push(original.slice(s.ini, s.fim).trim())
    }
  }
  return { pedidas, naoAchei }
}

/** Os grupos citados ("um painel de atendimento e IA"). */
function gruposCitados(t: string): GrupoDoPainel[] {
  return GRUPOS_DO_PAINEL.filter((g) => g.palavras.some((p) => new RegExp(`\\b${p}\\b`).test(t))).map((g) => g.id)
}

/** Monta as operações de acrescentar (sem repetir o que já está no painel). */
function acrescentar(
  pedidas: Array<{ fonte: FonteDoPainel; visual: VisualDoBloco | null }>,
  blocos: BlocoDaTela[],
  intencao: { destaque?: boolean; topo?: boolean } = {},
) {
  const usados = new Set(blocos.map((b) => b.id))
  const ops: Operacao[] = []
  const avisos: string[] = []
  const nomes: string[] = []
  const ja = new Set(blocos.map((b) => `${b.fonte}|${b.visual}`))
  for (const { fonte, visual } of pedidas) {
    const v = visual ?? (Object.keys(fonte.visuais)[0] as VisualDoBloco)
    if (ja.has(`${fonte.id}|${v}`)) { avisos.push(`“${fonte.visuais[v]}” já está no painel.`); continue }
    ja.add(`${fonte.id}|${v}`)
    const bloco = montarBloco(fonte, { id: idDoBloco(fonte, v, usados), visual: v, ...intencao })
    if (!bloco) continue
    ops.push({ op: 'adicionar', bloco })
    nomes.push(nomeNaFrase(bloco))
  }
  return { ops, avisos, nomes }
}

/** Confere o plano no MESMO validador: o que seria recusado sai do plano e o motivo vai na resposta. */
function conferir(spec: TelaSpec | null, ops: Operacao[]): { ops: Operacao[]; avisos: string[] } {
  const { recusadas } = aplicarOperacoes(spec, ops)
  if (!recusadas.length) return { ops, avisos: [] }
  const fora = new Set(recusadas.map((r) => r.op))
  return {
    ops: ops.filter((o) => !fora.has(o)),
    avisos: recusadas.map((r) => `Não deu: ${r.motivo}.`),
  }
}

// ─── As regras ───────────────────────────────────────────────────────────────

function painelPorRegras(original: string, ctx: ContextoDoPedido): Plano {
  const t = normalizar(original)
  const nada = (resposta = NAO_ENTENDI_PAINEL): Plano => ({ tipo: 'nada', resposta, entendeu: false })
  const spec = ctx.spec
  const blocos = spec ? blocosDe(spec) : []
  const fontes = fontesDoPainel(ctx.catalogo)
  const selecionado = ctx.selecionado ? blocos.find((b) => b.id === ctx.selecionado) ?? null : null
  const semPainel = 'Abra um dos seus painéis ou peça para eu montar um (ex.: “Monte o meu dia”).'
  const pronome = PRONOME.test(t)
  const pronta = (ops: Operacao[], frase: string, avisos: string[] = []): Plano => {
    const c = conferir(ops[0]?.op === 'criar_painel' ? null : spec, ops)
    const ressalvas = avisos.length + c.avisos.length > 0
    if (!c.ops.length) return { tipo: 'painel', operacoes: [], resposta: comAvisos('', [...avisos, ...c.avisos]) || NAO_ENTENDI_PAINEL, entendeu: true, ressalvas }
    return { tipo: 'painel', operacoes: c.ops, resposta: comAvisos(frase, [...avisos, ...c.avisos]), entendeu: true, ...(ressalvas ? { ressalvas } : {}) }
  }
  /** Os alvos do pedido: os citados; sem citação, o bloco selecionado (o contexto). */
  const alvos = (texto = t): BlocoDaTela[] | 'selecione' => {
    const citados = blocosCitados(texto, blocos)
    if (citados.length) return citados
    if (selecionado) return [selecionado]
    return pronome ? 'selecione' : []
  }
  const PECA_SELECAO = 'Clique no bloco que quer mudar (ele vira o contexto) e peça de novo, ou diga o nome: “Troque agendamentos para linha”.'

  // 0. Campanha não se monta no Dashboard.
  if (/\b(campanha|campanhas|disparo|disparos)\b/.test(t) && VERBO_CRIAR.test(t)) {
    return nada('Campanhas se montam na tela de Campanhas: lá, “Criar com o Copiloto” monta a campanha seção por seção.')
  }

  // 1. Desfazer, refazer, voltar para antes do pedido.
  if (/\b(desfaca|desfaz|desfazer)\b/.test(t) && !/lado a lado/.test(t)) return { tipo: 'comando', comando: 'desfazer', resposta: 'Desfiz a última mudança.', entendeu: true }
  if (/\b(refaca|refaz|refazer)\b/.test(t)) return { tipo: 'comando', comando: 'refazer', resposta: 'Refiz a mudança.', entendeu: true }
  if (/\b(antes do (ultimo )?pedido|como estava antes|volte como estava|volta como estava)\b/.test(t)) return { tipo: 'comando', comando: 'antes_do_pedido', resposta: 'Voltei o painel para antes do último pedido.', entendeu: true }

  // 2. Criar um painel.
  if (VERBO_CRIAR.test(t) && /\b(painel|meu dia)\b/.test(t)) {
    const nome = tituloDoPedido(original)
    const { pedidas, naoAchei } = fontesPedidas(t, original, fontes, nome ?? undefined)
    const grupos = gruposCitados(t)
    const titulo = nome?.titulo ?? proximoTitulo(ctx.titulosDosPaineis)
    const painel = ctx.novoIdDePainel?.() ?? `p-${Date.now().toString(36)}`
    const periodo = lerPeriodo(t) ?? PERIODO_PADRAO
    // Sem métrica citada: o "Meu dia" padrão (ou os grupos citados dele).
    const escolhidas = pedidas.length ? pedidas : PAINEL_PADRAO
      .map((p) => ({ fonte: fontes.find((f) => f.id === p.fonte)!, visual: p.visual }))
      .filter((p) => p.fonte && (!grupos.length || grupos.includes(p.fonte.grupo)))
    const { ops, avisos, nomes } = acrescentar(escolhidas.slice(0, MAX_BLOCOS), [])
    const naoEntendi = naoAchei.map((x) => `Não achei “${x}” entre os números da conta.`)
    const doQue = pedidas.length ? lista(nomes) : grupos.length ? `os blocos de ${lista(grupos.map((g) => GRUPOS_DO_PAINEL.find((x) => x.id === g)!.titulo))}` : 'atendimento, agenda e vendas e IA'
    const frase = ops.length
      ? `Montei “${titulo}” com ${doQue}, nos últimos ${DIAS_DO_PERIODO[periodo]} dias comparados aos ${DIAS_DO_PERIODO[periodo]} anteriores.`
      : `Criei o painel “${titulo}”. Diga o que quer ver nele.`
    return pronta([{ op: 'criar_painel', painel, titulo, periodo }, ...ops], frase, [...avisos, ...naoEntendi])
  }

  if (!spec) {
    const { pedidas } = fontesPedidas(t, original, fontes)
    if (pedidas.length) {
      const titulo = proximoTitulo(ctx.titulosDosPaineis)
      const { ops, avisos, nomes } = acrescentar(pedidas, [])
      return pronta([{ op: 'criar_painel', painel: ctx.novoIdDePainel?.() ?? `p-${Date.now().toString(36)}`, titulo, periodo: lerPeriodo(t) ?? PERIODO_PADRAO }, ...ops], `Montei “${titulo}” com ${lista(nomes)}.`, avisos)
    }
    return nada(semPainel)
  }

  // 3. Renomear (o painel, ou o bloco citado/selecionado).
  if (VERBO_RENOMEAR.test(t)) {
    const m = /\b(?:para|de|como)\s+["“']?([^"”']+?)["”']?\s*$/i.exec(original)
    if (!m) return nada('Diga o nome novo: “Renomeie o painel para Reunião de segunda”.')
    const titulo = m[1].trim()
    const antes = normalizar(original.slice(0, m.index))
    const alvo = /\bpainel\b/.test(antes) ? null : (blocosCitados(antes, blocos)[0] ?? (pronome || selecionado ? selecionado : null))
    return pronta([{ op: 'renomear', alvo: alvo ? alvo.id : 'painel', titulo }], alvo ? `Renomeei ${aspas(alvo)} para “${titulo}”.` : `O painel agora se chama “${titulo}”.`)
  }

  // 4. Tirar.
  if (VERBO_REMOVER.test(t) && !NORMAL.test(t)) {
    const a = alvos()
    if (a === 'selecione') return nada(PECA_SELECAO)
    if (!a.length) {
      const pedidas = acharFontes(t, fontes)
      return nada(pedidas.length ? `“${pedidas[0].fonte.rotulo}” não está neste painel.` : 'Diga qual bloco tirar (“Tire a fila”) ou clique nele e peça “tire isto”.')
    }
    return pronta(a.map((b) => ({ op: 'remover' as const, blocoId: b.id })), `Tirei ${lista(a.map(aspas))}; o resto se reorganizou sem buracos.`)
  }

  // 5. Lado a lado.
  if (LADO_A_LADO.test(t) && !NORMAL.test(t)) {
    const citados = blocosCitados(t, blocos)
    const ids = [...new Set([...(selecionado && (pronome || citados.length < 2) ? [selecionado.id] : []), ...citados.map((b) => b.id)])]
    if (ids.length < 2) {
      const pedidas = fontesPedidas(t, original, fontes).pedidas.filter((p) => !blocos.some((b) => b.fonte === p.fonte.id))
      return nada(pedidas.length
        ? `${lista(pedidas.map((p) => `“${p.fonte.rotulo}”`))} não ${pedidas.length === 1 ? 'está' : 'estão'} no painel. Acrescente antes e peça lado a lado.`
        : 'Diga os dois blocos (“Ponha agendamentos e a linha de agendamentos lado a lado”) ou selecione um e diga com qual.')
    }
    const nomes = ids.map((id) => aspas(blocos.find((b) => b.id === id)!))
    return pronta([{ op: 'lado_a_lado', blocoIds: ids }], `Pus ${lista(nomes)} lado a lado; o resto do grupo se reorganizou.`)
  }

  // 6. Intenções de posição: voltar ao normal, destaque, topo do grupo.
  const intencao = NORMAL.test(t) ? 'normal' as const : DESTAQUE.test(t) ? 'destaque' as const : TOPO.test(t) ? 'topo' as const : null
  if (intencao) {
    const a = alvos()
    if (a === 'selecione') return nada(PECA_SELECAO)
    if (a.length) {
      const frase = intencao === 'normal' ? `${lista(a.map(aspas))} voltou ao lugar de sempre.`
        : intencao === 'destaque' ? `Pus ${lista(a.map(aspas))} em destaque: primeiro da faixa e mais largo; o resto se reorganizou.`
          : `${lista(a.map(aspas))} abre o grupo agora.`
      return pronta(a.map((b) => ({ op: 'posicionar' as const, blocoId: b.id, intencao })), frase)
    }
    if (intencao !== 'normal') {
      const { pedidas } = fontesPedidas(t, original, fontes)
      if (pedidas.length) {
        const { ops, avisos, nomes } = acrescentar(pedidas, blocos, { [intencao]: true })
        if (!ops.length) return nada(avisos.join(' ') || NAO_ENTENDI_PAINEL)
        return pronta(ops, `Acrescentei ${lista(nomes)} ${intencao === 'destaque' ? 'em destaque' : 'no topo do grupo'}.`, avisos)
      }
    }
    return nada(intencao === 'normal' ? 'Diga qual bloco volta ao normal, ou selecione-o.' : `Diga qual bloco vai ${intencao === 'destaque' ? 'em destaque' : 'para o topo'}, ou selecione-o.`)
  }

  // 7. Trocar a representação (do bloco citado, ou do selecionado).
  const visual = visualPedido(t)
  const pedidasAgora = fontesPedidas(t, original, fontes).pedidas
  const ehNova = (p: { fonte: FonteDoPainel; visual: VisualDoBloco | null }) => !blocos.some((b) => b.fonte === p.fonte.id && b.visual === (p.visual ?? Object.keys(p.fonte.visuais)[0]))
  // "Acrescente agendamentos por dia" com o número já no painel: é bloco novo, não troca.
  const querAcrescentar = VERBO_ACRESCENTAR.test(t) && pedidasAgora.some(ehNova)
  if (visual && !querAcrescentar) {
    const citados = blocosCitados(t, blocos)
    const novasFontes = pedidasAgora.filter((p) => !blocos.some((b) => b.fonte === p.fonte.id))
    const base = citados.length ? citados : !novasFontes.length && selecionado ? [selecionado] : []
    if (base.length) {
      const ops: Operacao[] = []
      const naoMudam: string[] = []
      for (const b of base) {
        const f = fonteDoBloco(b)
        const v = f ? visualDaFonte(f, visual) : null
        if (!f || !v) {
          naoMudam.push(`${aspas(b)} não se mostra como ${visual === 'grafico' ? 'gráfico' : NOME_DO_VISUAL[visual]}${f ? ` (só ${Object.keys(f.visuais).map((x) => NOME_DO_VISUAL[x as VisualDoBloco]).join(' ou ')})` : ''}.`)
          continue
        }
        if (b.visual === v) { naoMudam.push(`${aspas(b)} já está como ${NOME_DO_VISUAL[v]}.`); continue }
        ops.push({ op: 'trocar_visual', blocoId: b.id, visual: v })
      }
      if (!ops.length) return nada(naoMudam.join(' '))
      const nomes = ops.map((o) => aspas(blocos.find((b) => b.id === (o as { blocoId: string }).blocoId)!))
      return pronta(ops, `Troquei ${lista(nomes)} para ${visual === 'grafico' ? 'gráfico' : NOME_DO_VISUAL[visual]}; o bloco mudou de faixa se precisou.`, naoMudam)
    }
    if (!novasFontes.length) {
      if (pronome) return nada(PECA_SELECAO)
      return nada(`Diga qual bloco vira ${visual === 'grafico' ? 'gráfico' : NOME_DO_VISUAL[visual]}, ou clique nele antes de pedir.`)
    }
  }

  // 8. Só o período.
  const { pedidas, naoAchei } = fontesPedidas(t, original, fontes)
  const periodo = lerPeriodo(t)
  if (!pedidas.length && periodo) {
    return pronta([{ op: 'periodo', periodo }], `O painel agora mostra os últimos ${DIAS_DO_PERIODO[periodo]} dias, comparados aos ${DIAS_DO_PERIODO[periodo]} anteriores. Os retratos de agora (fila, funil) não mudam.`)
  }

  // 9. Acrescentar.
  if (pedidas.length) {
    const { ops, avisos, nomes } = acrescentar(pedidas, blocos)
    const naoEntendi = naoAchei.map((x) => `Não achei “${x}” entre os números da conta.`)
    if (!ops.length) return nada(comAvisos('', [...avisos, ...naoEntendi]) || NAO_ENTENDI_PAINEL)
    const extra: Operacao[] = periodo && periodo !== spec.parametros.periodo ? [{ op: 'periodo', periodo }] : []
    return pronta([...ops, ...extra], `Acrescentei ${lista(nomes)}; o organizador pôs cada um na faixa e no grupo dele.`, [...avisos, ...naoEntendi])
  }

  return nada(NAO_ENTENDI_PAINEL.replace('esse pedido', `“${original}”`))
}

function campanhaPorRegras(original: string, ctx: ContextoDoPedido): Plano {
  const t = normalizar(original)
  const cat = ctx.campanha ?? { etiquetas: [], etapas: [], atual: null }
  if (/\b(painel|dashboard|grafico|mapa de calor)\b/.test(t) && !/\bcampanha\b/.test(t)) {
    return { tipo: 'nada', resposta: 'Painéis se montam no Dashboard. Aqui eu monto a campanha: diga para quem, sobre o quê e quando.', entendeu: false }
  }
  if (cat.atual) {
    const ajuste = ajustarPedidoDeCampanha(cat.atual, original, cat)
    if (ajuste) return { tipo: 'campanha', pedido: ajuste.pedido, secoes: ajuste.secoes, resposta: ajuste.resposta, entendeu: true }
    if (!/\b(campanha|monte|crie|nova)\b/.test(t)) {
      return { tipo: 'nada', resposta: 'Não entendi o ajuste. Posso mudar o público (“só quem tem a etiqueta X”, “há 180 dias”), o assunto do modelo (“use um modelo sobre retorno”), o horário (“quinta às 14h”) ou o nome.', entendeu: false }
    }
  }
  const pedido = interpretarPedidoDeCampanha(original, cat)
  if (!pedido) return { tipo: 'nada', resposta: 'Diga para quem é a campanha e quando: “Campanha para quem não conversa há 90 dias, terça de manhã”.', entendeu: false }
  return { tipo: 'campanha', pedido, secoes: ['objetivo', 'publico', 'mensagem', 'quando', 'custo', 'revisao'], resposta: 'Montei a campanha. Nada foi criado: o rascunho só é salvo quando você clicar.', entendeu: true }
}

function interpretarPorRegrasAgora(pedido: string, ctx: ContextoDoPedido): Plano {
  const original = pedido.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!original) return { tipo: 'nada', resposta: 'Escreva o que quer ver ou mudar.', entendeu: false }
  return ctx.tela === 'campanha' ? campanhaPorRegras(original, ctx) : painelPorRegras(original, ctx)
}
