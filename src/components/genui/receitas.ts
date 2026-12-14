// Receitas: as visões mais comuns como specs parametrizadas, escolhidas SEM IA (desenho §2.3).
// Abrir uma visão custa só as leituras; a IA (Rápido escolhe / Avançado compõe) entraria apenas para
// pedidos que nenhuma receita cobre.

import type { Bloco, OryonView } from './tipos'
import type { PlanoDeCampanha, ReceitaDoInicio } from './regras'
import { segmentoDoPlano } from './consultas'

const visao = (id: string, titulo: string, receita: string, layout: OryonView['layout'], parametros: Record<string, unknown>, blocos: Bloco[]): OryonView =>
  ({ id, titulo, receita, layout, parametros, blocos, versao: 1 })

/** Conversas: o painel "Contexto" da conversa aberta. */
export function receitaContextoDaConversa(conversationId: string, contactId: string): OryonView {
  const args = { conversationId, contactId }
  return visao(`contexto:${conversationId}`, 'Contexto da conversa', 'contexto-da-conversa', 'coluna', args, [
    { id: 'resumo', tipo: 'resumo', titulo: 'Resumo', dados: { consulta: 'conversa.resumo', args } },
    { id: 'intencao', tipo: 'alerta', titulo: 'Intenção provável', dados: { consulta: 'conversa.intencao', args: { conversationId } } },
    { id: 'proximo', tipo: 'proximo_passo', titulo: 'Próximo passo', dados: { consulta: 'conversa.proximo', args: { conversationId } } },
    { id: 'sugestoes', tipo: 'sugestoes', titulo: 'Respostas sugeridas', dados: { consulta: 'conversa.sugestoes', args: { conversationId } } },
    { id: 'horarios', tipo: 'horarios', titulo: 'Horários livres', dados: { consulta: 'agenda.horarios', args: { conversationId } } },
    { id: 'ficha', tipo: 'ficha', titulo: 'O que importa da ficha', dados: { consulta: 'contato.ficha', args: { contactId } } },
  ])
}

/** Início: "O que importa agora". */
export function receitaBriefing(): OryonView {
  return visao('briefing', 'O que importa agora', 'briefing-do-dia', 'grade', {}, [
    { id: 'fila', tipo: 'metrica', titulo: 'Fila agora', colunas: 6, dados: { consulta: 'fila.agora' } },
    { id: 'ia', tipo: 'alerta', titulo: 'Onde a IA transferiu', colunas: 6, dados: { consulta: 'ia.verificar' } },
    { id: 'antigas', tipo: 'lista', titulo: 'Quem espera há mais tempo', colunas: 6, dados: { consulta: 'fila.maisAntigas', args: { limite: 4 } } },
    { id: 'parados', tipo: 'lista', titulo: 'Negócios parados', colunas: 6, dados: { consulta: 'negocios.parados', args: { dias: 7 } } },
    { id: 'mes', tipo: 'metrica', titulo: 'O mês até agora', colunas: 6, dados: { consulta: 'metricas.mes' } },
    { id: 'metas', tipo: 'metrica', titulo: 'Metas', colunas: 6, dados: { consulta: 'metas.progresso' } },
  ])
}

