// ─── Menu da conta (avatar na base da lateral) ──────────────────────────────
//
// Perfil, suporte, Configurações (Ctrl/⌘+,), tema, empresa e Sair. Morava na barra superior,
// que saiu em 06/12/2026; a lógica é a mesma, só o gatilho virou uma linha da lateral.

import { useSidebar } from '@/components/ui/sidebar'
import { useState, useEffect, Suspense } from 'react'
import { lazyRoute } from '@/lib/lazyRoute'
import { LimiteDoSuporte } from '@/components/support/LimiteDoSuporte'
import { useNavigate } from 'react-router-dom'
import { LifeBuoy, Settings, ChevronRight, User, LogOut } from 'lucide-react'
import { Kbd } from '@/components/notifications/NotificationItem'
import { useAuth } from '@/contexts/AuthContext'
import { cn, getInitials } from '@/lib/utils'
import { roleLabel } from '@/lib/roleHelpers'
import { isRouteVisible, suporteLigadoPara } from '@/config/featureFlags'
import { papelAlcancaSecao } from '@/components/settings/SettingsLayout'
import { useTheme, type Theme } from '@/hooks/useTheme'
import { Avatar } from '@/components/ui/Avatar'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import api from '@/services/api'
const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
]

/** Avatar do gatilho, no tamanho dos ícones da lateral. Aberto, ganha o anel verde-água (único estado com cor). */
function AvatarDoGatilho({ name, imageUrl, active }: { name: string; imageUrl?: string; active: boolean }) {
  return (
    <span
      className="relative inline-flex flex-shrink-0 w-6 h-6 rounded-full overflow-hidden transition-shadow duration-150"
      // A lateral é sempre escura (nos dois temas): o anel interno usa a cor dela, fixa.
      style={active ? { boxShadow: '0 0 0 2px #060909, 0 0 0 4px var(--color-accent)' } : undefined}
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" className="w-full h-full object-cover" />
      ) : (
        <span className="avatar-operador w-full h-full flex items-center justify-center text-2xs font-semibold">
          {getInitials(name)}
        </span>
      )}
    </span>
  )
}

// Épico de suporte (SCRUM-1382): o modal do chamado sem conversa só é baixado
// quando a pessoa abre "Falar com o suporte" (o menu está em todas as telas).
// lazyRoute: um arquivo antigo depois de uma atualização recarrega a página em vez de quebrar.
const ChamadoSemConversa = lazyRoute(() => import('@/components/support/ChamadoSemConversa'))

