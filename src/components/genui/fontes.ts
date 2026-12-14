// As fontes do painel: o que pode virar bloco num painel do Dashboard (desenho v2 §3 e §6).
//
// Cada fonte diz quais representações aceita (número, barras, lista…) e QUAL consulta registrada lê o
// dado de cada uma. O interpretador e a edição por clique escolhem daqui; nada fora daqui vira bloco.
// As métricas do catálogo da empresa (`GET /home/metrics/catalog`) entram como fontes também.

import { diaMenos, hojeEmBrasilia } from '@/lib/periodoDoPainel'
import { normalizar } from './regras'
import type { Bloco, TipoDeBloco } from './tipos'

// ─── Período ─────────────────────────────────────────────────────────────────

export const PERIODOS_DO_PAINEL = ['hoje', 'ontem', '7d', '30d', 'mes', 'mes_anterior', '90d'] as const
export type PeriodoDoPainel = (typeof PERIODOS_DO_PAINEL)[number]

export const ROTULO_DO_PERIODO: Record<PeriodoDoPainel, string> = {
  hoje: 'hoje',
  ontem: 'ontem',
  '7d': 'últimos 7 dias',
  '30d': 'últimos 30 dias',
  mes: 'este mês',
  mes_anterior: 'mês anterior',
  '90d': 'últimos 90 dias',
}

/** O período no formato das leituras do painel (`/home/stats`, `/home/metrics`): o dia é o de Brasília. */
export function paramsDoPeriodo(p: PeriodoDoPainel, agora = Date.now()): Record<string, string> {
  switch (p) {
    case 'ontem': {
      const d = diaMenos(hojeEmBrasilia(new Date(agora)), 1)
      return { from: d, to: d }
    }
    case 'hoje': return { range: 'today' }
    case 'mes': return { range: 'month' }
    case 'mes_anterior': return { range: 'last_month' }
    default: return { range: p }
  }
}

export const ehPeriodo = (v: unknown): v is PeriodoDoPainel => typeof v === 'string' && (PERIODOS_DO_PAINEL as readonly string[]).includes(v)

/** O período dito no texto (já normalizado), ou null. A ordem importa: "mês passado" antes de "mês". */
export function lerPeriodoDoTexto(t: string): PeriodoDoPainel | null {
  if (/\bontem\b/.test(t)) return 'ontem'
  if (/\bhoje\b|\bdo dia\b/.test(t)) return 'hoje'
  if (/\bmes (passado|anterior)\b/.test(t)) return 'mes_anterior'
  if (/\b(90|noventa) dias\b|\btres meses\b|\btrimestre\b/.test(t)) return '90d'
  if (/\b(30|trinta) dias\b/.test(t)) return '30d'
  if (/\b(7|sete) dias\b|\bsemana\b/.test(t)) return '7d'
  if (/\b(este|esse|neste|nesse|deste|desse|do|no) mes\b|\bmes atual\b|\bmensal\b/.test(t)) return 'mes'
  return null
}

// ─── Fontes ──────────────────────────────────────────────────────────────────

export type Colunas = 4 | 6 | 8 | 12

/** O bloco de um painel: um bloco do catálogo com a fonte e o recorte que o geraram. */
export interface BlocoDoPainel extends Bloco {
  fonte: string
  /** Só nas fontes que seguem período. */
  periodo?: PeriodoDoPainel
  /** Comparativo das unidades da rede (só métricas do catálogo). */
  porUnidade?: boolean
  /** A pessoa deu outro nome: o título não acompanha mais o período. */
  tituloProprio?: boolean
  colunas: Colunas
}

