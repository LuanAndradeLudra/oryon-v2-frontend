import { Bell, Volume2, Lock, RotateCcw, Mail } from 'lucide-react'
import { SectionHeader } from '../SectionHeader'
import { SettingsSection } from '../SettingsSection'
import { Switch } from '@/components/ui/Switch'
import { Banner } from '@/components/ui/Banner'
import { SkeletonCard } from '@/components/ui/Skeleton'
import {
  useNotificationPreferences,
  type ResolvedPreference,
  type NotificationCategory,
} from '@/hooks/useNotificationPreferences'
import { useNotificationSound } from '@/hooks/useNotificationSound'
import { CATEGORY_CHIPS, TYPE_ICON } from '@/components/notifications/notificationsMeta'
import { cn } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { suporteLigadoPara } from '@/config/featureFlags'
import { ehEquipeDeSuporte } from '@/lib/roleHelpers'

/**
 * Phase 19: dedicated Settings page for notification preferences. Groups
 * the 14 types by category and renders each as a toggle with description.
 * Mandatory types render locked (security_alert, whatsapp_integration_error).
 */

// Rótulos e ordem vêm de CATEGORY_CHIPS — a mesma fonte das seções do sino
// (Conversas/Equipe/Campanhas/Automações/Segurança). Antes esta página tinha
// lista própria e chamava a última de "Segurança & integrações".
const CATEGORY_ORDER = CATEGORY_CHIPS.filter((c) => c.key !== 'all').map((c) => c.key as NotificationCategory)
const CATEGORY_LABELS = Object.fromEntries(
  CATEGORY_CHIPS.map((c) => [c.key, c.label]),
) as Record<NotificationCategory, string>

const CATEGORY_DESCRIPTIONS: Record<NotificationCategory, string> = {
  conversations: 'Novas mensagens e conversas atribuídas a você.',
  team: 'Convites, entradas e mudanças na sua equipe.',
  campaigns: 'Andamento e resultado dos envios em massa.',
  automations: 'Execuções e falhas das suas automações.',
  support: 'Andamento dos chamados com a equipe Oryon. Vale também para os avisos por e-mail e WhatsApp.',
  security: 'Alertas críticos e erros de integração. Alguns são obrigatórios e não podem ser desativados.',
  copilot: 'Avisos automáticos do Copiloto, sem IA. Escolha quais avisos receber em Avisos do Copiloto.',
  billing: 'Faturas, vencimentos, pagamentos e avisos de suspensão. Os alertas de atraso e suspensão são obrigatórios (Termos 17.2).',
}

export function Notifications() {
  const { preferences, loading, saving, error, update, setEmail, reset, reload } = useNotificationPreferences()
  const { enabled: soundEnabled, toggle: toggleSound } = useNotificationSound()
  const { user, featureFlags } = useAuth()
  // Suporte (SCRUM-1386): só para quem usa — empresa com a flag ou a equipe Oryon.
  const verSuporte = suporteLigadoPara(featureFlags) || ehEquipeDeSuporte(user?.role) || user?.role === 'super_admin'

  if (loading) {
    return (
      <div className="space-y-6">
        <SectionHeader title="Notificações" description="Controle quais notificações você recebe e como." />
        <div className="flex flex-col gap-6">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      </div>
    )
  }

  // Group by category preserving our defined order.
  const byCategory = new Map<NotificationCategory, ResolvedPreference[]>()
  for (const p of preferences) {
    const bucket = byCategory.get(p.category) ?? []
    bucket.push(p)
    byCategory.set(p.category, bucket)
  }

  return (
    <div>
      <SectionHeader
        title="Notificações"
        description="Controle quais eventos geram notificação no sino e como você é avisado."
      />

      {error && (
        <div className="mb-6">
          <Banner variant="danger">
            <p>{error}</p>
            {preferences.length === 0 && (
              <button type="button" onClick={() => { void reload() }} className="mt-2 font-semibold underline underline-offset-2 hover:opacity-80">
                Tentar de novo
              </button>
            )}
          </Banner>
        </div>
      )}

      {/* Sound preference — stored locally in the browser via useNotificationSound */}
      <SettingsSection
        title="Som de notificação"
        description="Preferência salva neste navegador — não afeta outros dispositivos."
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 text-surface-400">
              <Volume2 className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <div>
              <p className="text-sm font-medium text-surface-100">Tocar som</p>
              <p className="text-xs text-surface-400">
                Som curto toca a cada notificação nova.
              </p>
            </div>
          </div>
          <Switch checked={soundEnabled} onChange={toggleSound} aria-label="Tocar som" />
        </div>
      </SettingsSection>

      {/* Per-type preferences grouped by category */}
      {CATEGORY_ORDER.filter((cat) => cat !== 'support' || verSuporte).map((cat) => {
        const items = byCategory.get(cat)
        if (!items || items.length === 0) return null
        return (
          <SettingsSection key={cat} title={CATEGORY_LABELS[cat]} description={CATEGORY_DESCRIPTIONS[cat]}>
            <div className="divide-y divide-surface-700">
              {items.map((pref) => (
                <PreferenceRow
                  key={pref.type}
                  pref={pref}
                  saving={saving}
                  onToggle={(enabled) => update(pref.type, enabled).catch(() => {})}
                  onEmail={(on) => setEmail(pref.type, on).catch(() => {})}
                  onReset={() => reset(pref.type).catch(() => {})}
                />
              ))}
            </div>
          </SettingsSection>
        )
      })}

      <p className="text-2xs text-surface-500 mt-6">
        <Bell className="w-3 h-3 inline mr-1" />
        Notificações obrigatórias (como alertas de segurança) não podem ser desativadas por motivo de conformidade.
      </p>
      <p className="text-2xs text-surface-500 mt-1.5">
        <Mail className="w-3 h-3 inline mr-1" />
        "E-mail" manda uma cópia para o seu e-mail. Disponível só nos avisos de baixo volume, com no máximo 20 por hora.
      </p>
    </div>
  )
}

