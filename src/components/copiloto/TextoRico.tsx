// ─── Texto das respostas do Copiloto (visual v5) ─────────────────────────────
//
// Markdown mínimo e seguro (vira elementos React, nunca HTML cru). A resposta que chega inteira aparece inteira (EFI-5). A que
// chega aos poucos é lida por parágrafo: o que já está pronto não é lido nem desenhado de novo a cada palavra.

import { Fragment, memo, useRef } from 'react'
import { cn } from '@/lib/utils'
import { blocosDoTexto } from './markdown'
import { trechosDoTexto, useTinta } from './textoFluido'

const Trecho = memo(function Trecho({ texto }: { texto: string }) {
  return blocosDoTexto(texto).map((b, i) => <Fragment key={i}>{b}</Fragment>)
})

export function TextoRico({ texto, className, escrevendo = false }: { texto: string; className?: string; escrevendo?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useTinta(ref, escrevendo, texto)
  return <div ref={ref} className={cn('c5-resposta', className)}>{trechosDoTexto(texto).map((t, i) => <Trecho key={i} texto={t} />)}</div>
}