export interface FonteDoPainel {
  id: string
  /** O nome do bloco ("Agendamentos"). */
  rotulo: string
  /** Como a pessoa chama isso (normalizado, sem acento). */
  palavras: string[]
  /** Segue o período do painel (falso = estado de agora: fila, equipe, funil). */
  segue: boolean
  /** Representação → consulta registrada. A primeira é a padrão. */
  tipos: Partial<Record<TipoDeBloco, string>>
  /** Largura padrão por representação. */
  colunas: Partial<Record<TipoDeBloco, Colunas>>
  /** Argumentos fixos da consulta. */
  args?: Record<string, unknown>
  /** Aceita o comparativo por unidade (métricas do catálogo). */
  porUnidade?: boolean
}

export const FONTES_FIXAS: FonteDoPainel[] = [
  {
    id: 'fila', rotulo: 'Fila agora', segue: false,
    palavras: ['fila', 'esperando resposta', 'esperando', 'aguardando', 'sem dono', 'quem espera'],
    tipos: { metrica: 'fila.agora', barras: 'fila.barras', lista: 'fila.maisAntigas' },
    colunas: { metrica: 8, barras: 6, lista: 6 },
  },
  {
    id: 'ia', rotulo: 'Resolvidas pela IA', segue: true,
    palavras: ['ia resolveu', 'resolveu sozinha', 'resolvidas pela ia', 'resolvido pela ia', 'ia sozinha', 'quanto a ia', 'atendimento da ia', 'robo'],
    tipos: { metrica: 'ia.resolveu', barras: 'ia.porOrigem' },
    colunas: { metrica: 4, barras: 6 },
  },
  {
    id: 'parados', rotulo: 'Negócios parados', segue: false,
    palavras: ['negocios parados', 'negocio parado', 'negocios parado', 'parados', 'oportunidades paradas', 'vendas paradas'],
    tipos: { lista: 'negocios.parados', barras: 'negocios.paradosPorEtapa', metrica: 'negocios.paradosTotal' },
    colunas: { lista: 8, barras: 6, metrica: 6 },
    args: { dias: 7 },
  },
  {
    id: 'agendamentos', rotulo: 'Agendamentos', segue: true,
    palavras: ['agendamento', 'consultas marcadas', 'marcacoes', 'horarios marcados'],
    tipos: { metrica: 'stats.valor' }, colunas: { metrica: 4 }, args: { campo: 'agendamentos' },
  },
  {
    id: 'conversas_novas', rotulo: 'Conversas novas', segue: true,
    palavras: ['conversas novas', 'novas conversas', 'conversas que chegaram', 'atendimentos novos', 'volume'],
    tipos: { metrica: 'stats.valor' }, colunas: { metrica: 4 }, args: { campo: 'conversas_novas' },
  },
  {
    id: 'resolvidas', rotulo: 'Conversas resolvidas', segue: true,
    palavras: ['conversas resolvidas', 'resolvidas', 'atendimentos resolvidos', 'resolvidos'],
    tipos: { metrica: 'stats.valor' }, colunas: { metrica: 4 }, args: { campo: 'resolvidas' },
  },
  {
    id: 'tempo_resposta', rotulo: 'Tempo de resposta', segue: true,
    palavras: ['tempo de resposta', 'tempo medio', 'demora para responder', 'demora'],
    tipos: { metrica: 'stats.valor' }, colunas: { metrica: 4 }, args: { campo: 'tempo_resposta' },
  },
  {
    id: 'contatos_novos', rotulo: 'Contatos novos', segue: true,
    palavras: ['contatos novos', 'novos contatos', 'leads novos', 'novos leads', 'pacientes novos', 'clientes novos'],
    tipos: { metrica: 'stats.valor' }, colunas: { metrica: 4 }, args: { campo: 'contatos_novos' },
  },
  {
    id: 'origem', rotulo: 'Quem respondeu', segue: true,
    palavras: ['quem respondeu', 'mensagens por origem', 'origem das mensagens', 'mensagens enviadas'],
    tipos: { barras: 'ia.porOrigem' }, colunas: { barras: 6 },
  },
  {
    id: 'funil', rotulo: 'Negócios por etapa', segue: false,
    palavras: ['funil', 'por etapa', 'etapas do funil', 'pipeline'],
    tipos: { barras: 'funil.porEtapa' }, colunas: { barras: 6 },
  },
  {
    id: 'valor_aberto', rotulo: 'Valor em aberto', segue: false,
    palavras: ['valor em aberto', 'valor do funil', 'valor aberto', 'dinheiro em aberto'],
    tipos: { metrica: 'funil.valorAberto' }, colunas: { metrica: 6 },
  },
  {
    id: 'metas', rotulo: 'Metas', segue: false,
    palavras: ['metas', 'meta'],
    tipos: { metrica: 'metas.progresso' }, colunas: { metrica: 6 },
  },
  {
    id: 'equipe', rotulo: 'Equipe agora', segue: false,
    palavras: ['equipe', 'atendentes', 'quem esta online', 'online'],
    tipos: { lista: 'equipe.agora' }, colunas: { lista: 6 },
  },
  {
    id: 'campanhas', rotulo: 'Últimas campanhas', segue: false,
    palavras: ['campanhas', 'campanha', 'disparos'],
    tipos: { lista: 'campanhas.recentes' }, colunas: { lista: 6 },
  },
  {
    id: 'verificar', rotulo: 'Onde a IA transferiu', segue: false,
    palavras: ['ia transferiu', 'transferiu', 'ia errou', 'pedem verificacao', 'verificar'],
    tipos: { alerta: 'ia.verificar' }, colunas: { alerta: 6 },
  },
]

