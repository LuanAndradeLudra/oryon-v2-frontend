// O pedido em texto → operações na tela, SEM IA (regra de custo zero da prévia).
//
// PONTO DA IA — na versão final o Copiloto (ferramenta `alterar_tela`) devolve estas mesmas operações,
// validadas pelo mesmo `tela.ts`. Aqui, regras: as métricas são reconhecidas pelo catálogo REAL da
// empresa e pelas fontes registradas; o que não for reconhecido o Copiloto diz que não entendeu.
// Nunca inventa bloco nem número.

import {
  ROTULO_DO_PERIODO, acharFontes, fonteDoBloco, fontesDoPainel, lerPeriodoDoTexto, montarBloco,
  type BlocoDoPainel, type Colunas, type FonteDoPainel, type MetricaDoCatalogoDoPainel, type PeriodoDoPainel,
} from './fontes'
import { normalizar } from './regras'
import { blocosDe, nomeNaFrase, type Operacao, type TelaSpec } from './tela'
import type { TipoDeBloco } from './tipos'

export interface ContextoDoPedido {
  /** As métricas do catálogo da empresa (`GET /home/metrics/catalog`). */
  catalogo: MetricaDoCatalogoDoPainel[]
  /** A rede da conta: null = a conta não é uma rede; undefined = não foi lida. */
  rede?: { unidades: string[] } | null
  /** Os nomes dos painéis que a pessoa já tem (para dar nome ao novo). */
  titulosDosPaineis?: string[]
  /** Id do painel novo (os testes passam um fixo). */
  novoIdDePainel?: () => string
}

export interface Interpretacao {
  operacoes: Operacao[]
  /** A linha do Copiloto ao terminar (ou dizendo o que não entendeu). */
  resposta: string
  entendeu: boolean
}

/** O pedido fala de unidades? A página lê a rede antes de interpretar (uma leitura só). */
export const falaDeUnidades = (texto: string) => /\b(unidades?|lado a lado|filia(l|is)|por unidade)\b/.test(normalizar(texto))

const NAO_ENTENDI =
  'Não entendi esse pedido. Nesta prévia eu monto blocos com agendamentos, fila, quanto a IA resolveu, negócios parados, ' +
  'conversas, tempo de resposta, funil, metas, equipe e campanhas, e mudo período, gráfico, ordem, largura e nome.'

const VERBO_CRIAR = /\b(monte|monta|montar|crie|cria|criar|faca|faz|fazer|novo|nova)\b/
const VERBO_RENOMEAR = /\b(renomei\w*|renomear|chame|chama|chamar|mude o nome|muda o nome|troque o nome|troca o nome)\b/
const VERBO_REMOVER = /\b(tire|tira|tirar|remova|remove|remover|apague|apaga|apagar|esconda|esconde|esconder|exclua|exclui|retire)\b/
const NO_TOPO = /\b(no topo|pro topo|para o topo|em cima|no alto|primeiro|no inicio|no comeco|la em cima)\b/
const NO_FIM = /\b(no fim|no final|embaixo|por ultimo|la embaixo|para o fim|pro fim|para o final)\b/

function tipoPedido(t: string): TipoDeBloco | null {
  if (/\bbarras?\b|\bgrafico\b/.test(t)) return 'barras'
  if (/\blista\b/.test(t)) return 'lista'
  if (/\b(numero|numeros|cartao|cartoes|so o total)\b/.test(t)) return 'metrica'
  return null
}

function larguraPedida(t: string): Colunas | null {
  if (/\b(dois tercos)\b/.test(t)) return 8
  if (/\b(um terco|estreit\w*|menor)\b/.test(t)) return 4
  if (/\b(metade|meia tela|meia largura)\b/.test(t)) return 6
  if (/\b(inteir[ao]|tela toda|toda a largura|largura toda|largo|larga|maior)\b/.test(t)) return 12
  return null
}

