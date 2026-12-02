// ─── Texto das respostas do Copiloto (ORY-198) ───────────────────────────────
//
// As respostas dependem de tabela, negrito e listas (o leitor do Copilot antigo tirava o negrito e
// recolhia as tabelas). Markdown mínimo e seguro: vira elementos React, nunca HTML cru.
// Porte de `md` e da "escrita suave" de `copiloto-lab/public/app.js`.

import { Fragment, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { blocosDoTexto, fecharMarcacao } from './markdown'

export function TextoRico({ texto, className }: { texto: string; className?: string }) {
  return <div className={cn('text-sm leading-relaxed text-surface-200', className)}>{blocosDoTexto(texto).map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>
}

const reduzMovimento = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A resposta aparece já formatada, num ritmo constante (mais rápido quando há muito a mostrar).
 * `ao vivo` = chegou agora; reabrir a conversa mostra tudo de uma vez.
 */
export function EscritaSuave({ texto, aoVivo, className }: { texto: string; aoVivo: boolean; className?: string }) {
  const [mostrado, setMostrado] = useState(aoVivo && !reduzMovimento() ? 0 : texto.length)
  const raf = useRef(0)
  useEffect(() => {
    if (mostrado >= texto.length) return
    raf.current = requestAnimationFrame(() => {
      setMostrado((m) => {
        let ate = m + Math.max(3, Math.ceil((texto.length - m) / 9))
        const esp = texto.indexOf(' ', ate)
        if (esp !== -1 && esp - ate < 10) ate = esp + 1
        return Math.min(texto.length, ate)
      })
    })
    return () => cancelAnimationFrame(raf.current)
  }, [mostrado, texto])
  const visivel = mostrado >= texto.length ? texto : fecharMarcacao(texto.slice(0, mostrado))
  return <TextoRico texto={visivel} className={className} />
}
