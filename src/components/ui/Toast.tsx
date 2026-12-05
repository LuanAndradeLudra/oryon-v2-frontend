import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X, Info, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Toast, ToastType } from '@/hooks/useToast'

// spec/1a-primitivos.md TOAST-01..03 (SCRUM-1097): superfície INVERTIDA única
// (`--toast`/`--toasttx`, troca de polaridade com o tema), 40px, raio 8,
// 12.5/500, sombra de overlay; o tipo aparece só no disco de 16px com o
// ícone de 10px — não no fundo inteiro como antes.
const config: Record<ToastType, { icon: React.ElementType; disc: string }> = {
  success: { icon: Check,         disc: 'var(--color-success)' },
  error:   { icon: X,             disc: 'var(--color-danger)' },
  info:    { icon: Info,          disc: 'var(--color-brand-500)' },
  warning: { icon: AlertTriangle, disc: 'var(--color-warning)' },
}

interface ToastContainerProps {
  toasts: Toast[]
  onDismiss: (id: string) => void
}

/**
 * Mostra o toast mais novo. Os mais antigos cuja ação pede `manterVisivel`
 * (ex.: "Desfazer" com o envio esperando) continuam empilhados acima dele —
 * um toast novo não pode esconder uma ação que ainda vale. Sem esses, a tela
 * é a de sempre: um toast por vez.
 */
export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  const [visible, setVisible] = useState(true)
  const latest = toasts[toasts.length - 1]
  const fixos = toasts.filter((t) => t !== latest && t.action?.manterVisivel)

  // Trigger a brief exit/enter animation when a new toast arrives
  useEffect(() => {
    if (!latest) return
    setVisible(false)
    const t = setTimeout(() => setVisible(true), 80)
    return () => clearTimeout(t)
  }, [latest?.id])

  if (!latest) return null
  if (typeof document === 'undefined') return null

  // Live region (AUDITORIA-A11Y-CAMADAS.md: o toast nunca era anunciado).
  // Erro interrompe (`alert`/assertive); o resto é `status`/polite. A região
  // precisa existir antes do texto trocar, por isso fica num wrapper fixo. Os
  // empilhados ficam fora dela: já foram anunciados quando chegaram.
  const isError = latest.type === 'error'

  // Renderizado via Portal em document.body para escapar de qualquer ancestor
  // com `transform` (framer-motion no painel de contato, drawers, etc) — sem
  // o portal, position:fixed fica preso ao motion.div e o toast some ou
  // aparece no lugar errado em mobile.
  return createPortal(
    // Mobile: bottom-24 (96px) para ficar ACIMA da BottomTabBar (~56px+safe-area).
    // Desktop (md+): bottom-5 original.
    // inset-x-5 (não só right-5): sem uma borda esquerda também amarrada à
    // viewport, o toast (min-w-[260px]) ficava quase colado na borda esquerda
    // em telas de 320px — margem simétrica dos dois lados agora.
    <div className="fixed bottom-24 md:bottom-5 inset-x-5 md:left-auto z-[200] flex flex-col items-end gap-2 pointer-events-none">
      {fixos.map((t) => <CartaoDoToast key={t.id} toast={t} visible onDismiss={onDismiss} />)}
      <div
        className="flex items-end justify-end"
        role={isError ? 'alert' : 'status'}
        aria-live={isError ? 'assertive' : 'polite'}
        aria-atomic="true"
      >
        <CartaoDoToast toast={latest} visible={visible} onDismiss={onDismiss} />
      </div>
    </div>,
    document.body,
  )
}

function CartaoDoToast({ toast, visible, onDismiss }: { toast: Toast; visible: boolean; onDismiss: (id: string) => void }) {
  const { icon: Icon, disc } = config[toast.type]
  return (
    <div
      className={cn(
        'flex items-center gap-2.5 h-10 px-3 rounded-[10px] min-w-[260px] max-w-[400px] pointer-events-auto',
        'bg-[var(--toast)] text-[var(--toasttx)] shadow-[var(--shadow-overlay)]',
        'transition-all duration-200',
        visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-2 scale-95',
      )}
    >
      <span
        className="w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: disc }}
        aria-hidden="true"
      >
        <Icon className="w-2.5 h-2.5 text-white" strokeWidth={3} />
      </span>
      <span className="text-xs font-medium flex-1">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => { toast.action?.onClick(); onDismiss(toast.id) }}
          className="ml-2 text-xs font-semibold text-brand-500 hover:brightness-110 whitespace-nowrap"
          data-testid="toast-action"
        >
          {toast.action.label}
        </button>
      )}
      <button
        onClick={() => onDismiss(toast.id)}
        aria-label="Fechar"
        className="opacity-60 hover:opacity-100 transition-opacity"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
