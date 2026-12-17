// ─── Datas na tela do Copiloto, sempre no horário de Brasília ────────────────

import { useEffect, useState } from 'react'

const PARTES = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function partes(iso: string | number): Record<string, string> | null {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : Object.fromEntries(PARTES.formatToParts(d).map((p) => [p.type, p.value]))
}

/** "14h10" (vazio quando a data não vale). */
export function hora(iso: string | number): string {
  const p = partes(iso)
  return p ? `${p.hour}h${p.minute}` : ''
}

/** "06/12 às 14h10" (vazio quando a data não vale). */
export function diaEHora(iso: string | number): string {
  const p = partes(iso)
  return p ? `${p.day}/${p.month} às ${p.hour}h${p.minute}` : ''
}

const SEMANA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const DIA_MS = 86_400_000

/** O dia (contado desde 1970) e as partes da data, no calendário de Brasília. */
function noCalendario(ms: number): { p: Record<string, string>; dia: number } {
  const p: Record<string, string> = Object.fromEntries(SEMANA.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return { p, dia: Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) / DIA_MS }
}

/**
 * Até quando a espera vale, como se fala (onda 3, §2.8): "vale até hoje às 14h", "amanhã às 14h30", "quarta às 18h"
 * e, passada uma semana, "20/12 às 10h". Nulo quando a data não vale.
 */
export function prazoDaEspera(venceEm: string, agora = Date.now()): string | null {
  const fim = Date.parse(venceEm)
  if (!Number.isFinite(fim)) return null
  if (fim <= agora) return 'o prazo venceu'
  const { p: f, dia } = noCalendario(fim)
  const dias = dia - noCalendario(agora).dia
  const as = `às ${Number(f.hour)}h${f.minute === '00' ? '' : f.minute}`
  const quando = dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : dias < 7 ? f.weekday.replace('-feira', '') : `${f.day}/${f.month}`
  return `vale até ${quando} ${as}`
}

/**
 * A frase inteira da espera no cartão. Vencido, diz que nada será feito (a ação não sai sozinha); antes disso, até quando vale.
 * Nulo quando a data não vale.
 */
export function textoDaEspera(venceEm: string, agora = Date.now()): string | null {
  const prazo = prazoDaEspera(venceEm, agora)
  if (prazo === null) return null
  return prazo === 'o prazo venceu' ? 'O prazo venceu: nada será feito' : `Esperando você · ${prazo}`
}

/** O relógio da tela, relido a cada minuto: o cartão aberto vira "venceu" e "hoje" sem precisar de nova renderização de fora. */
export function useAgora(passoMs = 60_000): number {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), passoMs)
    return () => clearInterval(id)
  }, [passoMs])
  return agora
}
