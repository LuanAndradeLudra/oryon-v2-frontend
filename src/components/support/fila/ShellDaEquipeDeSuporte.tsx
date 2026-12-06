import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { LifeBuoy, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { OryonLogo } from '@/components/brand/OryonLogo'
import { useAuth } from '@/contexts/AuthContext'
import { useIsMobile } from '@/hooks/useIsMobile'
import { getInitials } from '@/lib/utils'
import { SinoDaEquipe } from './SinoDaEquipe'

/**
 * SHELL da equipe de suporte da Oryon (SCRUM-1384). O papel `oryon_support`
 * só alcança a fila (o backend nega o resto: OryonSupportScopeGuard); o app
 * da empresa — menu, busca, contadores, chat interno — não carrega para ele.
 * O sino (SCRUM-1386) traz os avisos da fila: chamado novo, fala da empresa,
 * subida para P0/P1 e prazo vencido.
 *
 * Computador: uma lateral estreita, como a do app (desde 06/12/2026 não há barra
 * superior): a marca, o sino e, na base, a pessoa e o "Sair". Celular: o
 * cabeçalho de sempre, como o MobilePageHeader das outras telas.
 */
export function ShellDaEquipeDeSuporte({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const nome = user ? [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email : ''
  const sair = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  if (isMobile) {
    return (
      <div className="h-[100dvh] flex flex-col bg-surface-950">
        <header className="relative h-12 px-4 flex items-center gap-3 border-b border-surface-800 bg-surface-900 flex-shrink-0 min-w-0">
          <span className="flex items-center gap-2 text-[13px] font-semibold text-surface-100 whitespace-nowrap">
            <LifeBuoy className="w-4 h-4" aria-hidden />Oryon · Suporte
          </span>
          <span className="ml-auto text-xs text-surface-400 truncate">{nome}</span>
          <SinoDaEquipe />
          <Button size="sm" variant="ghost" leftIcon={<LogOut className="w-3.5 h-3.5" />} onClick={() => void sair()}>Sair</Button>
        </header>
        <main className="flex-1 min-h-0 flex flex-col">{children}</main>
      </div>
    )
  }

  return (
    <div className="workspace-shell h-[100dvh] flex">
      <aside
        data-lateral=""
        aria-label="Suporte da Oryon"
        className="w-[62px] flex-shrink-0 flex flex-col items-center gap-1 pt-2.5 pb-3 border-r border-[#243333]"
      >
        <span title="Oryon · Suporte" className="mb-2 inline-flex">
          <OryonLogo variant="symbol" className="h-7 select-none" />
        </span>
        <span title="Fila de suporte" className="w-9 h-9 rounded-[6px] flex items-center justify-center bg-white/85 text-black" aria-hidden>
          <LifeBuoy className="w-[16.5px] h-[16.5px]" />
        </span>
        <div className="mt-auto flex flex-col items-center gap-1">
          <SinoDaEquipe naLateral />
          <span
            title={nome}
            aria-label={nome}
            className="avatar-operador w-6 h-6 my-1.5 rounded-full flex items-center justify-center text-2xs font-semibold"
          >
            {getInitials(nome)}
          </span>
          <button
            type="button"
            onClick={() => void sair()}
            title="Sair"
            aria-label="Sair"
            className="w-9 h-9 rounded-[6px] flex items-center justify-center text-[#E3EBEB] hover:bg-white/10 transition-colors"
          >
            <LogOut className="w-[16.5px] h-[16.5px]" />
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-surface-950">{children}</main>
    </div>
  )
}
