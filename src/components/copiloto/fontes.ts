// ─── De onde veio o número: o selo [F3] (onda 5, §6) ─────────────────────────
//
// O gateway numera as fontes do turno (F1, F2…) e o modelo cita `[F3]` ao lado do número. O evento
// `conferencia` traz, em cada fonte, o `codigo`, a `tela` do app, os `filtros` e o `periodo`. O selo abre a tela
// com os filtros na URL. Tela que ainda não lê a URL abre sem filtro, e o selo diz "filtre por …".
// Tudo aqui é texto de fora do gateway: valida a rota e tira caractere invisível e de direção.

import type { FonteDaConferencia } from './estado'

/** Controle e direção de texto (U+202A–202E, U+2066–2069 e as marcas de direção), que não se desenham. */
const INVISIVEL = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g
export const limpo = (v: string, max = 160) => v.replace(INVISIVEL, '').slice(0, max)

/** Rota do próprio app: começa em "/", sem "//", sem esquema, sem "?" nem "#" (os filtros vão à parte). */
const ROTA = /^\/[a-z0-9][a-z0-9/_-]{0,80}$/i
const MAIS_FILTROS = 12

/**
 * O que cada tela do app já lê da URL, com o mesmo nome que o backend manda (levantado no código das páginas em
 * 15/12/2026). Os filtros que a tela lê com outro nome ficam em `TRADUCAO` (revisto em 22/12: Conversas, Contatos,
 * Painel e Campanhas passaram a ler a URL). Fora das duas listas, a tela abre sem aquele filtro e o selo diz qual.
 */
export const FILTROS_QUE_A_TELA_LE: Record<string, readonly string[]> = {
  '/pipelines': ['q', 'periodo', 'resp', 'lente', 'fechados', 'previsao', 'ordem', 'multi', 'tab'],
  '/dashboard': ['aba'],
  '/campaigns': ['tab', 'report', 'status'],
  '/contacts': ['view', 'etapa'],
  '/conversations': ['status', 'id'],
}

export interface FonteComTela {
  codigo: string
  rotulo: string
  periodo: string | null
  tela: string
  filtros: Record<string, string>
  /** Os dias do período (`AAAA-MM-DD`, os dois inclusive), para a tela abrir no mesmo intervalo. */
  dias?: DiasDaFonte | null
}
export interface DiasDaFonte { de: string | null; ate: string | null }

const DIA = /^\d{4}-\d{2}-\d{2}$/
/** Os dias do período como o backend os manda (`{ de, ate }`); o que não é dia fica de fora. */
export function lerDias(v: unknown): DiasDaFonte | null {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null
  const { de, ate } = v as Record<string, unknown>
  const a = typeof de === 'string' && DIA.test(de) ? de : null
  const b = typeof ate === 'string' && DIA.test(ate) ? ate : null
  return a || b ? { de: a, ate: b } : null
}

const CODIGO = /^F\d{1,3}$/

export function lerFiltros(v: unknown): Record<string, string> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return {}
  return Object.fromEntries(Object.entries(v as Record<string, unknown>)
    .filter(([k, x]) => /^[A-Za-z][\w-]{0,31}$/.test(k) && typeof x === 'string')
    .slice(0, MAIS_FILTROS)
    .map(([k, x]) => [k, limpo(x as string, 120)]))
}

