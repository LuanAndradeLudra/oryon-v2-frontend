import { createContext, useContext } from 'react'
import type { AcaoDoBloco } from './tipos'

export type PedirAprovacao = (acao: AcaoDoBloco) => void

export const ContextoDaAprovacao = createContext<PedirAprovacao | null>(null)

/** O que os componentes do catálogo chamam ao clicar numa ação (abre o cartão de aprovação da prévia). */
export function usePedirAprovacao(): PedirAprovacao {
  const pedir = useContext(ContextoDaAprovacao)
  return pedir ?? (() => { if (typeof console !== 'undefined') console.warn('[genui] ação sem cartão de aprovação na tela') })
}
