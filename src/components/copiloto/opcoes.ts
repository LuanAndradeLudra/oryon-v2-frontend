// ─── Nomes de raciocínio e autonomia na tela (ORY-198; visual v5) ────────────
//
// As opções falam do resultado (padrão Claude/Gemini); o check marca a escolhida. A dica longa fica no
// `title` e nas Configurações.

import type { ModoDaConversa, NivelDaConversa } from './api'
import type { NomeDoIcone } from './IconesDoCopiloto'

export const NIVEIS: Array<{ valor: NivelDaConversa; nome: string; resultado: string; dica: string; icone: NomeDoIcone; padrao?: boolean }> = [
  { valor: 'auto', nome: 'Automático', resultado: 'Escolho pelo pedido', icone: 'n-auto', padrao: true, dica: 'Escolho o nível pelo pedido: o Rápido para perguntas simples, o Avançado para análises.' },
  { valor: 'rapido', nome: 'Rápido', resultado: 'Respostas e consultas diretas', icone: 'n-rapido', dica: 'Respostas curtas e consultas simples. Gasta pouco da franquia.' },
  { valor: 'avancado', nome: 'Avançado', resultado: 'Análises e comparações; gasta mais da franquia', icone: 'n-avancado', dica: 'Análises, comparações e trabalho em várias etapas.' },
]

/** Em ordem crescente de autonomia; `quartos` é a escada (o 4º quarto nunca é automático). */
export const MODOS: Array<{ valor: ModoDaConversa; nome: string; resultado: string; dica: string; quartos: number; padrao?: boolean }> = [
  { valor: 'planejar', nome: 'Planejar', resultado: 'Só consulto e mostro o plano', quartos: 0, dica: 'Não mudo nada: consulto o que precisar e mostro o plano para você aprovar depois.' },
  { valor: 'perguntar', nome: 'Perguntar', resultado: 'Toda mudança espera você', quartos: 1, padrao: true, dica: 'Toda mudança na conta espera a sua aprovação.' },
  { valor: 'auto_baixo', nome: 'Baixo risco sozinho', resultado: 'Etiquetas e etapas sem perguntar', quartos: 2, dica: 'Faço sozinho só o que é de risco baixo (como criar uma etiqueta); o resto espera você.' },
  { valor: 'auto', nome: 'Automático', resultado: 'Faço as mudanças e te conto', quartos: 3, dica: 'Faço as mudanças sozinho. Ação crítica (como disparar uma campanha) sempre espera você.' },
]

export const NOTA_DA_ACAO_CRITICA = 'Disparar campanha, apagar dados e mexer em cobrança sempre esperam você, em qualquer modo.'