const dia = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}` : '')
/** O período como o contrato do backend o manda (`{ de, ate }`) ou já em texto ("1 a 30/11"). */
export function lerPeriodo(v: unknown): string | null {
  if (typeof v === 'string') return limpo(v, 60) || null
  if (v === null || typeof v !== 'object') return null
  const { de, ate } = v as Record<string, unknown>
  const a = dia(de)
  const b = dia(ate)
  return a && b ? `${a} a ${b}` : a || b || null
}

/** As fontes do turno que têm código e tela, por código ("F3"). */
export function fontesPorCodigo(fontes: FonteDaConferencia[] | undefined): Record<string, FonteComTela> {
  const mapa: Record<string, FonteComTela> = {}
  for (const f of fontes ?? []) {
    if (f.codigo && CODIGO.test(f.codigo) && f.tela && ROTA.test(f.tela)) {
      mapa[f.codigo] = { codigo: f.codigo, rotulo: f.rotulo, periodo: f.periodo, tela: f.tela, filtros: f.filtros ?? {}, dias: f.dias ?? null }
    }
  }
  return mapa
}

/** O nome, em português, de cada filtro que o backend manda. O valor (id, código) nunca vai ao texto. */
const NOME_DO_FILTRO: Record<string, string> = {
  status: 'situação', responsavelId: 'responsável', etiquetaId: 'etiqueta', etapaId: 'etapa', etapa: 'etapa',
  linhaId: 'linha de WhatsApp', contatoId: 'contato', periodoPor: 'período', metricas: 'métricas',
  comparar: 'comparação', porUnidade: 'unidade', conjunto: 'conjunto de dados',
}

/**
 * Filtro do backend que a página lê com outro nome, e o valor que ela espera ("none" é "sem responsável"). Só onde o
 * formato foi conferido no código da página. `valor` devolve null quando a página não tem aquele valor: o filtro fica
 * de fora e o selo avisa.
 */
const TRADUCAO: Record<string, Record<string, { chave: string; valor?: (v: string) => string | null }>> = {
  '/pipelines': { responsavelId: { chave: 'resp', valor: (v) => (v === 'sem_responsavel' ? 'none' : v) } },
  // lib/filtrosDaInbox.ts
  '/conversations': {
    status: { chave: 'status', valor: (v) => (['open', 'pending', 'resolved'].includes(v) ? v : null) },
    responsavelId: { chave: 'equipe', valor: (v) => (v === 'sem_responsavel' ? 'sem-dono' : v) },
    etiquetaId: { chave: 'etiqueta' }, contatoId: { chave: 'contato' }, linhaId: { chave: 'linha' },
  },
  // lib/filtrosDeContatos.ts
  '/contacts': { etiquetaId: { chave: 'etiqueta' } },
  // lib/periodoDoPainel.ts: só a comparação com o ano anterior tem nome na URL; a do período anterior é o padrão.
  '/dashboard': { comparar: { chave: 'comparar', valor: (v) => (v === 'previous_year' ? 'ano' : v === 'previous_period' ? '' : null) } },
}

/** Meia-noite de Brasília (UTC−3, sem horário de verão desde 2019) do dia, em ISO. */
const meiaNoite = (dia: string, maisDias = 0) => new Date(Date.parse(`${dia}T03:00:00.000Z`) + maisDias * 86_400_000).toISOString()
/** O período na URL de cada tela que o lê. Devolve false quando a tela não lê período (ou falta um dos lados). */
const PERIODO_NA_TELA: Record<string, (d: { de: string; ate: string }, q: URLSearchParams) => void> = {
  // Instantes, com o fim de fora (a tela filtra `lastMessageAt >= de AND < ate`).
  '/conversations': (d, q) => { q.set('de', meiaNoite(d.de)); q.set('ate', meiaNoite(d.ate, 1)) },
  // O período personalizado de Relatórios, em dias.
  '/dashboard': (d, q) => { q.set('aba', 'relatorios'); q.set('periodo', 'personalizado'); q.set('de', d.de); q.set('ate', d.ate) },
}
/** Filtros que não restringem o que a tela mostra (a tela mostra todas as métricas e conjuntos): não são aviso. */
const SEM_EFEITO = new Set(['metricas', 'conjunto', 'periodoPor'])

/** `/pipelines/<id>` lê os mesmos filtros que `/pipelines`. */
const telaBase = (tela: string) => (tela.startsWith('/pipelines/') ? '/pipelines' : tela)

/** O endereço do selo e os NOMES dos filtros que a tela não vai aplicar. */
export function destinoDaFonte(f: FonteComTela): { href: string; semFiltro: string[] } {
  const base = telaBase(f.tela)
  const le = FILTROS_QUE_A_TELA_LE[base] ?? []
  const traduz = TRADUCAO[base] ?? {}
  const q = new URLSearchParams()
  const faltam = new Set<string>()
  for (const [k, v] of Object.entries(f.filtros)) {
    const t = traduz[k]
    const valor = t ? (t.valor ? t.valor(v) : v) : null
    if (t && valor) q.set(t.chave, valor)
    else if (t && valor === '') continue
    else if (!t && le.includes(k)) q.set(k, v)
    else if (!SEM_EFEITO.has(k) && NOME_DO_FILTRO[k]) faltam.add(NOME_DO_FILTRO[k])
  }
  const d = f.dias
  if (d && (d.de || d.ate)) {
    const poe = PERIODO_NA_TELA[base]
    if (poe && d.de && d.ate) poe({ de: d.de, ate: d.ate }, q)
    else faltam.add('período')
  }
  return { href: q.size ? `${f.tela}?${q.toString()}` : f.tela, semFiltro: [...faltam] }
}

/** Os códigos que a conferência do turno trouxe ("F1", "F2"…); nulo: a conferência ainda não chegou. */
export function codigosDasFontes(fontes: FonteDaConferencia[] | undefined): ReadonlySet<string> | null {
  return fontes ? new Set(fontes.flatMap((f) => (f.codigo && CODIGO.test(f.codigo) ? [`F${Number(f.codigo.slice(1))}`] : []))) : null
}
