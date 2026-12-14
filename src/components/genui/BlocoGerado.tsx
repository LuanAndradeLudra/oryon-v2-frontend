// A casca comum de todo bloco gerado: esqueleto no formato final → entrada (fade + 4 px, 180 ms,
// escalonada) → números contando. Estados: carregando, vazio, sem dado, sem permissão, erro.
// Rodapé de proveniência discreto, em linguagem de gente: fonte + recorte + hora (Brasília) + selo "Conferido".

import type { ReactNode } from 'react'
import { BadgeCheck, Lock, RotateCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Esqueleto, SemDado } from './catalogo'
import { COMPONENTES } from './registro'
import { horaDeBrasilia } from './regras'
import type { Bloco, EstadoDoBloco, Proveniencia } from './tipos'
import './genui.css'

export function Rodape({ p }: { p: Proveniencia }) {
  return (
    <div className="mt-3 pt-2 border-t border-surface-700/60 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-surface-400">
      {/* "Conversas, agora às 14:05"; "Métrica agendamentos, ontem · lido às 14:05". */}
      {p.recorte === 'agora' ? (
        <span className="min-w-0 truncate" title={p.fonte}>{p.fonte}, agora às {horaDeBrasilia(p.lidoEm)}</span>
      ) : (
        <>
          <span className="min-w-0 truncate" title={p.fonte}>{p.recorte ? `${p.fonte}, ${p.recorte}` : p.fonte}</span>
          <span aria-hidden>·</span>
          <span>lido às {horaDeBrasilia(p.lidoEm)}</span>
        </>
      )}
      {p.conferido && (
        <span className="inline-flex items-center gap-1 ml-auto" title="O número veio direto da API da Oryon, sem cálculo nosso no meio.">
          <BadgeCheck className="w-3.5 h-3.5 text-status-active" aria-hidden />
          Conferido
        </span>
      )}
    </div>
  )
}

interface Props {
  bloco: Bloco
  /** Sem estado ainda = carregando (o esqueleto aparece de cara). */
  estado?: EstadoDoBloco
  /** Atraso da entrada (ms), para escalonar blocos que chegam juntos. */
  atraso?: number
  onRecarregar?: () => void
  /** Ações do cabeçalho (ex.: Fixar/Desfixar). */
  acoes?: ReactNode
  /** 'cartao' = com borda própria; 'solto' = dentro de outro contêiner (um passo do plano). */
  variante?: 'cartao' | 'solto'
  className?: string
}

export function BlocoGerado({ bloco, estado = { estado: 'carregando' }, atraso = 0, onRecarregar, acoes, variante = 'cartao', className }: Props) {
  const Componente = COMPONENTES[bloco.tipo]
  const carregando = estado.estado === 'carregando'
  let corpo: ReactNode
  let rodape: Proveniencia | null = null
  switch (estado.estado) {
    case 'carregando':
      corpo = <Esqueleto tipo={bloco.tipo} />
      break
    case 'ok':
      corpo = <Componente {...estado.props} />
      rodape = estado.proveniencia
      break
    case 'vazio':
      corpo = <p className="text-[13px] text-surface-400">{estado.mensagem}</p>
      rodape = estado.proveniencia
      break
    case 'sem_dado':
      corpo = <SemDado motivo={estado.mensagem} />
      break
    case 'sem_permissao':
      corpo = (
        <p className="flex items-center gap-2 text-[13px] text-surface-400">
          <Lock className="w-3.5 h-3.5" aria-hidden />
          {estado.mensagem ?? 'Seu papel não permite ver este dado.'}
        </p>
      )
      break
    case 'erro':
      corpo = (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-surface-400" role="alert">
          <span>{estado.mensagem}</span>
          {onRecarregar && (
            <button type="button" onClick={onRecarregar} className="inline-flex items-center gap-1 text-xs font-medium text-accent-dark hover:underline">
              <RotateCw className="w-3 h-3" aria-hidden /> Tentar de novo
            </button>
          )}
        </div>
      )
      break
  }

  return (
    <section
      aria-label={bloco.titulo}
      aria-busy={carregando || undefined}
      data-bloco={bloco.id}
      data-estado={estado.estado}
      className={cn(variante === 'cartao' && 'bg-surface-800 border border-surface-700 rounded-[10px] p-3.5', 'min-w-0', className)}
    >
      {variante === 'cartao' && (
        <header className="flex items-center justify-between gap-2 mb-2.5 min-h-6">
          <h3 className="text-[13px] font-semibold text-surface-100 truncate">{bloco.titulo}</h3>
          {acoes}
        </header>
      )}
      {/* A chave troca quando o dado chega: a entrada roda uma vez por resultado. */}
      <div key={estado.estado} className={cn(!carregando && 'genui-entra')} style={!carregando && atraso ? { animationDelay: `${atraso}ms` } : undefined}>
        {corpo}
        {rodape && <Rodape p={rodape} />}
      </div>
    </section>
  )
}
