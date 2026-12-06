// ─── Page Header ─────────────────────────────────────────────────────────────
// Cabeçalho canônico de página no computador: título display, subtítulo opcional
// e slot de ações. Desde 06/12/2026 não há barra superior: toda página sem título
// próprio usa este header (no celular vale o MobilePageHeader). Para seções
// internas de Configurações, continuar usando SectionHeader.

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface PageHeaderProps {
  /** Texto do h1; aceita um complemento só para leitor de tela (ex.: o funil aberto). */
  title: ReactNode
  /** Texto curto ou uma contagem com dica (ReactNode). */
  subtitle?: ReactNode
  /** Ações à direita (botões, filtros). */
  actions?: ReactNode
  /** Linha extra abaixo (ex.: SegmentedControl, chips de filtro). */
  children?: ReactNode
  className?: string
}

export function PageHeader({ title, subtitle, actions, children, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-col gap-3 px-6 pt-5 pb-4 border-b border-surface-700 flex-shrink-0', className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-display font-semibold text-surface-50 truncate">{title}</h1>
          {/* div, não p: o subtítulo pode trazer um seletor (o do funil). */}
          {subtitle && <div className="mt-0.5 text-sm text-surface-400 truncate">{subtitle}</div>}
        </div>
        {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
      </div>
      {children}
    </div>
  )
}
