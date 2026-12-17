// Onde cada passo do fluxo fica: o modelo manda só os passos e as ligações, e a tela arruma.

import type { BlocoDoTipo } from './tipos'

type Fluxo = BlocoDoTipo<'fluxo'>
/** Mais que isto lado a lado não cabe na conversa: o fluxo vira lista. */
const MAX_LADO_A_LADO = 3

export interface ArranjoDoFluxo {
  /** Os passos por nível, de cima para baixo. Nulo: há volta, ou não cabe, e vale só a lista. */
  niveis: Fluxo['nos'][] | null
  lista: Fluxo['nos']
}

export function arranjar(b: Pick<Fluxo, 'nos' | 'ligacoes'>): ArranjoDoFluxo {
  const faltam = new Map(b.nos.map((n) => [n.id, 0]))
  for (const l of b.ligacoes) faltam.set(l.para, (faltam.get(l.para) ?? 0) + 1)
  const nivel = new Map<string, number>()
  const fila = b.nos.filter((n) => !faltam.get(n.id)).map((n) => n.id)
  fila.forEach((id) => nivel.set(id, 0))
  // Cada passo desce para depois do último que leva a ele; só entra na fila quando todos os anteriores já passaram.
  let vistos = 0
  for (; vistos < fila.length; vistos++) {
    const id = fila[vistos]
    for (const l of b.ligacoes) {
      if (l.de !== id) continue
      nivel.set(l.para, Math.max(nivel.get(l.para) ?? 0, nivel.get(id)! + 1))
      faltam.set(l.para, faltam.get(l.para)! - 1)
      if (!faltam.get(l.para)) fila.push(l.para)
    }
  }
  // Com volta (a → b → a), algum passo nunca entra na fila: a lista na ordem em que veio é a leitura certa.
  if (vistos < b.nos.length) return { niveis: null, lista: b.nos }
  const total = Math.max(...nivel.values()) + 1
  const niveis = Array.from({ length: total }, (_, k) => b.nos.filter((n) => nivel.get(n.id) === k))
  return { niveis: niveis.some((n) => n.length > MAX_LADO_A_LADO) ? null : niveis, lista: niveis.flat() }
}