const RECEITAS_DO_INICIO: Record<ReceitaDoInicio, { titulo: string; blocos: Bloco[] }> = {
  fila: {
    titulo: 'A fila agora',
    blocos: [
      { id: 'fila', tipo: 'metrica', titulo: 'Fila agora', colunas: 12, dados: { consulta: 'fila.agora' } },
      { id: 'antigas', tipo: 'lista', titulo: 'Quem espera há mais tempo', colunas: 6, dados: { consulta: 'fila.maisAntigas', args: { limite: 6 } } },
      { id: 'equipe', tipo: 'lista', titulo: 'Equipe agora', colunas: 6, dados: { consulta: 'equipe.agora' } },
    ],
  },
  funil: {
    titulo: 'O funil hoje',
    blocos: [
      { id: 'valor', tipo: 'metrica', titulo: 'Valor em aberto', colunas: 12, dados: { consulta: 'funil.valorAberto' } },
      { id: 'etapas', tipo: 'barras', titulo: 'Negócios por etapa', colunas: 6, dados: { consulta: 'funil.porEtapa' } },
      { id: 'parados', tipo: 'lista', titulo: 'Negócios parados', colunas: 6, dados: { consulta: 'negocios.parados', args: { dias: 7 } } },
    ],
  },
  mes: {
    titulo: 'O mês até agora',
    blocos: [
      { id: 'mes', tipo: 'metrica', titulo: 'Números do mês', colunas: 12, dados: { consulta: 'metricas.mes' } },
      { id: 'origem', tipo: 'barras', titulo: 'Quem respondeu', colunas: 6, dados: { consulta: 'mensagens.porOrigem' } },
      { id: 'metas', tipo: 'metrica', titulo: 'Metas', colunas: 6, dados: { consulta: 'metas.progresso' } },
    ],
  },
  ia: {
    titulo: 'A IA no atendimento',
    blocos: [
      { id: 'ia', tipo: 'alerta', titulo: 'Onde a IA transferiu', colunas: 6, dados: { consulta: 'ia.verificar' } },
      { id: 'origem', tipo: 'barras', titulo: 'Quem respondeu no mês', colunas: 6, dados: { consulta: 'mensagens.porOrigem' } },
    ],
  },
  equipe: {
    titulo: 'A equipe agora',
    blocos: [
      { id: 'equipe', tipo: 'lista', titulo: 'Equipe agora', colunas: 6, dados: { consulta: 'equipe.agora' } },
      { id: 'fila', tipo: 'metrica', titulo: 'Fila agora', colunas: 6, dados: { consulta: 'fila.agora' } },
    ],
  },
  campanhas: {
    titulo: 'Campanhas recentes',
    blocos: [
      { id: 'campanhas', tipo: 'lista', titulo: 'Últimas campanhas', colunas: 12, dados: { consulta: 'campanhas.recentes' } },
    ],
  },
}

export const SUGESTOES_DO_INICIO: Array<{ receita: ReceitaDoInicio; pedido: string }> = [
  { receita: 'fila', pedido: 'Como está a fila agora?' },
  { receita: 'funil', pedido: 'Mostre o funil e os negócios parados' },
  { receita: 'mes', pedido: 'Resultado do mês e metas' },
  { receita: 'ia', pedido: 'Onde a IA transferiu ou errou?' },
  { receita: 'equipe', pedido: 'Quem da equipe está online?' },
]

let seq = 0
/** A visão de uma receita do Início, com id novo a cada pedido (a animação nasce de novo). */
export function receitaDoInicio(receita: ReceitaDoInicio, pedido: string): OryonView {
  const r = RECEITAS_DO_INICIO[receita]
  return visao(`inicio:${receita}:${++seq}`, r.titulo, receita, 'grade', { pedido }, r.blocos.map((b) => ({ ...b, id: `${receita}-${b.id}` })))
}

/** Campanhas: os 4 passos do plano. O id da visão fica fixo nos ajustes: só o passo mexido relê. */
export function receitaCampanha(plano: PlanoDeCampanha, idDoPlano: string): OryonView {
  const segmento = segmentoDoPlano(plano.publico)
  return visao(`campanha:${idDoPlano}`, 'Nova campanha', 'campanha-por-intencao', 'passos', { intencao: plano.intencao }, [
    { id: 'publico', tipo: 'publico', titulo: 'Público', dados: { consulta: 'campanha.publico', args: { segmento, descricao: plano.publico.descricao } } },
    { id: 'mensagem', tipo: 'mensagem', titulo: 'Mensagem', dados: { consulta: 'campanha.mensagem', args: { palavras: plano.mensagem.palavras } } },
    { id: 'quando', tipo: 'alerta', titulo: 'Quando', dados: { consulta: 'campanha.quando', args: { quando: plano.quando } } },
    { id: 'custo', tipo: 'metrica', titulo: 'Custo e previsão', dados: { consulta: 'campanha.custo', args: { segmento } } },
  ])
}