function PreferenceRow({
  pref,
  saving,
  onToggle,
  onEmail,
  onReset,
}: {
  pref: ResolvedPreference
  saving: boolean
  onToggle: (enabled: boolean) => void
  onEmail: (on: boolean) => void
  onReset: () => void
}) {
  const emailOn = pref.channels?.includes('email') ?? false
  const TypeIcon = TYPE_ICON[pref.type] ?? Bell // mesmo mapa do iconFor() do sino
  return (
    <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3 min-w-0">
        {pref.mandatory ? (
          <span className="mt-0.5 text-warning">
            <Lock className="w-4 h-4" />
          </span>
        ) : (
          // Ícone do TIPO (o mesmo do sino) — um Bell igual em toda linha não
          // carregava informação.
          <span className="mt-0.5 text-surface-400">
            <TypeIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium text-surface-100 flex items-center gap-2">
            {pref.label}
            {/* Chips na geometria da casa (18px/r5/10.5px, .color-chip-soft) —
                "obrigatória" ficava só num title (invisível no toque). */}
            {pref.mandatory && (
              <span
                className="color-chip-soft border inline-flex items-center h-5 px-1.5 rounded-[6px] text-2xs font-semibold"
                style={{ ['--chip']: 'var(--color-warning)' } as React.CSSProperties}
              >
                obrigatória
              </span>
            )}
            {pref.isOverride && !pref.mandatory && (
              <span
                className="color-chip-soft border inline-flex items-center h-5 px-1.5 rounded-[6px] text-2xs font-semibold"
                style={{ ['--chip']: 'var(--color-brand-500)' } as React.CSSProperties}
              >
                customizado
              </span>
            )}
          </p>
          <p className="text-xs text-surface-400">{pref.description}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {pref.isOverride && !pref.mandatory && (
          <button
            onClick={onReset}
            disabled={saving}
            className="text-2xs text-surface-500 hover:text-surface-200 transition-colors flex items-center gap-1"
            title="Voltar ao padrão do seu cargo"
          >
            <RotateCcw className="w-3 h-3" />
            padrão
          </button>
        )}
        {/* Cópia por e-mail (20/10): só nos tipos de baixo volume. Com a
            notificação desligada, fica apagado (não sai nada). */}
        {pref.emailAvailable && (
          <button
            type="button"
            aria-pressed={emailOn}
            disabled={saving || !pref.enabled}
            onClick={() => onEmail(!emailOn)}
            title={pref.enabled ? 'Também receber por e-mail' : 'Ligue a notificação para escolher o e-mail'}
            className={cn(
              'inline-flex items-center gap-1.5 h-[26px] px-2 rounded-[7px] border text-xs font-semibold transition-colors',
              'disabled:opacity-40 disabled:cursor-not-allowed',
              emailOn
                ? 'color-chip-soft'
                : 'border-surface-700 text-surface-400 hover:text-surface-200 hover:border-surface-600',
            )}
            style={emailOn ? ({ ['--chip']: 'var(--color-brand-500)' } as React.CSSProperties) : undefined}
          >
            <Mail className="w-3.5 h-3.5" strokeWidth={1.75} />
            E-mail
          </button>
        )}
        <Switch
          checked={pref.enabled}
          onChange={onToggle}
          disabled={pref.mandatory || saving}
          aria-label={pref.label}
        />
      </div>
    </div>
  )
}