// Palavras que não carregam assunto: o que sobrar fora delas, sem fonte, é "não entendi".
const VAZIAS = new Set([
  'monte', 'monta', 'montar', 'crie', 'cria', 'criar', 'faca', 'faz', 'fazer', 'novo', 'nova', 'painel', 'quero', 'queria', 'ver',
  'veja', 'mostre', 'mostra', 'mostrar', 'coloque', 'coloca', 'colocar', 'ponha', 'poe', 'por', 'acrescente', 'acrescenta',
  'adicione', 'adiciona', 'inclua', 'inclui', 'agora', 'quanto', 'quantos', 'quantas', 'quantidade', 'numero', 'numeros', 'dados',
  'tambem', 'chamado', 'para', 'pra', 'pro', 'com', 'sem', 'uma', 'umas', 'uns', 'dos', 'das', 'de', 'da', 'do', 'os', 'as', 'a',
  'o', 'e', 'em', 'no', 'na', 'nos', 'nas', 'que', 'meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'aqui', 'ali', 'isso', 'esse',
  'essa', 'este', 'esta', 'tudo', 'todos', 'todas', 'ontem', 'hoje', 'semana', 'dias', 'mes', 'passado', 'anterior', 'atual',
  'ultimos', 'ultimas', 'sete', 'trinta', 'noventa', 'so', 'apenas', 'por', 'favor', 'tela', 'dashboard', 'blocos', 'bloco',
])

interface Segmento { ini: number; fim: number; texto: string }

/** Corta o texto em pedaços (vírgula, ponto e vírgula, "e", "com", "mais", "também"). */
function segmentos(t: string): Segmento[] {
  const out: Segmento[] = []
  const re = /,|;|\.|\b(e|com|mais|tambem)\b/g
  let ini = 0
  for (let m = re.exec(t); m; m = re.exec(t)) {
    out.push({ ini, fim: m.index, texto: t.slice(ini, m.index) })
    ini = m.index + m[0].length
  }
  out.push({ ini, fim: t.length, texto: t.slice(ini) })
  return out.filter((s) => s.texto.trim())
}

const temAssunto = (s: string) => s.split(/[^a-z0-9]+/).some((p) => p.length >= 3 && !VAZIAS.has(p))

