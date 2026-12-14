// O renderer React da OryonView: grade de 12 colunas (uma coluna no celular), coluna simples ou
// plano em passos. Cada bloco aparece quando o seu dado chega.

import type { ReactNode } from 'react'
import { Check, Loader2, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BlocoGerado } from './BlocoGerado'
import { CONSULTAS } from './consultas'
import { useVisao, type VisaoResolvida } from './motor'
import type { Bloco, Consulta, EstadoDoBloco, OryonView } from './tipos'

const COLUNAS: Record<number, string> = { 4: 'lg:col-span-4', 6: 'lg:col-span-6', 8: 'lg:col-span-8', 12: 'lg:col-span-12' }

/** O "antes" de um passo refeito pelo ajuste em texto. */
export interface Antes { estado: EstadoDoBloco; titulo: string }

interface PropsDoRender {
  resolvida: VisaoResolvida
  acoesDoBloco?: (b: Bloco) => ReactNode
  antes?: Record<string, Antes>
  className?: string
}

/** Passos (plano em etapas): número, estado do passo e o conteúdo. */
export function Passos({ itens }: { itens: Array<{ id: string; titulo: string; estado: EstadoDoBloco['estado']; conteudo: ReactNode }> }) {
  return (
    <ol className="flex flex-col">
      {itens.map((p, i) => {
        const pronto = p.estado === 'ok' || p.estado === 'vazio'
        const semDado = p.estado === 'sem_dado' || p.estado === 'erro' || p.estado === 'sem_permissao'
        return (
          <li key={p.id} className="relative grid grid-cols-[28px_1fr] gap-3 pb-5 last:pb-0">
            {i < itens.length - 1 && <span className="absolute left-[13px] top-7 bottom-0 w-px bg-surface-700" aria-hidden />}
            <span
              className={cn(
                'relative z-[1] mt-0.5 flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold',
                pronto ? 'border-[var(--color-accent-dark)] text-accent-dark bg-surface-800' : 'border-surface-700 text-surface-400 bg-surface-800',
              )}
              aria-hidden
            >
              {p.estado === 'carregando' ? <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" /> : pronto ? <Check className="w-3.5 h-3.5" /> : semDado ? <Minus className="w-3.5 h-3.5" /> : i + 1}
            </span>
            <div className="min-w-0">
              <h3 className="text-[13px] font-semibold text-surface-100 mb-2">
                <span className="sr-only">Passo {i + 1}: </span>{p.titulo}
              </h3>
              {p.conteudo}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function VisaoRenderizada({ resolvida, acoesDoBloco, antes, className }: PropsDoRender) {
  const { visao, estados, atrasos, recarregarBloco } = resolvida
  const bloco = (b: Bloco, variante: 'cartao' | 'solto' = 'cartao', extra?: string) => (
    <BlocoGerado
      key={b.id}
      bloco={b}
      estado={estados[b.id]}
      atraso={atrasos[b.id]}
      onRecarregar={() => recarregarBloco(b.id)}
      acoes={acoesDoBloco?.(b)}
      variante={variante}
      className={extra}
    />
  )

  if (visao.layout === 'passos') {
    return (
      <div className={className}>
        <Passos
          itens={visao.blocos.map((b) => {
            const a = antes?.[b.id]
            return {
              id: b.id,
              titulo: b.titulo,
              estado: (estados[b.id] ?? { estado: 'carregando' }).estado,
              conteudo: a ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-[10px] border border-surface-700 p-3 opacity-80">
                    <div className="text-[11px] font-medium text-surface-400 mb-2">Antes</div>
                    <BlocoGerado bloco={{ ...b, id: `${b.id}-antes` }} estado={a.estado} variante="solto" />
                  </div>
                  <div className="rounded-[10px] border border-[var(--color-accent-dark)] bg-[var(--sel)] p-3 genui-realce">
                    <div className="text-[11px] font-medium text-accent-dark mb-2">Depois</div>
                    {bloco(b, 'solto')}
                  </div>
                </div>
              ) : (
                <div className="rounded-[10px] border border-surface-700 bg-surface-800 p-3">{bloco(b, 'solto')}</div>
              ),
            }
          })}
        />
      </div>
    )
  }

  if (visao.layout === 'coluna') {
    return <div className={cn('flex flex-col gap-3', className)}>{visao.blocos.map((b) => bloco(b))}</div>
  }

  return (
    <div className={cn('grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 items-start', className)}>
      {visao.blocos.map((b) => bloco(b, 'cartao', COLUNAS[b.colunas ?? 12]))}
    </div>
  )
}

/** Atalho: resolve e desenha. */
export function Visao({ visao, consultas = CONSULTAS, ...resto }: { visao: OryonView; consultas?: Record<string, Consulta> } & Omit<PropsDoRender, 'resolvida'>) {
  const resolvida = useVisao(visao, consultas)
  return <VisaoRenderizada resolvida={resolvida} {...resto} />
}
