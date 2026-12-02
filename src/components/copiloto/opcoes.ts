// ─── Nomes de nível e modo na tela (ORY-198) ──────────────────────────────────

import type { ModoDaConversa, NivelDaConversa } from './api'

export const NIVEIS: Array<{ valor: NivelDaConversa; nome: string; dica: string }> = [
  { valor: 'auto', nome: 'Automático', dica: 'Escolho o nível pelo pedido: o Rápido para perguntas simples, o Avançado para análises.' },
  { valor: 'rapido', nome: 'Rápido', dica: 'Respostas curtas e consultas simples. Gasta pouco da franquia.' },
  { valor: 'avancado', nome: 'Avançado', dica: 'Análises, comparações e trabalho em várias etapas.' },
]

export const MODOS: Array<{ valor: ModoDaConversa; nome: string; dica: string }> = [
  { valor: 'perguntar', nome: 'Perguntar', dica: 'Toda mudança na conta espera a sua aprovação.' },
  { valor: 'auto_baixo', nome: 'Automático p/ baixo risco', dica: 'Faço sozinho só o que é de risco baixo (como criar uma etiqueta); o resto espera você.' },
  { valor: 'auto', nome: 'Automático', dica: 'Faço as mudanças sozinho. Ação crítica (como disparar uma campanha) sempre espera você.' },
  { valor: 'planejar', nome: 'Planejar', dica: 'Não mudo nada: consulto o que precisar e mostro o plano para você aprovar depois.' },
]
