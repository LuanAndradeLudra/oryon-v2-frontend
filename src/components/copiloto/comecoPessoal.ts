// ─── O começo de cada pessoa (auditoria de UX de 17/12, lote L6) ─────────────
//
// A tela inicial mostrava as mesmas 4 tarefas prontas para todo mundo, a qualquer hora. Agora a ordem segue o que esta
// pessoa mais usa (contado neste navegador) e o momento: de manhã, o resumo do dia e a fila; na segunda, a semana; na
// virada do mês, o relatório. Nada vai ao servidor.

import { TAREFAS_PRONTAS, type TarefaPronta } from './comandos'

const CHAVE_DOS_USOS = 'copiloto:usos-das-tarefas'
const CHAVE_DA_DICA = 'copiloto:dica-das-formas'
export const TAREFAS_NO_COMECO = 4

function lerUsos(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_DOS_USOS) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Record<string, number>) : {}
  } catch {
    return {}
  }
}

/** A pessoa escolheu uma tarefa pronta: conta para a ordem das próximas vezes. */
export function contarUso(comando: string): void {
  try {
    const usos = lerUsos()
    usos[comando] = Math.min(999, (usos[comando] ?? 0) + 1)
    localStorage.setItem(CHAVE_DOS_USOS, JSON.stringify(usos))
  } catch { /* sem armazenamento: só não aprende */ }
}

/** O peso do momento: o que costuma fazer sentido nesta hora, neste dia da semana e neste dia do mês. */
function doMomento(comando: string, agora: Date): number {
  const h = agora.getHours(), diaDaSemana = agora.getDay(), diaDoMes = agora.getDate()
  let p = 0
  if (h >= 5 && h < 12 && (comando === 'resumo-do-dia' || comando === 'fila')) p += 3
  if (h >= 12 && comando === 'fila') p += 1
  if (diaDaSemana === 1 && comando === 'semana') p += 3
  if ((diaDoMes >= 26 || diaDoMes <= 3) && comando === 'relatorio') p += 3
  return p
}

/** As tarefas prontas na ordem desta pessoa, agora. Empate: a ordem de sempre. */
export function tarefasDoMomento(agora = new Date(), usos = lerUsos()): TarefaPronta[] {
  return TAREFAS_PRONTAS
    .map((t, i) => ({ t, i, peso: doMomento(t.comando, agora) + Math.min(5, usos[t.comando] ?? 0) }))
    .sort((a, b) => b.peso - a.peso || a.i - b.i)
    .slice(0, TAREFAS_NO_COMECO)
    .map((x) => x.t)
}

/** A dica das formas novas aparece uma vez por navegador. */
export const dicaJaVista = (): boolean => {
  try { return localStorage.getItem(CHAVE_DA_DICA) === '1' } catch { return true }
}
export const marcarDicaVista = (): void => {
  try { localStorage.setItem(CHAVE_DA_DICA, '1') } catch { /* só não guarda */ }
}
