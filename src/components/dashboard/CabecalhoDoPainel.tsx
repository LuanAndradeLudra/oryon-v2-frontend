import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useContextoDosPaineis } from '@/components/genui/painel/contexto'
import type { AbaDoPainel } from '@/lib/abaDoPainel'

// Topo do Dashboard. No computador: o título "Dashboard" e, embaixo, de quando é o dado
// (`subtitulo`: "Ao vivo · atualizado há 2 min", a data dos relatórios, o WhatsApp conectado) —
// era o que a barra superior mostrava até 06/12/2026. No celular o título é do MobilePageHeader.
// Depois, a barra de painéis: "Agora" (a operação, padrão) e "Relatórios" (o período), os painéis
// que a pessoa montou (UI generativa, desenho v2) e "Novo painel"; à direita, o que é de cada painel.

interface Props {
  aba: AbaDoPainel
  onAba: (a: AbaDoPainel) => void
  subtitulo?: ReactNode
  direita?: ReactNode
}

const PREFIXO = 'painel:'

export function CabecalhoDoPainel({ aba, onAba, subtitulo, direita }: Props) {
  const isMobile = useIsMobile()
  const paineis = useContextoDosPaineis()
  const valor = paineis?.ativo ? `${PREFIXO}${paineis.ativo}` : aba
  return (
    <div className="flex flex-col gap-3">
      {!isMobile && (
        <div className="min-w-0">
          <h1 className="text-xl font-display font-semibold text-surface-50">Dashboard</h1>
          {subtitulo && <div className="mt-0.5 text-sm text-surface-400 flex items-center flex-wrap gap-x-3">{subtitulo}</div>}
        </div>
      )}
      <div className="flex items-center gap-2 min-h-7 flex-wrap">
        {/* Muitos painéis no celular: a barra rola de lado, sem empurrar a página. */}
        <div className="flex items-center gap-2 min-w-0 max-w-full overflow-x-auto [scrollbar-width:none]">
          <SegmentedControl
            label="Painéis do Dashboard"
            size={isMobile ? 'md' : 'sm'}
            value={valor}
            onChange={(v) => (v.startsWith(PREFIXO) ? paineis?.abrir(v.slice(PREFIXO.length)) : onAba(v as AbaDoPainel))}
            options={[
              { value: 'agora', label: 'Agora' },
              { value: 'relatorios', label: 'Relatórios' },
              ...(paineis?.paineis ?? []).map((p) => ({ value: `${PREFIXO}${p.id}`, label: p.titulo })),
            ]}
          />
          {paineis && paineis.podeCriar !== false && (
            <button
              type="button"
              onClick={paineis.novo}
              disabled={paineis.cheio}
              title={paineis.cheio ? 'Você chegou ao limite de painéis. Exclua um para criar outro.' : 'Criar um painel seu'}
              className="flex-shrink-0 inline-flex items-center gap-1 h-9 sm:h-7 px-2.5 rounded-[6px] text-xs font-semibold text-accent-dark hover:bg-[var(--rowhover)] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent-dark)]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden />
              Novo painel
            </button>
          )}
        </div>
        {direita && <div className="ml-auto flex items-center gap-2">{direita}</div>}
      </div>
    </div>
  )
}
