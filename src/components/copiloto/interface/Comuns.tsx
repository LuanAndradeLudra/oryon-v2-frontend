// As partes que os componentes da resposta dividem: o número que conta até o valor e o detalhe que se abre ao tocar.

import { useContext, useEffect, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { emLinha } from '../markdown'
import { semMovimento } from '../saida'
import { DaInterface, fmt, num } from './contexto'
import { rotuloDoPedido } from './valores'

/** O número conta até o valor na chegada; depois disso muda na hora (o simulador). */
export function Numero({ v, formato, className }: { v: unknown; formato?: unknown; className?: string }) {
  const alvo = num(v)
  const [parte, setParte] = useState(() => (semMovimento() ? 1 : 0))
  useEffect(() => {
    if (semMovimento()) return
    const inicio = performance.now()
    let quadro = requestAnimationFrame(function passo(t) {
      const k = Math.min(1, Math.max(0, (t - inicio) / 700))
      setParte(k === 1 ? 1 : 1 - (1 - k) ** 4)
      if (k < 1) quadro = requestAnimationFrame(passo)
    })
    // Com a aba em segundo plano o navegador pausa os quadros: o relógio garante que o número nunca fica em zero.
    const certo = setTimeout(() => setParte(1), 900)
    return () => { cancelAnimationFrame(quadro); clearTimeout(certo) }
  }, [])
  const visto = alvo === null || parte === 1 ? alvo : Number.isInteger(alvo) ? Math.round(alvo * parte) : alvo * parte
  // O leitor de tela lê o valor certo, e não a contagem.
  return <strong className={cn('c5-num', className)}><span aria-hidden="true">{alvo === null ? fmt(v) : fmt(visto, formato)}</span><span className="sr-only">{fmt(v, formato)}</span></strong>
}

/** O detalhe do que a pessoa tocou: o mesmo lugar e o mesmo jeito em todos os componentes. */
export function Detalhe({ titulo, texto, pedido, rotulo, children }: { titulo: string; texto?: string; pedido?: unknown; rotulo?: string; children?: ReactNode }) {
  const { pedir } = useContext(DaInterface)
  const p = typeof pedido === 'string' ? pedido.trim() : ''
  return (
    <div className="c5-ui-detalhe" aria-live="polite">
      <b>{titulo}</b>
      {texto && <p>{emLinha(texto, 'd')}</p>}
      {children}
      {p && <button type="button" className="c5-ui-acao" title={p} disabled={!pedir} onClick={() => pedir?.(p)}>{rotulo || rotuloDoPedido(p)}</button>}
    </div>
  )
}

/** Ordenar, filtrar, mostrar o resto: os comandos pequenos de um gráfico. */
export function Comandos({ children }: { children: ReactNode }) { return <div className="c5-ui-comandos">{children}</div> }
export function Comando({ ativo, aoClicar, children }: { ativo?: boolean; aoClicar: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={ativo} onClick={aoClicar}>{children}</button>
}
