// ─── Renomear, fixar e apagar uma conversa (fase 8 da auditoria de UI) ────────
//
// Usado pela barra de conversas e pelo cabeçalho (página e painel). Apagar pede confirmação
// (ApagarConversa.tsx): a conversa sai daqui e da Anthropic e não dá para desfazer.

import { useCallback, useState } from 'react'
import { copilotoApi, ErroDoCopiloto } from './api'

export interface AcoesDaConversa {
  renomear: (id: string, titulo: string) => Promise<void>
  fixar: (id: string, fixada: boolean) => Promise<void>
  pedirApagar: (id: string, titulo: string | null) => void
}

export interface DialogoDeApagar {
  alvo: { id: string; titulo: string | null } | null
  ocupado: boolean
  erro: string | null
  confirmar: () => void
  cancelar: () => void
}

export function useAcoesDaConversa(aoMudar: () => void, aoApagada: (id: string) => void): { acoes: AcoesDaConversa; dialogo: DialogoDeApagar; erro: string | null } {
  const [alvo, setAlvo] = useState<{ id: string; titulo: string | null } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erroDoDialogo, setErroDoDialogo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const marcar = useCallback(async (id: string, campos: { titulo?: string | null; fixada?: boolean }) => {
    setErro(null)
    try {
      await copilotoApi.marcar(id, campos)
      aoMudar()
    } catch (e) {
      setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para salvar agora.')
    }
  }, [aoMudar])

  const confirmar = useCallback(() => {
    if (!alvo) return
    setOcupado(true)
    setErroDoDialogo(null)
    copilotoApi.apagar(alvo.id)
      .then(() => {
        aoApagada(alvo.id)
        aoMudar()
        setAlvo(null)
      })
      .catch((e: unknown) => setErroDoDialogo(e instanceof ErroDoCopiloto ? e.message : 'Não deu para apagar agora. Tente de novo em instantes.'))
      .finally(() => setOcupado(false))
  }, [alvo, aoApagada, aoMudar])

  return {
    acoes: {
      renomear: (id, titulo) => marcar(id, { titulo: titulo.trim() || null }),
      fixar: (id, fixada) => marcar(id, { fixada }),
      pedirApagar: (id, titulo) => { setErroDoDialogo(null); setAlvo({ id, titulo }) },
    },
    dialogo: { alvo, ocupado, erro: erroDoDialogo, confirmar, cancelar: () => { if (!ocupado) setAlvo(null) } },
    erro,
  }
}
