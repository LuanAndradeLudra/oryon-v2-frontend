// Visibility flags for UI navigation entries.
// `false` = oculto da sidebar/busca/atalhos. Rotas, código e backend permanecem
// intactos — a página continua acessível digitando a URL diretamente, salvo
// guardas explícitas na página (ex.: campaigns).
const FLAGS_BASE = {
  home: true,
  dashboard: true,
  conversations: true,
  contacts: true,
  nexus: false,
  campaigns: true,
  // Ocultos por enquanto, a pedido do PO (02/09) — some do menu, rota e
  // backend seguem intactos.
  marketing: false,
  automations: false,
  agents: true,
  // ORY-198: a trava saiu. Quem vê o Copiloto é decidido pelo papel (gestão) e pelo módulo
  // `copilot` do contrato, nas telas (usePodeVerCopiloto).
  copilot: true,
  settings: true,
  settingsAdAccounts: false,
  settingsVertical: false,
  // Billing (SCRUM-172/154) liberado globalmente para a validação completa em
  // homologação. Não depende de variável de ambiente neste estágio.
  // Antes da liberação em produção, retomar uma estratégia explícita de flag
  // por ambiente para evitar exposição não intencional.
  settingsBilling: true,
  // Phase 18+ — surfaces the customer-facing "Skills" tab on AgentDetail.
  // Skills assigned by Oryon staff are always executed; this flag only
  // governs whether the customer sees them in the UI.
  agentSkills: true,
  // Resumo contextual gerado por IA no contato (aiSummary, painPoints,
  // nextBestAction). Card "Contexto da IA" no topo da Visão Geral do
  // contato, com botão para gerar/regenerar manualmente. Desligado para
  // economizar tokens enquanto a feature não está sendo usada
  // ativamente. A geração em si (este botão e os gatilhos automáticos do
  // backend) obedece à opção da empresa em Configurações › Perfil com IA
  // (`organizations.aiContactProfileEnabled`, desligada por padrão).
  aiContextCard: false,
  // Botão "Perguntar à IA" / "Perguntar →" nos cards de Insights da IA.
  // Aparece em três lugares: Home (linha de insights), Dashboard
  // (AiInsightsSection) e CRM/Contatos (ContactsStatsBar). Quando false,
  // o insight continua sendo exibido mas o CTA que abre o Copilot some.
  aiInsightsAskButton: false,
  // Card "Insights da IA" no topo da página de CRM/Contatos
  // (ContactsStatsBar) — chama generateCRMInsights() na montagem e gasta
  // tokens. Quando false: o card some, a chamada de API é evitada por
  // completo, e o espaço liberado (col-span-2) passa a hospedar a busca +
  // filtros. Reativar = trocar para true (o card volta e a faixa de
  // filtros separada reaparece). Mesmo padrão reativável do aiContextCard.
  crmAiInsights: false,
  // Seção "Insights da IA" no Dashboard (AiInsightsSection, entre o KpiGrid e
  // os gráficos) — chama generateDashboardInsights() na montagem e gasta
  // tokens. Quando false: a seção não é montada, então nenhuma chamada de API
  // acontece e o layout colapsa naturalmente. Reativar = trocar para true.
  // Mesmo padrão reativável do crmAiInsights / aiContextCard.
  dashboardAiInsights: false,
  // Card "Insights da Oryon AI" na Home — chamava generateInsights() (Haiku no
  // agent-server) a cada abertura da Home e a cada "Atualizar". Desligado a
  // pedido do PO (29/09): o texto saía em tom de ordem e o custo não se pagava.
  // Quando false: o card não é montado, então NENHUMA chamada de API acontece.
  // Reativar = trocar para true (rever antes a instrução em insights.ts, SCRUM-1161 H6).
  homeAiInsights: false,
  // Painel "Análise de Conversão IA" no sidebar de contato dentro de uma
  // conversa (botão "Analisar conversa com IA" + telas de resultado).
  // Quando false, o painel inteiro fica oculto — análises já feitas também
  // não aparecem para evitar UI inconsistente.
  conversionAnalysisPanel: false,
  // Seção "Funis" no painel do contato dentro de Conversas
  // (ContactPanelDeals). Ficou `false` enquanto múltiplos pipelines
  // (SCRUM-285 / épico SCRUM-809) não rodavam em produção — condição que
  // o épico SCRUM-922 encerra: é ele que entrega o módulo. Ligada.
  // A seção continua se escondendo sozinha quando o contato não tem
  // registro nenhum; esta flag é o interruptor de rollback, não a regra
  // de exibição.
  contactPanelDeals: true,
  // Página dedicada de perfil do contato (/contacts/:id) — Customer 360.
  // Quando false: a rota redireciona para o drawer (/contacts?contact=<id>)
  // e o botão "Expandir" do drawer some. O drawer continua funcionando
  // normalmente em ambos os estados (quick-view e página coexistem).
  contactProfilePage: true,
  // Seção "Oryon" do sidebar (Skills, Agentes cross-tenant, Auditoria,
  // AI Observability, AI Executions). Quando false, a seção inteira some
  // do menu lateral, mas as rotas continuam acessíveis via URL direta
  // (mesmo padrão das outras feature flags).
  oryonStaffSidebar: true,
  // Funis de PROCESSO (Modelo B §4.2) como opção na CRIAÇÃO de funil.
  //
  // `false` esconde só a escolha: o cartão "Processo" some do campo "Tipo" em
  // CreatePipelineModal e todo funil novo nasce `sales`. NÃO esconde o que já
  // existe — os funis de processo do tenant continuam abrindo, operáveis, com
  // o vocabulário deles ("registro", Concluído/Cancelado), porque os ramos que
  // leem `pipelineKindOf()` seguem intactos. Esconder os existentes órfãos os
  // registros abertos e é uma decisão separada, com migração antes.
  //
  // Reativar = trocar para `true`. Uma linha.
  processPipelines: false,
  // Conectores self-service (SCRUM-1071). D12 (release 2026-09-29): o código
  // entra na release escondido — some o item de Configurações, a URL direta
  // volta, a seção "Conectores"/"Servidores MCP" some da aba Skills e o link
  // de staff sai do menu. O agent-server responde 404 nas mesmas rotas com
  // FF_CONNECTORS_SELF_SERVICE desligada. Ligar só depois dos itens de
  // segurança da T6 (segredos cifrados, teto do motor de rascunho, SSRF,
  // tenantPlan, piloto do Feegow).
  connectorsSelfService: false,
  // D8 (release 2026-09-29) — abas do relatório de campanha sem fonte de
  // dados (Conversões, Churn, Atribuição, Conversas por campanha, linha do
  // tempo de engajamento e a análise da IA sobre esses números). O backend
  // não calcula nada disso: com a flag desligada as abas somem em vez de
  // mostrar zero. Religar só quando existir fonte.
  campaignReportLegacyTabs: false,
} as const

