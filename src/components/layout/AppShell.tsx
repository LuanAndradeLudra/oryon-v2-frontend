import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { NavSidebar } from './NavSidebar'
import { AppShellMobile } from './AppShellMobile'
import { WorkspaceNumberProvider } from '@/contexts/WorkspaceNumberContext'
import { useIsMobile } from '@/hooks/useIsMobile'
import { OuvinteDoTempoReal } from './OuvinteDoTempoReal'
import { registrarTela } from '@/lib/atividadeRecente'
import { areaDaRota } from '@/components/support/supportModel'
import { PassagemDoCopiloto, VoltarDoCopiloto } from './PassagemDoCopiloto'
import { useTelaDoCopiloto } from './telaDoCopiloto'
import { cn } from '@/lib/utils'

// Fase 5 da auditoria de UI do Copiloto: o painel fixo à direita, que empurra o conteúdo.
const CopilotoPainel = lazy(() => import('@/components/copiloto/CopilotoPagina').then((m) => ({ default: m.CopilotoPainel })))

function ShellLayout({ children }: { children: ReactNode }) {
  const isMobile = useIsMobile()
  // Copiloto em tela própria (vem do épico ORY-225, 06/12): sem a lateral do app, com a passagem que
  // nasce do clique e a volta para a tela de origem.
  const { noCopiloto, passagem, voltarPara } = useTelaDoCopiloto(isMobile)
  const conteudo = useRef<HTMLDivElement>(null)
  const antes = useRef(noCopiloto)
  // O link clicado some com a troca do shell: sem isto, o teclado recomeça do topo da página.
  useEffect(() => {
    if (antes.current === noCopiloto) return
    antes.current = noCopiloto
    if (!document.activeElement || document.activeElement === document.body) conteudo.current?.focus({ preventScroll: true })
  }, [noCopiloto])

  if (isMobile) {
    return (
      <AppShellMobile conteudoRef={conteudo} voltaDoCopiloto={noCopiloto ? voltarPara : undefined}>
        {children}
        <PassagemDoCopiloto passagem={passagem} />
      </AppShellMobile>
    )
  }

  // SCRUM-1100 (Leva 2): o "canvas flutuante" saiu — sidebar e conteúdo
  // formam uma superfície única, sem margem/borda/raio ao redor do conteúdo.
  // `workspace-shell` (fundo profundo, sempre escuro) continua no wrapper
  // raiz só pela sidebar: como o `NavSidebar`/`.nav-sidebar` não tem fundo
  // próprio, é este gradiente que aparece atrás dela nos dois temas — não
  // mais como moldura em volta de um cartão de conteúdo (`--color-shell`
  // deixou de servir a essa função).
  return (
    <>
    {/* Na passagem, a tela inteira recua em direção ao clique (`--px`/`--py`) e volta ao tamanho com a tela nova.
        O véu fica fora dela: um pai com transform prenderia o `position: fixed`. */}
    <div
      className={cn('workspace-shell flex h-screen w-screen overflow-hidden', noCopiloto && 'no-copiloto', passagem?.fase === 'cobrir' && 'cop-recua')}
      style={passagem ? ({ ['--px' as string]: `${passagem.x}px`, ['--py' as string]: `${passagem.y}px` } as React.CSSProperties) : undefined}
    >
      {/* Navegação por teclado: pula os 15+ itens da sidebar direto ao conteúdo */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:px-3 focus:py-2 focus:rounded-[10px] focus:bg-brand-500 focus:text-surface-950 focus:text-sm focus:font-semibold"
      >
        Ir para o conteúdo principal
      </a>
      {noCopiloto ? <VoltarDoCopiloto para={voltarPara} /> : <NavSidebar />}
      {/* Sem barra superior (06/12/2026): busca, notificações e conta ficam na lateral, e cada
          página traz o próprio cabeçalho. div (não <main>): as páginas declaram o <main> interno. */}
      <div id="main-content" ref={conteudo} tabIndex={-1} className="outline-none flex flex-1 min-w-0 overflow-hidden bg-surface-950">{children}</div>
      <Suspense fallback={null}><CopilotoPainel /></Suspense>
    </div>
    <PassagemDoCopiloto passagem={passagem} />
    </>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  // SCRUM-1390: a trilha de telas (só em memória) que um chamado de suporte pode levar junto.
  const { pathname } = useLocation()
  useEffect(() => { registrarTela(pathname, areaDaRota(pathname) ?? 'tela não identificada') }, [pathname])
  return (
    <WorkspaceNumberProvider>
      <OuvinteDoTempoReal />
      <ShellLayout>{children}</ShellLayout>
    </WorkspaceNumberProvider>
  )
}
