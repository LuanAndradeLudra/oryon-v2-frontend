// As fontes do painel (direção A): o que pode virar bloco num painel do Dashboard e de que jeitos.
//
// Cada fonte é uma leitura REAL registrada (ver `leituras.ts`) com as representações que aceita
// (número, linha no tempo, tabela, comparativo, mapa de calor, metas, rosca, barras). O bloco guarda só
// a referência (fonte + representação); o número nunca vai na descrição. O interpretador e a edição
// por clique escolhem daqui; o que não está aqui não vira bloco.

import { normalizar } from '../regras'
import type { Faixa } from '../direcoes/layout'

export type { Faixa }

export const VISUAIS = ['numero', 'linha', 'barras', 'tabela', 'comparativo', 'mapa', 'metas', 'rosca'] as const
export type VisualDoBloco = (typeof VISUAIS)[number]

/** O papel (faixa) de cada representação: números em cima, gráficos no meio, listas embaixo. */
export const FAIXA_DO_VISUAL: Record<VisualDoBloco, Faixa> = {
  numero: 'numero', linha: 'grafico', barras: 'grafico', comparativo: 'grafico', mapa: 'grafico', metas: 'grafico', rosca: 'grafico', tabela: 'lista',
}

export const NOME_DO_VISUAL: Record<VisualDoBloco, string> = {
  numero: 'número', linha: 'linha no tempo', barras: 'barras', tabela: 'tabela', comparativo: 'comparativo', mapa: 'mapa de calor', metas: 'metas e progresso', rosca: 'rosca',
}

export const ehVisual = (v: unknown): v is VisualDoBloco => typeof v === 'string' && (VISUAIS as readonly string[]).includes(v)

export const GRUPOS_DO_PAINEL = [
  { id: 'atendimento', titulo: 'Atendimento', descricao: 'Quem chegou, quanto esperou e quando a procura aperta.', palavras: ['atendimento', 'atendimentos'] },
  { id: 'agenda', titulo: 'Agenda e vendas', descricao: 'O que virou agendamento e os negócios que pedem empurrão.', palavras: ['agenda', 'vendas', 'negocios', 'comercial'] },
  { id: 'ia', titulo: 'IA', descricao: 'O que a IA resolveu sozinha e quando ela chama a equipe.', palavras: ['ia', 'inteligencia artificial', 'robo', 'agente'] },
] as const

export type GrupoDoPainel = (typeof GRUPOS_DO_PAINEL)[number]['id']
export const ehGrupo = (g: unknown): g is GrupoDoPainel => GRUPOS_DO_PAINEL.some((x) => x.id === g)
export const grupoPorId = (g: GrupoDoPainel) => GRUPOS_DO_PAINEL.find((x) => x.id === g)!

export interface FonteDoPainel {
  id: string
  /** Nome curto da fonte ("Agendamentos"). */
  rotulo: string
  /** Como a pessoa chama isso (normalizado, sem acento). */
  palavras: string[]
  grupo: GrupoDoPainel
  /** Representação → título do bloco nela. A primeira é a padrão. */
  visuais: Partial<Record<VisualDoBloco, string>>
  /** Retrato de agora (não muda com o período). */
  deAgora?: boolean
  /** Argumentos fixos (métricas do catálogo levam chave, rótulo e unidade). */
  args?: Record<string, string>
}

