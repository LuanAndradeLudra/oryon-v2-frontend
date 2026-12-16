import type React from 'react'
import {
  Bell, MessageSquare, UserCheck, Bot, Sparkles, Clock, MessagesSquare, AtSign, Send, AlertCircle,
  Workflow, Zap, Plug, ShieldAlert, AlertTriangle, Receipt, ListChecks, AlarmClock, Mail,
  LifeBuoy, MessageCircleQuestion, CircleCheck, Lightbulb, Hourglass,
} from 'lucide-react'

/** Metadados de notificação compartilhados pelo painel de notificações (layout/notificacoes) e
 *  pela página /notifications — SCRUM-1097 (23/09). Só constantes/funções
 *  (fast-refresh exige componentes num arquivo à parte). */
export const TYPE_ICON: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  new_message: MessageSquare,
  conversation_assigned: UserCheck,
  conversation_transferred: UserCheck,
  agent_handoff: Bot,
  agent_ai_response: Sparkles,
  conversation_waiting: Clock,
  team_message: MessagesSquare,
  mention: AtSign,
  follow_up_plan: ListChecks,
  follow_up_plan_due: AlarmClock,
  /** Só e-mail (o resumo das 7h do dono da rede): aparece nas preferências, nunca no sino. */
  follow_up_digest: Mail,
  campaign_complete: Send,
  campaign_failed: AlertCircle,
  automation_executed: Workflow,
  automation_note: Zap,
  whatsapp_integration_error: Plug,
  security_alert: ShieldAlert,
  // ORY-199 (H7): avisos automáticos do Copiloto, sem IA.
  copilot_notice: Lightbulb,
  // Onda 5 do Copiloto (6.6): terminou um pedido / espera a sua decisão (a conversa não estava aberta).
  copiloto_terminou: CircleCheck,
  copiloto_espera_voce: Hourglass,
  // SCRUM-1206 — avisos de cobrança (fatura, vencimento, suspensão, franquia).
  billing_alert: AlertTriangle,
  billing_update: Receipt,
  // Suporte (SCRUM-1386)
  support_ticket_created: LifeBuoy,
  support_ticket_updated: LifeBuoy,
  support_ticket_question: MessageCircleQuestion,
  support_ticket_resolved: CircleCheck,
  support_ticket_client_comment: MessagesSquare,
}

export function iconFor(type: string): React.ComponentType<{ className?: string; strokeWidth?: number }> {
  return TYPE_ICON[type] ?? Bell
}

export const CATEGORY_CHIPS: Array<{ key: string; label: string; types: string[] }> = [
  { key: 'all', label: 'Todas', types: [] },
  { key: 'conversations', label: 'Conversas', types: ['new_message', 'conversation_assigned', 'conversation_transferred', 'agent_handoff', 'agent_ai_response', 'conversation_waiting'] },
  { key: 'team', label: 'Equipe', types: ['team_message', 'mention', 'follow_up_plan', 'follow_up_plan_due', 'follow_up_digest'] },
  { key: 'campaigns', label: 'Campanhas', types: ['campaign_complete', 'campaign_failed'] },
  { key: 'automations', label: 'Automações', types: ['automation_executed', 'automation_note'] },
  { key: 'support', label: 'Suporte', types: ['support_ticket_created', 'support_ticket_updated', 'support_ticket_question', 'support_ticket_resolved', 'support_ticket_client_comment'] },
  { key: 'security', label: 'Segurança', types: ['whatsapp_integration_error', 'security_alert'] },
  { key: 'billing', label: 'Cobrança', types: ['billing_alert', 'billing_update'] },
  { key: 'copilot', label: 'Copiloto', types: ['copilot_notice', 'copiloto_terminou', 'copiloto_espera_voce'] },
]
