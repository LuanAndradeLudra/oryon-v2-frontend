import type { ItemDaFila } from '@/types/support'
import { fechado } from './tipoDoChamado'

/** As abas da fila (ORY-137): cada uma é um recorte do backend (fila + atalho). */
export type VisaoDaFila = 'minha' | 'sem_dono' | 'urgentes' | 'aguardando' | 'todos'
export const VISOES: Array<[VisaoDaFila, string]> = [
  ['minha', 'Minha'], ['sem_dono', 'Sem dono'], ['urgentes', 'Urgentes'], ['aguardando', 'Aguardando'], ['todos', 'Todos'],
]

/** Ordem pela urgência: prazo vencido, depois o prazo mais perto; resolvidos e encerrados no fim. */
export function gruposDaFila(itens: ItemDaFila[], agora: number): Array<[string, ItemDaFila[]]> {
  const ate = (c: ItemDaFila) => (c.proximoPrazo ? new Date(c.proximoPrazo.ate).getTime() : Number.MAX_SAFE_INTEGER)
  const ord = [...itens].sort((a, b) => ate(a) - ate(b))
  return ([
    ['Prazo vencido', ord.filter((c) => !fechado(c) && ate(c) < agora)],
    ['Abertos', ord.filter((c) => !fechado(c) && ate(c) >= agora)],
    ['Resolvidos e encerrados', ord.filter(fechado)],
  ] as Array<[string, ItemDaFila[]]>).filter(([, l]) => l.length)
}

/** A ordem em que a fila aparece na tela (a dos grupos): o avanço automático e o J/K seguem ela. */
export const ordemDaFila = (itens: ItemDaFila[], agora: number) => gruposDaFila(itens, agora).flatMap(([, l]) => l)

