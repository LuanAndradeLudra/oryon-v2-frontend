import { isOwnerTier } from '@/lib/roleHelpers'
import { useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'

import { SettingsLayout, firstVisibleSection, MULTI_PIPELINE_SECTIONS, papelAlcancaSecao } from '@/components/settings/SettingsLayout'
import { useMultiPipeline } from '@/hooks/useMultiPipeline'
import { useCobrancaOculta } from '@/hooks/useCobrancaOculta'
import { guardaDaCobranca, useUsoDoContrato } from '@/hooks/useUsoDoContrato'
import { destinoDeVolta, preservarVolta } from '@/lib/voltarPara'
import { DesktopRecommendedBanner } from '@/components/common/DesktopRecommendedBanner'
import { useDesktopRecommendedBanner } from '@/hooks/useDesktopRecommendedBanner'
import { MobileFeatureGate } from '@/components/common/MobileFeatureGate'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { billingSettingsEnabled } from '@/lib/billingLinks'
import { useFeatureVisibility } from '@/hooks/useFeatureVisibility'

// Sections
import { CompanyProfile }   from '@/components/settings/sections/CompanyProfile'
import { MyAccount }        from '@/components/settings/sections/MyAccount'
import { AgentManagement }  from '@/components/settings/sections/AgentManagement'
import { Departments }      from '@/components/settings/sections/Departments'
import { WhatsAppNumbers }  from '@/components/settings/sections/WhatsAppNumbers'
import { WhatsAppHealth }   from '@/components/settings/sections/WhatsAppHealth'
import { WhatsAppBusinessProfile } from '@/components/settings/sections/WhatsAppBusinessProfile'
import { QuickReplies }     from '@/components/settings/sections/QuickReplies'
import { TagsSettings }     from '@/components/settings/sections/TagsSettings'
import { BillingPlan }      from '@/components/settings/sections/BillingPlan'
import { SecuritySettings } from '@/components/settings/sections/SecuritySettings'
import { AdAccountsSettings }  from '@/components/settings/sections/AdAccountsSettings'
import { VerticalSettings }    from '@/components/settings/sections/VerticalSettings'
import { CompanyBrain }        from '@/components/settings/sections/CompanyBrain'
import { CopilotInstrucoes }   from '@/components/settings/sections/CopilotInstrucoes'
import { PerfilComIa }         from '@/components/settings/sections/PerfilComIa'
import { IdentidadeVisual }    from '@/components/settings/sections/IdentidadeVisual'
import { Notifications }       from '@/components/settings/sections/Notifications'
import { AvisosDoCopiloto } from '@/components/settings/sections/AvisosDoCopiloto'
import { AuditTrail }          from '@/components/settings/sections/AuditTrail'
import { ProductsManager }     from '@/components/settings/sections/crm/ProductsManager'
import { PractitionersManager } from '@/components/settings/sections/crm/PractitionersManager'
import { PipelineRoutingSettings } from '@/components/settings/sections/crm/PipelineRoutingSettings'
import { FunnelsSettings } from '@/components/settings/sections/crm/FunnelsSettings'
import { ContactStagesSettings } from '@/components/settings/sections/crm/ContactStagesSettings'
import { CustomFieldsManager } from '@/components/settings/sections/crm/CustomFieldsManager'
import { ConnectorsSettings } from '@/components/settings/sections/ConnectorsSettings'
import { ApiKeysSettings } from '@/components/settings/sections/ApiKeysSettings'
import { InactivitySettings } from '@/components/settings/sections/InactivitySettings'
import { AplicativosExternosSettings } from '@/components/settings/sections/AplicativosExternosSettings'
import { AplicativosConectadosSettings } from '@/components/settings/sections/AplicativosConectadosSettings'
import { NavegarSePresente } from '@/components/navegacao/NavegarSePresente'
const VALID_SECTIONS = [
  'account', 'notifications', 'copilot-alerts', 'company', 'company-brain', 'agents', 'departments', 'numbers',
  'whatsapp-health', 'whatsapp-profile',
  'quick-replies', 'tags', 'billing', 'security', 'ad-accounts', 'vertical',
  'audit', 'crm-products', 'crm-practitioners', 'stages', 'pipeline-stages', 'pipeline-routing',
  // Campos personalizados: o componente e a API (`/settings/custom-fields`)
  // existiam, mas a única referência ao editor era um drawer sem gatilho —
  // não havia NENHUMA forma de configurar campos pela interface. Ganha rota
  // canônica aqui, junto do resto do CRM.
  'custom-fields',
  // Redesign 2026-09-14 (SCRUM-1071): hub de conectores — instala a
  // credencial 1x por tenant aqui; qual agente usa é um toggle na aba
  // Skills de cada agente, não mais um formulário duplicado por agente.
  'connectors',
  // SCRUM-1253 (11/10): instruções do Copilot para todos os papéis.
  'copilot',
  // SCRUM-1219: chaves da API pública v1 (admin ou dono; o gate do flag
  // FF_PUBLIC_API fica dentro da tela, que explica como pedir a liberação).
  'api-keys',
  // Auditoria do Dashboard (12/11): encerramento por inatividade (admin).
  'inactivity',
  // ORY-98: aplicativos de IA externos (política do workspace, admin) e as conexões (todos).
  'external-apps',
  'connected-apps',
  // Política de Privacidade (A2): perfil do contato por IA, opção da empresa.
  'ai-contact-profile',
  // Kit da marca que o Copiloto usa nos documentos (06/12): todos leem, admin edita.
  'brand',
]

const OWNER_ONLY_SECTIONS = new Set<string>(['billing', 'connectors'])

// Sections soft-warn em mobile: banner discreto sugerindo desktop, sem
// bloquear (usuario pode acessar mas com aviso).
const DESKTOP_FIRST_SECTIONS = new Set([
  'agents', 'quick-replies', 'whatsapp-health',
])

// Sections hard-block em mobile: substitui o conteudo por MobileFeatureGate.
// Sao telas onde o conteudo nem sequer renderiza minimamente bem
// (formularios longos, tabelas largas, integracoes Meta com QR codes etc).
const HARD_BLOCK_SECTIONS = new Set<string>([
  'numbers', 'company-brain', 'billing', 'ad-accounts',
])

const HARD_BLOCK_LABELS: Record<string, { name: string; description: string }> = {
  numbers: {
    name: 'Números WhatsApp',
    description: 'Configurar números WhatsApp envolve QR codes, fluxo Meta Business e tabelas largas. Abra no desktop.',
  },
  'company-brain': {
    name: 'Contexto da IA',
    description: 'O editor de contexto da IA é um formulário longo com seções aninhadas. Ilegível no celular — abra no desktop.',
  },
  billing: {
    name: 'Plano & Faturamento',
    description: 'Tabelas de planos, comparativos e fluxo de pagamento ficam apertados no celular. Abra no desktop.',
  },
  'ad-accounts': {
    name: 'Contas de Anúncios',
    description: 'Integração Meta Ads exige fluxo OAuth e tabela de pixels. Abra no desktop.',
  },
}

const SECTION_COMPONENTS: Record<string, React.ComponentType> = {
  account:          MyAccount,
  notifications:    Notifications,
  'copilot-alerts': AvisosDoCopiloto,
  company:          CompanyProfile,
  'company-brain':  CompanyBrain,
  agents:           AgentManagement,
  departments:      Departments,
  numbers:          WhatsAppNumbers,
  'whatsapp-health': WhatsAppHealth,
  'whatsapp-profile': WhatsAppBusinessProfile,
  'quick-replies':  QuickReplies,
  tags:             TagsSettings,
  billing:          BillingPlan,
  security:         SecuritySettings,
  'ad-accounts':    AdAccountsSettings,
  vertical:         VerticalSettings,
  audit:            AuditTrail,
  'crm-products':   ProductsManager,
  'crm-practitioners': PractitionersManager,
  stages:           ContactStagesSettings,
  'custom-fields':  CustomFieldsManager,
  'pipeline-stages': FunnelsSettings,
  'pipeline-routing': PipelineRoutingSettings,
  connectors:       ConnectorsSettings,
  copilot:          CopilotInstrucoes,
  'api-keys':       ApiKeysSettings,
  inactivity:       InactivitySettings,
  'external-apps':  AplicativosExternosSettings,
  'connected-apps': AplicativosConectadosSettings,
  'ai-contact-profile': PerfilComIa,
  brand:            IdentidadeVisual,
}

export function SettingsPage() {
  const { section } = useParams<{ section: string }>()
  // Use the AuthContext user — it's populated synchronously from the cached
  // session at app boot, so the sidebar role is correct on the very first
  // render. The previous code did its own GET /auth/me in a useEffect, which
  // caused a 1-frame flash where role defaulted to 'admin' before the real
  // 'super_admin' arrived and re-filtered the menu.
  const { user } = useAuth()
  const multiPipeline = useMultiPipeline()
  const cobrancaOculta = useCobrancaOculta()
  const contratoDaConta = useUsoDoContrato()
  const banner = useDesktopRecommendedBanner(`settings/${section}`)
  const isMobile = useIsMobile()
  const navigate = useNavigate()
  const { isFeatureVisible } = useFeatureVisibility()
  const [searchParams] = useSearchParams()
  const volta = destinoDeVolta(searchParams)

  // Settings é superfície de INTENÇÃO, não de browsing: quem entra já sabe o
  // que quer mudar. Sem hub/home — /settings cai direto na primeira seção
  // visível do papel; a sidebar é o mapa permanente e a busca resolve o
  // "achar em segundos". Uma home aqui seria uma segunda navegação (o
  // problema que estamos eliminando).
  // Seções de funil (SCRUM-498): sem o flag, mesmo por URL direta caem na
  // primeira seção visível — o backend não tem os endpoints e a tela
  // ficaria em erro. As demais seções mantêm o padrão "acessível por URL".
  const gatedOut = !!section && MULTI_PIPELINE_SECTIONS.has(section) && !multiPipeline
  if (!section || !VALID_SECTIONS.includes(section) || gatedOut) {
    // Redirecionamentos levam o caminho de volta junto (antes o `voltarPara`
    // se perdia aqui e a faixa "Voltar para…" sumia).
    return <NavegarSePresente to={preservarVolta(`/settings/${firstVisibleSection(user?.role ?? 'admin', { multiPipeline })}`, searchParams)} replace />
  }

  // Esconder o item do menu nao impede ninguem de digitar /settings/billing —
  // e quem ja tinha a tela salva continuaria entrando. Como a tela nao deveria
  // estar habilitada, a URL fecha junto. Mesmo padrao de guarda explicita que
  // o comentario do featureFlags.ts cita para campaigns.
  // CL5 (SCRUM-1200) — mesma fonte dos links de cobrança (billingLinks): com a
  // tela desligada nenhum atalho aponta para cá; a guarda cobre a URL digitada.
  // FF_OCULTAR_COBRANCA (PO 12/10): tenant com cobrança fora do Oryon também não abre.
  // ORY-84: a não ser que tenha contrato fora dos créditos — e, enquanto essa
  // resposta não chega (URL aberta direto), espera em vez de redirecionar.
  // Revisão de 02/12: se a carga FALHOU sem contrato guardado, não dá para saber se a
  // conta tem contrato — a seção abre com o aviso de "não foi possível carregar" (o hook
  // tenta de novo em 30 s) em vez de mandar para Minha conta.
  if (section === 'billing') {
    const guarda = guardaDaCobranca(contratoDaConta, {
      telaLigada: billingSettingsEnabled(user?.email) && !cobrancaOculta,
      telaDoContratoLigada: isFeatureVisible('settingsBilling'),
    })
    if (guarda === 'esperar') return null
    if (guarda === 'sair') return <NavegarSePresente to={preservarVolta('/settings/account', searchParams)} replace />
  }
  // D12 — Conectores escondidos: a URL direta também fecha.
  if (section === 'connectors' && !isFeatureVisible('connectorsSelfService')) {
    return <NavegarSePresente to={preservarVolta(`/settings/${firstVisibleSection(user?.role ?? 'admin', { multiPipeline })}`, searchParams)} replace />
  }
  // ORY-198: a seção do Copilot antigo fecha (o Copiloto novo mostra a memória em "O que sabe").
  if (section === 'copilot') {
    return <NavegarSePresente to={preservarVolta(`/settings/${firstVisibleSection(user?.role ?? 'admin', { multiPipeline })}`, searchParams)} replace />
  }
  if (OWNER_ONLY_SECTIONS.has(section) && !isOwnerTier(user?.role)) {
    return <NavegarSePresente to={preservarVolta('/settings/company', searchParams)} replace />
  }
  // Revisão 02/10: seção de administrador aberta por URL/busca fecha para os demais papéis.
  if (user?.role && !papelAlcancaSecao(section, user.role)) {
    return <NavegarSePresente to={preservarVolta(`/settings/${firstVisibleSection(user.role, { multiPipeline })}`, searchParams)} replace />
  }

  const SectionComponent = SECTION_COMPONENTS[section]
  const showBanner = DESKTOP_FIRST_SECTIONS.has(section) && banner.visible
  const isHardBlocked = isMobile && HARD_BLOCK_SECTIONS.has(section)
  const blockLabel = HARD_BLOCK_LABELS[section]

  return (
    <SettingsLayout currentRole={user?.role ?? 'admin'} multiPipeline={multiPipeline} fullWidth={section === 'connectors'}>
      {/* Faixa de retorno — só aparece para quem chegou de um contexto de
          trabalho (`?voltarPara=`). Quem entrou por Configurações não vê nada:
          ali a tela É o destino, e um "voltar" apontando para lugar nenhum
          seria pior que a ausência dele.

          O endereço de volta carrega `pathname + search` da tela de origem,
          então a volta devolve aba, filtro e seleção — não a rota crua. */}
      {volta && (
        <button
          type="button"
          onClick={() => navigate(volta.para)}
          data-testid="settings-voltar"
          className="inline-flex items-center gap-1.5 mb-4 text-xs font-medium text-surface-400 hover:text-surface-100 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {volta.rotulo}
        </button>
      )}
      {showBanner && (
        <DesktopRecommendedBanner
          visible
          onDismiss={banner.dismiss}
          message="Esta secao tem formularios e tabelas que ficam apertados no celular. Para configurar com tranquilidade, use o desktop."
        />
      )}
      {isHardBlocked && blockLabel ? (
        <MobileFeatureGate
          open
          // Fechar o bloqueio devolve a quem trouxe a pessoa (ou à tela anterior),
          // não a uma seção qualquer.
          onClose={() => (volta ? navigate(volta.para) : navigate(-1))}
          featureName={blockLabel.name}
          description={blockLabel.description}
        />
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={section}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15, ease: 'easeInOut' }}
          >
            <SectionComponent />
          </motion.div>
        </AnimatePresence>
      )}
    </SettingsLayout>
  )
}
