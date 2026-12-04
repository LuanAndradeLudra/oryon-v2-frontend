// ─── Classes visuais compartilhadas do Copiloto (fase 7 da auditoria de UI) ───
//
// Os tons vêm dos tokens `--cop-*` de `index.css` (claro e escuro).

/** A ação principal: neutra (clara no escuro, escura no claro), como ChatGPT e Claude. */
export const ACAO_PRINCIPAL = 'bg-[var(--cop-acao-bg)] text-[var(--cop-acao-tx)] hover:bg-[var(--cop-acao-bg)] hover:opacity-90 border-transparent'

/** Folha (caixa de pedido, cartões): um tom acima do fundo, com contorno de 1 px. */
export const FOLHA = 'bg-[var(--cop-sheet)] shadow-[inset_0_0_0_1px_var(--cop-line-2)]'

/** Item de lista (barra, menu): hover e selecionado no tom elevado. */
export const ITEM = 'rounded-[10px] transition-colors duration-150 hover:bg-[var(--cop-raise)]'
export const ITEM_ATUAL = 'bg-[var(--cop-raise)] text-surface-50'
