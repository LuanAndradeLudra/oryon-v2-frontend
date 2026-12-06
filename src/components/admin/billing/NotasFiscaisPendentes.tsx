// ─── Notas com erro / aguardando dados (épico ORY-69, ORY-80) ─────────────────
// Lista do console com as NFS-e que não saíram: o motivo, a conta e a fatura,
// e o botão "Emitir de novo" (volta a nota para a fila, com a mesma trava de
// uma nota por fatura). "Aguardando dados" se resolve no cadastro fiscal da
// conta (Configurações → Dados fiscais, feito pelo dono da conta); depois de
// corrigido, é emitir de novo. Sem pendência, a seção não aparece.

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { showToast } from '@/hooks/useToast'
import { getApiErrorMessage } from '@/lib/utils'
import { adminBillingApi, formatBRL, type AdminServiceInvoiceRow } from '@/services/adminBillingApi'
import { SeloNotaFiscal } from './SeloNotaFiscal'

const fmt = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

export function NotasFiscaisPendentes() {
  const [rows, setRows] = useState<AdminServiceInvoiceRow[] | null>(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => {
    setError(false)
    adminBillingApi.listServiceInvoices()
      .then(setRows)
      .catch(() => { setRows([]); setError(true) })
  }, [])

  useEffect(() => { load() }, [load])

  async function reissue(r: AdminServiceInvoiceRow) {
    setBusy(r.invoiceId)
    try {
      await adminBillingApi.reissueServiceInvoice(r.invoiceId)
      showToast('Nota enviada para emissão de novo.', 'success')
      load()
    } catch (e) {
      showToast(getApiErrorMessage(e, 'Não foi possível emitir a nota de novo'), 'error')
    } finally { setBusy(null) }
  }

  if (!rows) return null
  if (error) {
    return (
      <p className="text-xs text-surface-500">
        Não foi possível carregar as notas fiscais pendentes. <button type="button" className="underline" onClick={load}>Tentar de novo</button>
      </p>
    )
  }
  if (rows.length === 0) return null

  return (
    <section className="rounded-2xl border border-surface-800 p-5" aria-label="Notas com erro ou aguardando dados">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h3 className="text-sm font-semibold text-surface-100">Notas com erro / aguardando dados ({rows.length})</h3>
        <Button variant="ghost" size="sm" leftIcon={<RefreshCw className="w-3.5 h-3.5" />} onClick={load}>Atualizar</Button>
      </div>
      <p className="text-xs text-surface-500 mb-3">
        A fatura continua paga; só a nota fiscal não saiu. "Aguardando dados" se resolve no cadastro fiscal da conta
        (Configurações → Dados fiscais, pelo dono da conta). Depois de corrigir, emita de novo.
      </p>
      <ul className="divide-y divide-surface-800">
        {rows.map((r) => (
          <li key={r.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-surface-100">{r.companyName ?? r.tenantId.slice(0, 8)}</span>
                <span className="font-mono text-xs text-surface-500">{r.invoiceNumber ?? r.invoiceId.slice(0, 8)}</span>
                <SeloNotaFiscal status={r.status} />
              </div>
              {r.lastError && <p className="text-xs text-surface-400 break-words">{r.lastError}</p>}
              <p className="text-[11px] text-surface-500">
                {r.valueCents != null && <>{formatBRL(r.valueCents)} · </>}
                {r.attempts} tentativa(s) · atualizada em {fmt(r.updatedAt)}
              </p>
            </div>
            <Button size="sm" variant="secondary" leftIcon={<RotateCcw className="w-3.5 h-3.5" />} loading={busy === r.invoiceId} onClick={() => void reissue(r)}>
              Emitir de novo
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
