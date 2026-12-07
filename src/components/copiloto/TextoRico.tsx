// ─── Texto das respostas do Copiloto (visual v5) ─────────────────────────────
//
// Markdown mínimo e seguro (vira elementos React, nunca HTML cru). A resposta chega inteira do gateway
// e aparece inteira: segurar o texto para imitar escrita custava segundos de espera (EFI-5). Ao vivo, o
// conjunto só surge numa transição curta (`c5-texto-novo`), que some para quem reduz movimento.

import { Fragment } from 'react'
import { cn } from '@/lib/utils'
import { blocosDoTexto } from './markdown'

export function TextoRico({ texto, className }: { texto: string; className?: string }) {
  return <div className={cn('c5-resposta', className)}>{blocosDoTexto(texto).map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>
}
