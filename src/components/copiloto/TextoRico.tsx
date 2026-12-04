// ─── Texto das respostas do Copiloto (visual v5) ─────────────────────────────
//
// Markdown mínimo e seguro (vira elementos React, nunca HTML cru). A resposta que chega ao vivo surge
// como no ChatGPT: primeiro linhas de brilho no lugar; depois blocos de 4 palavras com fade e um leve
// desfoque, sem cursor. Tabelas e listas entram inteiras, com o mesmo fade. Reabrir mostra tudo de uma vez.

import { Fragment, useEffect, useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { blocosDoTexto, fecharMarcacao } from './markdown'

export function TextoRico({ texto, className }: { texto: string; className?: string }) {
  return <div className={cn('c5-resposta', className)}>{blocosDoTexto(texto).map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>
}

const reduzMovimento = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const POR_BLOCO = 4
const RITMO = 60
const ESQUELETO = 650

/** Pedaços de um parágrafo simples (palavras + espaços), com o negrito marcado. */
function pedacosDe(par: string) {
  const out: Array<{ t: string; b: boolean }> = []
  par.split(/(\*\*.+?\*\*)/).forEach((seg) => {
    if (!seg) return
    const b = seg.startsWith('**') && seg.endsWith('**') && seg.length > 4
    const t = b ? seg.slice(2, -2) : seg
    t.split(/(\s+)/).forEach((w) => { if (w) out.push({ t: w, b }) })
  })
  return out
}
const ehSimples = (bloco: string) => !/^\s*(\||[-*+] |\d+[.)] |#|>|```)/.test(bloco)

export function EscritaSuave({ texto, aoVivo, className }: { texto: string; aoVivo: boolean; className?: string }) {
  const animar = aoVivo && !reduzMovimento()
  const blocos = useMemo(() => texto.split(/\n{2,}/), [texto])
  // Quantos "passos" já apareceram: cada bloco simples dá passos de 4 palavras; bloco especial, 1 passo.
  const passos = useMemo(() => blocos.map((b) => (ehSimples(b) ? Math.max(1, Math.ceil(pedacosDe(b).length / POR_BLOCO)) : 1)), [blocos])
  const total = passos.reduce((a, b) => a + b, 0)
  const [esqueleto, setEsqueleto] = useState(animar)
  const [feitos, setFeitos] = useState(animar ? 0 : Number.POSITIVE_INFINITY)
  useEffect(() => {
    if (!esqueleto) return
    const t = window.setTimeout(() => setEsqueleto(false), ESQUELETO)
    return () => window.clearTimeout(t)
  }, [esqueleto])
  useEffect(() => {
    if (esqueleto || feitos >= total) return
    const t = window.setTimeout(() => setFeitos((f) => f + 1), RITMO)
    return () => window.clearTimeout(t)
  }, [esqueleto, feitos, total])

  if (esqueleto) {
    return <div className="c5-esqueleto c5-texto-esq" aria-hidden="true"><div className="c5-esq-l" style={{ width: '94%' }} /><div className="c5-esq-l" style={{ width: '81%' }} /><div className="c5-esq-l" style={{ width: '58%' }} /></div>
  }
  if (feitos >= total) return <TextoRico texto={texto} className={className} />

  // Surgindo: blocos completos + o bloco atual em pedaços que entram com fade.
  const saida: React.ReactNode[] = []
  let resto = feitos
  for (let i = 0; i < blocos.length && resto > 0; i++) {
    const b = blocos[i]
    if (!ehSimples(b)) { saida.push(<div key={i} className="c5-pedaco">{blocosDoTexto(fecharMarcacao(b)).map((x, k) => <Fragment key={k}>{x}</Fragment>)}</div>); resto -= 1; continue }
    const ps = pedacosDe(b)
    const quantos = Math.min(passos[i], resto)
    resto -= quantos
    const grupos: React.ReactNode[] = []
    for (let g = 0; g < quantos; g++) {
      const fatia = ps.slice(g * POR_BLOCO, (g + 1) * POR_BLOCO)
      grupos.push(<span key={g} className="c5-pedaco">{fatia.map((p, k) => (p.b ? <b key={k}>{p.t}</b> : <Fragment key={k}>{p.t}</Fragment>))}</span>)
    }
    saida.push(<p key={i}>{grupos}</p>)
  }
  return <div className={cn('c5-resposta', className)} aria-busy="true">{saida}</div>
}
