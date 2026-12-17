/** ORY-199 (H7) — tipos, exemplos e textos da tela Avisos do Copiloto. */

export type TipoDeAviso = 'fila_sla' | 'humano_sem_dono' | 'linha' | 'seu_turno' | 'higiene' | 'revisao_semanal' | 'fechamento_mes' | 'saude_agente'

/** Onda 6, §2.1: as três tarefas agendadas com IA (o modelo pronto de cada uma). Abrem uma sessão do Copiloto, só leitura. */
export const TAREFAS_COM_IA: readonly TipoDeAviso[] = ['revisao_semanal', 'fechamento_mes', 'saude_agente']

export interface Parametros {
  horarios?: string[]
  acimaDaMeta?: number
  semDono?: number
  minutos?: number
  itensMinimos?: number
  /** Tarefas com IA: 1 = segunda … 5 = sexta (o fechamento do mês roda no dia 1 e não tem dia). */
  diaDaSemana?: number
  /** Tarefas com IA: HH:MM, de 07:00 a 20:59, no horário de Brasília. */
  hora?: string
}

export interface AvisoDaPessoa {
  tipo: TipoDeAviso
  titulo: string
  quando: string
  ativa: boolean
  parametros: Parametros
  proximaEm: string | null
  /** Onda 6: `m3` = a tarefa abre uma sessão do Copiloto quando o pré-filtro acha novidade. */
  modo?: 'm3'
  /** O custo de uma execução COM novidade, em centavos de dólar (sem novidade a sessão nem abre). */
  custoTipicoCentavos?: { min: number; max: number } | null
  /** O mesmo custo, já em % da franquia do mês (preferido quando o backend o manda). */
  custoTipicoPct?: { min: number; max: number } | null
}

export interface AvisosDaPessoa {
  horario: { texto: string; provisorio: boolean }
  limitePorDia: number
  avisos: AvisoDaPessoa[]
}

/** Um exemplo do texto que chega, para a pessoa saber o que está ligando. */
export const EXEMPLOS: Record<TipoDeAviso, string> = {
  fila_sla: '12 conversas esperam há mais de 15 min, 5 estão sem responsável. A mais antiga espera há 1 h 20.',
  humano_sem_dono: '4 pedidos de humano sem dono. O agente de IA pediu uma pessoa e as conversas continuam sem responsável há mais de 10 min.',
  linha: 'Problema na linha: Número desconectado. As mensagens não saem nem chegam até reconectar.',
  seu_turno: 'Bom dia, Ana. 4 conversas esperam você; a mais antiga há 1 h 20.',
  higiene: 'Higiene da conta: 7 itens sem uso há 90 dias. 4 etiquetas e 3 etapas de funil.',
  revisao_semanal: 'Revisão da semana: 142 conversas, tempo de resposta 8% pior que na semana anterior. Proponho etiquetar 12 contatos; você aprova.',
  fechamento_mes: 'Fechamento de novembro: 610 conversas e 38 negócios ganhos. Relatório pronto para conferir, com 2 propostas de resposta pronta.',
  saude_agente: 'Saúde do agente de IA: 31% das conversas foram para a equipe, contra 22% nas 4 semanas anteriores. 12 perguntas sem resposta.',
}

/** Dias que a tela oferece às tarefas semanais (o backend aceita de segunda a sexta). */
export const DIAS_DA_SEMANA = [
  { valor: 1, nome: 'Segunda-feira' },
  { valor: 2, nome: 'Terça-feira' },
  { valor: 3, nome: 'Quarta-feira' },
  { valor: 4, nome: 'Quinta-feira' },
  { valor: 5, nome: 'Sexta-feira' },
] as const

/**
 * A franquia mensal do Copiloto em centavos de dólar, para o custo típico em %. O backend ainda manda só centavos
 * (`custoTipicoCentavos`); quando mandar `custoTipicoPct`, este número deixa de ser usado.
 */
export const FRANQUIA_MENSAL_CENTAVOS = 2_000

const pct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

/** "0,5% a 1,5% da franquia do mês" (nulo: sem número para mostrar). Sempre em %, nunca em dinheiro. */
export function custoTipicoLegivel(a: Pick<AvisoDaPessoa, 'custoTipicoCentavos' | 'custoTipicoPct'>): string | null {
  const faixa = a.custoTipicoPct ?? (a.custoTipicoCentavos ? { min: (a.custoTipicoCentavos.min / FRANQUIA_MENSAL_CENTAVOS) * 100, max: (a.custoTipicoCentavos.max / FRANQUIA_MENSAL_CENTAVOS) * 100 } : null)
  if (!faixa || !Number.isFinite(faixa.min) || !Number.isFinite(faixa.max) || faixa.max <= 0) return null
  const min = Math.round(faixa.min * 10) / 10
  const max = Math.round(faixa.max * 10) / 10
  const valor = min === max ? `cerca de ${pct(max)}` : min < 0.1 ? `até ${pct(max)}` : `${pct(min)} a ${pct(max)}`
  return `${valor} da franquia do mês`
}

/**
 * Onda 5, §3.1: dois avisos que não são conferência: o Copiloto terminou um pedido, ou espera uma decisão, e a
 * pessoa não estava com a conversa aberta. Chegam no sino e no celular; o título da conversa só aparece no sino.
 * Ligam e desligam em Notificações (tipos `copiloto_terminou` e `copiloto_espera_voce`).
 */
export const AVISOS_DA_CONVERSA = [
  { tipo: 'copiloto_terminou', titulo: 'O Copiloto terminou', quando: 'Quando termina um pedido seu e você não está com a conversa aberta.', exemplo: 'O Copiloto terminou: Atendimentos de novembro' },
  { tipo: 'copiloto_espera_voce', titulo: 'O Copiloto espera sua decisão', quando: 'Quando para numa pergunta ou numa aprovação e você não está com a conversa aberta.', exemplo: 'O Copiloto espera sua decisão: Campanha de retorno' },
] as const

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** "qua, 14:00" no fuso de Brasília (o mesmo do backend, até a empresa ter o próprio). */
export function quandoCurto(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 3 * 3600_000)
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  return `${DIAS[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} às ${hh}:${mm}`
}

/** O que vale hoje, em uma frase (resumo no topo da tela). */
export function resumoDosLigados(avisos: AvisoDaPessoa[]): string {
  const ligados = avisos.filter((a) => a.ativa)
  if (!ligados.length) return 'Nenhum aviso ligado. Ligue abaixo os que fazem sentido para você.'
  const nomes = ligados.map((a) =>
    a.tipo === 'fila_sla' && a.parametros.horarios?.length
      ? `${a.titulo} (${a.parametros.horarios.map((h) => h.replace(/:00$/, 'h').replace(':', 'h')).join(', ')})`
      : a.titulo,
  )
  return `Ligados agora: ${nomes.join(' · ')}.`
}