/** O nome dado ao painel: "chamado X", "com o nome X" ou "para a reunião de segunda". */
function tituloDoPedido(original: string): { titulo: string; ini: number; fim: number } | null {
  const t = normalizar(original)
  const m = /\b(chamado|com o nome|de nome|nome)\s+["“']?([^,"”'.]+)/.exec(t) ?? /\bpara (a |o )?(reuniao [^,.]+)/.exec(t)
  if (!m) return null
  const ini = m.index + m[0].length - m[2].length
  const bruto = original.slice(ini, m.index + m[0].length).replace(/\s+com\s+.*$/i, '').trim()
  if (!bruto) return null
  return { titulo: bruto.charAt(0).toUpperCase() + bruto.slice(1), ini: m.index, fim: ini + bruto.length }
}

function proximoTitulo(existentes: string[] = []): string {
  if (!existentes.includes('Meu dia')) return 'Meu dia'
  for (let n = 2; ; n++) if (!existentes.includes(`Painel ${n}`)) return `Painel ${n}`
}

const idDoBloco = (f: FonteDoPainel, usados: Set<string>) => {
  const base = `b-${f.id.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`
  let id = base
  for (let n = 2; usados.has(id); n++) id = `${base}-${n}`
  usados.add(id)
  return id
}

/** Os blocos do painel citados no texto (pela fonte ou pelo nome que a pessoa deu). */
function blocosCitados(t: string, blocos: BlocoDoPainel[]): BlocoDoPainel[] {
  const fontes = blocos.map(fonteDoBloco).filter((f): f is FonteDoPainel => !!f)
  const porFonte = new Set(acharFontes(t, fontes).map((a) => a.fonte.id))
  return blocos.filter((b) => porFonte.has(b.fonte) || (b.tituloProprio && t.includes(normalizar(b.titulo))))
}

const lista = (nomes: string[]) => nomes.length <= 1 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
const aspas = (b: Pick<BlocoDoPainel, 'titulo'>) => `“${b.titulo}”`

/**
 * As fontes pedidas no texto, cada uma com o período do pedaço em que aparece. O período de um pedaço
 * sem fonte ("um painel do mês com…") vale para todas. Pedaços com assunto e sem fonte voltam em
 * `naoAchei`.
 */
function fontesPedidas(t: string, original: string, fontes: FonteDoPainel[], ignorar?: { ini: number; fim: number }) {
  const achados = acharFontes(t, fontes)
  let geral: PeriodoDoPainel | null = null
  const periodoDe = new Map<string, PeriodoDoPainel | null>()
  const naoAchei: string[] = []
  for (const s of segmentos(t)) {
    if (ignorar && s.ini < ignorar.fim && ignorar.ini < s.fim) continue
    const dentro = achados.filter((a) => a.ini >= s.ini && a.fim <= s.fim)
    const periodo = lerPeriodoDoTexto(s.texto)
    if (dentro.length) for (const a of dentro) periodoDe.set(a.fonte.id, periodo)
    else if (periodo) geral = periodo
    else if (temAssunto(s.texto) && !achados.some((a) => a.ini < s.fim && s.ini < a.fim)) naoAchei.push(original.slice(s.ini, s.fim).trim())
  }
  return { pedidas: achados.map((a) => ({ fonte: a.fonte, periodo: periodoDe.get(a.fonte.id) ?? null })), geral, naoAchei }
}

function adicionar(
  pedidas: Array<{ fonte: FonteDoPainel; periodo: PeriodoDoPainel | null }>,
  blocos: BlocoDoPainel[],
  periodoPadrao: PeriodoDoPainel,
  posicao?: number,
) {
  const usados = new Set(blocos.map((b) => b.id))
  const ops: Operacao[] = []
  const avisos: string[] = []
  const nomes: string[] = []
  pedidas.forEach(({ fonte, periodo }, i) => {
    if (periodo && !fonte.segue) avisos.push(`“${fonte.rotulo}” é de agora: não tem ${ROTULO_DO_PERIODO[periodo]}.`)
    const p = fonte.segue ? periodo ?? periodoPadrao : undefined
    const repetido = blocos.find((b) => b.fonte === fonte.id && b.periodo === p)
    if (repetido) { avisos.push(`${aspas(repetido)} já está no painel.`); return }
    const bloco = montarBloco(fonte, { id: idDoBloco(fonte, usados), periodo: p })
    if (!bloco) return
    ops.push({ op: 'adicionar', bloco, ...(posicao !== undefined ? { posicao: posicao + i } : {}) })
    nomes.push(nomeNaFrase(bloco))
  })
  return { ops, avisos, nomes }
}

const comAvisos = (frase: string, avisos: string[]) => [frase, ...avisos].filter(Boolean).join(' ')

/** O pedido → operações. `spec` é o painel aberto (null = a pessoa está em Agora ou Relatórios). */
export function interpretarPedido(texto: string, spec: TelaSpec | null, ctx: ContextoDoPedido): Interpretacao {
  const original = texto.normalize('NFC').replace(/\s+/g, ' ').trim()
  const t = normalizar(original)
  const nada = (resposta = NAO_ENTENDI): Interpretacao => ({ operacoes: [], resposta, entendeu: false })
  if (!t) return nada()

  const fontes = fontesDoPainel(ctx.catalogo)
  const blocos = spec ? blocosDe(spec) : []
  const periodoPadrao = spec?.parametros.periodo ?? '7d'
  const semPainel = 'Abra um dos seus painéis ou peça para eu montar um (ex.: “Monte um painel com a fila e os negócios parados”).'

  // 1. Criar um painel
  if (VERBO_CRIAR.test(t) && /\bpainel\b/.test(t)) {
    const nome = tituloDoPedido(original)
    const { pedidas, geral, naoAchei } = fontesPedidas(t, original, fontes, nome ?? undefined)
    const titulo = nome?.titulo ?? proximoTitulo(ctx.titulosDosPaineis)
    const painel = ctx.novoIdDePainel?.() ?? `p-${Date.now().toString(36)}`
    const periodo = geral ?? '7d'
    const { ops, avisos, nomes } = adicionar(pedidas, [], periodo)
    const naoEntendi = naoAchei.map((n) => `Não achei “${n}” entre os números da conta.`)
    const frase = nomes.length ? `Montei “${titulo}” com ${lista(nomes)}.` : `Criei o painel “${titulo}”. Diga o que quer ver nele.`
    return {
      operacoes: [{ op: 'criar_painel', painel, titulo, periodo }, ...ops],
      resposta: comAvisos(frase, [...avisos, ...naoEntendi]),
      entendeu: true,
    }
  }

  // 2. Renomear (o painel, ou o bloco citado)
  if (VERBO_RENOMEAR.test(t)) {
    if (!spec) return nada(semPainel)
    const m = /\b(para|de|como)\s+["“']?([^"”']+?)["”']?\s*$/i.exec(original)
    if (!m) return nada('Diga o nome novo: “Renomeie o painel para Reunião de segunda”.')
    const titulo = m[2].trim()
    const alvo = /\bpainel\b/.test(t) ? null : blocosCitados(normalizar(original.slice(0, m.index)), blocos)[0]
    return {
      operacoes: [{ op: 'renomear', alvo: alvo ? alvo.id : 'painel', titulo }],
      resposta: alvo ? `Renomeei ${aspas(alvo)} para “${titulo}”.` : `O painel agora se chama “${titulo}”.`,
      entendeu: true,
    }
  }

  // 3. Tirar
  if (VERBO_REMOVER.test(t)) {
    if (!spec) return nada(semPainel)
    const alvos = blocosCitados(t, blocos)
    if (!alvos.length) {
      const pedidas = acharFontes(t, fontes)
      return nada(pedidas.length ? `“${pedidas[0].fonte.rotulo}” não está neste painel.` : 'Diga qual bloco tirar: “Tire a fila”.')
    }
    return {
      operacoes: alvos.map((b) => ({ op: 'remover' as const, blocoId: b.id })),
      resposta: `Tirei ${lista(alvos.map(aspas))}.`,
      entendeu: true,
    }
  }

  // 4. Unidades lado a lado
  if (falaDeUnidades(original)) {
    if (!spec) return nada(semPainel)
    if (ctx.rede === null) return nada('Esta conta não é uma rede de unidades: não há unidades para pôr lado a lado.')
    if (ctx.rede === undefined) return nada('Não consegui ler as unidades da rede agora. Tente de novo em instantes.')
    const citados = blocosCitados(t, blocos)
    const base = citados.length ? citados : blocos
    const comUnidade = base.filter((b) => fonteDoBloco(b)?.porUnidade && !b.porUnidade)
    if (!comUnidade.length) {
      const ja = base.some((b) => b.porUnidade)
      return nada(ja ? 'As unidades já estão lado a lado.' : 'Nenhum bloco deste painel tem número por unidade. Peça uma métrica do negócio, como agendamentos.')
    }
    const fora = base.filter((b) => !fonteDoBloco(b)?.porUnidade).map(aspas)
    return {
      operacoes: comUnidade.map((b) => ({ op: 'configurar' as const, blocoId: b.id, mudancas: { porUnidade: true, colunas: 12 as Colunas } })),
      resposta: comAvisos(
        `Pus as ${ctx.rede.unidades.length} unidades lado a lado em ${lista(comUnidade.map(aspas))}.`,
        fora.length ? [`${lista(fora)} não ${fora.length === 1 ? 'tem' : 'têm'} número por unidade.`] : [],
      ),
      entendeu: true,
    }
  }

  // 5. Mover (topo/fim) — ou acrescentar já no lugar, se o bloco ainda não está no painel
  const topo = NO_TOPO.test(t)
  if (topo || NO_FIM.test(t)) {
    const alvos = blocosCitados(t, blocos)
    if (alvos.length) {
      const fim = blocos.length - 1
      return {
        operacoes: alvos.map((b, i) => ({ op: 'mover' as const, blocoId: b.id, posicao: topo ? i : fim })),
        resposta: `Pus ${lista(alvos.map(aspas))} ${topo ? 'no topo' : 'no fim'}.`,
        entendeu: true,
      }
    }
    const { pedidas } = fontesPedidas(t, original, fontes)
    if (!pedidas.length) return nada(`Diga qual bloco vai ${topo ? 'para o topo' : 'para o fim'}: “Ponha negócios parados no topo”.`)
    if (!spec) return nada(semPainel)
    const { ops, avisos, nomes } = adicionar(pedidas, blocos, periodoPadrao, topo ? 0 : blocos.length)
    if (!ops.length) return nada(avisos.join(' ') || NAO_ENTENDI)
    return { operacoes: ops, resposta: comAvisos(`Acrescentei ${lista(nomes)} ${topo ? 'no topo' : 'no fim'}.`, avisos), entendeu: true }
  }

  // 6. Tipo de gráfico
  const tipo = tipoPedido(t)
  if (tipo) {
    if (!spec) return nada(semPainel)
    const citados = blocosCitados(t, blocos)
    // Sem bloco citado, "barras" vale para os números que têm série ou partes para virar barras.
    const base = citados.length ? citados : blocos.filter((b) => tipo !== 'barras' || b.tipo === 'metrica')
    const mudam = base.filter((b) => b.tipo !== tipo && fonteDoBloco(b)?.tipos[tipo])
    const naoMudam = base.filter((b) => b.tipo !== tipo && !fonteDoBloco(b)?.tipos[tipo])
    if (!mudam.length) {
      return nada(naoMudam.length
        ? `${lista(naoMudam.map(aspas))} não ${naoMudam.length === 1 ? 'tem' : 'têm'} como virar ${tipo === 'metrica' ? 'número' : tipo}.`
        : `Não há bloco para trocar para ${tipo === 'metrica' ? 'número' : tipo} neste painel.`)
    }
    return {
      operacoes: mudam.map((b) => ({
        op: 'configurar' as const,
        blocoId: b.id,
        mudancas: { tipo, ...(tipo === 'barras' && b.colunas < 6 ? { colunas: 6 as Colunas } : {}) },
      })),
      resposta: comAvisos(
        `Troquei ${lista(mudam.map(aspas))} para ${tipo === 'metrica' ? 'número' : tipo}.`,
        citados.length && naoMudam.length ? [`${lista(naoMudam.map(aspas))} fica como está.`] : [],
      ),
      entendeu: true,
    }
  }

  // 7. Largura
  const largura = larguraPedida(t)
  if (largura) {
    if (!spec) return nada(semPainel)
    const alvos = blocosCitados(t, blocos)
    if (!alvos.length) return nada('Diga qual bloco: “Deixe a fila com largura inteira”.')
    return {
      operacoes: alvos.map((b) => ({ op: 'configurar' as const, blocoId: b.id, mudancas: { colunas: largura } })),
      resposta: `Ajustei a largura de ${lista(alvos.map(aspas))}.`,
      entendeu: true,
    }
  }

  const { pedidas, geral, naoAchei } = fontesPedidas(t, original, fontes)
  const naoEntendi = naoAchei.map((n) => `Não achei “${n}” entre os números da conta.`)

  // 8. Só o período ("Só este mês")
  if (!pedidas.length && geral) {
    if (!spec) return nada(semPainel)
    const mudam = blocos.filter((b) => fonteDoBloco(b)?.segue && b.periodo !== geral)
    const deAgora = blocos.filter((b) => !fonteDoBloco(b)?.segue)
    if (!mudam.length) return nada(`Os blocos com período já estão em ${ROTULO_DO_PERIODO[geral]}.`)
    return {
      operacoes: mudam.map((b) => ({ op: 'configurar' as const, blocoId: b.id, mudancas: { periodo: geral } })),
      resposta: comAvisos(
        `Passei ${lista(mudam.map(aspas))} para ${ROTULO_DO_PERIODO[geral]}.`,
        deAgora.length ? [`${lista(deAgora.map(aspas))} ${deAgora.length === 1 ? 'é' : 'são'} de agora e não muda${deAgora.length === 1 ? '' : 'm'}.`] : [],
      ),
      entendeu: true,
    }
  }

  // 9. Acrescentar (num painel aberto; sem painel, cria "Meu dia" antes)
  if (pedidas.length) {
    const criar: Operacao[] = []
    let titulo = spec?.titulo
    if (!spec) {
      titulo = proximoTitulo(ctx.titulosDosPaineis)
      criar.push({ op: 'criar_painel', painel: ctx.novoIdDePainel?.() ?? `p-${Date.now().toString(36)}`, titulo, periodo: geral ?? '7d' })
    }
    const { ops, avisos, nomes } = adicionar(pedidas, blocos, geral ?? periodoPadrao)
    if (!ops.length) return nada(comAvisos('', [...avisos, ...naoEntendi]) || NAO_ENTENDI)
    return {
      operacoes: [...criar, ...ops],
      resposta: comAvisos(spec ? `Acrescentei ${lista(nomes)}.` : `Montei “${titulo}” com ${lista(nomes)}.`, [...avisos, ...naoEntendi]),
      entendeu: true,
    }
  }

  return nada(NAO_ENTENDI.replace('esse pedido', `“${original}”`))
}
