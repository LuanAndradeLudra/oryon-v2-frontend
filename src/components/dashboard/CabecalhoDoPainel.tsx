import type { ReactNode } from 'react'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { useIsMobile } from '@/hooks/useIsMobile'
import type { AbaDoPainel } from '@/lib/abaDoPainel'

// Topo do Dashboard. No computador: o título "Dashboard" e, embaixo, de quando é o dado
// (`subtitulo`: "Ao vivo · atualizado há 2 min", a data dos relatórios, o WhatsApp conectado) —
// era o que a barra superior mostrava até 06/12/2026. No celular o título é do MobilePageHeader.
// Depois, a linha de abas: "Agora" (a operação, padrão) e "Relatórios" (o período), com o que é
// de cada aba à direita.

interface Props {
  aba: AbaDoPainel
  onAba: (a: AbaDoPainel) => void
  subtitulo?: ReactNode
  direita?: ReactNode
}

export function CabecalhoDoPainel({ aba, onAba, subtitulo, direita }: Props) {
  const isMobile = useIsMobile()
  return (
    <div className="flex flex-col gap-3">
      {!isMobile && (
        <div className="min-w-0">
          <h1 className="text-xl font-display font-semibold text-surface-50">Dashboard</h1>
          {subtitulo && <div className="mt-0.5 text-sm text-surface-400 flex items-center flex-wrap gap-x-3">{subtitulo}</div>}
        </div>
      )}
      <div className="flex items-center gap-2 min-h-7 flex-wrap">
        <SegmentedControl
          label="Visão do Dashboard"
          size="sm"
          value={aba}
          onChange={onAba}
          options={[
            { value: 'agora', label: 'Agora' },
            { value: 'relatorios', label: 'Relatórios' },
          ]}
        />
        {direita && <div className="ml-auto flex items-center gap-2">{direita}</div>}
      </div>
    </div>
  )
}