export const FONTES_FIXAS: FonteDoPainel[] = [
  // ── Atendimento ──
  { id: 'conversas', rotulo: 'Conversas novas', grupo: 'atendimento', visuais: { numero: 'Conversas novas' },
    palavras: ['conversas novas', 'novas conversas', 'conversas que chegaram', 'atendimentos novos', 'volume de conversas', 'conversas'] },
  { id: 'resolvidas', rotulo: 'Conversas resolvidas', grupo: 'atendimento', visuais: { numero: 'Conversas resolvidas' },
    palavras: ['conversas resolvidas', 'resolvidas', 'atendimentos resolvidos', 'resolvidos'] },
  { id: 'tempo', rotulo: 'Tempo de resposta', grupo: 'atendimento', visuais: { numero: 'Tempo de resposta' },
    palavras: ['tempo de resposta', 'tempo medio', 'demora para responder', 'demora', 'tempo da primeira resposta'] },
  { id: 'fila', rotulo: 'Esperando resposta', grupo: 'atendimento', deAgora: true, visuais: { numero: 'Esperando resposta' },
    palavras: ['fila', 'esperando resposta', 'esperando', 'aguardando', 'sem dono', 'quem espera'] },
  { id: 'contatos_novos', rotulo: 'Contatos novos', grupo: 'atendimento', visuais: { numero: 'Contatos novos' },
    palavras: ['contatos novos', 'novos contatos', 'leads novos', 'novos leads', 'pacientes novos', 'clientes novos'] },
  { id: 'mensagens', rotulo: 'Mensagens recebidas', grupo: 'atendimento', visuais: { mapa: 'Mensagens recebidas por horário', barras: 'Mensagens recebidas por hora' },
    palavras: ['mensagens recebidas', 'mensagens por horario', 'horario de pico', 'pico', 'procura por horario', 'quando a procura aperta', 'mensagens'] },
  { id: 'metas', rotulo: 'Metas do período', grupo: 'atendimento', visuais: { metas: 'Metas do período' },
    palavras: ['metas', 'meta', 'objetivos'] },
  // ── Agenda e vendas ──
  { id: 'agendamentos', rotulo: 'Agendamentos', grupo: 'agenda', visuais: { numero: 'Agendamentos', linha: 'Agendamentos por dia' },
    palavras: ['agendamento', 'consultas marcadas', 'marcacoes', 'horarios marcados'] },
  { id: 'valor', rotulo: 'Valor em aberto', grupo: 'agenda', deAgora: true, visuais: { numero: 'Valor em aberto' },
    palavras: ['valor em aberto', 'valor do funil', 'valor aberto', 'dinheiro em aberto'] },
  { id: 'parados', rotulo: 'Negócios parados', grupo: 'agenda', deAgora: true, visuais: { numero: 'Negócios parados', tabela: 'Negócios parados há 7 dias ou mais' },
    palavras: ['negocios parados', 'negocio parado', 'parados', 'oportunidades paradas', 'vendas paradas'] },
  { id: 'funil', rotulo: 'Negócios por etapa', grupo: 'agenda', deAgora: true, visuais: { rosca: 'Negócios abertos por etapa', barras: 'Negócios abertos por etapa' },
    palavras: ['funil', 'por etapa', 'etapas do funil', 'pipeline', 'negocios abertos'] },
  // ── IA ──
  { id: 'ia', rotulo: 'Resolvidas só pela IA', grupo: 'ia', visuais: { numero: 'Resolvidas só pela IA' },
    palavras: ['ia resolveu', 'resolveu sozinha', 'resolvidas pela ia', 'resolvido pela ia', 'ia sozinha', 'quanto a ia', 'resolvidas so pela ia'] },
  { id: 'repasses', rotulo: 'Passadas para a equipe', grupo: 'ia', visuais: { numero: 'Passadas para a equipe' },
    palavras: ['passadas para a equipe', 'repasses', 'repasse', 'transferencias', 'ia transferiu', 'transferiu'] },
  { id: 'horas_repasse', rotulo: 'Quando a IA chama a equipe', grupo: 'ia', visuais: { barras: 'Quando a IA chama a equipe', mapa: 'Repasses por dia e hora' },
    palavras: ['quando a ia chama', 'horario dos repasses', 'repasses por hora', 'chama a equipe'] },
  { id: 'creditos', rotulo: 'Créditos de IA', grupo: 'ia', visuais: { numero: 'Créditos de IA usados' },
    palavras: ['creditos', 'credito', 'consumo de ia', 'gasto de ia'] },
  { id: 'desfecho', rotulo: 'Como terminaram os atendimentos', grupo: 'ia', visuais: { comparativo: 'IA sozinha × com a equipe', rosca: 'Como terminaram os atendimentos' },
    palavras: ['desfecho', 'como terminaram', 'ia sozinha x equipe', 'ia contra equipe', 'ia e equipe'] },
  { id: 'origem', rotulo: 'Quem respondeu', grupo: 'ia', visuais: { rosca: 'Quem respondeu as mensagens', comparativo: 'Quem respondeu: agora × antes' },
    palavras: ['quem respondeu', 'mensagens por origem', 'origem das mensagens', 'mensagens enviadas'] },
]

/** O que a pessoa costuma dizer para as métricas do catálogo que já conhecemos. */
const APELIDOS_DO_CATALOGO: Record<string, string[]> = {
  appointments_scheduled: ['agendamento', 'consultas marcadas', 'marcacoes'],
  appointments_cancelled: ['cancelamento', 'cancelados', 'canceladas'],
  appointments_confirmed: ['confirmacao', 'confirmados', 'confirmadas'],
}

/** Uma métrica do catálogo da empresa (`GET /home/metrics/catalog`). */
export interface MetricaDoCatalogo {
  chave: string
  rotulo: string
  unidade: 'count' | 'percent' | 'currency'
}

