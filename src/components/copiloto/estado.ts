// ─── A conversa a partir da trilha (ORY-198) ─────────────────────────────────
//
// O gateway grava cada evento em ordem; a tela é uma função deles. Reabrir a conversa (ou a aba)
// relê a trilha do começo e chega exatamente ao mesmo lugar: plano, linhas da trilha, cartões abertos
// e resposta. Sem IA e sem estado escondido no navegador.

import type { EventoDaTrilha, FaltaDeOrigem, PerguntaDoCopiloto } from './api'

export type ItemDaTrilha =
  | { tipo: 'mensagem'; seq: number; texto: string }
  | { tipo: 'etapa'; seq: number; id: string; texto: string; icone: string; menor: boolean; fonte: string | null; erro: boolean }
  | { tipo: 'passo'; seq: number; texto: string }
  | { tipo: 'aviso'; seq: number; texto: string }
  | { tipo: 'revisao'; seq: number }

export type EstadoDaAprovacao = 'aberta' | 'aprovada' | 'recusada' | 'expirada'
export interface AprovacaoNaTela {
  acaoId: string
  seq: number
  nome: string
  entrada: Record<string, unknown>
  risco: string
  critica: boolean
  contaminada: boolean
  semOrigem: FaltaDeOrigem[]
  estado: EstadoDaAprovacao
}

export interface PerguntaNaTela {
  id: string
  seq: number
  rotulo: string
  motivo: string
  entrevista: boolean
  rodada: { n: number; nome: string } | null
  perguntas: PerguntaDoCopiloto[]
  entendi: string[]
  respondida: { resumo: string; acao: string } | null
}

export interface EtapaDoPlano {
  texto: string
  estado: 'pendente' | 'fazendo' | 'feito'
}

export interface TurnoNaTela {
  seq: number
  pedido: string
  agente: string
  rebaixado: string | null
  plano: EtapaDoPlano[]
  itens: ItemDaTrilha[]
  aprovacoes: AprovacaoNaTela[]
  perguntas: PerguntaNaTela[]
  propostas: Array<{ id: string; texto: string }>
  fim: { motivo: string; aviso: string | null } | null
}

export interface EstadoDaConversa {
  ultimoSeq: number
  turnos: TurnoNaTela[]
  contaminada: boolean
  encerrada: boolean
  avaliacoes: Record<number, 'boa' | 'ruim'>
}

export const estadoVazio = (): EstadoDaConversa => ({ ultimoSeq: 0, turnos: [], contaminada: false, encerrada: false, avaliacoes: {} })

const s = (v: unknown) => (typeof v === 'string' ? v : '')

