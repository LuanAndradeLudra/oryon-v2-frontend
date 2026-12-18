import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Passagem } from './telaDoCopiloto'

/**
 * A passagem para a tela do Copiloto (desenho de 18/12): uma onda de luz no tom da marca nasce do clique,
 * com a borda girando como a órbita do símbolo; o véu cobre a tela e, no centro, a órbita se desenha e o
 * ponto dá a volta. Na fase de revelar, uma íris abre o véu (do centro na ida, do botão na volta).
 * Tudo decorativo: `aria-hidden`, sem foco e sem clique (o véu não segura a pessoa).
 */
export function PassagemDoCopiloto({ passagem }: { passagem: Passagem | null }) {
  if (!passagem) return null
  // O alcance de cada círculo é a distância até o canto mais longe da tela (mais a borda macia): assim a onda
  // anda no mesmo ritmo de qualquer ponto e cobre tudo exatamente no fim da fase.
  const w = window.innerWidth
  const h = window.innerHeight
  const ate = (x: number, y: number) => Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y)))
  const iris = passagem.sentido === 'entrar' ? ate(w / 2, h / 2) : ate(passagem.x, passagem.y)
  const origem = {
    ['--px' as string]: `${passagem.x}px`,
    ['--py' as string]: `${passagem.y}px`,
    ['--pa-alcance' as string]: `${ate(passagem.x, passagem.y) + 24}px`,
    ['--pa-alcance-iris' as string]: `${iris + 100}px`,
  } as React.CSSProperties
  return (
    <div aria-hidden className={`passagem passagem-${passagem.sentido} passagem-${passagem.fase}`} style={origem}>
      <div className="passagem-veu" />
      <div className="passagem-onda" />
      {passagem.sentido === 'entrar' && (
        <div className="passagem-marca">
          <svg viewBox="0 0 24 24" width={64} height={64}>
            <path className="passagem-arco" pathLength={1} d="M19.52 9.26A8 8 0 1 1 14.74 4.48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <g className="passagem-orbita"><circle cx="17.66" cy="6.34" r="2" /></g>
            <circle className="passagem-nucleo" cx="12" cy="12" r="2.2" fill="currentColor" />
          </svg>
        </div>
      )}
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
