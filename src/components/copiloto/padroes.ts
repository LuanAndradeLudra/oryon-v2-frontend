// ─── Padrões da conversa nova (fase 12: Configurações do Copiloto → Geral) ────
//
// O nível e o modo de mudanças com que toda conversa nova começa. Ficam neste navegador (é uma
// conveniência da pessoa; cada conversa guarda o que foi escolhido nela no gateway).

import type { ModoDaConversa, NivelDaConversa } from './api'
import { MODOS, NIVEIS } from './opcoes'

const CHAVE = 'copiloto:padroes'
export interface PadroesDaConversa {
  nivel: NivelDaConversa
  modo: ModoDaConversa
}
export const PADROES: PadroesDaConversa = { nivel: 'auto', modo: 'perguntar' }

export function lerPadroes(): PadroesDaConversa {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Partial<PadroesDaConversa>
    return {
      nivel: NIVEIS.some((n) => n.valor === p.nivel) ? (p.nivel as NivelDaConversa) : PADROES.nivel,
      modo: MODOS.some((m) => m.valor === p.modo) ? (p.modo as ModoDaConversa) : PADROES.modo,
    }
  } catch {
    return { ...PADROES }
  }
}

export function gravarPadroes(p: PadroesDaConversa): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(p))
  } catch {
    /* sem armazenamento: só não guarda */
  }
}