/**
 * Teste local de ponta a ponta (PO 01/10): `VITE_FLAGS_TODAS=true` no
 * `.env.local` liga TODAS as flags de tela acima — mas só no servidor de
 * desenvolvimento (`import.meta.env.DEV`). Em build (homologação/produção) a
 * variável é ignorada e valem os valores de `FLAGS_BASE`.
 */
// Nos testes (Vitest roda em modo dev) a chave é ignorada: o resultado não pode
// depender do .env.local de quem roda a suíte.
const FLAGS_TODAS = import.meta.env.DEV && import.meta.env.MODE !== 'test' && import.meta.env.VITE_FLAGS_TODAS === 'true'

export const FEATURE_FLAGS: Record<keyof typeof FLAGS_BASE, boolean> = FLAGS_TODAS
  ? (Object.fromEntries(Object.keys(FLAGS_BASE).map((k) => [k, true])) as Record<keyof typeof FLAGS_BASE, boolean>)
  : FLAGS_BASE

export type FeatureFlag = keyof typeof FLAGS_BASE

/**
 * Revisão 02/10: a lista de e-mails de beta testers saía no pacote que a
 * landing baixa (dado pessoal exposto) e não liberava nada (nenhuma flag
 * estava sob ela). Acesso antecipado, quando voltar, é flag do TENANT no
 * backend — nunca lista no frontend. `userEmail` fica na assinatura para não
 * mexer nos chamadores.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const isFeatureVisible = (flag: FeatureFlag, _userEmail?: string | null): boolean => FEATURE_FLAGS[flag]

// Order matters: more specific prefixes (e.g. /settings/billing) must come
// before broader ones (/settings) — first match wins.
const ROUTE_FLAGS: Array<[string, FeatureFlag]> = [
  ['/home', 'home'],
  ['/dashboard', 'dashboard'],
  ['/conversations', 'conversations'],
  ['/contacts', 'contacts'],
  ['/team', 'nexus'],
  ['/campaigns', 'campaigns'],
  ['/marketing', 'marketing'],
  ['/automations', 'automations'],
  ['/agents', 'agents'],
  ['/copilot', 'copilot'],
  ['/settings/ad-accounts', 'settingsAdAccounts'],
  ['/settings/vertical', 'settingsVertical'],
  ['/settings/billing', 'settingsBilling'],
  ['/settings/connectors', 'connectorsSelfService'],
  ['/admin/connectors', 'connectorsSelfService'],
  ['/admin/connector-requests', 'connectorsSelfService'],
  ['/settings', 'settings'],
]

export const isRouteVisible = (href: string, userEmail?: string | null): boolean => {
  const match = ROUTE_FLAGS.find(
    ([prefix]) => href === prefix || href.startsWith(prefix + '/'),
  )
  return match ? isFeatureVisible(match[1], userEmail) : true
}

// ── Feature flags por TENANT (backend) ───────────────────────────────────────
// Diferente das `FEATURE_FLAGS` acima (constantes de build), estas vêm do
// backend por tenant: `GET /auth/me` devolve `featureFlags: string[]` com as
// chaves ligadas em `tenant_feature_flags` (SCRUM-498). Ausência do campo
// (backend sem o módulo) ou da chave = DESLIGADO — o padrão é sempre
// esconder, nunca expor uma superfície que o backend vai responder 403/404.

/** Múltiplos funis de negócio (SCRUM-285 / épico SCRUM-809). */
export const TENANT_FLAG_MULTI_PIPELINE = 'FF_MULTI_PIPELINE'

