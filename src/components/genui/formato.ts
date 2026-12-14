import type { Formato } from './props'

/** O número no formato do bloco (pt-BR). */
export function formatar(v: number, formato: Formato = 'numero'): string {
  switch (formato) {
    case 'percentual': return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
    case 'reais': return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: v >= 1000 ? 0 : 2 })
    case 'minutos': {
      if (v < 60) return `${Math.round(v)} min`
      const h = Math.floor(v / 60)
      if (h < 24) { const m = Math.round(v % 60); return m ? `${h} h ${m} min` : `${h} h` }
      return `${Math.floor(h / 24)} d`
    }
    default: return Math.round(v).toLocaleString('pt-BR')
  }
}
