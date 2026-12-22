// ─── Para onde o Copiloto leva a pessoa (navegação, aprovada em 22/12) ───────
//
// O Copiloto pede uma tela da Oryon pelo nome, com filtros em português, um período e, se for o caso, um registro
// (`abrir_tela` no gateway). Aqui esse pedido vira o endereço que a própria tela lê: os mesmos parâmetros que os
// leitores de cada página usam (`lib/filtrosDaInbox`, `lib/filtrosDeContatos`, `lib/periodoDoPainel`, as abas de
// Campanhas). Os testes passam cada endereço por esses leitores: se uma tela mudar o que lê, o teste acusa.
// O contrato (telas, filtros e valores) é o mesmo de `gateway/navegacao/catalogo.ts`.

export const TELAS_DE_DESTINO = ['conversas', 'contatos', 'funis', 'campanhas', 'modelos', 'painel', 'agentes', 'configuracoes', 'inicio', 'equipe', 'automacoes', 'planos', 'suporte'] as const
export type TelaDeDestino = (typeof TELAS_DE_DESTINO)[number]

export interface Destino {
  tela: TelaDeDestino
  /** O registro: conversa, contato, negócio (em funis), campanha, modelo, agente ou plano. */
  item?: string | null
  /** O funil, em funis. */
  funil?: string | null
  /** A seção, em configurações e no agente. */
  secao?: string | null
  /** Dias de Brasília (`AAAA-MM-DD`), os dois inclusive. */
  periodo?: { de: string; ate: string } | null
  filtros?: Record<string, string | boolean>
}

export const NOME_DA_TELA: Record<TelaDeDestino, string> = {
  conversas: 'Conversas', contatos: 'Contatos', funis: 'Funis', campanhas: 'Campanhas', modelos: 'Modelos de mensagem', painel: 'Dashboard',
  agentes: 'Agentes', configuracoes: 'Configurações', inicio: 'Início', equipe: 'Equipe', automacoes: 'Automações', planos: 'Planos', suporte: 'Suporte',
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SECAO = /^[a-z0-9][a-z0-9-]{0,40}$/
const DIA = /^\d{4}-\d{2}-\d{2}$/
const id = (v: unknown): string | null => (typeof v === 'string' && UUID.test(v) ? v : null)
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 120) : null)
const sim = (v: unknown) => v === true || v === 'true' || v === 'sim'
/** Meia-noite de Brasília (UTC−3, sem horário de verão desde 2019) do dia, em ISO. */
const meiaNoite = (dia: string, maisDias = 0) => new Date(Date.parse(`${dia}T03:00:00.000Z`) + maisDias * 86_400_000).toISOString()

type Valor = string | boolean
/** Um filtro em português: o que ele põe na URL. Devolve false quando o valor não vale (o filtro fica de fora, dito). */
type Aplicar = (v: Valor, q: URLSearchParams) => boolean
const umDe = (chave: string, mapa: Record<string, string>): Aplicar => (v, q) => {
  const x = mapa[String(v)]
  if (!x) return false
  q.set(chave, x)
  return true
}
const deTexto = (chave: string): Aplicar => (v, q) => { const t = texto(v); if (t) q.set(chave, t); return Boolean(t) }
const deId = (chave: string): Aplicar => (v, q) => { const i = id(v); if (i) q.set(chave, i); return Boolean(i) }
const ligado = (chave: string): Aplicar => (v, q) => { if (sim(v)) q.set(chave, '1'); return true }

interface ComoAbre {
  rota: string
  filtros: Record<string, Aplicar>
  /** O registro e o funil viram caminho ou parâmetro. */
  item?: (item: string, q: URLSearchParams) => string | null
  periodo?: (p: { de: string; ate: string }, q: URLSearchParams) => void
}