export function MenuDaConta() {
  const { user, logout, featureFlags } = useAuth()
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const { open: lateralAberta, animate } = useSidebar()
  const recolhida = animate && !lateralAberta
  const [open, setOpen] = useState(false)
  // SCRUM-1253 (PO, 08/10): a linha "Meu workspace · Trocar ›" (troca que não
  // existe) virou o nome real da empresa, com link para o perfil dela. Só o
  // papel que alcança a seção "Perfil da empresa" (hoje supervisor para cima,
  // a mesma regra do menu de Configurações) lê `/settings/company`, e só se
  // Configurações estiver visível; para os demais a linha não aparece.
  const [empresa, setEmpresa] = useState<string | null>(null)
  const settingsVisible = isRouteVisible('/settings', user?.email ?? null)
  const alcancaEmpresa = settingsVisible
    && isRouteVisible('/settings/company', user?.email ?? null)
    && !!user?.role && papelAlcancaSecao('company', user.role)
  useEffect(() => {
    if (!alcancaEmpresa) return
    let vivo = true
    api.get('/settings/company').then((r) => {
      const d = r.data as Record<string, unknown>
      if (vivo) setEmpresa(String(d.businessName ?? d.name ?? '') || null)
    }).catch(() => {})
    return () => { vivo = false }
  }, [alcancaEmpresa])

  const name = user ? `${user.firstName} ${user.lastName}` : ''
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

  // O atalho que o menu anuncia (antes era só desenho): Ctrl+, / ⌘+, abre Configurações.
  useEffect(() => {
    if (!settingsVisible) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key !== ',') return
      e.preventDefault()
      setOpen(false)
      navigate('/settings')
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [settingsVisible, navigate])

  const close = () => setOpen(false)
  const go = (href: string) => { navigate(href); close() }
  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }
  // "Falar com o suporte": chamado que não nasce de uma conversa (tela que não
  // carrega, lentidão, dúvida…). Flag do tenant; a equipe de suporte da Oryon
  // não abre chamado para si mesma.
  const falarComSuporteVisivel = suporteLigadoPara(featureFlags) && user?.role !== 'oryon_support'
  const [falarComSuporte, setFalarComSuporte] = useState(false)
  // Menu aberto: já baixa o modal, para o clique em "Falar com o suporte" não esperar.
  useEffect(() => {
    if (open && falarComSuporteVisivel) import('@/components/support/ChamadoSemConversa').catch(() => undefined)
  }, [open, falarComSuporteVisivel])

  return (
    <>
    <Dropdown
      open={open}
      onClose={close}
      align="left"
      className="w-64"
      wrapperClassName="block w-full"
      anchor={
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={recolhida ? `${name} · menu da conta` : undefined}
          aria-label="Menu da conta"
          aria-haspopup="menu"
          aria-expanded={open}
          className={cn(
            'flex items-center w-full h-10 gap-2 px-1.5 rounded-[6px] text-left text-[#E3EBEB] hover:bg-white/10 transition-colors',
            recolhida && 'justify-center px-0',
          )}
        >
          <AvatarDoGatilho name={name} imageUrl={user?.avatarUrl} active={open} />
          {!recolhida && (
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[13px] font-medium truncate">{name}</span>
              <span className="block text-2xs text-white/55 truncate">{empresa ?? (user?.role ? roleLabel(user.role) : '')}</span>
            </span>
          )}
        </button>
      }
    >
      {/* Cabeçalho (SCRUM-1253): o papel vira selo ao lado do nome e o e-mail
          tem a linha só para ele — antes os dois dividiam a linha e cortavam. */}
      <div className="flex items-center gap-2.5 px-2 pt-2 pb-2.5">
        <Avatar name={name} imageUrl={user?.avatarUrl} size="36" kind="operator" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-semibold text-surface-100 truncate">{name}</span>
            {user?.role && (
              <span className="flex-shrink-0 inline-flex items-center h-[18px] px-1.5 rounded-[6px] bg-[var(--sf2)] border border-surface-700 text-xs font-semibold text-surface-300">
                {roleLabel(user.role)}
              </span>
            )}
          </p>
          <p className="text-xs text-surface-400 truncate" title={user?.email}>{user?.email}</p>
        </div>
      </div>

      <DropdownSeparator />

      <DropdownItem icon={User} onClick={() => go('/settings/account')}>
        Meu perfil
      </DropdownItem>

      {falarComSuporteVisivel && (
        <DropdownItem icon={LifeBuoy} onClick={() => { close(); setFalarComSuporte(true) }}>
          Falar com o suporte
        </DropdownItem>
      )}

      {settingsVisible && (
        <DropdownItem icon={Settings} onClick={() => go('/settings')}>
          <span className="flex-1">Configurações</span>
          <span className="flex items-center gap-0.5" aria-label={mac ? 'Atalho: Command vírgula' : 'Atalho: Ctrl vírgula'}>
            <Kbd>{mac ? '⌘' : 'Ctrl'}</Kbd><Kbd>,</Kbd>
          </span>
        </DropdownItem>
      )}

      <DropdownSeparator />

      {/* Tema — único item que NÃO fecha o menu ao interagir (handoff 3.13).
          Não é um DropdownItem: o SegmentedControl é interativo por dentro,
          e DropdownItem é um <button> — não dá para aninhar botão em botão.
          `ink` (SCRUM-1253): no escuro o selecionado em "tinta" invertida —
          com o `subtle` as três opções quase não se distinguiam. */}
      <div role="none" className="px-3 py-2 flex items-center justify-between gap-3">
        <span className="text-sm text-surface-200">Tema</span>
        <SegmentedControl
          label="Tema"
          size="sm"
          variant="ink"
          value={theme}
          onChange={setTheme}
          options={THEME_OPTIONS}
        />
      </div>

      {alcancaEmpresa && empresa && (
        <>
          <DropdownSeparator />
          <DropdownItem onClick={() => go('/settings/company')} className="!h-auto py-2">
            <span className="w-7 h-7 rounded-[6px] flex-shrink-0 flex items-center justify-center bg-brand-500/15 text-accent-dark text-2xs font-semibold">
              {getInitials(empresa)}
            </span>
            <span className="min-w-0 flex-1 text-left leading-tight">
              <span className="block text-sm text-surface-100 truncate">{empresa}</span>
              <span className="block text-2xs text-surface-500">Perfil da empresa</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-surface-500 flex-shrink-0" aria-hidden />
          </DropdownItem>
        </>
      )}

      <DropdownSeparator />

      <DropdownItem icon={LogOut} danger onClick={handleLogout}>
        Sair
      </DropdownItem>
    </Dropdown>
    {falarComSuporte && (
      <LimiteDoSuporte aoFalhar={() => setFalarComSuporte(false)}>
        <Suspense fallback={null}>
          <ChamadoSemConversa entrada="menu_do_usuario" onClose={() => setFalarComSuporte(false)} />
        </Suspense>
      </LimiteDoSuporte>
    )}
    </>
  )
}
