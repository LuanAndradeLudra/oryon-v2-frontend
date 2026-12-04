// ─── A chave (key) do componente da conversa (fase 2 da auditoria de UI) ─────
//
// A conversa é recriada (key) quando a pessoa troca de conversa ou abre uma nova, para começar do
// zero. Mas não quando ela NASCE no primeiro pedido: recriar ali tirava o foco da caixa de pedido e
// perdia o que a pessoa já tinha começado a escrever (e a fila). Ao nascer, a chave continua a mesma.
// Quem cria a conversa chama `aoNascer(id)` ANTES de trocar o id (as duas mudanças vão juntas).

import { useCallback, useState } from 'react'

export function useChaveDaConversa(conversaId: string | null): { chave: string; aoNascer: (id: string) => void } {
  const [nascida, setNascida] = useState<string | null>(null)
  const [estado, setEstado] = useState({ ultimo: conversaId, novas: 0 })
  // Troca vinda de fora (lista, "Nova conversa", endereço): conta as conversas novas e esquece a
  // que nasceu aqui, se a pessoa foi para outra.
  if (estado.ultimo !== conversaId) {
    setEstado((e) => ({ ultimo: conversaId, novas: conversaId === null ? e.novas + 1 : e.novas }))
    if (conversaId !== nascida) setNascida(null)
  }
  const chave = conversaId && conversaId !== nascida ? conversaId : `nova-${estado.novas}`
  const aoNascer = useCallback((id: string) => setNascida(id), [])
  return { chave, aoNascer }
}
