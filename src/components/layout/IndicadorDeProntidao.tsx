// ─── Pendências da conta (indicador de prontidão) ───────────────────────────
//
// Mostra os bloqueios da conta (linha desconectada, setor sem gente…) sem a faixa larga que
// comia espaço em toda tela:
//   * 0 pendências  → não aparece;
//   * 1 ou mais     → item na base da lateral, com ponto âmbar, que abre a lista ao lado (rótulo,
//                     descrição e atalho de cada uma).
// Morava na barra superior, que saiu em 06/12/2026. Falha na leitura: não aparece (mesmo contrato
// do WorkspaceReadinessBanner da Home).

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { LinkComVolta } from '@/components/ui/LinkComVolta'
import { AlertTriangle, ChevronRight, X } from 'lucide-react'
import { SidebarLink } from '@/components/ui/sidebar'
import { useLayer } from '@/contexts/LayerContext'
import { bordaDaLateral } from './bordaDaLateral'
import {
  unmetChecks,
  useWorkspaceReadiness,
  releituraDaProntidao,
  type WorkspaceCheck,
} from '@/hooks/useWorkspaceReadiness'

export function IndicadorDeProntidao() {
  const { snapshot, loading } = useWorkspaceReadiness()
  const { pathname } = useLocation()
  useEffect(() => { releituraDaProntidao() }, [pathname])
  const [aberto, setAberto] = useState<{ left: number; bottom: number } | null>(null)
  const gatilhoRef = useRef<HTMLDivElement>(null)
  const fechar = useCallback(() => setAberto(null), [])
  // Esc fecha, como os outros painéis da lateral.
  useLayer(aberto !== null, fechar)

  if (loading) return null
  const issues = unmetChecks(snapshot).filter((c) => c.severity === 'blocker')
  if (issues.length === 0) return null

  // PO 01/10: sem chip colorido; um ponto âmbar de pendência. O clique abre a lista com o atalho
  // de cada uma, ao lado da lateral e alinhada à base do item.
  const rotulo = issues.length === 1 ? '1 configuração pendente' : `${issues.length} configurações pendentes`
  const abrir = () => {
    const r = gatilhoRef.current?.getBoundingClientRect()
    setAberto(aberto ? null : { left: bordaDaLateral(), bottom: r ? Math.max(8, window.innerHeight - r.bottom) : 8 })
  }
  return (
    <div ref={gatilhoRef}>
      <SidebarLink
        icon={(
          <span className="relative inline-flex">
            <AlertTriangle className="w-[16.5px] h-[16.5px]" />
            <span aria-hidden className="absolute -top-0.5 -right-0.5 w-[7px] h-[7px] rounded-full bg-[#F59E0B] ring-2 ring-[#060909]" />
          </span>
        )}
        label={rotulo}
        abre="dialog"
        aberto={Boolean(aberto)}
        onClick={abrir}
      />
      {aberto && (
        <>
          <div className="overlay-scrim z-40" aria-hidden onMouseDown={fechar} />
          <div
            role="dialog"
            aria-label={rotulo}
            className="fixed z-50 w-[360px] max-w-[calc(100vw-1rem)] overlay-surface overlay-vidro border rounded-[10px] overflow-hidden animate-gaveta-lateral"
            style={{ left: aberto.left, bottom: aberto.bottom }}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-surface-700">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-surface-400" />
                <h3 className="text-sm font-semibold text-surface-100">{rotulo}</h3>
              </div>
              <button
                type="button"
                onClick={fechar}
                title="Fechar"
                aria-label="Fechar"
                className="w-6 h-6 rounded-[6px] flex items-center justify-center text-surface-500 hover:text-surface-200 hover:bg-[var(--rowhover)] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-2 space-y-1.5">
              {issues.map((issue) => (
                <IssueCard key={issue.id} issue={issue} onAction={fechar} />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function IssueCard({ issue, onAction }: { issue: WorkspaceCheck; onAction: () => void }) {
  return (
    <div className="rounded-[10px] border border-surface-700 bg-[var(--sf2)] p-3 flex items-start gap-3">
      <span aria-hidden className="mt-1.5 w-[7px] h-[7px] rounded-full bg-[#F59E0B] flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold leading-snug text-surface-200">{issue.label}</p>
        <p className="text-[11px] mt-0.5 leading-relaxed text-surface-500">{issue.description}</p>
        {issue.cta && (
          <LinkComVolta
            to={issue.cta.href}
            onClick={onAction}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-[6px] transition-colors border bg-[#0F766E] bg-(image:--primario-img) shadow-(--primario-realce) border-transparent [background-origin:border-box] text-white hover:bg-[#115E59] hover:bg-(image:--primario-img-hover)"
          >
            {issue.cta.label}
            <ChevronRight className="w-3 h-3" />
          </LinkComVolta>
        )}
      </div>
    </div>
  )
}
