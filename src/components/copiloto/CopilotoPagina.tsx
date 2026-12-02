// ─── O Copiloto no app: a página e a gaveta (ORY-198) ────────────────────────
//
// Quem vê: o papel de gestão (super_admin, business_admin, admin) e o módulo `copilot` do contrato.
// A conversa aberta fica na URL (?conversa=) na página; ao abrir sem conversa, volta para a mais
// recente se ela for de menos de 4 horas (fechar a aba no meio do pedido e voltar mostra tudo).

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { Maximize2, Plus, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useCopilotContext } from '@/contexts/CopilotContext'
import { isAdminTier } from '@/lib/roleHelpers'
import { cn } from '@/lib/utils'
import { copilotoApi, type ResumoDaConversa } from './api'
import { Conversa } from './Conversa'
import { conversaParaRetomar, usePodeVerCopiloto } from './acesso'
import { OQueSabe, Pendencias } from './Pendencias'

function useConversasRecentes() {
  const [lista, setLista] = useState<ResumoDaConversa[] | null>(null)
  const recarregar = useCallback(() => {
    copilotoApi.conversas().then(setLista).catch(() => setLista([]))
  }, [])
  useEffect(recarregar, [recarregar])
  return { lista, recarregar }
}

type Aba = 'conversa' | 'pendencias' | 'sabe'

export function CopilotoPagina() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const { lista, recarregar } = useConversasRecentes()
  const { preloadedMessage, clearPreload } = useCopilotContext()
  const conversaId = params.get('conversa')
  const aba = (params.get('aba') as Aba | null) ?? 'conversa'
  const gestao = isAdminTier(user?.role)
  const pode = usePodeVerCopiloto()

  const ir = useCallback((mudar: { conversa?: string | null; aba?: Aba }) => {
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (mudar.conversa !== undefined) {
        if (mudar.conversa) n.set('conversa', mudar.conversa)
        else n.delete('conversa')
      }
      if (mudar.aba) {
        if (mudar.aba === 'conversa') n.delete('aba')
        else n.set('aba', mudar.aba)
      }
      return n
    }, { replace: true })
  }, [setParams])

  // Abrir sem conversa: retoma a recente (uma vez, quando a lista chega).
  const retomou = useRef(false)
  useEffect(() => {
    if (retomou.current || !lista) return
    retomou.current = true
    if (!conversaId && !preloadedMessage) {
      const id = conversaParaRetomar(lista)
      if (id) ir({ conversa: id })
    }
  }, [lista, conversaId, preloadedMessage, ir])

  // Fora da gestão (a rota /copilot não tem regra por papel no menu), volta para o início.
  if (!pode) return <Navigate to="/home" replace />

  const abas: Array<{ id: Aba; nome: string }> = [
    { id: 'conversa', nome: 'Conversa' },
    ...(gestao ? [{ id: 'pendencias' as const, nome: 'Pendências' }] : []),
    { id: 'sabe', nome: 'O que sabe' },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <aside className="flex max-h-48 shrink-0 flex-col border-b border-surface-800 md:max-h-none md:w-64 md:border-r md:border-b-0" aria-label="Conversas do Copiloto">
        <div className="space-y-2 p-3">
          <nav className="flex gap-1" aria-label="Seções do Copiloto">
            {abas.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-current={aba === a.id ? 'page' : undefined}
                onClick={() => ir({ aba: a.id })}
                className={cn('whitespace-nowrap rounded-md px-2 py-1 text-xs', aba === a.id ? 'bg-surface-800 text-surface-50' : 'text-surface-400 hover:bg-surface-800')}
              >
                {a.nome}
              </button>
            ))}
          </nav>
          <button type="button" onClick={() => ir({ conversa: null, aba: 'conversa' })} className="flex w-full items-center gap-2 rounded-md border border-surface-700 px-2 py-1.5 text-sm text-surface-200 hover:bg-surface-800">
            <Plus size={14} aria-hidden="true" /> Nova conversa
          </button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {lista?.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => ir({ conversa: c.id, aba: 'conversa' })}
                aria-current={c.id === conversaId ? 'true' : undefined}
                className={cn('w-full truncate rounded-md px-2 py-1.5 text-left text-sm', c.id === conversaId ? 'bg-surface-800 text-surface-50' : 'text-surface-300 hover:bg-surface-800')}
              >
                {c.estado === 'trabalhando' && <span className="mr-1 text-[var(--color-brand-500)]" aria-label="trabalhando">●</span>}
                {c.titulo ?? 'Conversa sem pedido'}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <main className="min-h-0 min-w-0 flex-1">
        {aba === 'pendencias' && gestao ? <Pendencias /> : aba === 'sabe' ? <OQueSabe /> : (
          <Conversa
            key={conversaId ?? 'nova'}
            conversaId={conversaId}
            aoMudarConversa={(id) => {
              ir({ conversa: id })
              recarregar()
            }}
            preparado={preloadedMessage}
            aoUsarPreparado={clearPreload}
            aoTerminarTurno={recarregar}
          />
        )}
      </main>
    </div>
  )
}

/** A gaveta global (botão do topo, "Perguntar à IA"): a mesma conversa, em tamanho compacto. */
export function CopilotoGaveta() {
  const { isOpen, close, preloadedMessage, clearPreload } = useCopilotContext()
  const pode = usePodeVerCopiloto()
  const location = useLocation()
  const [conversaId, setConversaId] = useState<string | null>(null)
  const procurou = useRef(false)

  useEffect(() => {
    if (!isOpen || procurou.current || !pode) return
    procurou.current = true
    if (preloadedMessage) return
    copilotoApi.conversas().then((l) => setConversaId(conversaParaRetomar(l))).catch(() => undefined)
  }, [isOpen, pode, preloadedMessage])

  if (!pode || location.pathname.startsWith('/copilot') || !isOpen) return null

  return createPortal(
    <div
      role="dialog"
      aria-label="Copiloto"
      className="fixed inset-x-0 bottom-0 z-50 flex h-[85vh] flex-col rounded-t-2xl border border-surface-700 bg-surface-950 shadow-2xl md:inset-x-auto md:right-6 md:bottom-6 md:h-[min(720px,85vh)] md:w-[440px] md:rounded-2xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-surface-800 px-3 py-2">
        <span className="text-sm font-semibold text-surface-50">Copiloto</span>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Nova conversa" title="Nova conversa" onClick={() => setConversaId(null)} className="rounded-md p-1.5 text-surface-300 hover:bg-surface-800"><Plus size={16} /></button>
          <Link to={`/copilot${conversaId ? `?conversa=${conversaId}` : ''}`} onClick={close} aria-label="Abrir em tela cheia" title="Abrir em tela cheia" className="rounded-md p-1.5 text-surface-300 hover:bg-surface-800"><Maximize2 size={16} /></Link>
          <button type="button" aria-label="Fechar" onClick={close} className="rounded-md p-1.5 text-surface-300 hover:bg-surface-800"><X size={16} /></button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <Conversa key={conversaId ?? 'nova'} conversaId={conversaId} aoMudarConversa={setConversaId} preparado={preloadedMessage} aoUsarPreparado={clearPreload} compacto />
      </div>
    </div>,
    document.body,
  )
}
