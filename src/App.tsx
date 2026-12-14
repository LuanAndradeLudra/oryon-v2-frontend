import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import { isFeatureVisible } from '@/config/featureFlags'
import { useEffect, useState, Component, Suspense } from 'react'
import { lazyRoute, clearChunkReloadFlag } from '@/lib/lazyRoute'
import type { ReactNode, ErrorInfo } from 'react'
import * as Sentry from '@sentry/react'

// ── Error Boundary — prevents white screen on crash ─────────────────────────
// Phase D.1: also reports the captured error to Sentry (no-op when DSN unset).
// We keep our own boundary instead of wrapping with Sentry.ErrorBoundary so the
// existing fallback UI / reload UX remain unchanged.
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
    try {
      Sentry.captureException(error, { contexts: { react: { componentStack: info.componentStack ?? null } } })
    } catch {
      // swallow — Sentry MUST NOT break the fallback path
    }
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 40, fontFamily: 'var(--font-sans, sans-serif)', color: 'var(--color-surface-100, #ECF1F1)', background: 'var(--color-surface-950, #0A0F0F)', minHeight: '100vh' }}>
          <h2 style={{ color: 'var(--color-danger, #EF4444)', marginBottom: 12 }}>Algo deu errado</h2>
          <p style={{ color: 'var(--color-surface-400, #8FA5A5)', marginBottom: 20 }}>A página encontrou um erro. Tente recarregar.</p>
          <pre style={{ background: 'var(--color-surface-800, #161E1E)', border: '1px solid var(--color-surface-700, #243333)', padding: 16, borderRadius: 12, overflow: 'auto', fontSize: 13, color: 'var(--color-warning, #F97316)' }}>
            {this.state.error.message}
          </pre>
          <button
            onClick={() => { this.setState({ error: null }); window.location.reload() }}
            style={{ marginTop: 16, padding: '8px 20px', background: 'var(--color-brand-500, #2DD4BF)', color: 'var(--color-surface-950, #0A0F0F)', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
          >
            Recarregar página
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
import { AnimatePresence, motion } from 'framer-motion'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { ehEquipeDeSuporte, isAdminTier, isOryonStaff } from '@/lib/roleHelpers'
import { CRMConfigProvider }    from '@/contexts/CRMConfigContext'
import { TagsProvider }         from '@/contexts/TagsContext'
import { TenantVocabProvider }  from '@/contexts/TenantVocabContext'
import { CopilotProvider } from '@/contexts/CopilotContext'
import { ContextMenuProvider } from '@/components/ui/ContextMenu'
import { MediaViewerProvider } from '@/components/ui/MediaViewer'
import { InternalChatProvider } from '@/contexts/InternalChatContext'
import { DealPanelProvider } from '@/contexts/DealPanelContext'
import { LayerProvider } from '@/contexts/LayerContext'
import { AppShell } from '@/components/layout/AppShell'
import { PageTransition, sectionKeyOf } from '@/components/layout/PageTransition'
import { LoginPage }            from '@/pages/LoginPage'
import { SetPasswordPage }      from '@/pages/SetPasswordPage'

// Lazy-loaded pages — only downloaded when the route is visited (lazyRoute = reload on stale chunk after deploy)
const ConversationsPage = lazyRoute(() => import('@/pages/ConversationsPage').then(m => ({ default: m.ConversationsPage })))
const SupportPage = lazyRoute(() => import('@/pages/SupportPage').then(m => ({ default: m.SupportPage })))
const OAuthAutorizarPage = lazyRoute(() => import('@/pages/OAuthAutorizarPage').then(m => ({ default: m.OAuthAutorizarPage })))
const OAuthAprovarPage = lazyRoute(() => import('@/pages/OAuthAprovarPage').then(m => ({ default: m.OAuthAprovarPage })))
const SupportQualidadePage = lazyRoute(() => import('@/pages/SupportQualidadePage').then(m => ({ default: m.SupportQualidadePage })))
const ContactsPage      = lazyRoute(() => import('@/pages/ContactsPage').then(m => ({ default: m.ContactsPage })))
const ContactProfilePage = lazyRoute(() => import('@/pages/ContactProfilePage').then(m => ({ default: m.ContactProfilePage })))
const PipelinePage      = lazyRoute(() => import('@/pages/PipelinePage').then(m => ({ default: m.PipelinePage })))
const PipelinesIndexPage = lazyRoute(() => import('@/pages/PipelinesIndexPage').then(m => ({ default: m.PipelinesIndexPage })))
const SettingsPage      = lazyRoute(() => import('@/pages/SettingsPage').then(m => ({ default: m.SettingsPage })))
const SetupPage         = lazyRoute(() => import('@/pages/SetupPage').then(m => ({ default: m.SetupPage })))
const DashboardPage     = lazyRoute(() => import('@/pages/DashboardPage').then(m => ({ default: m.DashboardPage })))
const HomePage          = lazyRoute(() => import('@/pages/HomePage').then(m => ({ default: m.HomePage })))
const WelcomePage       = lazyRoute(() => import('@/pages/WelcomePage').then(m => ({ default: m.WelcomePage })))
const PlataformaPublicaPage = lazyRoute(() => import('@/pages/landing/PaginasPublicas').then(m => ({ default: m.PlataformaPage })))
const SolucoesPage      = lazyRoute(() => import('@/pages/landing/PaginasPublicas').then(m => ({ default: m.SolucoesPage })))
const PerguntasPage     = lazyRoute(() => import('@/pages/landing/PaginasPublicas').then(m => ({ default: m.PerguntasPage })))
const DemonstracaoPage  = lazyRoute(() => import('@/pages/landing/PaginasPublicas').then(m => ({ default: m.DemonstracaoPage })))
const ForgotPasswordPage = lazyRoute(() => import('@/pages/ForgotPasswordPage').then(m => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage  = lazyRoute(() => import('@/pages/ResetPasswordPage').then(m => ({ default: m.ResetPasswordPage })))
const ActivateAccountPage = lazyRoute(() => import('@/pages/ActivateAccountPage').then(m => ({ default: m.ActivateAccountPage })))
const FirstAccessPage     = lazyRoute(() => import('@/pages/FirstAccessPage').then(m => ({ default: m.FirstAccessPage })))
const RegisterPage       = lazyRoute(() => import('@/pages/RegisterPage').then(m => ({ default: m.RegisterPage })))
const CampaignsPage     = lazyRoute(() => import('@/pages/CampaignsPage').then(m => ({ default: m.CampaignsPage })))
const CopilotPage       = lazyRoute(() => import('@/pages/CopilotPage').then(m => ({ default: m.CopilotPage })))
// Prévia das direções visuais da UI generativa (só na branch previa/ui-generativa).
const DirecoesPage      = lazyRoute(() => import('@/components/genui/direcoes/DirecoesPage').then(m => ({ default: m.DirecoesPage })))
// Prévia da UI generativa (direção A): a campanha montada pelo Copiloto num fluxo próprio, não o modal.
const CampanhaComCopilotoPage = lazyRoute(() => import('@/components/genui/campanha/CampanhaComCopiloto').then(m => ({ default: m.CampanhaComCopiloto })))
const MarketingPage     = lazyRoute(() => import('@/pages/MarketingPage').then(m => ({ default: m.MarketingPage })))
const AutomationsPage   = lazyRoute(() => import('@/pages/AutomationsPage').then(m => ({ default: m.AutomationsPage })))
const AgentsPage        = lazyRoute(() => import('@/pages/AgentsPage').then(m => ({ default: m.AgentsPage })))
const TeamChatPage      = lazyRoute(() => import('@/pages/TeamChatPage').then(m => ({ default: m.TeamChatPage })))
const CanvaCallbackPage = lazyRoute(() => import('@/pages/CanvaCallbackPage').then(m => ({ default: m.CanvaCallbackPage })))
const MorePage          = lazyRoute(() => import('@/pages/MorePage').then(m => ({ default: m.MorePage })))
const NotificationsPage = lazyRoute(() => import('@/pages/NotificationsPage').then(m => ({ default: m.NotificationsPage })))
// Retomadas (06/11): os planos de ação que o gestor da rede manda para a unidade.
const PlanosDeAcaoPage = lazyRoute(() => import('@/pages/PlanosDeAcaoPage').then(m => ({ default: m.PlanosDeAcaoPage })))
const PlanoDeAcaoPage = lazyRoute(() => import('@/pages/PlanosDeAcaoPage').then(m => ({ default: m.PlanoDeAcaoPage })))

// ORY-198: a gaveta do Copiloto novo (gateway do Managed Agents). Lazy: fora do chunk de entrada,
// o app pinta primeiro e a gaveta baixa em paralelo depois do primeiro render.
const CopilotoGaveta = lazyRoute(() => import('@/components/copiloto/CopilotoPagina').then(m => ({ default: m.CopilotoGaveta })))


// Admin (Oryon staff only) — gated by RequireSuperAdmin inside the route.
const SkillTemplatesPage       = lazyRoute(() => import('@/pages/admin/SkillTemplatesPage').then(m => ({ default: m.SkillTemplatesPage })))
const SkillTemplateEditorPage  = lazyRoute(() => import('@/pages/admin/SkillTemplateEditorPage').then(m => ({ default: m.SkillTemplateEditorPage })))
const SkillTemplateTesterPage  = lazyRoute(() => import('@/pages/admin/SkillTemplateTesterPage').then(m => ({ default: m.SkillTemplateTesterPage })))
const AssignSkillPage          = lazyRoute(() => import('@/pages/admin/AssignSkillPage').then(m => ({ default: m.AssignSkillPage })))
const ConnectorRequestsPage    = lazyRoute(() => import('@/pages/admin/ConnectorRequestsPage').then(m => ({ default: m.ConnectorRequestsPage })))
const ConnectorAdminPage       = lazyRoute(() => import('@/pages/admin/ConnectorAdminPage').then(m => ({ default: m.ConnectorAdminPage })))
const AuditPage                = lazyRoute(() => import('@/pages/admin/AuditPage').then(m => ({ default: m.AuditPage })))
const EmailsPage               = lazyRoute(() => import('@/pages/admin/EmailsPage').then(m => ({ default: m.EmailsPage })))
const TermsAdminPage           = lazyRoute(() => import('@/pages/admin/TermsAdminPage').then(m => ({ default: m.TermsAdminPage })))
const AdminSupportPage         = lazyRoute(() => import('@/pages/admin/AdminSupportPage').then(m => ({ default: m.AdminSupportPage })))
const AiObservabilityPage      = lazyRoute(() => import('@/pages/admin/AiObservabilityPage').then(m => ({ default: m.AiObservabilityPage })))
const AiExecutionsPage         = lazyRoute(() => import('@/pages/admin/AiExecutionsPage').then(m => ({ default: m.AiExecutionsPage })))
const AdminAgentEditorPage     = lazyRoute(() => import('@/pages/admin/AdminAgentEditorPage').then(m => ({ default: m.AdminAgentEditorPage })))
const AdminBillingPage         = lazyRoute(() => import('@/pages/admin/AdminBillingPage').then(m => ({ default: m.AdminBillingPage })))

import { RequireSuperAdmin } from '@/components/admin/RequireSuperAdmin'
import { ShellDaEquipeDeSuporte } from '@/components/support/fila/ShellDaEquipeDeSuporte'
import { AdminMobileBlock } from '@/components/common/AdminMobileBlock'
import { TermsAcceptanceModal } from '@/components/terms/TermsAcceptanceModal'
import { rotaSemPedidoDeTermos } from '@/lib/rotasSemTermos'
import { firstAccessRequired } from '@/lib/firstAccessGate'
import { isOwnerTier } from '@/lib/roleHelpers'
import { useAccountState, moduleEnabled } from '@/hooks/useAccountState'
import { useAppSocketBridge } from '@/hooks/useAppSocketBridge'
import { SuspendedScreen } from '@/components/billing/SuspendedScreen'
import { ModuleNotContracted } from '@/components/billing/ModuleNotContracted'
import { isPathUnder, moduleForPath } from '@/lib/billingModules'
import { ErrorState } from '@/components/ui/ErrorState'

// ── Route guards ──────────────────────────────────────────────────────────────

function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, requiresPasswordChange } = useAuth()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }
  if (requiresPasswordChange && location.pathname !== '/set-password') {
    // Revisão ORY-94: a tela do OAuth volta depois da troca de senha obrigatória.
    guardarDestinoOAuth(`${location.pathname}${location.search}`)
    return <Navigate to="/set-password" replace />
  }
  return <>{children}</>
}

/**
 * SCRUM-1212 — "cliente não entra na plataforma sem concluir as etapas".
 * Enquanto o contrato do tenant está pendente, o DONO vai para
 * /first-access (termos + dados da empresa). Staff Oryon e demais papéis
 * passam direto. Falha ao consultar NÃO libera: tela de erro com
 * "Tentar de novo" (a falha não fica em cache).
 */
function FirstAccessGate({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [state, setState] = useState<'checking' | 'required' | 'ok' | 'error'>('checking')
  const [attempt, setAttempt] = useState(0)
  const mustCheck = !!user && isOwnerTier(user.role) && !isOryonStaff(user.role)

  useEffect(() => {
    if (!mustCheck || !user) { setState('ok'); return }
    let alive = true
    firstAccessRequired(user.id)
      .then((req) => { if (alive) setState(req ? 'required' : 'ok') })
      .catch(() => { if (alive) setState('error') })
    return () => { alive = false }
  }, [mustCheck, user, attempt])

  if (state === 'checking') return null
  if (state === 'error') {
    return (
      <div className="flex items-center justify-center h-screen w-screen bg-surface-950 px-4">
        <ErrorState
          className="max-w-md w-full"
          title="Não foi possível verificar o seu acesso"
          hint="Confira a sua conexão. Assim que a verificação responder, você segue para a plataforma."
          retryLabel="Tentar de novo"
          onRetry={() => { setState('checking'); setAttempt((n) => n + 1) }}
        />
      </div>
    )
  }
  if (state === 'required') return <Navigate to="/first-access" replace />
  return <>{children}</>
}

/**
 * SCRUM-1210 — conta suspensa por inadimplência: login liberado, mas as telas
 * mostram a dívida (dono) ou o aviso para procurar o administrador (demais).
 * Cobrança e dados da empresa continuam acessíveis para o dono regularizar.
 * Staff Oryon não é afetado. Falha ao consultar não bloqueia.
 */
const SUSPENDED_ALLOWED = ['/settings/billing', '/settings/company', '/settings/account']
function SuspendedGate({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  const { state } = useAccountState()
  if (!state?.suspended || isOryonStaff(user?.role)) return <>{children}</>
  // Segmento exato: `startsWith` liberava /settings/company-brain.
  if (SUSPENDED_ALLOWED.some((p) => isPathUnder(location.pathname, p))) return <>{children}</>
  return <SuspendedScreen isOwner={state.isOwner} />
}

/**
 * SCRUM-1210 — módulo não contratado: some do menu, do "Mais" e da busca, e a
 * URL direta cai no aviso (só `false` explícito no contrato; contratos antigos
 * sem a lista veem tudo). Staff Oryon não é afetado.
 */
function ModuleGate({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  const { state, loaded } = useAccountState()
  const key = moduleForPath(location.pathname)
  if (!key || isOryonStaff(user?.role) || moduleEnabled(state, key)) return <>{children}</>
  // Antes de o estado da conta chegar, "não contratado" seria falso (o Copiloto só vale com `true`
  // explícito): na aba nova aberta direto em /copilot, a 1ª carga mostrava o aviso por engano.
  if (!loaded) {
    return (
      <div className="flex items-center justify-center h-full w-full py-24" role="status" aria-label="Carregando">
        <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }
  return <ModuleNotContracted module={key} isOwner={!!state?.isOwner} />
}

/** Sinais do socket que valem no app inteiro (cobrança, estado da conta, token) — SCRUM-1210. */
function AppSocketBridge() {
  const { isAuthenticated, user } = useAuth()
  useAppSocketBridge(isAuthenticated, user?.id)
  return null
}

/** Pedido de re-aceite de termos (SCRUM-777) — montado uma vez, fora das telas de entrada. */
function GlobalTermsPrompt() {
  const { isAuthenticated, user } = useAuth()
  const location = useLocation()
  // Staff Oryon não é parte do contrato do cliente — não aceita termos por ele.
  if (!isAuthenticated || isOryonStaff(user?.role) || rotaSemPedidoDeTermos(location.pathname)) return null
  return <TermsAcceptanceModal />
}

function OnboardingGate({ children }: { children: ReactNode }) {
  const { organizationConfigured, user } = useAuth()
  const { state: account, loaded: accountLoaded } = useAccountState()
  // Oryon staff (super_admin) must always reach the app shell — they may
  // be inspecting a half-configured tenant precisely to debug what the
  // wizard left undone. Without this bypass, super_admin gets trapped in
  // the setup flow for any tenant whose onboarding isn't finished.
  if (isOryonStaff(user?.role)) {
    return <>{children}</>
  }
  // Revisão final 04/10: a configuração inicial é do administrador. Atendente
  // ou supervisor convidado antes de o dono terminar caía no /setup, os dados
  // não eram salvos (403) e mesmo assim a empresa ficava "configurada".
  if (!isAdminTier(user?.role)) {
    return <>{children}</>
  }
  // F13-899: o wizard virou rota (`/setup`) — retomável e linkável. O gate só
  // redireciona; o bloqueio de mobile e o provider de linha WhatsApp moram na
  // página. `/setup` fica FORA deste gate, senão o redirect entraria em loop.
  // Conta suspensa passa direto: o SuspendedGate decide (cobrança e 2ª via
  // precisam abrir mesmo sem o /setup concluído — as faturas correm desde a
  // data da Proposta, com ou sem primeiro acesso).
  // Na carga a frio o estado da conta ainda não chegou: esperar (loader) em
  // vez de mandar para /setup uma conta que pode estar suspensa. O fetch já
  // começou no efeito do useAccountState; falha conta como carregado.
  if (!organizationConfigured) {
    if (!accountLoaded) {
      return (
        <div className="flex items-center justify-center h-screen w-screen bg-surface-950">
          <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )
    }
    if (!account?.suspended) return <Navigate to="/setup" replace />
  }
  return <>{children}</>
}

/** O /setup também fecha pela URL para quem não é administrador. */
function SoAdminNoSetup({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (user && !isAdminTier(user.role) && !isOryonStaff(user.role)) return <Navigate to="/home" replace />
  return <>{children}</>
}

function RedirecionaParaCopilot() {
  const { search } = useLocation()
  return <Navigate to={`/copilot${search}`} replace />
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  // A equipe de suporte da Oryon só usa a fila (o app da empresa responde 403 para ela).
  if (ehEquipeDeSuporte(user?.role)) return <Navigate to="/admin/support" replace />
  return (
    <RequireAuth>
      <FirstAccessGate>
        <OnboardingGate>
          <AppShell>
            <PageTransition>
              <SuspendedGate>
                <ModuleGate>{children}</ModuleGate>
              </SuspendedGate>
            </PageTransition>
          </AppShell>
        </OnboardingGate>
      </FirstAccessGate>
    </RequireAuth>
  )
}

/**
 * Fila de suporte da Oryon (SCRUM-1384): a equipe de suporte usa um shell só
 * dela (não carrega nada de empresa); o super_admin abre dentro do app.
 */
function RotaDaFilaDeSuporte() {
  const { user } = useAuth()
  if (ehEquipeDeSuporte(user?.role)) {
    return <RequireAuth><ShellDaEquipeDeSuporte><AdminSupportPage /></ShellDaEquipeDeSuporte></RequireAuth>
  }
  return (
    <ProtectedRoute>
      <RequireSuperAdmin descricao={<>A fila de suporte é da equipe Oryon. Os chamados da sua empresa ficam em <Link to="/support" className="font-semibold text-brand-400 hover:underline">Suporte</Link>.</>}>
        <AdminSupportPage />
      </RequireSuperAdmin>
    </ProtectedRoute>
  )
}

// ── Animated routes ───────────────────────────────────────────────────────────

/** Rotas fora do AppShell (login, cadastro, onboarding, páginas públicas). */
const SHELL_LESS_SECTIONS = new Set([
  '/', '/login', '/register', '/forgot-password', '/reset-password', '/activate',
  '/set-password', '/setup', '/canva',
  // SCRUM-1212: primeiro acesso do dono (termos + dados da empresa), sem o app.
  '/first-access',
  // Páginas públicas da landing (30/09: home de venda + páginas de produto).
  '/plataforma', '/solucoes', '/perguntas', '/demonstracao',
  // ORY-96: "Conectar à Oryon" (consentimento OAuth), sem o app em volta.
  '/oauth',
])

function AnimatedRoutes() {
  const location = useLocation()
  // Todas as seções COM shell compartilham UMA chave ('shell'): trocar de
  // seção não desmonta o AppShell (a transição é do PageTransition). O fade do
  // wrapper de fora só acontece entre "com shell" e "sem shell" (login ↔ app).
  const section = sectionKeyOf(location.pathname)
  const routeKey = SHELL_LESS_SECTIONS.has(section) ? section : 'shell'

  return (
    <AnimatePresence initial={false}>
      <motion.div
        key={routeKey}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
        style={{ position: 'absolute', inset: 0, background: 'var(--color-surface-950)' }}
      >
        <Suspense fallback={
          <div className="flex items-center justify-center h-screen w-screen bg-surface-950">
            <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
          </div>
        }>
        <Routes location={location}>
          {/* Public */}
          <Route path="/login" element={
            <RequireGuest><LoginPage /></RequireGuest>
          } />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/activate" element={<ActivateAccountPage />} />

          {/* Primeiro acesso do cliente (SCRUM-1212): termos + dados da
              empresa → ativa o contrato. Tela cheia, fora do AppShell. */}
          {/* ORY-96: consentimento OAuth — só exige estar logado (sem o app, sem os portões de
              cobrança e primeiro acesso: quem decide se pode é o backend e a política). */}
          <Route path="/oauth/authorize" element={
            <RequireAuth><OAuthAutorizarPage /></RequireAuth>
          } />
          {/* ORY-97: aprovação, no app, de uma ação crítica pedida por um aplicativo externo. */}
          <Route path="/oauth/aprovar/:id" element={
            <RequireAuth><OAuthAprovarPage /></RequireAuth>
          } />
          <Route path="/first-access" element={
            <RequireAuth><FirstAccessPage /></RequireAuth>
          } />

          {/* Password setup gate */}
          <Route path="/set-password" element={
            <RequireAuth><SetPasswordPage /></RequireAuth>
          } />

          {/* Primeiro uso — protegido por login, mas FORA do OnboardingGate
              (é o destino dele) e fora do AppShell (é tela cheia). Fica
              DENTRO do FirstAccessGate: sem termos e dados fiscais o dono não
              chega ao wizard (sem loop: /first-access está fora do portão). */}
          <Route path="/setup" element={
            <RequireAuth><FirstAccessGate><SoAdminNoSetup><SetupPage /></SoAdminNoSetup></FirstAccessGate></RequireAuth>
          } />

          {/* Protected */}
          <Route path="/home" element={
            <ProtectedRoute><HomePage /></ProtectedRoute>
          } />
          <Route path="/conversations" element={
            <ProtectedRoute><ConversationsPage /></ProtectedRoute>
          } />
          <Route path="/dashboard" element={
            <ProtectedRoute><DashboardPage /></ProtectedRoute>
          } />
          <Route path="/previa/direcoes" element={
            <ProtectedRoute><DirecoesPage /></ProtectedRoute>
          } />
          {/* Suporte da empresa (SCRUM-1383): flag do tenant e papel em rotaPermitida. */}
          <Route path="/support" element={
            <ProtectedRoute><RotaPorPapel><SupportPage /></RotaPorPapel></ProtectedRoute>
          } />
          {/* Qualidade (SCRUM-1391): só a gestão da empresa (rotaPermitida). */}
          <Route path="/support/qualidade" element={
            <ProtectedRoute><RotaPorPapel><SupportQualidadePage /></RotaPorPapel></ProtectedRoute>
          } />
          <Route path="/contacts" element={
            <ProtectedRoute><ContactsPage /></ProtectedRoute>
          } />
          {/* Perfil completo do contato (Customer 360) — o drawer da lista
              permanece como quick-view; esta rota é o deep-dive expandido. */}
          <Route path="/contacts/:id" element={
            <ProtectedRoute><ContactProfilePage /></ProtectedRoute>
          } />
          {/* D2 (SCRUM-935) — entrada "Funis" da navegação: /pipelines cai no
              funil padrão do tenant; /pipelines/:id é o board+relatórios. */}
          <Route path="/pipelines" element={
            <ProtectedRoute><PipelinesIndexPage /></ProtectedRoute>
          } />
          <Route path="/pipelines/:id" element={
            <ProtectedRoute><PipelinePage /></ProtectedRoute>
          } />
          <Route path="/more" element={
            <ProtectedRoute><MorePage /></ProtectedRoute>
          } />
          <Route path="/notifications" element={
            <ProtectedRoute><NotificationsPage /></ProtectedRoute>
          } />
          <Route path="/campaigns" element={
            <ProtectedRoute><RotaPorPapel><CampaignsPage /></RotaPorPapel></ProtectedRoute>
          } />
          <Route path="/campaigns/nova-com-copiloto" element={
            <ProtectedRoute><RotaPorPapel><CampanhaComCopilotoPage /></RotaPorPapel></ProtectedRoute>
          } />
          {/* Retomadas (06/11): planos de ação do gestor da rede — só os admins da unidade. */}
          <Route path="/planos" element={
            <ProtectedRoute><RotaPorPapel><PlanosDeAcaoPage /></RotaPorPapel></ProtectedRoute>
          } />
          <Route path="/planos/:id" element={
            <ProtectedRoute><RotaPorPapel><PlanoDeAcaoPage /></RotaPorPapel></ProtectedRoute>
          } />
          {/* Leva 9 (SCRUM-1107) — casca visual de Agendamentos, dado de
              exemplo fixo, sem integração real de agenda por trás. */}
          {/* Raiz de settings = hub navegável (mapa das configurações) */}
          <Route path="/settings" element={
            <ProtectedRoute><SettingsPage /></ProtectedRoute>
          } />
          <Route path="/settings/:section" element={
            <ProtectedRoute><SettingsPage /></ProtectedRoute>
          } />
          {/* O link dos avisos do Copiloto (sino e push) é /copiloto?conversa=<id> (onda 5, §3.1). */}
          <Route path="/copiloto" element={<RedirecionaParaCopilot />} />
          <Route path="/copilot" element={
            <ProtectedRoute><RotaPorPapel><CopilotPage /></RotaPorPapel></ProtectedRoute>
          } />
          <Route path="/marketing" element={
            <ProtectedRoute><RotaPorPapel><MarketingPage /></RotaPorPapel></ProtectedRoute>
          } />
          <Route path="/automations" element={
            <ProtectedRoute><RotaPorPapel><AutomationsPage /></RotaPorPapel></ProtectedRoute>
          } />
          <Route path="/team" element={
            <ProtectedRoute><RotaPorPapel><TeamChatPage /></RotaPorPapel></ProtectedRoute>
          } />
          <Route path="/agents" element={
            <ProtectedRoute><AgentsPage /></ProtectedRoute>
          } />
          {/* Direção D (27/09): cada agente é uma página, a seção na URL. */}
          <Route path="/agents/:agentId/:secao?" element={
            <ProtectedRoute><AgentsPage /></ProtectedRoute>
          } />

          {/* ── Admin (Oryon staff) ──────────────────────────────────── */}
          <Route path="/admin/skill-templates" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Skills"><SkillTemplatesPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/skill-templates/new" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Editor de skill"><SkillTemplateEditorPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/skill-templates/:id" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Editor de skill"><SkillTemplateEditorPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/skill-templates/:id/test" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Test runner de skill"><SkillTemplateTesterPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/skills/assign" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Atribuir skills"><AssignSkillPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          {/* O3 / D12: com connectorsSelfService desligada, as telas de staff de
              Conectores também fecham por URL (o agent-server responde 404). */}
          <Route path="/admin/connector-requests" element={isFeatureVisible('connectorsSelfService') ? (
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Solicitações de conector"><ConnectorRequestsPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          ) : <Navigate to="/admin/skill-templates" replace />} />
          <Route path="/admin/connectors" element={isFeatureVisible('connectorsSelfService') ? (
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Conectores"><ConnectorAdminPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          ) : <Navigate to="/admin/skill-templates" replace />} />
          <Route path="/admin/support" element={<RotaDaFilaDeSuporte />} />
          <Route path="/admin/audit" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Auditoria"><AuditPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/ai-observability" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="AI Observability"><AiObservabilityPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/ai-executions" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="AI Executions"><AiExecutionsPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/billing" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Console de cobrança"><AdminBillingPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/emails" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Console de e-mails"><EmailsPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/terms" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Termos"><TermsAdminPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />
          <Route path="/admin/agents" element={
            <ProtectedRoute><RequireSuperAdmin><AdminMobileBlock featureName="Editor de agentes"><AdminAgentEditorPage /></AdminMobileBlock></RequireSuperAdmin></ProtectedRoute>
          } />

          {/* /pricing fora do ar (SCRUM-1204, Termos 4.1 c): o que a página
              comercial exibe vale como Proposta, e a contratação passa pela
              equipe. Links antigos caem na página inicial. */}
          <Route path="/pricing" element={<Navigate to="/" replace />} />

          {/* Canva OAuth callback — public, opened as popup */}
          <Route path="/canva/callback" element={<CanvaCallbackPage />} />

          {/* Welcome page — public */}
          <Route path="/" element={<WelcomePage />} />
          <Route path="/plataforma/:slug" element={<PlataformaPublicaPage />} />
          <Route path="/solucoes" element={<SolucoesPage />} />
          <Route path="/perguntas" element={<PerguntasPage />} />
          <Route path="/demonstracao" element={<DemonstracaoPage />} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  )
}

// ── Global toast container — reads do singleton em useToast.ts ──────────────
import { ToastContainer } from '@/components/ui/Toast'
import { useToast } from '@/hooks/useToast'
import { RotaPorPapel } from '@/components/navegacao/RotaPorPapel'
import { guardarDestinoOAuth } from '@/lib/destinoOAuth'
import { RequireGuest } from '@/components/auth/RequireGuest'

function GlobalToastContainer() {
  const { toasts, dismiss } = useToast()
  return <ToastContainer toasts={toasts} onDismiss={dismiss} />
}

// ── Root ──────────────────────────────────────────────────────────────────────

export default function App() {
  useEffect(() => {
    clearChunkReloadFlag()
  }, [])

  return (
    <ErrorBoundary>
    <BrowserRouter>
      <LayerProvider>
      <AuthProvider>
        <TenantVocabProvider>
        <CRMConfigProvider>
        <TagsProvider>
          <InternalChatProvider>
          <CopilotProvider>
            <ContextMenuProvider>
              <MediaViewerProvider>
              <DealPanelProvider>
                <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: 'var(--color-surface-950)' }}>
                  <AnimatedRoutes />
                  <Suspense fallback={null}>
                    <CopilotoGaveta />
                  </Suspense>
                  <GlobalToastContainer />
                  <GlobalTermsPrompt />
                  <AppSocketBridge />
                </div>
              </DealPanelProvider>
              </MediaViewerProvider>
            </ContextMenuProvider>
          </CopilotProvider>
          </InternalChatProvider>
        </TagsProvider>
        </CRMConfigProvider>
      </TenantVocabProvider>
      </AuthProvider>
      </LayerProvider>
    </BrowserRouter>
    </ErrorBoundary>
  )
}