const CONVERSAS: ComoAbre = {
  rota: '/conversations',
  filtros: {
    aba: umDe('aba', { minhas: 'minhas', todas: 'todas', fila: 'fila' }),
    situacao: umDe('status', { abertas: 'open', pendentes: 'pending', resolvidas: 'resolved' }),
    // "eu" é a aba Minhas; "sem_responsavel", a equipe sem dono; o resto, o id de alguém da equipe.
    responsavel: (v, q) => {
      if (v === 'eu') { q.set('aba', 'minhas'); return true }
      if (v === 'sem_responsavel') { q.set('equipe', 'sem-dono'); return true }
      const i = id(v)
      if (i) q.set('equipe', i)
      return Boolean(i)
    },
    etiqueta: deId('etiqueta'), contato: deId('contato'), linha: deId('linha'),
    aguardando_resposta: ligado('aguardando'), nao_lidas: ligado('naoLidas'), sem_etiqueta: ligado('semEtiqueta'),
    ia: umDe('ia', { atendendo: 'atendendo', pausada: 'pausada' }),
    busca: deTexto('busca'),
  },
  item: (i, q) => { q.set('id', i); return null },
  // Instantes, com o fim de fora (a caixa filtra `lastMessageAt >= de AND < ate`).
  periodo: (p, q) => { q.set('de', meiaNoite(p.de)); q.set('ate', meiaNoite(p.ate, 1)) },
}

const CONTATOS: ComoAbre = {
  rota: '/contacts',
  filtros: {
    etapa: deTexto('etapa'), etiqueta: deId('etiqueta'), busca: deTexto('busca'),
    origem: umDe('origem', Object.fromEntries(['whatsapp', 'instagram', 'facebook', 'website', 'referral', 'campaign', 'manual', 'import', 'other', 'meta_ads'].map((o) => [o, o]))),
    ultimo_contato: umDe('ultimoContato', { '24h': '24h', '7d': '7d', '30d': '30d', nunca: 'none' }),
  },
  item: (i) => `/contacts/${i}`,
}

const FUNIS: ComoAbre = {
  rota: '/pipelines',
  filtros: {
    busca: deTexto('q'),
    responsavel: (v, q) => {
      if (v === 'sem_responsavel') { q.set('resp', 'none'); return true }
      const i = id(v)
      if (i) q.set('resp', i)
      return Boolean(i)
    },
  },
  // O negócio abre na ficha por cima do funil (`?deal=`, DealPanelContext).
  item: (i, q) => { q.set('deal', i); return null },
}

const SITUACOES_DE_CAMPANHA = ['draft', 'scheduled', 'sending', 'sent', 'failed', 'cancelled', 'stopped']
const CAMPANHAS: ComoAbre = {
  rota: '/campaigns',
  filtros: { situacao: umDe('status', Object.fromEntries(SITUACOES_DE_CAMPANHA.map((s) => [s, s]))) },
  item: (i, q) => { q.set('report', i); return null },
}
const MODELOS: ComoAbre = {
  rota: '/campaigns',
  filtros: {
    situacao: umDe('status', { aprovados: 'APPROVED', pendentes: 'PENDING', recusados: 'REJECTED', pausados: 'PAUSED', desativados: 'DISABLED' }),
    busca: deTexto('busca'), linha: deId('linha'),
  },
  item: (i, q) => { q.set('modelo', i); return null },
}

const PAINEL: ComoAbre = {
  rota: '/dashboard',
  filtros: {
    // Agora é a aba padrão: não ocupa a URL.
    aba: (v, q) => { if (v === 'relatorios') q.set('aba', 'relatorios'); return v === 'agora' || v === 'relatorios' },
    comparar: umDe('comparar', { ano: 'ano' }),
  },
  // O período personalizado de Relatórios, em dias.
  periodo: (p, q) => { q.set('aba', 'relatorios'); q.set('periodo', 'personalizado'); q.set('de', p.de); q.set('ate', p.ate) },
}

const SIMPLES = (rota: string, item?: (i: string) => string): ComoAbre => ({ rota, filtros: {}, ...(item ? { item: (i: string) => item(i) } : {}) })

