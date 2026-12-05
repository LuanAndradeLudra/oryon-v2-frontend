// ─── NFS-e na fatura do cliente (épico ORY-69, ORY-80) ────────────────────────
// Autorizada: número e os botões do PDF e do XML (links do emissor, abrem em
// outra aba). Em emissão: só o aviso. Sem nota (ou com erro, que o cliente
// nunca recebe do backend): nada.

import { Download, FileCode2, Receipt } from 'lucide-react'
import { LinkButton } from '@/components/ui/LinkButton'
import type { ClientServiceInvoice } from '@/services/billingApi'

const fmt = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('pt-BR') : null)

/** Só link `https:` válido vira botão; `javascript:`, `http:` e o resto somem. */
function linkSeguro(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

export function NotaFiscalDaFatura({ nota }: { nota: ClientServiceInvoice | null | undefined }) {
  if (!nota) return null
  if (nota.status === 'processing') {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-surface-900 px-4 py-3 text-xs text-surface-400">
        <Receipt className="w-4 h-4 shrink-0" aria-hidden />
        <span>Nota fiscal em emissão. Ela chega por e-mail e aparece aqui assim que sair.</span>
      </div>
    )
  }
  const emitida = fmt(nota.issuedAt)
  const pdfUrl = linkSeguro(nota.pdfUrl)
  const xmlUrl = linkSeguro(nota.xmlUrl)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-900 px-4 py-3">
      <div className="flex items-center gap-2 min-w-0">
        <Receipt className="w-4 h-4 shrink-0 text-surface-400" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-medium text-surface-100">Nota fiscal{nota.number ? ` nº ${nota.number}` : ''}</p>
          {emitida && <p className="text-xs text-surface-500">Emitida em {emitida}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {pdfUrl && (
          <LinkButton href={pdfUrl} target="_blank" rel="noopener noreferrer" variant="secondary" size="sm" leftIcon={<Download className="w-3.5 h-3.5" />}>
            Baixar nota (PDF)
          </LinkButton>
        )}
        {xmlUrl && (
          <LinkButton href={xmlUrl} target="_blank" rel="noopener noreferrer" variant="ghost" size="sm" leftIcon={<FileCode2 className="w-3.5 h-3.5" />}>
            XML
          </LinkButton>
        )}
      </div>
    </div>
  )
}
