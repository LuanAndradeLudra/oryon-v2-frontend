// SCRUM-JANELA FJ2 — a bolha com a falha "Janela de 24 h fechada" pede ao
// composer da conversa que abra a escolha de template. Evento de janela (como
// o DEALS_INVALIDATE_EVENT): a bolha é memo e vive dentro da lista, sem prop
// atravessando ChatWindow → MessageList → MessageBubble.

export const PEDIR_TEMPLATE_EVENT = 'oryon:pedir-template'

export function pedirTemplate(conversationId: string): void {
  window.dispatchEvent(new CustomEvent(PEDIR_TEMPLATE_EVENT, { detail: { conversationId } }))
}
