import { Clock } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ProximoPrazo } from '@/types/support'
import { SupportChip } from '../SupportChip'
import { STATUS, type StatusChamado } from '../supportModel'
import { PRIORIDADES, RELOGIOS, STATUS_NA_FILA, relativo, type Prioridade } from './modeloDaFila'
import { TIPOS, type TipoDoChamado } from './tipoDoChamado'

/** Status com o nome da EQUIPE (triado ≠ investigando), no tom da página da empresa. */
export function StatusNaFila({ status }: { status: StatusChamado }) {
  return <SupportChip tom={STATUS[status].tom}>{STATUS_NA_FILA[status]}</SupportChip>
}

export function PrioridadeNaFila({ prioridade, className }: { prioridade: Prioridade; className?: string }) {
  return (
    <b className={cn('text-[11px] font-bold tabular-nums', PRIORIDADES[prioridade].cor, className)} title={`Prioridade ${PRIORIDADES[prioridade].nome.toLowerCase()}`}>
      {prioridade}
    </b>
  )
}

/** Vencido há mais que isto já não é novidade: a cor fica só no ícone (revisão de UX de 27/10). */
const VENCIDO_ANTIGO_MS = 24 * 60 * 60 * 1000

/**
 * O prazo aberto que vence primeiro: vermelho o que venceu nas últimas 24 h,
 * amarelo o que está perto. Vencido há mais tempo fica com o texto neutro e o
 * ícone vermelho — com a fila inteira em vermelho, a cor deixava de dizer o
 * que pede ação agora. `agora` vem do relógio do minuto.
 */
export function PrazoNaFila({ prazo, agora, sempre = false }: { prazo: ProximoPrazo | null; agora: number; sempre?: boolean }) {
  if (!prazo || (!sempre && !prazo.perto)) return null
  const antigo = prazo.vencido && agora - Date.parse(prazo.ate) > VENCIDO_ANTIGO_MS
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs min-w-0 truncate',
      antigo ? 'text-surface-300' : prazo.vencido ? 'font-semibold text-danger' : prazo.perto ? 'font-semibold text-warning' : 'text-surface-300')}>
      <Clock className={cn('w-3 h-3 flex-shrink-0', antigo && 'text-danger')} aria-hidden />
      {RELOGIOS[prazo.relogio]} {prazo.vencido ? `${prazo.relogio === 'contorno' ? 'vencido' : 'vencida'} ${relativo(prazo.ate, agora)}` : relativo(prazo.ate, agora)}
    </span>
  )
}

// ─── Fila enxuta (ORY-131) ────────────────────────────────────────────────

/** Cor da situação: 4 grupos para o olho (novo, em andamento, com a empresa, encerrado). */
const GRUPO_DA_SITUACAO: Record<StatusChamado, 'novo' | 'andamento' | 'empresa' | 'fim'> = {
  received: 'novo', triaged: 'andamento', investigating: 'andamento', awaiting_client: 'empresa', mitigated: 'andamento',
  fix_planned: 'andamento', residual_risk: 'andamento', not_reproduced: 'andamento', resolved: 'fim', closed: 'fim',
}
const PONTO = { novo: 'bg-info', andamento: 'bg-accent-amber', empresa: 'bg-surface-400', fim: 'bg-success' }
export function PontoDaSituacao({ status }: { status: StatusChamado }) {
  return <span className={cn('w-2 h-2 rounded-full flex-shrink-0', PONTO[GRUPO_DA_SITUACAO[status]])} aria-hidden />
}

/** Prioridade: na lista só P0/P1 (o resto é ruído); no painel, sempre. Fundo sólido suave, sem borda. */
export function SeloP({ p, sempre = false }: { p: Prioridade; sempre?: boolean }) {
  if (!sempre && (p === 'P2' || p === 'P3')) return null
  return (
    <span title={`Prioridade ${PRIORIDADES[p].nome.toLowerCase()}`}
      className={cn('inline-flex items-center justify-center h-[18px] px-1 rounded-[4px] text-[10.5px] font-bold tabular-nums flex-shrink-0',
        p === 'P0' ? 'bg-[var(--fila-perigo-bg)] text-[var(--fila-perigo-fg)]'
          : p === 'P1' ? 'bg-[var(--fila-atencao-bg)] text-[var(--fila-atencao-fg)]'
            : 'bg-[var(--fila-neutro-bg)] text-[var(--fila-neutro-fg)]')}>{p}</span>
  )
}

/** Ícone do tipo num quadrado (32 px na lista), com a explicação ao passar o mouse. */
export function IconeDoTipo({ tipo, tamanho = 32 }: { tipo: TipoDoChamado; tamanho?: number }) {
  const t = TIPOS[tipo]
  const Icone = t.icone
  return (
    <span title={`${t.nome}: ${t.ajuda}`} style={{ width: tamanho, height: tamanho }}
      className={cn('rounded-[8px] flex items-center justify-center flex-shrink-0', t.classe)}>
      <Icone className={tamanho >= 28 ? 'w-4 h-4' : 'w-3.5 h-3.5'} aria-hidden />
      <span className="sr-only">{t.nome}</span>
    </span>
  )
}