/** O que a pessoa costuma dizer para as métricas do catálogo que já conhecemos. */
const APELIDOS_DO_CATALOGO: Record<string, string[]> = {
  appointments_scheduled: ['agendamento', 'consultas marcadas', 'marcacoes', 'horarios marcados'],
  appointments_cancelled: ['cancelamento', 'cancelados', 'canceladas'],
  appointments_confirmed: ['confirmacao', 'confirmados', 'confirmadas'],
}

export interface MetricaDoCatalogoDoPainel {
  chave: string
  rotulo: string
  unidade: 'count' | 'percent' | 'currency'
  deEstado?: boolean
}

const PALAVRAS_FRACAS = new Set(['valor', 'taxa', 'total', 'numero', 'quantidade', 'conversao', 'pedidos'])

/** Uma métrica do catálogo da empresa como fonte do painel. */
export function fonteDaMetrica(m: MetricaDoCatalogoDoPainel): FonteDoPainel {
  const rotulo = normalizar(m.rotulo).trim()
  const primeira = rotulo.split(/\s+/).find((p) => p.length >= 5 && !PALAVRAS_FRACAS.has(p))
  return {
    id: `metrica:${m.chave}`,
    rotulo: m.rotulo,
    segue: !m.deEstado,
    palavras: [rotulo, ...(primeira ? [primeira] : []), ...(APELIDOS_DO_CATALOGO[m.chave] ?? [])],
    tipos: { metrica: 'metrica.valor', barras: 'metrica.barras' },
    colunas: { metrica: 4, barras: 6 },
    args: { chave: m.chave, rotulo: m.rotulo, unidade: m.unidade },
    porUnidade: true,
  }
}

/** As fontes de agora: as métricas do catálogo primeiro (ganham o empate das fixas). */
export function fontesDoPainel(catalogo: MetricaDoCatalogoDoPainel[] = []): FonteDoPainel[] {
  return [...catalogo.map(fonteDaMetrica), ...FONTES_FIXAS]
}

/** A fonte de um bloco já montado (a de métrica sai dos próprios argumentos: não precisa do catálogo). */
export function fonteDoBloco(b: Pick<BlocoDoPainel, 'fonte' | 'dados'>): FonteDoPainel | null {
  if (b.fonte.startsWith('metrica:')) {
    const a = b.dados.args ?? {}
    if (typeof a.chave !== 'string' || typeof a.rotulo !== 'string') return null
    const unidade = a.unidade === 'percent' || a.unidade === 'currency' ? a.unidade : 'count'
    return fonteDaMetrica({ chave: a.chave, rotulo: a.rotulo, unidade })
  }
  return FONTES_FIXAS.find((f) => f.id === b.fonte) ?? null
}

