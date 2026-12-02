// ─── Quem vê o Copiloto e qual conversa retomar (ORY-198) ─────────────────────

import { useAuth } from '@/contexts/AuthContext'
import { useModuleAccess } from '@/hooks/useAccountState'
import { isAdminTier } from '@/lib/roleHelpers'
import type { ResumoDaConversa } from './api'

const RECENTE_MS = 4 * 60 * 60 * 1000

/**
 * O Copiloto aparece para esta pessoa? Papel de gestão + módulo do contrato. No piloto (02/12),
 * o `copilot` só vale com `true` explícito (regra em `moduleEnabled`); a equipe Oryon vê sempre.
 */
export function usePodeVerCopiloto(): boolean {
  const { user } = useAuth()
  const moduloLiberado = useModuleAccess()
  return isAdminTier(user?.role) && moduloLiberado('copilot')
}

/** A conta está no piloto do Copiloto? (vale para qualquer papel; usado nos Avisos do Copiloto) */
export function useCopilotoNoContrato(): boolean {
  return useModuleAccess()('copilot')
}

/** A conversa a retomar ao abrir sem nenhuma escolhida: a mais recente, se ainda for de agora. */
export const conversaParaRetomar = (lista: ResumoDaConversa[], agora = Date.now()) => {
  const r = lista.find((c) => c.estado !== 'encerrada')
  return r && (r.estado === 'trabalhando' || agora - new Date(r.atualizadaEm).getTime() < RECENTE_MS) ? r.id : null
}