const COMO_ABRE: Record<TelaDeDestino, ComoAbre> = {
  conversas: CONVERSAS, contatos: CONTATOS, funis: FUNIS, campanhas: CAMPANHAS, modelos: MODELOS, painel: PAINEL,
  agentes: SIMPLES('/agents', (i) => `/agents/${i}`), configuracoes: SIMPLES('/settings'), inicio: SIMPLES('/home'), equipe: SIMPLES('/team'),
  automacoes: SIMPLES('/automations'), planos: SIMPLES('/planos', (i) => `/planos/${i}`), suporte: SIMPLES('/support'),
}

/** Os nomes, em português, do que pode ficar de fora. */
const NOME_DO_FILTRO: Record<string, string> = {
  aba: 'aba', situacao: 'situação', responsavel: 'responsável', etiqueta: 'etiqueta', contato: 'contato', linha: 'linha', ia: 'IA', busca: 'busca',
  etapa: 'etapa', origem: 'origem', ultimo_contato: 'último contato', comparar: 'comparação', aguardando_resposta: 'aguardando resposta',
  nao_lidas: 'não lidas', sem_etiqueta: 'sem etiqueta',
}

export interface EnderecoDoDestino {
  href: string
  /** O que a tela não vai aplicar (filtro que ela não tem, valor inválido, período que ela não lê). */
  semAplicar: string[]
}

/** O endereço da tela, já no recorte pedido. Null: tela desconhecida. */
export function enderecoDoDestino(d: Destino): EnderecoDoDestino | null {
  const como = COMO_ABRE[d.tela]
  if (!como) return null
  const q = new URLSearchParams()
  const semAplicar: string[] = []
  let rota = como.rota
  if (d.tela === 'modelos') q.set('tab', 'templates')
  const funil = id(d.funil)
  if (d.tela === 'funis' && funil) rota = `/pipelines/${funil}`
  const secao = typeof d.secao === 'string' && SECAO.test(d.secao) ? d.secao : null
  if (d.tela === 'configuracoes' && secao) rota = `/settings/${secao}`
  const item = id(d.item)
  if (item && como.item) {
    const caminho = como.item(item, q)
    if (caminho) rota = d.tela === 'agentes' && secao ? `${caminho}/${secao}` : caminho
  } else if (d.item) semAplicar.push('o registro')
  for (const [k, v] of Object.entries(d.filtros ?? {})) {
    const aplicar = como.filtros[k]
    if (!aplicar || !aplicar(v, q)) semAplicar.push(NOME_DO_FILTRO[k] ?? k)
  }
  const p = d.periodo
  if (p && DIA.test(p.de) && DIA.test(p.ate) && p.de <= p.ate) {
    if (como.periodo) como.periodo(p, q)
    else semAplicar.push('período')
  }
  return { href: q.size ? `${rota}?${q.toString()}` : rota, semAplicar }
}

/** O pedido de navegação que chega na trilha (evento `navegar`), conferido: o que não vale vira null. */
export function lerDestino(v: unknown): Destino | null {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  if (!(TELAS_DE_DESTINO as readonly string[]).includes(String(o.tela))) return null
  const p = o.periodo as Record<string, unknown> | null | undefined
  const filtros = o.filtros && typeof o.filtros === 'object' && !Array.isArray(o.filtros)
    ? Object.fromEntries(Object.entries(o.filtros as Record<string, unknown>).filter(([k, x]) => /^[a-z_]{1,30}$/.test(k) && (typeof x === 'string' || typeof x === 'boolean')).slice(0, 12)) as Record<string, Valor>
    : {}
  return {
    tela: o.tela as TelaDeDestino,
    item: typeof o.item === 'string' ? o.item : null,
    funil: typeof o.funil === 'string' ? o.funil : null,
    secao: typeof o.secao === 'string' ? o.secao : null,
    periodo: p && typeof p.de === 'string' && typeof p.ate === 'string' && DIA.test(p.de) && DIA.test(p.ate) ? { de: p.de, ate: p.ate } : null,
    filtros,
  }
}
