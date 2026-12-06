// ─── Selo da NFS-e no console (épico ORY-69, ORY-80) ──────────────────────────
// Fundo sólido em tom suave (cor da situação misturada à superfície), sem borda
// colorida — como o resto do console.

import type { ServiceInvoiceStatus } from '@/services/adminBillingApi'

export const NOTA_FISCAL_LABEL: Record<ServiceInvoiceStatus, string> = {
  pending: 'NF pendente',
  waiting_data: 'NF aguardando dados',
  processing: 'NF em emissão',
  authorized: 'NF emitida',
  error: 'NF com erro',
  canceling: 'NF cancelando',
  canceled: 'NF cancelada',
}

const TOM: Record<ServiceInvoiceStatus, string> = {
  pending: 'var(--color-status-muted)',
  waiting_data: 'var(--color-cstatus-pending)',
  processing: 'var(--color-status-open)',
  authorized: 'var(--color-cstatus-resolved)',
  error: 'var(--color-danger)',
  canceling: 'var(--color-status-muted)',
  canceled: 'var(--color-status-muted)',
}

export function SeloNotaFiscal({ status, numero }: { status: ServiceInvoiceStatus; numero?: string | null }) {
  const label = status === 'authorized' && numero ? `NF nº ${numero}` : NOTA_FISCAL_LABEL[status]
  return (
    <span
      className="inline-flex items-center h-5 px-[7px] rounded-[6px] text-2xs font-semibold whitespace-nowrap"
      style={{
        backgroundColor: `color-mix(in srgb, ${TOM[status]} 16%, var(--sf2))`,
        color: TOM[status],
      }}
    >
      {label}
    </span>
  )
}
