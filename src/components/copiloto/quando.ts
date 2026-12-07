// ─── Datas na tela do Copiloto, sempre no horário de Brasília ────────────────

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
