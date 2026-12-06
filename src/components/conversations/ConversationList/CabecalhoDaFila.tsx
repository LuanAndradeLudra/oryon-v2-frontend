// ─── Conversas: o cabeçalho da fila (spec 1d CONV-HDR-04/05/06) ──────────────
// No computador, o topo da lista diz onde a pessoa está e como está a fila (até 06/12/2026 isso
// morava na barra superior, que saiu):
//   • o título "Conversas";
//   • as contagens que NÃO dependem da aba ativa — "na fila" (pendentes sem dono) e "aguardando
//     você" (pendentes suas), de useContagensDaFila (SCRUM-1253, D11). Backend antigo, sem essas
//     contagens: "N abertas · N pendentes", a mesma palavra das abas da lista;
//   • o chip "Linha X · conectada" — linha primária (ou a única) do WorkspaceNumberContext; some se
//     não houver linha ou se ela não estiver conectada (nunca "conectada" sem evidência).
// No celular o título é do MobilePageHeader.
import { usePrimaryConnectedLine } from '@/hooks/usePrimaryConnectedLine'
import { ConnectedLineChip } from '@/components/layout/ConnectedLineChip'
import { useContagensDaFila } from '@/hooks/useContagensDaFila'
import type { ConversationStatusCounts, PendingCounts } from '@/types'

interface Props {
  statusCounts: ConversationStatusCounts
  /** SCRUM-1161 C5 — vem na leitura da lista; null/ausente = backend antigo. */
  pendingCounts?: PendingCounts | null
  /** Linha do seletor do topo (as contagens seguem a mesma linha). */
  whatsappNumberId?: string
}

export function CabecalhoDaFila({ statusCounts, pendingCounts, whatsappNumberId }: Props) {
  const { connected: lineConnected, label: lineLabel } = usePrimaryConnectedLine()
  const fila = useContagensDaFila(pendingCounts, whatsappNumberId)
  return (
    <div className="px-3 pt-3">
      <h1 className="text-[17px] leading-tight font-display font-semibold text-surface-50">Conversas</h1>
      <div className="mt-0.5 flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-surface-400">
        <span className="tabular-nums">
          {fila
            ? `${fila.naFila} na fila · ${fila.suas} aguardando você`
            : `${statusCounts.open} abertas · ${statusCounts.pending} pendentes`}
        </span>
        {lineConnected && <ConnectedLineChip>Linha {lineLabel} · conectada</ConnectedLineChip>}
      </div>
    </div>
  )
}
