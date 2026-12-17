// ─── As propostas da tarefa agendada (Pendências, onda 6, §2.4) ──────────────
// (Em `propostasDaRotina.ts`: `Pendencias.tsx` já é a lista "Esperando você", e o disco do Windows não distingue maiúsculas.)
//
// A tarefa agendada só lê. O que ela quer mudar vira uma Pendência no backend, e quem aprova é a pessoa, aqui. Aprovar
// EXECUTA no backend (com o acesso da própria pessoa) e devolve o desfecho por item. O gateway só avisa na trilha que a
// proposta existe (`proposta_de_acao { acao, pendenciaId }`); o resto, a tela lê de `GET /copiloto/pendencias/:id`.
//
// A proposta foi escrita por um modelo que leu a conta, e a conta tem texto de fora: tudo passa pela limpeza e vai num <bdi>.

import { api } from '@/services/api'
import { ehId, umaLinha, limpo } from './planos'

export type EstadoDaPendencia = 'aberta' | 'recusada' | 'expirada' | 'substituida' | 'cancelada' | 'executando' | 'executada' | 'falhou'
const ESTADOS: readonly string[] = ['aberta', 'recusada', 'expirada', 'substituida', 'cancelada', 'executando', 'executada', 'falhou']

export interface PreviaDaPendencia {
  titulo: string
  oQueAcontece: string
  campos: Array<{ rotulo: string; valor: string }>
  /** O texto inteiro que vai ser gravado, sem corte. */
  texto: string | null
  itens: { total: number; lista: string[] } | null
  /** Sai da Oryon ou não se desfaz pela tela: vale na hora. */
  semVolta: boolean
}

export interface ResultadoDaPendencia {
  desfecho: 'feito' | 'falhou' | 'incerto'
  mensagem: string
  itens: Array<{ estado: 'feito' | 'nao_feito' | 'incerto'; motivo: string | null }>
}

export interface PendenciaNaTela {
  id: string
  titulo: string
  porque: string
  estado: EstadoDaPendencia
  prazo: string | null
  /** A conversa tinha lido texto de fora quando a tarefa propôs. */
  contaminada: boolean
  resultado: ResultadoDaPendencia | null
  /** Só na leitura de uma (`GET /:id`). */
  previa: PreviaDaPendencia | null
}

const objeto = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const linha = (v: unknown, max = 300): string => (typeof v === 'string' ? umaLinha(v).slice(0, max) : '')

export function lerResultado(v: unknown): ResultadoDaPendencia | null {
  const r = objeto(v)
  if (!r || (r.desfecho !== 'feito' && r.desfecho !== 'falhou' && r.desfecho !== 'incerto') || !Array.isArray(r.itens)) return null
  const itens = r.itens.map((x) => {
    const i = objeto(x)
    if (!i || (i.estado !== 'feito' && i.estado !== 'nao_feito' && i.estado !== 'incerto')) return null
    return { estado: i.estado, motivo: linha(i.motivo) || null }
  })
  if (itens.includes(null)) return null
  return { desfecho: r.desfecho, mensagem: linha(r.mensagem, 500), itens: itens as ResultadoDaPendencia['itens'] }
}

function lerPrevia(v: unknown): PreviaDaPendencia | null {
  const p = objeto(v)
  if (!p || !linha(p.titulo) || !linha(p.oQueAcontece, 500) || typeof p.semVolta !== 'boolean' || !Array.isArray(p.campos)) return null
  const campos = p.campos.map((x) => { const c = objeto(x); return c && typeof c.rotulo === 'string' && typeof c.valor === 'string' ? { rotulo: linha(c.rotulo, 80), valor: limpo(c.valor).slice(0, 2_000) } : null })
  if (campos.includes(null)) return null
  const i = objeto(p.itens)
  const lista = i && Array.isArray(i.lista) ? i.lista.map((n) => linha(n, 120)) : null
  if (p.itens !== null && p.itens !== undefined && (!i || typeof i.total !== 'number' || !lista)) return null
  return {
    titulo: linha(p.titulo, 160),
    oQueAcontece: linha(p.oQueAcontece, 500),
    campos: campos as PreviaDaPendencia['campos'],
    texto: typeof p.texto === 'string' && limpo(p.texto) ? limpo(p.texto).slice(0, 8_000) : null,
    itens: i && lista ? { total: i.total as number, lista } : null,
    semVolta: p.semVolta,
  }
}

/** A Pendência como o backend a manda. Torta, é nula: a tela não decide sobre o que não consegue ler inteiro. */
export function lerPendencia(corpo: unknown): PendenciaNaTela | null {
  const p = objeto(corpo)
  if (!p || !ehId(p.id) || typeof p.estado !== 'string' || !ESTADOS.includes(p.estado)) return null
  const previa = p.previa === undefined || p.previa === null ? null : lerPrevia(p.previa)
  if (p.previa !== undefined && p.previa !== null && !previa) return null
  return {
    id: p.id,
    titulo: linha(p.rotulo, 160) || linha(p.titulo, 160) || 'Proposta da tarefa agendada',
    porque: linha(p.porque, 500),
    estado: p.estado as EstadoDaPendencia,
    prazo: typeof p.prazo === 'string' && Number.isFinite(Date.parse(p.prazo)) ? p.prazo : null,
    contaminada: p.contaminada === true,
    resultado: lerResultado(p.resultado),
    previa,
  }
}

export const pendenciasApi = {
  ler: async (id: string): Promise<PendenciaNaTela> => {
    const { data } = await api.get<unknown>(`/copiloto/pendencias/${id}`)
    const p = lerPendencia(data)
    if (!p) throw new Error('pendencia_torta')
    return p
  },
  /** Aprovar executa no backend: a resposta já traz o desfecho (`executando`: a tela consulta até acabar). */
  aprovar: async (id: string): Promise<{ estado: EstadoDaPendencia; resultado: ResultadoDaPendencia | null }> => {
    const { data } = await api.post<unknown>(`/copiloto/pendencias/${id}/aprovar`, {})
    const r = objeto(data)
    if (!r || typeof r.estado !== 'string' || !ESTADOS.includes(r.estado)) throw new Error('resposta_torta')
    return { estado: r.estado as EstadoDaPendencia, resultado: lerResultado(r.resultado) }
  },
  recusar: async (id: string): Promise<void> => {
    await api.post<unknown>(`/copiloto/pendencias/${id}/recusar`, {})
  },
}

export const ESTADO_FINAL: Partial<Record<EstadoDaPendencia, string>> = {
  recusada: 'Recusada',
  expirada: 'Venceu sem decisão. Nada foi feito.',
  substituida: 'Trocada por uma proposta mais nova. Nada foi feito.',
  cancelada: 'Cancelada. Nada foi feito.',
}
