import { useState, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SettingsSidebarItem } from './SettingsSidebarItem'
import { SettingsSectionsProvider, SettingsOutline } from './SettingsSection'
import { SettingsBreadcrumbCtx, FaixaDoTopoCtx } from './settingsBreadcrumb'
import { useParams } from 'react-router-dom'
import { isRouteVisible } from '@/config/featureFlags'
import { useIsMobile } from '@/hooks/useIsMobile'
import { MobilePageHeader } from '@/components/layout/MobilePageHeader'
import { isOwnerTier } from '@/lib/roleHelpers'
import { useCobrancaOculta } from '@/hooks/useCobrancaOculta'
import { useCopilotoNoContrato } from '@/components/copiloto/acesso'

interface SettingsLayoutProps {
  children: ReactNode
  currentRole?: string
  /** Gate de múltiplos funis por tenant (SCRUM-498) — `useMultiPipeline()`.
   *  Default `false`: seções de funil ficam escondidas a menos que o caller
   *  afirme o contrário. */
  multiPipeline?: boolean
  /** SCRUM-1071: o container de leitura padrão (`max-w-4xl` + outline lateral)
   *  foi desenhado para prosa/formulários — numa grade de 30+ cards de
   *  conectores ele sobra espaço vazio dos dois lados da tela. `fullWidth`
   *  troca esse container por uma faixa bem mais larga e tira o outline
   *  (que não faz sentido para uma grade, só para conteúdo com seções). */
  fullWidth?: boolean
}

/** Opções de visibilidade além do papel — flags por tenant vindas do backend. */
export interface SettingsNavOptions {
  multiPipeline?: boolean
  /** FF_OCULTAR_COBRANCA (PO 12/10): tira "Plano & faturamento" do menu. */
  cobrancaOculta?: boolean
  /** ORY-200 (piloto, 02/12): a conta tem `copilot: true` no contrato. Sem isso, sem "Avisos do Copiloto". */
  copiloto?: boolean
}

// Sinônimos por seção — a busca encontra "etiquetas" mesmo com a seção
// rotulada "Tags", "cobrança" para billing etc. (padrão Linear/Slack).
const SEARCH_KEYWORDS: Record<string, string[]> = {
  account:             ['perfil', 'senha', 'email', 'avatar'],
  notifications:       ['alertas', 'push', 'avisos'],
  company:             ['empresa', 'organização', 'logo'],
  brand:               ['marca', 'logo', 'cores', 'identidade', 'fonte', 'rodapé', 'relatório', 'pdf'],
  'company-brain':     ['ia', 'contexto', 'cérebro', 'conhecimento', 'prompt', 'agentes'],
  copilot:             ['copilot', 'instruções', 'assistente', 'ia'],
  'ai-contact-profile': ['perfil', 'ia', 'resumo', 'privacidade', 'lgpd', 'paciente', 'dados de saúde'],
  agents:              ['usuários', 'atendentes', 'equipe', 'membros', 'convites'],
  departments:         ['setores', 'times', 'filas'],
  'quick-replies':     ['respostas rápidas', 'atalhos', 'mensagens prontas'],
  inactivity:          ['inatividade', 'arquivar', 'encerrar', 'conversas paradas', 'fila'],
  tags:                ['etiquetas', 'labels', 'marcadores'],
  numbers:             ['whatsapp', 'linhas', 'números', 'telefone', 'conexão'],
  'whatsapp-health':   ['saúde', 'qualidade', 'limites', 'tier', 'whatsapp'],
  'whatsapp-profile':  ['whatsapp', 'perfil', 'foto', 'business'],
  'ad-accounts':       ['anúncios', 'meta ads', 'facebook', 'marketing', 'pixels'],
  vertical:            ['vocabulário', 'nicho', 'segmento', 'crm', 'funil'],
  'crm-products':      ['produtos', 'catálogo', 'preço', 'itens'],
  'crm-practitioners':  ['profissionais', 'médicos', 'equipe técnica'],
  stages:              ['situação do contato', 'estágios do contato', 'lead', 'cliente', 'ciclo de vida'],
  'custom-fields':     ['campos personalizados', 'campos', 'atributos', 'propriedades', 'custom fields'],
  'pipeline-stages':   ['funil', 'estágios', 'pipeline', 'negócios', 'deals'],
  'pipeline-routing':  ['roteamento', 'funil', 'linha', 'canal'],
  billing:             ['plano', 'fatura', 'cobrança', 'pagamento', 'assinatura'],
  connectors:          ['integrações', 'integração', 'conectores', 'erp', 'api', 'feegow', 'doctoralia', 'webhook', 'skills', 'mcp'],
  'api-keys':          ['api', 'chave', 'chaves', 'token', 'integração', 'n8n', 'zapier', 'make', 'webhook', 'desenvolvedor'],
  'external-apps':     ['claude', 'chatgpt', 'ia', 'assistente', 'aplicativo', 'oauth', 'mcp', 'conectar'],
  'connected-apps':    ['claude', 'chatgpt', 'conectado', 'conexões', 'aplicativo', 'desconectar', 'oauth'],
  security:            ['segurança', 'sessões', 'logs de acesso', '2fa'],
  audit:               ['auditoria', 'logs', 'histórico', 'atividade'],
}