const PALAVRAS_FRACAS = new Set(['valor', 'taxa', 'total', 'numero', 'quantidade', 'conversao', 'pedidos'])

/**
 * Uma métrica do catálogo como fonte. A de agendamentos marcados não vira fonte à parte: a fonte fixa
 * "Agendamentos" já lê a mesma métrica (não pode haver dois blocos do mesmo número com nomes diferentes).
 */
export function fonteDaMetrica(m: MetricaDoCatalogo): FonteDoPainel {
  const rotulo = normalizar(m.rotulo).trim()
  // A palavra solta da métrica não pode roubar o nome de uma fonte fixa ("agendamentos confirmados"
  // não responde por "agendamentos").
  const deFixa = (p: string) => FONTES_FIXAS.some((f) => f.palavras.some((w) => w === p || `${w}s` === p || w === `${p}s`))
  const primeira = rotulo.split(/\s+/).find((p) => p.length >= 5 && !PALAVRAS_FRACAS.has(p) && !deFixa(p))
  return {
    id: `metrica:${m.chave}`,
    rotulo: m.rotulo,
    grupo: 'agenda',
    palavras: [rotulo, ...(primeira ? [primeira] : []), ...(APELIDOS_DO_CATALOGO[m.chave] ?? [])],
    visuais: { numero: m.rotulo, linha: `${m.rotulo} por dia` },
    args: { chave: m.chave, rotulo: m.rotulo, unidade: m.unidade },
  }
}

export function fontesDoPainel(catalogo: MetricaDoCatalogo[] = []): FonteDoPainel[] {
  return [...catalogo.filter((m) => m.chave !== 'appointments_scheduled').map(fonteDaMetrica), ...FONTES_FIXAS]
}

/** A fonte de um bloco já montado (a de métrica sai dos próprios argumentos: não precisa do catálogo). */
export function fonteDoBloco(b: { fonte: string; args?: Record<string, string> }): FonteDoPainel | null {
  if (b.fonte.startsWith('metrica:')) {
    const a = b.args ?? {}
    if (typeof a.chave !== 'string' || typeof a.rotulo !== 'string' || `metrica:${a.chave}` !== b.fonte) return null
    const unidade = a.unidade === 'percent' || a.unidade === 'currency' ? a.unidade : 'count'
    return fonteDaMetrica({ chave: a.chave, rotulo: a.rotulo, unidade })
  }
  return FONTES_FIXAS.find((f) => f.id === b.fonte) ?? null
}

export const visuaisDaFonte = (f: FonteDoPainel) => Object.keys(f.visuais) as VisualDoBloco[]

/** O painel "Meu dia" padrão, na ordem de leitura (o mesmo conjunto da direção A). */
export const PAINEL_PADRAO: Array<{ fonte: string; visual: VisualDoBloco }> = [
  { fonte: 'conversas', visual: 'numero' }, { fonte: 'tempo', visual: 'numero' }, { fonte: 'fila', visual: 'numero' },
  { fonte: 'mensagens', visual: 'mapa' }, { fonte: 'metas', visual: 'metas' },
  { fonte: 'agendamentos', visual: 'numero' }, { fonte: 'valor', visual: 'numero' }, { fonte: 'parados', visual: 'numero' },
  { fonte: 'agendamentos', visual: 'linha' }, { fonte: 'funil', visual: 'rosca' }, { fonte: 'parados', visual: 'tabela' },
  { fonte: 'ia', visual: 'numero' }, { fonte: 'repasses', visual: 'numero' }, { fonte: 'creditos', visual: 'numero' },
  { fonte: 'desfecho', visual: 'comparativo' }, { fonte: 'horas_repasse', visual: 'barras' },
]

// ─── Achar fontes num texto ──────────────────────────────────────────────────

export interface Achado { fonte: FonteDoPainel; ini: number; fim: number }

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * As fontes citadas num texto normalizado, sem sobreposição: a frase mais longa ganha ("resolvidas pela
 * ia" vence "resolvidas"); no empate, a que vem antes na lista (métrica do catálogo antes da fixa).
 */
export function acharFontes(t: string, fontes: FonteDoPainel[], repetir = false): Achado[] {
  const candidatos: Array<Achado & { ordem: number }> = []
  fontes.forEach((fonte, ordem) => {
    for (const p of fonte.palavras) {
      if (p.length < 3) continue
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
    if (!repetir && aceitos.some((a) => a.fonte.id === c.fonte.id)) continue
    aceitos.push({ fonte: c.fonte, ini: c.ini, fim: c.fim })
  }
  return aceitos.sort((a, b) => a.ini - b.ini)
}
