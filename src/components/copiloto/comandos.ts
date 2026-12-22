// ─── Tarefas prontas "/" e dados da conta "@" (fase 10 da auditoria de UI, N4) ─
//
// "/" no começo da caixa abre as tarefas prontas: pedidos bem escritos para o que o gestor faz
// toda semana. Escolher uma põe o texto na caixa, com o primeiro [espaço a preencher] selecionado.
// "@" abre os dados da conta (campanhas, funis, etiquetas e contatos): a escolha vira "@Nome" no
// texto e vai junto do pedido (tipo, id e nome), para o Copiloto não ter de adivinhar qual é.

import { Bot, CalendarClock, FileBarChart, Filter, Megaphone, MessagesSquare, Sunrise, Tag as TagIcon, User, type LucideIcon } from 'lucide-react'
import { campaignsApi, contactsApi, pipelinesApi, tagsApi } from '@/services/api'

export interface TarefaPronta {
  comando: string
  /** O nome curto, na grade da tela inicial. */
  titulo: string
  descricao: string
  texto: string
  Icone: LucideIcon
}

export const TAREFAS_PRONTAS: TarefaPronta[] = [
  { comando: 'resumo-do-dia', titulo: 'Resumo do dia', Icone: Sunrise, descricao: 'O que aconteceu desde ontem e o que espera você', texto: 'Me dê o resumo do dia: o que aconteceu desde ontem nas conversas, campanhas e funis, e o que está esperando por mim agora.' },
  { comando: 'relatorio', titulo: 'Relatório do mês', Icone: FileBarChart, descricao: 'Números-chave e tabelas do mês, para baixar', texto: 'Monte o relatório de atendimento de [mês], comparado com o mês anterior, com os números-chave e as tabelas por unidade e por semana.' },
  { comando: 'campanha', titulo: 'Rascunho de campanha', Icone: Megaphone, descricao: 'Rascunho com público e mensagem', texto: 'Monte um rascunho de campanha para [público] com o objetivo de [objetivo]. Me pergunte o que faltar antes de montar.' },
  { comando: 'funil', titulo: 'Análise do funil', Icone: Filter, descricao: 'Onde as conversas e os negócios travam', texto: 'Analise o funil [nome do funil]: em que etapa os negócios mais travam, há quanto tempo e o que fazer.' },
  { comando: 'fila', titulo: 'Fila de atendimento', Icone: MessagesSquare, descricao: 'Quem está esperando agora e há quanto tempo', texto: 'Quem está esperando resposta agora, há quanto tempo, e quem está sem responsável?' },
  { comando: 'revisar-agente', titulo: 'Revisão da IA', Icone: Bot, descricao: 'Lê conversas da IA e sugere ajustes nas regras', texto: 'Revise as conversas da IA desta semana: onde ela errou ou travou, e que ajustes nas regras você sugere.' },
  { comando: 'semana', titulo: 'Semana em números', Icone: CalendarClock, descricao: 'Esta semana comparada com a anterior', texto: 'Compare esta semana com a anterior: atendimentos, tempo de resposta, campanhas e negócios ganhos.' },
]

/** O que a caixa está pedindo agora: "/" no começo, "@" no fim do texto antes do cursor, ou nada. */
export type Gatilho = { tipo: 'comando'; busca: string } | { tipo: 'mencao'; busca: string; inicio: number } | null

export function gatilhoDoTexto(texto: string, cursor: number): Gatilho {
  if (/^\/[\w-]*$/.test(texto)) return { tipo: 'comando', busca: texto.slice(1).toLowerCase() }
  const antes = texto.slice(0, cursor)
  const m = antes.match(/(^|\s)@([^\n@]{0,40})$/)
  if (m) return { tipo: 'mencao', busca: m[2].trim().toLowerCase(), inicio: antes.length - m[2].length - 1 }
  return null
}

export function filtrarTarefas(busca: string): TarefaPronta[] {
  const q = busca.toLowerCase()
  return TAREFAS_PRONTAS.filter((t) => !q || t.comando.includes(q) || t.titulo.toLowerCase().includes(q) || t.descricao.toLowerCase().includes(q))
}

/** Onde fica o primeiro [espaço a preencher] do texto (para selecionar ao escolher a tarefa). */
export function primeiroEspaco(texto: string): [number, number] | null {
  const i = texto.indexOf('[')
  const f = i >= 0 ? texto.indexOf(']', i) : -1
  return i >= 0 && f > i ? [i, f + 1] : null
}

// ─── Dados da conta ───────────────────────────────────────────────────────────

export type TipoDeMencao = 'campanha' | 'funil' | 'etiqueta' | 'contato'
export interface Mencao {
  tipo: TipoDeMencao
  id: string
  nome: string
  detalhe?: string
}

export const ROTULO_DA_MENCAO: Record<TipoDeMencao, { grupo: string; Icone: LucideIcon }> = {
  campanha: { grupo: 'Campanhas', Icone: Megaphone },
  funil: { grupo: 'Funis', Icone: Filter },
  etiqueta: { grupo: 'Etiquetas', Icone: TagIcon },
  contato: { grupo: 'Contatos', Icone: User },
}

const STATUS_DA_CAMPANHA: Record<string, string> = {
  draft: 'rascunho', scheduled: 'agendada', sending: 'enviando', sent: 'enviada', failed: 'falhou', cancelled: 'cancelada', stopped: 'parada', paused: 'pausada',
}

// Campanhas, funis e etiquetas mudam pouco: lidos uma vez por sessão da tela.
let fixos: Promise<Mencao[]> | null = null
function dadosFixos(): Promise<Mencao[]> {
  fixos ??= Promise.all([
    campaignsApi.list().then((r) => r.data.map((c): Mencao => ({ tipo: 'campanha', id: c.id, nome: c.name, detalhe: STATUS_DA_CAMPANHA[c.status] ?? c.status }))).catch(() => []),
    pipelinesApi.list().then((r) => r.data.map((p): Mencao => ({ tipo: 'funil', id: p.id, nome: p.name }))).catch(() => []),
    tagsApi.list().then((r) => r.data.map((t): Mencao => ({ tipo: 'etiqueta', id: t.id, nome: t.name, detalhe: t.usageCount != null ? `${t.usageCount} conversas` : undefined }))).catch(() => []),
  ]).then((l) => l.flat())
  return fixos
}

const normal = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Busca nos dados da conta: os fixos filtrados pelo nome e, com 2+ letras, os contatos. */
export async function buscarDadosDaConta(busca: string): Promise<Mencao[]> {
  const q = normal(busca.trim())
  const [base, contatos] = await Promise.all([
    dadosFixos(),
    q.length >= 2
      ? contactsApi.list({ search: busca.trim() }, 1, 5).then((r) => r.data.data.map((c): Mencao => ({ tipo: 'contato', id: c.id, nome: c.displayName }))).catch(() => [])
      : Promise.resolve([] as Mencao[]),
  ])
  const filtrados = base.filter((m) => !q || normal(m.nome).includes(q))
  // Até 5 por grupo, na ordem campanhas, funis, etiquetas, contatos.
  const ordem: TipoDeMencao[] = ['campanha', 'funil', 'etiqueta', 'contato']
  return ordem.flatMap((t) => [...filtrados, ...contatos].filter((m) => m.tipo === t).slice(0, 5))
}

/** Para testes: esquece o que foi lido. */
export const esquecerDadosDaConta = () => { fixos = null }
