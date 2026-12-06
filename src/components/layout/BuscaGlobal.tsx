// ─── Busca global da plataforma (a paleta do "/") ───────────────────────────
//
// Índice de páginas, ações e seções de Configurações, com os mesmos filtros de papel,
// módulo e flag. Mora no topo da lateral (a barra superior saiu em 06/12/2026).

import { SidebarLink } from '@/components/ui/sidebar'
import { useState, useEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Search, Sparkles, Home, MessageSquare, BarChart3, Users, Send, Megaphone, Workflow, Bot, MessagesSquare, Settings, Building2, Smartphone, CreditCard, X, Tag, Clock, Filter, Download, PlusCircle, ArrowRight, ChevronRight, LayoutGrid, KanbanSquare, FileText, Inbox, Globe, Users2, BellRing, Plug, KeyRound, BookOpen, Palette,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/utils'
import { isRouteVisible } from '@/config/featureFlags'
import { papelAlcancaSecao } from '@/components/settings/SettingsLayout'
import { useModuleAccess } from '@/hooks/useAccountState'
import { moduleForPath } from '@/lib/billingModules'
import { useFeatureVisibility } from '@/hooks/useFeatureVisibility'
import { rotaPermitida } from '@/lib/rotasPorPapel'
import { useMultiPipeline } from '@/hooks/useMultiPipeline'
import { useCobrancaOculta } from '@/hooks/useCobrancaOculta'
import { NOME_DO_COPILOTO } from '@/components/copiloto/nome'
// ── Search index ───────────────────────────────────────────────────────────────

type SearchItemType = 'page' | 'action' | 'settings'

type SearchItem = {
  type: SearchItemType
  label: string
  description: string
  href: string
  Icon: React.ComponentType<{ className?: string }>
  keywords?: string[]
}

// `as SearchItem[]` is here because TS narrows the literal `type: 'page'` away
// when the array contains 80+ heterogeneous entries — cheap to keep the
// runtime shape correct since SearchItemType is a closed union of 3 values.
const SEARCH_INDEX = ([
  // ── Páginas principais
  { type: 'page', label: 'Home', description: 'Visão geral e atalhos rápidos', href: '/home', Icon: Home, keywords: ['início', 'painel', 'overview'] },
  { type: 'page', label: 'Conversas', description: 'Atendimento via WhatsApp', href: '/conversations', Icon: MessageSquare, keywords: ['whatsapp', 'chat', 'atendimento', 'mensagens'] },
  { type: 'page', label: 'Dashboard', description: 'Fila ao vivo, equipe e relatórios', href: '/dashboard', Icon: BarChart3, keywords: ['relatórios', 'fila', 'painel', 'métricas', 'relatório', 'gráfico', 'dados', 'análise'] },
  { type: 'page', label: 'Contatos', description: 'CRM e situação dos contatos', href: '/contacts', Icon: Users, keywords: ['crm', 'leads', 'clientes', 'base'] },
  // 'pipeline'/'kanban'/'funil' migraram de Contatos para cá junto com a tela
  // (D2 · SCRUM-935): quem busca por essas palavras quer o quadro, e ele não
  // mora mais em /contacts.
  { type: 'page', label: 'Funis', description: 'Quadro de negócios por etapa', href: '/pipelines', Icon: KanbanSquare, keywords: ['funil', 'pipeline', 'kanban', 'board', 'negócios', 'quadro'] },
  { type: 'page', label: 'Disparos', description: 'Campanhas de mensagens em massa', href: '/campaigns', Icon: Send, keywords: ['campanhas', 'broadcast', 'envio', 'massa'] },
  { type: 'page', label: 'Marketing', description: 'Meta Ads e funil de conversão', href: '/marketing', Icon: Megaphone, keywords: ['meta', 'ads', 'facebook', 'instagram', 'funil', 'tráfego'] },
  { type: 'page', label: 'Automações', description: 'Fluxos e regras automáticas', href: '/automations', Icon: Workflow, keywords: ['fluxo', 'regras', 'bot', 'trigger', 'automático'] },
  { type: 'page', label: 'Agentes IA', description: 'Assistentes autônomos com IA', href: '/agents', Icon: Bot, keywords: ['ia', 'inteligência', 'artificial', 'assistente', 'agente'] },
  { type: 'page', label: NOME_DO_COPILOTO, description: 'Análise e ação com IA', href: '/copilot', Icon: Sparkles, keywords: ['oryon', 'ai', 'copiloto', 'análise'] },
  { type: 'page', label: 'Nexus', description: 'Chat interno da equipe', href: '/team', Icon: MessagesSquare, keywords: ['time', 'equipe', 'interno', 'chat', 'colaboração'] },

  // ── Ações em Conversas
  { type: 'action', label: 'Conversas abertas', description: 'Filtrar por status: Abertas', href: '/conversations', Icon: Inbox, keywords: ['aberta', 'open', 'filtro'] },
  { type: 'action', label: 'Conversas pendentes', description: 'Filtrar por status: Pendentes', href: '/conversations', Icon: Clock, keywords: ['pendente', 'waiting', 'filtro'] },
  { type: 'action', label: 'Conversas resolvidas', description: 'Filtrar por status: Resolvidas', href: '/conversations', Icon: Filter, keywords: ['resolvida', 'fechada', 'filtro'] },
  { type: 'action', label: 'Minhas conversas', description: 'Conversas atribuídas a mim', href: '/conversations', Icon: MessageSquare, keywords: ['minhas', 'atribuída', 'eu'] },

  // ── Ações em Contatos
  { type: 'action', label: 'Novo contato', description: 'Criar um contato manualmente', href: '/contacts', Icon: PlusCircle, keywords: ['criar', 'adicionar', 'novo', 'lead'] },
  { type: 'action', label: 'Importar contatos', description: 'Importar via CSV ou planilha', href: '/contacts', Icon: Download, keywords: ['importar', 'csv', 'planilha', 'upload'] },
  // As duas ações de 'vista' (lista × kanban) saíram: o segmented control que
  // as ligava não existe mais em /contacts — a lista é a única vista, e o
  // quadro virou /pipelines. Levavam a /contacts e não faziam nada.
  { type: 'action', label: 'Segmentos de contatos', description: 'Criar segmentos e grupos', href: '/contacts', Icon: Users2, keywords: ['segmento', 'grupo', 'filtro'] },

  // ── Ações em Disparos
  { type: 'action', label: 'Novo disparo', description: 'Criar nova campanha de mensagens', href: '/campaigns', Icon: PlusCircle, keywords: ['criar', 'nova', 'campanha'] },
  { type: 'action', label: 'Templates de mensagem', description: 'Gerenciar templates aprovados', href: '/campaigns', Icon: FileText, keywords: ['template', 'modelo', 'hsm', 'mensagem'] },
  { type: 'action', label: 'Histórico de campanhas', description: 'Ver campanhas enviadas', href: '/campaigns', Icon: Clock, keywords: ['histórico', 'enviadas', 'passadas'] },

  // ── Ações em Automações
  { type: 'action', label: 'Nova automação', description: 'Criar um fluxo automático', href: '/automations', Icon: PlusCircle, keywords: ['criar', 'novo', 'fluxo'] },
  { type: 'action', label: 'Galeria de automações', description: 'Modelos prontos para usar', href: '/automations', Icon: LayoutGrid, keywords: ['galeria', 'templates', 'modelos'] },

  // ── Ações em Agentes IA
  { type: 'action', label: 'Criar agente IA', description: 'Configurar novo agente autônomo', href: '/agents', Icon: PlusCircle, keywords: ['criar', 'novo', 'agente'] },
  { type: 'action', label: 'Construtor de agentes', description: 'Wizard de criação de agentes', href: '/agents', Icon: Bot, keywords: ['wizard', 'builder', 'construtor'] },

  // ── Ações em Marketing
  { type: 'action', label: 'Meta Ads', description: 'Gestão de anúncios no Facebook/Instagram', href: '/marketing', Icon: Globe, keywords: ['anúncios', 'ads', 'facebook', 'instagram'] },
  { type: 'action', label: 'Funil de marketing', description: 'Visualizar funil de atribuição', href: '/marketing', Icon: BarChart3, keywords: ['funil', 'atribuição', 'conversão'] },

  // ── Ações no Copilot
  { type: 'action', label: 'Conversas do Copiloto', description: 'Histórico de conversas com o Copiloto', href: '/copilot', Icon: BookOpen, keywords: ['sessões', 'histórico', 'conversas'] },

  // ── Dashboard
  { type: 'action', label: 'Relatório de agentes', description: 'Performance por atendente', href: '/dashboard', Icon: Users, keywords: ['agentes', 'atendentes', 'performance'] },
  { type: 'action', label: 'Métricas de conversas', description: 'Volume, tempo de resposta e CSAT', href: '/dashboard', Icon: BarChart3, keywords: ['volume', 'csat', 'tempo', 'resposta'] },

  // ── Configurações
  // Todo href aqui precisa ser uma seção real de /settings (VALID_SECTIONS em
  // SettingsPage): antes /settings/team, /whatsapp, /hours e /integrations não
  // existiam e caíam calados na primeira seção. Teste: BuscaGlobal.searchSettings.test.
  { type: 'settings', label: 'Minha conta', description: 'Perfil pessoal e senha', href: '/settings/account', Icon: Settings, keywords: ['perfil', 'senha', 'conta', 'pessoal'] },

  { type: 'settings', label: 'Usuários', description: 'Membros da equipe e papéis', href: '/settings/agents', Icon: Users, keywords: ['membros', 'usuários', 'permissões', 'funções', 'setores', 'departamentos', 'grupos', 'times'] },
  { type: 'settings', label: 'Setores', description: 'Equipes, linha de atendimento e acesso a funis', href: '/settings/departments', Icon: Users2, keywords: ['setores', 'departamentos', 'grupos', 'times'] },
  { type: 'settings', label: 'Respostas rápidas', description: 'Atalhos de texto para as conversas', href: '/settings/quick-replies', Icon: MessagesSquare, keywords: ['atalho', 'resposta pronta', 'modelo de texto', 'barra'] },
  { type: 'settings', label: 'Números WhatsApp', description: 'Linha conectada e agente de IA', href: '/settings/numbers', Icon: Smartphone, keywords: ['numero', 'numeros', 'waba', 'meta', 'business', 'telefone', 'chip', 'conectar'] },
  { type: 'settings', label: 'Plano e cobrança', description: 'Assinatura, limites e faturas', href: '/settings/billing', Icon: CreditCard, keywords: ['plano', 'fatura', 'assinatura', 'pagamento', 'upgrade', 'limite', 'mensalidade'] },
  { type: 'settings', label: 'Etiquetas', description: 'Gerenciar tags de conversas', href: '/settings/tags', Icon: Tag, keywords: ['tags', 'etiquetas', 'labels', 'marcadores'] },
  { type: 'settings', label: 'Notificações', description: 'Preferências de alertas', href: '/settings/notifications', Icon: BellRing, keywords: ['alertas', 'avisos', 'push', 'email'] },
  { type: 'settings', label: 'Chaves de API', description: 'Chaves da API pública para n8n, ERP e site', href: '/settings/api-keys', Icon: KeyRound, keywords: ['api', 'chave', 'token', 'n8n', 'zapier', 'integracao', 'desenvolvedor'] },
  { type: 'settings', label: 'Conectores', description: 'Integrações com sistemas externos', href: '/settings/connectors', Icon: Plug, keywords: ['webhook', 'api', 'zapier', 'n8n', 'integracao', 'conectar', 'externo'] },
  { type: 'settings', label: 'Perfil da empresa', description: 'Nome e e-mail de contato da organização', href: '/settings/company', Icon: Building2, keywords: ['empresa', 'organizacao', 'cnpj', 'logo', 'setores', 'departamentos', 'nome'] },
  { type: 'settings', label: 'Identidade visual', description: 'Logo, cores e rodapé dos documentos do Copiloto', href: '/settings/brand', Icon: Palette, keywords: ['marca', 'logo', 'cores', 'identidade', 'fonte', 'rodapé', 'relatório', 'pdf'] },
] as SearchItem[])

// ── Notification types ─────────────────────────────────────────────────────────
//
// Phase 20: maps EACH backend notification type to a specific lucide icon.
// Previously we only had a coarse 5-bucket mapping that ALWAYS fell through
// to 'system' (since backend types don't match the bucket keys), making
// every row show a yellow warning icon. Fixed here by using the real type
// strings as keys and falling back to a neutral Bell for unknown types.


// ── Helpers ────────────────────────────────────────────────────────────────────

const TYPE_LABEL: Record<SearchItemType, string> = {
  page: 'Páginas',
  action: 'Ações',
  settings: 'Configurações',
}

const TYPE_ORDER: SearchItemType[] = ['page', 'action', 'settings']

// Remove diacritics so "numeros" matches "números", "setores" matches, etc.
function norm(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function highlightText(text: string, query: string) {
  if (!query) return <>{text}</>
  const nText = norm(text)
  const nQuery = norm(query)
  const idx = nText.indexOf(nQuery)
  if (idx === -1) return <>{text}</>
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-brand-600/20 text-brand-300 rounded-[6px] not-italic font-semibold">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length)}
    </>
  )
}

function scoreItem(item: SearchItem, q: string): number {
  const ql    = norm(q)
  const label = norm(item.label)
  const desc  = norm(item.description)
  const kws   = norm((item.keywords ?? []).join(' '))
  if (label.startsWith(ql)) return 3
  if (label.includes(ql))   return 2
  if (desc.includes(ql) || kws.includes(ql)) return 1
  return 0
}

// ── Inline search dropdown ─────────────────────────────────────────────────────

function SearchDropdown({
  query,
  activeIndex,
  onSelect,
  onHover,
  searchIndex,
}: {
  query: string
  activeIndex: number
  onSelect: (item: SearchItem) => void
  onHover: (flatIdx: number) => void
  searchIndex: SearchItem[]
}) {
  const trimmed = query.trim()

  // Build filtered + scored list
  const scored = searchIndex
    .map((item) => ({ item, score: scoreItem(item, trimmed) }))
    .filter(({ score }) => score > 0 || trimmed === '')
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item)

  // Limit to 10 when filtering, all when empty
  const results = trimmed ? scored.slice(0, 10) : searchIndex.slice(0, 8)

  // Group by type, in fixed order
  const groups = TYPE_ORDER
    .map((type) => ({ type, items: results.filter((i) => i.type === type) }))
    .filter(({ items }) => items.length > 0)

  // Flat index for keyboard navigation
  let flatCounter = 0
  const flatItems: SearchItem[] = []
  groups.forEach(({ items }) => items.forEach((i) => flatItems.push(i)))

  // Dropdown is now embedded inside the search overlay (centered modal), so
  // we render it as inline content — no absolute positioning, no own
  // background/border/shadow (the overlay panel already supplies those).
  if (results.length === 0 && trimmed) {
    return (
      <div className="py-4 text-center">
        <p className="text-xs text-surface-500">Nenhum resultado para <strong className="text-surface-300">"{trimmed}"</strong></p>
        <p className="text-2xs text-surface-600 mt-1">Tente buscar contatos diretamente na página de Contatos</p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden">
      {!trimmed && (
        <div className="px-3 pt-2.5 pb-1">
          <span className="text-2xs font-semibold text-surface-500 uppercase tracking-widest">
            Sugestões
          </span>
        </div>
      )}

      <div className="max-h-72 overflow-y-auto pb-1">
        {groups.map(({ type, items }) => (
          <div key={type}>
            {trimmed && (
              <div className="px-3 pt-2.5 pb-1 first:pt-2">
                <span className="text-2xs font-semibold text-surface-500 uppercase tracking-widest">
                  {TYPE_LABEL[type]}
                </span>
              </div>
            )}
            {items.map((item) => {
              const flatIdx = flatCounter++
              const isActive = flatIdx === activeIndex
              const Icon = item.Icon
              return (
                <button
                  key={`${item.href}-${item.label}`}
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); onSelect(item) }}
                  onMouseEnter={() => onHover(flatIdx)}
                  className={cn(
                    'w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors',
                    isActive ? 'bg-surface-800' : 'hover:bg-[var(--rowhover)]',
                  )}
                >
                  <div className={cn(
                    'w-6 h-6 rounded-[6px] flex items-center justify-center flex-shrink-0',
                    type === 'page'     ? 'bg-brand-600/10 text-brand-400' :
                    type === 'action'   ? 'bg-surface-700 text-surface-400' :
                                         'bg-surface-700 text-surface-500',
                  )}>
                    <Icon className="w-3 h-3" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-surface-100 leading-none mb-0.5">
                      {highlightText(item.label, trimmed)}
                    </p>
                    <p className="text-2xs text-surface-500 truncate leading-none">
                      {highlightText(item.description, trimmed)}
                    </p>
                  </div>
                  {isActive && <ChevronRight className="w-3 h-3 text-surface-500 flex-shrink-0" />}
                </button>
              )
            })}
          </div>
        ))}

        {/* Contact search fallback */}
        {trimmed && (
          <div className="border-t border-surface-700 mt-1 pt-1">
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); onHover(flatItems.length) }}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors',
                activeIndex === flatItems.length ? 'bg-surface-800' : 'hover:bg-[var(--rowhover)]',
              )}
              onMouseEnter={() => onHover(flatItems.length)}
            >
              <div className="w-6 h-6 rounded-[6px] bg-surface-700 flex items-center justify-center flex-shrink-0">
                <Users className="w-3 h-3 text-surface-400" />
              </div>
              <p className="text-xs text-surface-300 flex-1 min-w-0 truncate">
                Buscar <strong className="text-surface-100">"{trimmed}"</strong> em Contatos
              </p>
              <ArrowRight className="w-3 h-3 text-surface-500 flex-shrink-0" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}


