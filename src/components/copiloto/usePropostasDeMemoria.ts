// ─── Propostas de memória da conta (só a gestão decide) ──────────────────────

import { useCallback, useEffect, useRef, useState } from 'react'
import { copilotoApi, ErroDoCopiloto, type PropostaDeMemoria } from './api'

export function usePropostasDeMemoria(ativo: boolean, gatilho?: unknown) {
  const [itens, setItens] = useState<PropostaDeMemoria[] | null>(ativo ? null : [])
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(() => {
    if (!ativo) return
    copilotoApi.propostas().then(setItens).catch((e: unknown) => setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para carregar as propostas de memória.'))
  }, [ativo])
  // O gatilho (a lista de conversas) muda várias vezes em seguida no fim de um trabalho: depois da primeira, uma leitura só.
  const jaLeu = useRef(false)
  useEffect(() => {
    if (!jaLeu.current) { jaLeu.current = true; carregar(); return }
    const t = window.setTimeout(carregar, 500)
    return () => window.clearTimeout(t)
  }, [carregar, gatilho])
  return { itens: ativo ? itens : [], setItens, erro, setErro, carregar }
}
