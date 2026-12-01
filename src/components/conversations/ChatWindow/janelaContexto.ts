import { createContext } from 'react'
import type { JanelaNaTela } from '@/lib/janela'

/**
 * SCRUM-JANELA FJ6 — a janela da conversa aberta para as bolhas (memo, dentro
 * da lista) sem prop atravessando a MessageList. Hoje só a bolha com falha usa:
 * com o contato tendo trocado de número, ela não oferece "Enviar template".
 */
export const JanelaDaConversaContexto = createContext<JanelaNaTela | null>(null)