/** Aplica um evento (puro: devolve um estado novo). Evento repetido ou fora de ordem é ignorado. */
export function aplicarEvento(estado: EstadoDaConversa, ev: EventoDaTrilha): EstadoDaConversa {
  if (ev.seq <= estado.ultimoSeq) return estado
  const novo: EstadoDaConversa = { ...estado, ultimoSeq: ev.seq, turnos: estado.turnos.slice() }
  if (ev.tipo === 'turno') {
    novo.turnos.push({
      seq: ev.seq, pedido: s(ev.pedido), agente: s(ev.agente), rebaixado: (ev.rebaixado as string | null) ?? null,
      plano: [], itens: [], aprovacoes: [], perguntas: [], propostas: [], fim: null,
    })
    return novo
  }
  if (ev.tipo === 'contaminada') return { ...novo, contaminada: true }
  if (ev.tipo === 'encerrada') return { ...novo, encerrada: true }
  if (ev.tipo === 'avaliacao') return { ...novo, avaliacoes: { ...estado.avaliacoes, [Number(ev.alvoSeq)]: ev.nota === 'ruim' ? 'ruim' : 'boa' } }

  const i = novo.turnos.length - 1
  if (i < 0) return novo
  const t: TurnoNaTela = { ...novo.turnos[i] }
  novo.turnos[i] = t
  switch (ev.tipo) {
    case 'mensagem':
      if (s(ev.texto).trim()) t.itens = [...t.itens, { tipo: 'mensagem', seq: ev.seq, texto: s(ev.texto) }]
      break
    case 'ferramenta':
      t.itens = [...t.itens, {
        tipo: 'etapa', seq: ev.seq, id: s(ev.id), texto: s(ev.rotulo) || s(ev.nome).replace(/_/g, ' '), icone: s(ev.icone) || 'dados',
        menor: Boolean(ev.menor), fonte: (ev.fonte as string | null) ?? null, erro: false,
      }]
      break
    case 'resultado':
      if (ev.erro) t.itens = t.itens.map((x) => (x.tipo === 'etapa' && x.id === ev.usoId ? { ...x, erro: true } : x))
      break
    case 'passo':
      t.itens = [...t.itens, { tipo: 'passo', seq: ev.seq, texto: s(ev.texto) }]
      break
    case 'aviso':
      t.itens = [...t.itens, { tipo: 'aviso', seq: ev.seq, texto: s(ev.texto) }]
      break
    case 'origem':
      if (ev.momento === 'escrita') {
        const faltam = (ev.faltam as FaltaDeOrigem[] | undefined) ?? []
        t.itens = [...t.itens, { tipo: 'passo', seq: ev.seq, texto: `Conferi o conteúdo: ${faltam.map((f) => `"${f.bruto}"`).join(', ')} não vinha de nenhum dado; refiz antes de pedir a você` }]
      }
      break
    case 'revisao':
      t.itens = [...t.itens, { tipo: 'revisao', seq: ev.seq }]
      break
    case 'plano':
      t.plano = ((ev.etapas as EtapaDoPlano[] | undefined) ?? []).map((e) => ({ texto: s(e.texto), estado: e.estado }))
      break
    case 'aprovacao':
      t.aprovacoes = [...t.aprovacoes, {
        acaoId: s(ev.acaoId), seq: ev.seq, nome: s(ev.nome), entrada: (ev.entrada as Record<string, unknown>) ?? {}, risco: s(ev.risco),
        critica: Boolean(ev.critica), contaminada: Boolean(ev.contaminada), semOrigem: (ev.semOrigem as FaltaDeOrigem[] | undefined) ?? [], estado: 'aberta',
      }]
      break
    case 'decidido':
      t.aprovacoes = t.aprovacoes.map((a) => (a.acaoId === ev.acaoId ? { ...a, estado: ev.aprovada ? 'aprovada' : 'recusada' } : a))
      break
    case 'pergunta':
      t.perguntas = [...t.perguntas, {
        id: s(ev.id), seq: ev.seq, rotulo: s(ev.rotulo), motivo: s(ev.motivo), entrevista: Boolean(ev.entrevista),
        rodada: (ev.rodada as PerguntaNaTela['rodada']) ?? null, perguntas: (ev.perguntas as PerguntaDoCopiloto[] | undefined) ?? [],
        entendi: (ev.entendi as string[] | undefined) ?? [], respondida: null,
      }]
      break
    case 'respondido':
      t.perguntas = t.perguntas.map((p) => (p.id === ev.id ? { ...p, respondida: { resumo: s(ev.resumo), acao: s(ev.acao) } } : p))
      break
    case 'proposta':
      t.propostas = [...t.propostas, { id: s(ev.id), texto: s(ev.texto) }]
      break
    case 'fim_turno':
      t.fim = { motivo: s(ev.motivo), aviso: (ev.aviso as string | undefined) ?? null }
      // O que ficou esperando a pessoa não vale mais.
      t.aprovacoes = t.aprovacoes.map((a) => (a.estado === 'aberta' ? { ...a, estado: 'expirada' } : a))
      break
    default:
      break
  }
  return novo
}