const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

interface NavItem {
  section: string
  label: string
  adminOnly?: boolean
  ownerOnly?: boolean
  supervisorOnly?: boolean
  /** Só aparece com `FF_MULTI_PIPELINE` ligado para o tenant (SCRUM-498). */
  multiPipelineOnly?: boolean
  /** F11-888: fora do menu, mas a rota direta continua existindo (remoção física fica para depois). */
  hidden?: boolean
}

interface NavCluster {
  /** Sub-label leve dentro do domínio (sentence case, mudo). Omitido = sem label. */
  label?: string
  items: NavItem[]
}

interface NavDomain {
  /** Domínio de topo do modelo mental: "Conta" (eu) vs "Workspace" (minha org). */
  domain: string
  clusters: NavCluster[]
}

// ── Arquitetura da informação ────────────────────────────────────────────────
// 3 domínios de eyebrow (Workspace / Automação / Conta) — mock 2e, medido no
// PNG: "CRM" NÃO é eyebrow, é um sub-grupo de Workspace (rótulo sentence-case
// + itens recuados). Reagrupamento dos itens EXISTENTES, sem mudar
// rota/label/gate de nenhum — só a hierarquia visual (SCRUM-1097, R2-2E-01). "Etapas e funis" e "Horário de
// atendimento" do mock não têm rota própria hoje — decisão de produto,
// documentada em GAPS-PENDENTES.md, não inventada aqui.
export const SETTINGS_NAV: NavDomain[] = [
  {
    domain: 'Workspace',
    clusters: [
      {
        items: [
          { section: 'company',          label: 'Perfil da empresa',    supervisorOnly: true },
          // Kit da marca (06/12, Copiloto): o admin edita; supervisor vê só a leitura. Fora do menu do
          // atendente para ele continuar entrando em "Minha conta".
          { section: 'brand',            label: 'Identidade visual',    supervisorOnly: true },
          { section: 'numbers',          label: 'Números WhatsApp',     adminOnly: true },
          { section: 'whatsapp-profile', label: 'Perfil do WhatsApp',   adminOnly: true },
          { section: 'ad-accounts',      label: 'Contas de anúncios',   adminOnly: true },
          { section: 'agents',           label: 'Usuários',             supervisorOnly: true },
          { section: 'departments',      label: 'Setores',              supervisorOnly: true },
        ],
      },
      {
        // Mock 2e: "CRM" é sub-grupo DENTRO de Workspace (rótulo sentence-case
        // + itens recuados), não um 5º domínio com eyebrow.
        label: 'CRM',
        items: [
          // Ordem e rótulos do mock 2e: Etapas e funis · Etiquetas e cores ·
          // Campos personalizados · Vocabulário (+ itens existentes do app).
          // Situação do contato fica ao lado de Etapas e funis (teste F13-903:
          // os dois eixos lado a lado) — único desvio da ordem do mock.
          // F13-903: a situação do contato ganha seção própria — o wizard apontava
          // para uma tela que não existia. Vale para todo tenant (não é do funil).
          { section: 'stages',            label: 'Situação do contato',   adminOnly: true },
          { section: 'pipeline-stages',   label: 'Etapas e funis',        adminOnly: true, multiPipelineOnly: true },
          { section: 'tags',              label: 'Etiquetas e cores',     supervisorOnly: true },
          { section: 'custom-fields',     label: 'Campos personalizados', adminOnly: true },
          { section: 'vertical',          label: 'Vocabulário',           adminOnly: true },
          { section: 'crm-products',      label: 'Produtos',              adminOnly: true },
          { section: 'crm-practitioners', label: 'Profissionais', adminOnly: true },
          // F11-888: roteamento congelado (Modelo B) — sai do menu; rota mantida oculta até a remoção física.
          { section: 'pipeline-routing',  label: 'Roteamento por canal',  adminOnly: true, multiPipelineOnly: true, hidden: true },
        ],
      },
    ],
  },
  {
    domain: 'Automação',
    clusters: [
      {
        items: [
          // PO 04/10: só administradores — o backend só deixa admin sincronizar (o supervisor via a tela e a sincronização falhava).
          { section: 'company-brain', label: 'Contexto da IA',    adminOnly: true },
          // Política de Privacidade (A2): o admin do Cliente liga, como controlador.
          { section: 'ai-contact-profile', label: 'Perfil com IA', adminOnly: true },
          { section: 'quick-replies', label: 'Respostas rápidas', supervisorOnly: true },
          // Auditoria do Dashboard (12/11): arquiva sozinho as conversas paradas (admin, igual ao backend).
          { section: 'inactivity',    label: 'Encerramento por inatividade', adminOnly: true },
          // SCRUM-1253 (11/10): instruções do Copilot para todos os papéis (fora do menu se o Copilot estiver desligado).
          // ORY-198: as instruções do Copilot antigo não valem para o Copiloto novo (ele tem "O que sabe").
          { section: 'copilot',       label: 'Copilot',           hidden: true },
        ],
      },
      {
        // Mock 5b: "Integrações" é sub-grupo de Automação (Conectores e Chaves
        // de API dentro; Webhooks do mock ainda não tem rota). Breadcrumb do
        // mock: "Automação / Integrações / Conectores".
        label: 'Integrações',
        items: [
          // Leva 12 (SCRUM-1110) — Conectores, tela nova (README §3.10).
          // SCRUM-1071: instala a credencial 1x por tenant — só o dono (ownerOnly,
          // igual ao guard do SettingsPage). D12: escondido pela flag
          // connectorsSelfService (isRouteVisible) até os itens de segurança da T6.
          { section: 'connectors',    label: 'Conectores',          ownerOnly: true },
          // SCRUM-1219: chaves da API pública v1 — admin ou dono (igual ao @Roles
          // do backend). Fica no menu mesmo sem FF_PUBLIC_API: a tela explica
          // como pedir a liberação.
          { section: 'api-keys',      label: 'Chaves de API',       adminOnly: true },
          // ORY-98: assistentes de IA de fora (Claude, ChatGPT) — a política é do admin.
          { section: 'external-apps', label: 'Aplicativos de IA externos', adminOnly: true },
        ],
      },
    ],
  },
  {
    domain: 'Conta',
    clusters: [
      {
        items: [
          { section: 'account',       label: 'Minha conta' },
          { section: 'notifications', label: 'Notificações' },
          // ORY-199 (H7): os avisos automáticos do Copiloto (sem IA), de cada pessoa.
          { section: 'copilot-alerts', label: 'Avisos do Copiloto' },
          // ORY-98: as conexões são de cada pessoa ("as minhas"). Revisão do épico (18/11, 3ª rodada):
          // fica em Conta, depois de "Minha conta" e "Notificações" — em Automação ela virava a 1ª seção do atendente.
          { section: 'connected-apps', label: 'Aplicativos conectados' },
          { section: 'billing',       label: 'Plano & faturamento', ownerOnly: true },
          { section: 'security',      label: 'Segurança e acesso',  adminOnly: true },
          { section: 'audit',         label: 'Auditoria',           adminOnly: true },
        ],
      },
    ],
  },
]

