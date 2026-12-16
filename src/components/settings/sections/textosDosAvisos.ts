/** ORY-199 (H7) — tipos, exemplos e textos da tela Avisos do Copiloto. */

export type TipoDeAviso = 'fila_sla' | 'humano_sem_dono' | 'linha' | 'seu_turno' | 'higiene'

export interface Parametros {
  horarios?: string[]
  acimaDaMeta?: number
  semDono?: number
  minutos?: number
  itensMinimos?: number
}

export interface AvisoDaPessoa {
  tipo: TipoDeAviso
  titulo: string
  quando: string
  ativa: boolean
  parametros: Parametros
  proximaEm: string | null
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
