/**
 * Onde termina a lateral, em px da esquerda da janela: os painéis que ela abre (notificações,
 * pendências) começam logo depois, com um respiro. Vale para a lateral do app (recolhida 62 px,
 * aberta 228 px) e para a da equipe de suporte, marcadas com `data-lateral`; mede-se na hora de abrir.
 */
export function bordaDaLateral(respiro = 8): number {
  const lateral = typeof document !== 'undefined' ? document.querySelector('[data-lateral]') : null
  return (lateral ? lateral.getBoundingClientRect().right : 62) + respiro
}