/** Seções que só existem com o gate de múltiplos funis — o `SettingsPage`
 *  usa para redirecionar acesso por URL direta quando o flag está desligado
 *  (o backend responderia 404/403 e a tela ficaria em erro). */
export const MULTI_PIPELINE_SECTIONS: ReadonlySet<string> = new Set(
  SETTINGS_NAV.flatMap((d) => d.clusters.flatMap((c) => c.items))
    .filter((i) => i.multiPipelineOnly)
    .map((i) => i.section),
)

/** Aplica papel + feature flags à navegação. Exportado p/ testes/reuso. */
export function visibleSettingsNav(currentRole: string, opts: SettingsNavOptions = {}): NavDomain[] {
  const isAdmin = currentRole === 'admin'
    || currentRole === 'business_admin'
    || currentRole === 'super_admin'
  const allowed = (item: NavItem) => {
    if (item.hidden) return false
    if (item.adminOnly && !isAdmin) return false
    if (item.ownerOnly && !isOwnerTier(currentRole)) return false
    if (item.supervisorOnly && currentRole === 'agent') return false
    if (item.multiPipelineOnly && !opts.multiPipeline) return false
    if (item.section === 'billing' && opts.cobrancaOculta) return false
    if (item.section === 'copilot-alerts' && !opts.copiloto) return false
    return isRouteVisible(`/settings/${item.section}`)
  }
  return SETTINGS_NAV
    .map((d) => ({
      ...d,
      clusters: d.clusters
        .map((c) => ({ ...c, items: c.items.filter(allowed) }))
        .filter((c) => c.items.length > 0),
    }))
    .filter((d) => d.clusters.length > 0)
}