export const aplicarEventos = (estado: EstadoDaConversa, evs: EventoDaTrilha[]) => evs.reduce(aplicarEvento, estado)

/**
 * A resposta do turno e a trilha antes dela. As mensagens antes de uma ferramenta são andamento
 * ("Vou olhar as campanhas") e ficam na trilha; a resposta é o que veio depois da última ferramenta.
 * Depois de uma revisão (conferência de origem), a resposta antiga sai da tela.
 */
export function separarResposta(t: TurnoNaTela): { trilha: ItemDaTrilha[]; resposta: Array<{ seq: number; texto: string }> } {
  let corte = 0
  t.itens.forEach((x, i) => { if (x.tipo === 'revisao') corte = i + 1 })
  const antesDaRevisao = t.itens.slice(0, corte).filter((x) => x.tipo !== 'mensagem' && x.tipo !== 'revisao')
  const itens = t.itens.slice(corte)
  let ultimaEtapa = -1
  itens.forEach((x, i) => { if (x.tipo === 'etapa') ultimaEtapa = i })
  const resposta = itens.slice(ultimaEtapa + 1).filter((x): x is Extract<ItemDaTrilha, { tipo: 'mensagem' }> => x.tipo === 'mensagem')
  const trilha = [...antesDaRevisao, ...itens.slice(0, ultimaEtapa + 1), ...itens.slice(ultimaEtapa + 1).filter((x) => x.tipo !== 'mensagem')]
  return { trilha, resposta: resposta.map((m) => ({ seq: m.seq, texto: m.texto })) }
}

/** "De onde vieram os dados": as consultas do turno, sem repetir. */
export const fontesDoTurno = (t: TurnoNaTela): string[] =>
  [...new Set(t.itens.flatMap((x) => (x.tipo === 'etapa' && x.fonte && !x.erro ? [x.fonte] : [])))]

export const trabalhando = (e: EstadoDaConversa): boolean => {
  const t = e.turnos[e.turnos.length - 1]
  return Boolean(t && !t.fim && !e.encerrada)
}

export const RISCO_EM_PORTUGUES: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto', critical: 'crítico' }

const NOMES_DAS_ACOES: Record<string, string> = {
  salvar_etapa_do_funil: 'Criar ou mudar uma etapa do funil',
  salvar_etiqueta: 'Criar ou mudar uma etiqueta',
  etiquetar_contato: 'Pôr uma etiqueta num contato',
  remover_etiqueta_do_contato: 'Tirar uma etiqueta de um contato',
  salvar_etapa_do_contato: 'Mover o contato de etapa',
  salvar_rascunho_de_campanha: 'Salvar o rascunho de uma campanha',
  salvar_pergunta_do_agente: 'Gravar uma pergunta frequente do agente de IA',
  sincronizar_modelos: 'Sincronizar os modelos de mensagem com a Meta',
  confirmar_acao: 'Executar a ação preparada (2ª confirmação)',
}
export const nomeDaAcao = (n: string) => {
  if (NOMES_DAS_ACOES[n]) return NOMES_DAS_ACOES[n]
  const frase = n.replace(/_/g, ' ')
  return frase.charAt(0).toUpperCase() + frase.slice(1)
}
/** Nome de campo em linguagem de gestor (nada de snake_case à vista). */
export const rotuloDoCampo = (k: string) => {
  const f = k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
  return f.charAt(0).toUpperCase() + f.slice(1)
}
/** Os campos simples da entrada, legíveis (ids longos e objetos ficam nos detalhes). */
export const camposLegiveis = (entrada: Record<string, unknown>) =>
  Object.entries(entrada)
    .filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v) && !/^[0-9a-f-]{20,}$/i.test(String(v)))
    .slice(0, 5)
    .map(([k, v]) => ({ rotulo: rotuloDoCampo(k), valor: typeof v === 'boolean' ? (v ? 'sim' : 'não') : String(v).slice(0, 240) }))