export const tiposDaFonte = (f: FonteDoPainel) => Object.keys(f.tipos) as TipoDeBloco[]

export function tituloDoBloco(f: FonteDoPainel, periodo?: PeriodoDoPainel, porUnidade?: boolean): string {
  const base = porUnidade ? `${f.rotulo} por unidade` : f.rotulo
  if (!periodo) return base
  return periodo === 'ontem' || periodo === 'hoje' ? `${base} de ${periodo}` : `${base} · ${ROTULO_DO_PERIODO[periodo]}`
}

/**
 * Monta o bloco de uma fonte numa representação. Devolve null se a fonte não aceita a representação
 * (o Copiloto nunca inventa um bloco que a fonte não tem).
 */
export function montarBloco(
  f: FonteDoPainel,
  opcoes: { id: string; tipo?: TipoDeBloco; periodo?: PeriodoDoPainel; porUnidade?: boolean; colunas?: Colunas; titulo?: string },
): BlocoDoPainel | null {
  const tipo = opcoes.tipo ?? tiposDaFonte(f)[0]
  const consulta = f.tipos[tipo]
  if (!consulta) return null
  const periodo = f.segue ? opcoes.periodo ?? '7d' : undefined
  const porUnidade = f.porUnidade && opcoes.porUnidade ? true : undefined
  const args: Record<string, unknown> = { ...(f.args ?? {}), ...(periodo ? { periodo } : {}), ...(porUnidade ? { porUnidade } : {}) }
  return {
    id: opcoes.id,
    tipo,
    fonte: f.id,
    titulo: opcoes.titulo ?? tituloDoBloco(f, periodo, porUnidade),
    ...(opcoes.titulo ? { tituloProprio: true } : {}),
    colunas: opcoes.colunas ?? f.colunas[tipo] ?? 6,
    ...(periodo ? { periodo } : {}),
    ...(porUnidade ? { porUnidade } : {}),
    dados: { consulta, args },
  }
}

// ─── Achar fontes num texto ──────────────────────────────────────────────────

export interface Achado { fonte: FonteDoPainel; ini: number; fim: number }

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * As fontes citadas num texto normalizado, sem sobreposição: a frase mais longa ganha ("resolvidas pela
 * ia" vence "resolvidas"); no empate, a que vem antes na lista (métrica do catálogo antes da fixa).
 */
export function acharFontes(t: string, fontes: FonteDoPainel[]): Achado[] {
  const candidatos: Array<Achado & { ordem: number }> = []
  fontes.forEach((fonte, ordem) => {
    for (const p of fonte.palavras) {
      if (p.length < 3) continue
      // A palavra inteira, no singular ou no plural ("agendamento" → "agendamentos"; "fila" não casa "filial").
      const re = new RegExp(`(^|[^a-z0-9])(${escapar(p)}(?:es|s)?)(?![a-z0-9])`, 'g')
      for (let m = re.exec(t); m; m = re.exec(t)) {
        const ini = m.index + m[1].length
        candidatos.push({ fonte, ini, fim: ini + m[2].length, ordem })
      }
    }
  })
  candidatos.sort((a, b) => (b.fim - b.ini) - (a.fim - a.ini) || a.ordem - b.ordem || a.ini - b.ini)
  const aceitos: Achado[] = []
  for (const c of candidatos) {
    if (aceitos.some((a) => c.ini < a.fim && a.ini < c.fim)) continue
    if (aceitos.some((a) => a.fonte.id === c.fonte.id)) continue
    aceitos.push({ fonte: c.fonte, ini: c.ini, fim: c.fim })
  }
  return aceitos.sort((a, b) => a.ini - b.ini)
}