/**
 * O papel alcança a seção? Revisão 02/10: o menu escondia as seções de
 * administrador, mas a URL direta e a busca do topo abriam a tela para
 * supervisor/atendente. Seção fora do menu não é restringida aqui.
 */
export function papelAlcancaSecao(section: string, currentRole: string): boolean {
  const item = SETTINGS_NAV.flatMap((d) => d.clusters.flatMap((c) => c.items)).find((i) => i.section === section)
  if (!item) return true
  const isAdmin = currentRole === 'admin' || currentRole === 'business_admin' || currentRole === 'super_admin'
  if (item.adminOnly && !isAdmin) return false
  if (item.ownerOnly && !isOwnerTier(currentRole)) return false
  if (item.supervisorOnly && currentRole === 'agent') return false
  return true
}

/** Primeira seção visível para o papel — destino do redirect de /settings. */
export function firstVisibleSection(currentRole: string, opts: SettingsNavOptions = {}): string {
  return visibleSettingsNav(currentRole, opts)[0]?.clusters[0]?.items[0]?.section ?? 'account'
}

function NavClusterGroup({ cluster, activeSection, searching, currentRole }: {
  cluster: NavCluster
  activeSection?: string
  searching: boolean
  currentRole: string
}) {
  const containsActive = cluster.items.some((i) => i.section === activeSection)
  const [override, setOverride] = useState<boolean | null>(null)
  // Sub-grupo rotulado = acordeão (mock 5b: "CRM" recolhido, "Integrações"
  // aberto): abre sozinho quando contém a seção ativa; o rótulo alterna.
  const open = !cluster.label || searching || (override ?? containsActive)
  return (
    <div className="flex flex-col gap-[2px]">
      {cluster.label && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOverride(!open)}
          className={cn(
            'w-full h-7 px-[10px] flex items-center text-left text-xs transition-colors',
            containsActive ? 'font-semibold text-surface-100' : 'text-surface-400 hover:text-surface-100',
          )}
        >
          {cluster.label}
        </button>
      )}
      {open && (
        <nav className="flex flex-col gap-[2px]">
          {cluster.items.map((item) => (
            <SettingsSidebarItem
              key={item.section}
              section={item.section}
              label={item.label}
              nested={!!cluster.label}
              currentRole={currentRole}
            />
          ))}
        </nav>
      )}
    </div>
  )
}

