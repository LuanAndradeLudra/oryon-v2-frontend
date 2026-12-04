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

/**
 * Fase 5 da auditoria de UI (I2): a lista de conversas agrupada por data, como nos grandes:
 * Hoje, Últimos 7 dias e Mais antigas (grupos vazios somem).
 */
export function agruparPorData(lista: ResumoDaConversa[], agora = Date.now()): Array<{ nome: string; itens: ResumoDaConversa[] }> {
  const inicioDeHoje = new Date(agora)
  inicioDeHoje.setHours(0, 0, 0, 0)
  const hoje = inicioDeHoje.getTime()
  const seteDias = hoje - 6 * 86_400_000
  const grupos = [
    { nome: 'Hoje', itens: [] as ResumoDaConversa[] },
    { nome: 'Últimos 7 dias', itens: [] as ResumoDaConversa[] },
    { nome: 'Mais antigas', itens: [] as ResumoDaConversa[] },
  ]
  for (const c of lista) {
    const t = new Date(c.atualizadaEm).getTime()
    grupos[t >= hoje ? 0 : t >= seteDias ? 1 : 2].itens.push(c)
  }
  return grupos.filter((g) => g.itens.length > 0)
}
