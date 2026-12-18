import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Passagem } from './telaDoCopiloto'

/** O véu da transição: um círculo que cresce de onde a pessoa clicou, com um anel de luz
 *  na borda e a órbita da marca no centro. */
export function PassagemDoCopiloto({ passagem }: { passagem: Passagem | null }) {
  if (!passagem) return null
  const origem = { ['--px' as string]: `${passagem.x}px`, ['--py' as string]: `${passagem.y}px` } as React.CSSProperties
  return (
    <div aria-hidden className={`passagem-${passagem.sentido}`} style={origem}>
      <div className="passagem-copiloto">
        <svg viewBox="0 0 24 24" width={56} height={56}>
          <g className="passagem-orbita">
            <path d="M19.52 9.26A8 8 0 1 1 14.74 4.48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="17.66" cy="6.34" r="2" fill="var(--foco)" />
          </g>
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      </div>
      <i className="passagem-anel" />
    </div>
  )
}

/** A volta para a tela de origem, no topo da barra do Copiloto. */
export function VoltarDoCopiloto({ para, movel = false }: { para: string; movel?: boolean }) {
  return (
    <Link
      to={para}
      className={movel ? 'inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm text-surface-400 hover:bg-hover hover:text-surface-50' : 'volta-do-copiloto'}
      aria-label="Voltar à plataforma"
      title="Voltar à plataforma"
    >
      <ArrowLeft className="w-4 h-4 flex-shrink-0" aria-hidden />
      <span>Voltar à plataforma</span>
    </Link>
  )
}