/** `true` só quando o backend listou `FF_MULTI_PIPELINE` para o tenant. */
export function multiPipelineEnabled(featureFlags?: readonly string[] | null): boolean {
  return featureFlags?.includes(TENANT_FLAG_MULTI_PIPELINE) ?? false
}

/** Retomadas / "Planos de ação" (07/11): ligadas por unidade, pela Oryon. */
export const TENANT_FLAG_RETOMADAS = 'FF_RETOMADAS'

/** `true` só quando o backend listou `FF_RETOMADAS` para o tenant. */
export function retomadasEnabled(featureFlags?: readonly string[] | null): boolean {
  return featureFlags?.includes(TENANT_FLAG_RETOMADAS) ?? false
}

/**
 * Cobrança fora do Oryon (PO, 12/10 — SCRUM-1161): clientes com modelo de
 * cobrança próprio não veem o consumo de créditos nem "Plano & faturamento".
 * Só esconde as telas — a IA desses tenants segue liberada pela assinatura
 * ilimitada (`creditsTotal` NULL), e o consumo continua registrado.
 * Ao contrário dos demais flags, ligar ESCONDE: sem a linha, nada muda.
 */
export const TENANT_FLAG_OCULTAR_COBRANCA = 'FF_OCULTAR_COBRANCA'

/** `true` quando o backend listou `FF_OCULTAR_COBRANCA` para o tenant. */
export function cobrancaOcultaPara(featureFlags?: readonly string[] | null): boolean {
  return featureFlags?.includes(TENANT_FLAG_OCULTAR_COBRANCA) ?? false
}

/** API pública v1 (SCRUM-1216) — ligada pela Oryon (super_admin) por tenant. */
export const TENANT_FLAG_PUBLIC_API = 'FF_PUBLIC_API'

/** `true` só quando o backend listou `FF_PUBLIC_API` para o tenant. */
export function publicApiEnabled(featureFlags?: readonly string[] | null): boolean {
  return featureFlags?.includes(TENANT_FLAG_PUBLIC_API) ?? false
}

/**
 * Suporte integrado (épico SCRUM-1376): chamados dentro do Oryon — painel na
 * conversa, página Suporte, "Falar com o suporte". Sem a chave, nada do
 * recurso aparece (o backend responde 404 nas rotas `/support`).
 */
export const TENANT_FLAG_SUPPORT_TICKETS = 'FF_SUPPORT_TICKETS'

/** `true` só quando o backend listou `FF_SUPPORT_TICKETS` para o tenant. */
export function suporteLigadoPara(featureFlags?: readonly string[] | null): boolean {
  return featureFlags?.includes(TENANT_FLAG_SUPPORT_TICKETS) ?? false
}
