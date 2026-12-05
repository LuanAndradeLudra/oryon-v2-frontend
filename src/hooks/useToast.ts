import { useEffect, useState, useCallback } from 'react'

export type ToastType = 'success' | 'error' | 'info' | 'warning'

/** Ação opcional no toast (F9 · SCRUM-879): "Ver no board" depois de adicionar ao funil. */
export interface ToastAction {
  label: string
  onClick: () => void
  /** Continua visível (empilhado) quando chega um toast mais novo — ex.: "Desfazer" com o envio esperando. */
  manterVisivel?: boolean
}

export interface Toast {
  id: string
  type: ToastType
  message: string
  action?: ToastAction
}

// ─── Global singleton store ──────────────────────────────────────────────────
// Antes cada chamada de useToast() criava state local e seu proprio
// ToastContainer. Com 2+ containers (ex.: ContactsPage + ContactDetailPanel)
// cada toast era renderizado por apenas UM dos containers — e se aquele
// container estivesse dentro de um motion.div com transform, o portal sumia
// do viewport visivel. Singleton desacopla quem dispara de quem renderiza.

let _toasts: Toast[] = []
const _listeners = new Set<(toasts: Toast[]) => void>()

function emit(): void {
  for (const l of _listeners) l(_toasts)
}

// crypto.randomUUID() so existe em secure context (HTTPS ou localhost). Em HTTP
// via LAN (dev mobile) o metodo nao existe e lanca TypeError. Fallback simples
// baseado em timestamp + counter — IDs unicos para o lifecycle de um toast.
let _toastCounter = 0
function genToastId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  _toastCounter++
  return `toast-${Date.now()}-${_toastCounter}`
}

/** `durationMs` fecha o toast noutro tempo — o "Desfazer" do fechamento de
 *  negócio (A4 · SCRUM-926) vale por 5 s exatos, que é a janela combinada. */
export function showToast(message: string, type: ToastType = 'success', action?: ToastAction, durationMs?: number): string {
  const id = genToastId()
  _toasts = [..._toasts, { id, type, message, ...(action ? { action } : {}) }]
  emit()
  // Toast com ação fica um pouco mais para dar tempo de clicar. Erro dura
  // mais (leitura) e erro COM ação não fecha sozinho — o usuário decide
  // (auditoria a11y, 23/09: 125 chamadas de erro sumiam em 3,5 s).
  const ttl = durationMs ?? (type === 'error' ? (action ? null : 6000) : (action ? 6000 : 3500))
  if (ttl !== null) {
    setTimeout(() => {
      _toasts = _toasts.filter((t) => t.id !== id)
      emit()
    }, ttl)
  }
  return id
}

export function dismissToast(id: string): void {
  _toasts = _toasts.filter((t) => t.id !== id)
  emit()
}

export function useToast() {
  const [toasts, setToasts] = useState<Toast[]>(_toasts)

  useEffect(() => {
    const listener = (next: Toast[]) => setToasts(next)
    _listeners.add(listener)
    // Sync with store on mount in case toasts were added before mount
    setToasts(_toasts)
    return () => {
      _listeners.delete(listener)
    }
  }, [])

  const toast = useCallback(showToast, [])
  const dismiss = useCallback(dismissToast, [])

  return { toasts, toast, dismiss }
}
