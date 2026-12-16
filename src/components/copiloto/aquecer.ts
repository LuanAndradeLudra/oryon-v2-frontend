// ─── Aquecer o Copiloto (onda 4, §4.2) ───────────────────────────────────────
//
// Ao abrir a página e ao focar a caixa, a tela avisa o gateway para preparar o que o primeiro pedido vai
// usar (acesso, marca e perfil da pessoa). O gateway já ignora o que repete dentro de 5 minutos; a tela
// também, para não fazer uma chamada a cada foco. É só um adiantamento: se falhar, o pedido funciona
// do mesmo jeito, e a próxima tentativa pode vir logo.

import { copilotoApi } from './api'

export const INTERVALO_DO_AQUECIMENTO_MS = 5 * 60_000

/** Quando foi o último aviso, por pessoa (outra pessoa no mesmo navegador não herda o intervalo). */
const ultimo = new Map<string, number>()

export function aquecerCopiloto(pessoa: string | null | undefined, agora: () => number = Date.now): void {
  if (!pessoa) return
  const antes = ultimo.get(pessoa)
  if (antes !== undefined && agora() - antes < INTERVALO_DO_AQUECIMENTO_MS) return
  ultimo.set(pessoa, agora())
  copilotoApi.aquecer().catch(() => { ultimo.delete(pessoa) })
}

/** Só para os testes. */
export const esquecerAquecimentos = () => ultimo.clear()