export function SettingsLayout({ children, currentRole = 'admin', multiPipeline = false, fullWidth = false }: SettingsLayoutProps) {
  const isMobile = useIsMobile()
  const cobrancaOculta = useCobrancaOculta()
  const copiloto = useCopilotoNoContrato()
  const { section: activeSection } = useParams()
  // Canvas 5b: Conectores usa a coluna inteira (padding 26/32/24, sem max-width).
  const wide = fullWidth || activeSection === 'connectors'
  const breadcrumb = (() => {
    for (const d of SETTINGS_NAV) for (const c of d.clusters) for (const i of c.items) {
      if (i.section === activeSection) return [d.domain, ...(c.label ? [c.label] : []), i.label]
    }
    return undefined
  })()
  const [search, setSearch] = useState('')
  // Elemento da faixa do topo (via callback ref): o SectionHeader `fixo` desenha nele.
  const [faixa, setFaixa] = useState<HTMLDivElement | null>(null)
  const query = normalize(search.trim())
  const matches = (item: NavItem) => {
    if (!query) return true
    if (normalize(item.label).includes(query)) return true
    return (SEARCH_KEYWORDS[item.section] ?? []).some((kw) => normalize(kw).includes(query))
  }
  const nav = visibleSettingsNav(currentRole, { multiPipeline, cobrancaOculta, copiloto })
    .map((d) => ({
      ...d,
      clusters: d.clusters
        .map((c) => ({ ...c, items: c.items.filter(matches) }))
        .filter((c) => c.items.length > 0),
    }))
    .filter((d) => d.clusters.length > 0)

  return (
    <div className="settings-scope flex flex-1 overflow-hidden flex-col">
      {isMobile && <MobilePageHeader title="Configurações" />}
      <div className="flex flex-1 overflow-hidden flex-col md:flex-row">
      {/* Navegação única — text-first, sem ícones, sem pills. A hierarquia é
          100% tipográfica: DOMÍNIO (caps) > cluster (sentence, mudo) > item. */}
      <aside className="w-full md:w-[248px] flex-shrink-0 bg-surface-800 border-b md:border-b-0 md:border-r border-surface-700 py-[14px] px-3 flex flex-col gap-[2px] overflow-y-auto max-h-60 md:max-h-none">
        {/* Busca — encontra por rótulo OU sinônimo natural */}
        <div className="relative mb-[10px] flex-shrink-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-surface-500 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar configuração..."
            aria-label="Buscar configuração"
            className="w-full h-7 bg-surface-800 border border-[var(--bd2)] rounded-[6px] pl-8 pr-7 text-xs text-surface-200 placeholder:text-surface-500 focus:outline-none focus:border-brand-500/50 transition-colors"
          />
          {/* PL-C2-BUS-1: sem isso, quem digita e erra a palavra fica preso
              numa busca sem resultado — só dava pra limpar apagando letra a
              letra (P6). */}
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Limpar busca"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-4 h-4 flex items-center justify-center rounded-full text-surface-500 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {nav.length === 0 && (
          <div className="px-2 py-4">
            <p className="text-xs text-surface-500">
              Nenhuma configuração encontrada para "{search}".
            </p>
            <button
              type="button"
              onClick={() => setSearch('')}
              className="mt-1.5 text-xs font-semibold text-accent-dark hover:opacity-80"
            >
              Limpar busca
            </button>
          </div>
        )}

        {nav.map((d, di) => (
          <div key={d.domain} className="flex flex-col gap-[2px]">
            <p className={di === 0 ? 'px-[10px] pt-[6px] pb-1 text-2xs font-semibold uppercase text-surface-500' : 'px-[10px] pt-[14px] pb-1 text-2xs font-semibold uppercase text-surface-500'} style={{ letterSpacing: '.14em' }}>
              {d.domain}
            </p>
            {d.clusters.map((cluster, i) => (
              <NavClusterGroup
                key={cluster.label ?? i}
                cluster={cluster}
                activeSection={activeSection}
                searching={!!query}
                currentRole={currentRole}
              />
            ))}
          </div>
        ))}
      </aside>

      {/* Conteúdo — três zonas: nav (esq.) | coluna de leitura centralizada |
          outline "Nesta página" (dir., 2xl+). O outline é gerado sozinho
          pelas SettingsSection registradas — em telas largas o espaço que
          sobrava vira navegação intra-página (padrão Stripe/docs). */}
      <main className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Faixa do topo: o cabeçalho fixo das páginas-formulário (título +
            Salvar) entra aqui por portal, de borda a borda — fora da coluna de
            leitura, senão parava no índice "Nesta página" (PO 13/10). Vazia,
            some; o conteúdo rola por baixo dela. */}
        <div
          ref={setFaixa}
          className={cn('peer flex-shrink-0 empty:hidden bg-surface-800 border-b border-surface-700 px-4 pt-6 md:pt-[26px]', wide ? 'md:px-8' : 'md:px-10')}
        />
        <div className={cn('flex-1 min-h-0 overflow-y-auto pt-4 pb-6 px-4 peer-empty:pt-6 md:peer-empty:pt-[26px]', wide ? 'md:pb-6 md:px-8' : 'md:pb-8 md:px-10')}>
          <FaixaDoTopoCtx.Provider value={faixa}>
            <SettingsSectionsProvider>
              <SettingsBreadcrumbCtx.Provider value={breadcrumb}>
                <div className="flex justify-start gap-10">
                  <div className={cn('w-full min-w-0', !wide && 'max-w-4xl')}>
                    {children}
                  </div>
                  <SettingsOutline />
                </div>
              </SettingsBreadcrumbCtx.Provider>
            </SettingsSectionsProvider>
          </FaixaDoTopoCtx.Provider>
        </div>
      </main>
      </div>
    </div>
  )
}
