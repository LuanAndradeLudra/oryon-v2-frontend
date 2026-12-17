import { describe, expect, it } from 'vitest'
import { normalizeNotificationLink } from './notificationsUx'
import { iconFor, CATEGORY_CHIPS } from '@/components/notifications/notificationsMeta'
import { Bell as bell } from 'lucide-react'

/** Onda 5, §3.1: o aviso do Copiloto chega com o link `/copiloto?conversa=<id>`; a tela do app é `/copilot`. */
describe('o link dos avisos "terminei" e "preciso de você"', () => {
  it('abre a página do Copiloto na mesma conversa', () => {
    expect(normalizeNotificationLink('/copiloto?conversa=0f7c1c2e-1b11-4f44-9a41-1d7a9b1d2f10')).toBe('/copilot?conversa=0f7c1c2e-1b11-4f44-9a41-1d7a9b1d2f10')
    expect(normalizeNotificationLink('/copiloto')).toBe('/copilot')
  })
  it('não mexe nos outros links', () => {
    expect(normalizeNotificationLink('/copilot?conversa=x')).toBe('/copilot?conversa=x')
    expect(normalizeNotificationLink('/copiloto-outro')).toBe('/copiloto-outro')
  })
  it('os dois tipos têm ícone próprio e entram no grupo Copiloto do sino', () => {
    const grupo = CATEGORY_CHIPS.find((c) => c.key === 'copilot')!
    expect(grupo.types).toEqual(expect.arrayContaining(['copiloto_terminou', 'copiloto_espera_voce']))
    expect(iconFor('copiloto_terminou')).not.toBe(bell)
    expect(iconFor('copiloto_espera_voce')).not.toBe(bell)
  })
})
