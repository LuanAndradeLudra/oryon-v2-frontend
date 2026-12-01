import type { CSSProperties } from 'react'
import { MessageCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { textosDaJanela, type EstadoNaTela, type JanelaNaTela } from '@/lib/janela'

/** Mesmas cores do selo que o perfil do contato já usava (aberta, fechando, fechada) + aguardando. */
const COR: Record<EstadoNaTela, string> = {
  aberta: 'var(--color-status-active)',
  fechando: 'var(--color-warning)',
  fechada: 'var(--color-status-muted)',
  aguardando: 'var(--color-status-info)',
}

/**
 * SCRUM-JANELA FJ4 — o selo da janela de 24h (PLANO §3.2/§3.4): cabeçalho da
 * conversa e perfil do contato. O estado vem do servidor (`lib/janela.ts`);
 * `dica` troca a explicação do title (o perfil usa a linha dele).
 */
export function SeloDaJanela({ janela, agora, dica, className }: {
  janela: JanelaNaTela
  agora?: number
  dica?: string
  className?: string
}) {
  const textos = textosDaJanela(janela, agora)
  return (
    <span
      title={dica ?? textos.dica}
      data-testid="selo-da-janela"
      data-estado={janela.estado}
      // min-w-0 + truncate: em cabeçalho estreito (painel do contato aberto) o
      // selo encolhe com reticências em vez de passar por cima dos botões.
      className={cn('color-chip-soft inline-flex items-center gap-1 min-w-0 rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', className)}
      style={{ ['--chip' as string]: COR[janela.estado] } as CSSProperties}
    >
      <MessageCircle className="w-3 h-3 flex-shrink-0" aria-hidden />
      <span className="truncate">{textos.selo}</span>
    </span>
  )
}