// ── Busca global ───────────────────────────────────────────────────────────────
//
// Item "Buscar" no topo da lateral (06/12/2026: a barra superior saiu). Mesma paleta,
// mesmo índice e o mesmo atalho "/" de quando morava na barra.

export function BuscaGlobal() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { userEmail } = useFeatureVisibility()
  const multiPipeline = useMultiPipeline()
  const cobrancaOculta = useCobrancaOculta()

  // SCRUM-1210: módulo não contratado também some da busca/paleta.
  const moduleAllowed = useModuleAccess()
  const visibleSearchIndex = useMemo(
    () => SEARCH_INDEX.filter((item) => {
      const moduleKey = moduleForPath(item.href)
      if (moduleKey && !moduleAllowed(moduleKey)) return false
      return isRouteVisible(item.href, userEmail)
        && rotaPermitida(item.href, { role: user?.role, multiPipeline })
        // Revisão 02/10: a busca não oferece seção de Configurações que o papel não abre.
        && (item.type !== 'settings' || !user?.role || papelAlcancaSecao(item.href.replace('/settings/', ''), user.role))
        // FF_OCULTAR_COBRANCA (PO 12/10): sem atalho para "Plano e cobrança".
        && !(cobrancaOculta && item.href === '/settings/billing')
    }),
    [userEmail, user?.role, multiPipeline, cobrancaOculta, moduleAllowed],
  )

  const [query, setQuery] = useState('')
  const [aberta, setAberta] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  // "/" abre a paleta, menos quando a pessoa está digitando num campo.
  useEffect(() => {
    if (aberta) return
    const handler = (e: KeyboardEvent) => {
      if (e.key !== '/') return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      e.preventDefault()
      setAberta(true)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [aberta])

  // Com a paleta aberta, a página de baixo não rola.
  useEffect(() => {
    if (!aberta) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [aberta])

  const flatItems: SearchItem[] = useMemo(() => {
    const trimmed = query.trim()
    const scored = visibleSearchIndex
      .map((item) => ({ item, score: scoreItem(item, trimmed) }))
      .filter(({ score }) => score > 0 || trimmed === '')
      .sort((a, b) => b.score - a.score)
      .map(({ item }) => item)
    return trimmed ? scored.slice(0, 10) : visibleSearchIndex.slice(0, 8)
  }, [query, visibleSearchIndex])
  // Com texto, a última linha é "buscar em Contatos".
  const totalNav = query.trim() ? flatItems.length + 1 : flatItems.length

  const fechar = () => { setAberta(false); setQuery(''); setActiveIdx(0) }
  const handleSelect = (item: SearchItem) => { navigate(item.href); fechar() }
  const handleContactSearch = (q: string) => { navigate(`/contacts?search=${encodeURIComponent(q)}`); fechar() }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      fechar()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(i + 1, totalNav - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const trimmed = query.trim()
      if (activeIdx === flatItems.length && flatItems.length > 0 && trimmed) handleContactSearch(trimmed)
      else if (flatItems[activeIdx]) handleSelect(flatItems[activeIdx])
    }
  }

  return (
    <>
      <SidebarLink
        icon={<Search className="w-[16.5px] h-[16.5px]" />}
        label="Buscar"
        atalho="/"
        abre="dialog"
        aberto={aberta}
        onClick={() => setAberta(true)}
      />
      {/* Portal: cobre a janela inteira mesmo com ancestral com transform/filter. */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {aberta && (
            <motion.div
              className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[15vh]"
              onClick={fechar}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12, ease: 'easeOut' }}
            >
              <div className="absolute inset-0 bg-[var(--color-scrim-soft)]" />
              <motion.div
                role="dialog"
                aria-label="Buscar"
                className="relative z-10 w-full max-w-xl bg-surface-900 overlay-frame border rounded-[10px] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
              >
                <div className="flex items-center gap-2 px-4 py-3 border-b border-surface-700">
                  <Search className="w-4 h-4 text-surface-500 flex-shrink-0" />
                  <input
                    ref={inputRef}
                    autoFocus
                    type="text"
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setActiveIdx(0) }}
                    onKeyDown={handleKeyDown}
                    placeholder="Buscar páginas, ações, configurações..."
                    aria-label="Buscar páginas, ações e configurações"
                    className="flex-1 bg-transparent text-sm text-surface-100 placeholder-surface-500 outline-none min-w-0"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => { setQuery(''); setActiveIdx(0); inputRef.current?.focus() }}
                      title="Limpar"
                      aria-label="Limpar busca"
                      className="text-surface-500 hover:text-surface-300 transition-colors flex-shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={fechar}
                    title="Fechar"
                    className="text-2xs text-surface-500 hover:text-surface-300 px-1.5 py-0.5 rounded border border-surface-700"
                  >
                    Esc
                  </button>
                </div>
                <div className="relative">
                  <SearchDropdown
                    query={query}
                    activeIndex={activeIdx}
                    onSelect={handleSelect}
                    onHover={setActiveIdx}
                    searchIndex={visibleSearchIndex}
                  />
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
