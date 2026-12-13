// ─── As regras que o sistema garante (onda 3, §8) ────────────────────────────
//
// Duas travas da empresa que valem para o app inteiro, não só para o Copiloto: as janelas sem disparo de campanha
// (dias e horas de Brasília; o dia inteiro é 00:00–24:00) e o desconto máximo de um item de negócio. Moram no
// backend (`GET/PUT /regras-da-empresa`): todos leem, só a gestão muda. Na onda 3 valem só para campanha e desconto.

import api from '@/services/api'

export interface JanelaSemDisparo {
  /** 0 = domingo … 6 = sábado. */
  dia: number
  /** "HH:MM". */
  de: string
  /** "HH:MM" ou "24:00" (até o fim do dia). */
  ate: string
}
export interface RegrasDaEmpresa {
  semDisparo: JanelaSemDisparo[]
  /** Nulo: sem desconto máximo. */
  descontoMaximoPct: number | null
}

export const DIAS_DA_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const NOS_DIAS = ['aos domingos', 'às segundas', 'às terças', 'às quartas', 'às quintas', 'às sextas', 'aos sábados']
const HORA_DE = /^([01]\d|2[0-3]):[0-5]\d$/
const HORA_ATE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/
const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** A mesma conferência do backend: dia de 0 a 6, horas no formato e o começo antes do fim. */
export function janelaValida(j: JanelaSemDisparo): boolean {
  return Number.isInteger(j.dia) && j.dia >= 0 && j.dia <= 6 && HORA_DE.test(j.de) && HORA_ATE.test(j.ate) && minutos(j.de) < minutos(j.ate)
}

export const diaInteiro = (j: JanelaSemDisparo) => j.de === '00:00' && j.ate === '24:00'

/** "Sem disparo às sextas" ou "Sem disparo às sextas, das 08:00 às 18:00". */
export const textoDaJanela = (j: JanelaSemDisparo) => `Sem disparo ${NOS_DIAS[j.dia]}${diaInteiro(j) ? '' : `, das ${j.de} às ${j.ate}`}`

export const textoDoDesconto = (pct: number | null) =>
  pct === null ? 'Sem desconto máximo por item' : `Desconto máximo de ${pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% por item`

/** O que o backend devolveu, só com o que serve (a janela torta não aparece como regra que vale). */
function lerRegras(v: unknown): RegrasDaEmpresa {
  const r = (v ?? {}) as Record<string, unknown>
  const janelas = Array.isArray(r.semDisparo) ? (r.semDisparo as JanelaSemDisparo[]) : []
  const pct = typeof r.descontoMaximoPct === 'number' && Number.isFinite(r.descontoMaximoPct) ? r.descontoMaximoPct : null
  return { semDisparo: janelas.filter((j) => j && janelaValida(j)).map(({ dia, de, ate }) => ({ dia, de, ate })), descontoMaximoPct: pct }
}

/** A mensagem do backend (o Nest manda texto ou lista), ou a nossa. */
export function mensagemDoBackend(e: unknown, padrao: string): string {
  const m = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message
  if (typeof m === 'string' && m.trim()) return m
  if (Array.isArray(m) && typeof m[0] === 'string') return m[0]
  return padrao
}

export const regrasDaEmpresaApi = {
  ler: () => api.get<unknown>('/regras-da-empresa').then((r) => lerRegras(r.data)),
  /** Troca as duas de uma vez (só a gestão; o backend registra no histórico). */
  salvar: (regras: RegrasDaEmpresa) => api.put<unknown>('/regras-da-empresa', regras).then((r) => lerRegras(r.data)),
}
