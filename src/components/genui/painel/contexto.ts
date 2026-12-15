import { createContext, useContext } from 'react'

/**
 * A barra de painéis do Dashboard: os painéis padrão (Agora e Relatórios) e os da pessoa. O cabeçalho
 * do Dashboard lê daqui; sem provedor, mostra só os dois padrão (como antes).
 */
export interface ContextoDosPaineisValor {
  paineis: Array<{ id: string; titulo: string }>
  /** O painel da pessoa aberto agora (null = Agora ou Relatórios). */
  ativo: string | null
  abrir: (id: string) => void
  novo: () => void
  /** "Novo painel" → "Escrever com o Copiloto" (a tela escrita pelo Copiloto, contrato da prova). */
  novoEscrito?: () => void
  /** Já tem o máximo de painéis: "Novo painel" fica desligado. */
  cheio: boolean
  /** Falso no celular (só consulta): "Novo painel" não aparece. */
  podeCriar?: boolean
}

export const ContextoDosPaineis = createContext<ContextoDosPaineisValor | null>(null)

export const useContextoDosPaineis = () => useContext(ContextoDosPaineis)
