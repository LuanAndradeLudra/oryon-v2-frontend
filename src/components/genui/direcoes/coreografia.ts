// A coreografia "planta primeiro" (desenho v2 §16; pesquisa §7): a reprodução da geração anda passo a
// passo, num ritmo legível (o João achou a prévia anterior rápida demais), com Parar e Pular. O estado
// é um redutor puro; o hook só agenda o próximo passo.

import { useCallback, useEffect, useReducer } from 'react'

export interface PassoDaCoreografia {
  id: string
  /** Quanto o passo fica à vista antes de concluir. */
  duracaoMs: number
}

/**
 * `concluidos` = quantos passos já terminaram. Em `fim`, todos (o painel pronto); em `tocando`, o passo
 * da vez é o de índice `concluidos`.
 */
export interface EstadoDaCoreografia {
  fase: 'tocando' | 'pausada' | 'fim'
  concluidos: number
}

export type EventoDaCoreografia =
  | { tipo: 'tocar' }
  | { tipo: 'concluir_passo' }
  | { tipo: 'pausar' }
  | { tipo: 'continuar' }
  | { tipo: 'pular' }

export const estadoInicial = (total: number): EstadoDaCoreografia => ({ fase: 'fim', concluidos: total })

export function reduzirCoreografia(e: EstadoDaCoreografia, ev: EventoDaCoreografia, total: number): EstadoDaCoreografia {
  switch (ev.tipo) {
    case 'tocar':
      return total > 0 ? { fase: 'tocando', concluidos: 0 } : { fase: 'fim', concluidos: 0 }
    case 'concluir_passo': {
      if (e.fase !== 'tocando') return e
      const concluidos = Math.min(total, e.concluidos + 1)
      return { fase: concluidos >= total ? 'fim' : 'tocando', concluidos }
    }
    case 'pausar':
      return e.fase === 'tocando' ? { ...e, fase: 'pausada' } : e
    case 'continuar':
      return e.fase === 'pausada' ? { ...e, fase: 'tocando' } : e
    case 'pular':
      return { fase: 'fim', concluidos: total }
  }
}

/** Situação de um passo para a tela: o que já foi, o da vez e os que faltam. */
export function situacaoDoPasso(e: EstadoDaCoreografia, indice: number): 'feito' | 'atual' | 'futuro' {
  // Em `fim` tudo está feito, mesmo que os passos tenham chegado depois (os dados carregam após abrir).
  if (e.fase === 'fim' || indice < e.concluidos) return 'feito'
  return indice === e.concluidos ? 'atual' : 'futuro'
}

export function useCoreografia(passos: PassoDaCoreografia[]) {
  const total = passos.length
  const [estado, despachar] = useReducer(
    (e: EstadoDaCoreografia, ev: EventoDaCoreografia) => reduzirCoreografia(e, ev, total),
    total,
    estadoInicial,
  )
  const duracao = estado.fase === 'tocando' ? passos[estado.concluidos]?.duracaoMs : undefined

  useEffect(() => {
    if (duracao === undefined) return
    const t = setTimeout(() => despachar({ tipo: 'concluir_passo' }), duracao)
    return () => clearTimeout(t)
  }, [duracao, estado.concluidos])

  return {
    estado,
    tocar: useCallback(() => despachar({ tipo: 'tocar' }), []),
    pausar: useCallback(() => despachar({ tipo: 'pausar' }), []),
    continuar: useCallback(() => despachar({ tipo: 'continuar' }), []),
    pular: useCallback(() => despachar({ tipo: 'pular' }), []),
  }
}
