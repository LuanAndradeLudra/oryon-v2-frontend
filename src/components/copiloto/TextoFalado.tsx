// ─── As palavras ditas surgindo na caixa (23/12) ───────────────────────────────
//
// Enquanto a pessoa fala, esta camada fica sobre o campo (com a mesma letra e o mesmo recuo) e mostra o
// texto: o que já estava escrito fica parado; cada palavra nova entra sozinha, com um esmaecer leve.
// As palavras chegam da transcrição em pedaços irregulares; aqui elas saem uma a uma, num ritmo que
// acelera quando há muitas esperando, para o texto correr liso em vez de pular em bloco.
// Enquanto a transcrição corre, as palavras ficam acinzentadas (ainda podem mudar); com o texto final (`fim`),
// aparecem todas e passam à cor normal.
// O campo de verdade continua por baixo, com o mesmo texto (altura, envio e leitores de tela).

import { useEffect, useRef, useState } from 'react'

const RITMO_MIN_MS = 35
const RITMO_MAX_MS = 110

/** Separa o texto em palavras com o espaço que vem antes de cada uma (o espaço fica junto, para não piscar). */
export const pedacosDoTexto = (texto: string): string[] => texto.match(/\s*\S+/g) ?? []

/** Quanto esperar até a próxima palavra: mais rápido quanto mais palavras estão atrasadas. */
export const ritmoDaFala = (atrasadas: number): number => Math.max(RITMO_MIN_MS, Math.min(RITMO_MAX_MS, Math.round(240 / Math.max(1, atrasadas))))

export function TextoFalado({ antes, falado, fim = false }: { antes: string; falado: string; fim?: boolean }) {
  const pedacos = pedacosDoTexto(falado)
  const [contadas, setMostradas] = useState(0)
  const mostradas = fim ? pedacos.length : contadas
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (fim) return
    if (contadas >= pedacos.length) {
      if (contadas > pedacos.length) setMostradas(pedacos.length)
      return
    }
    const t = window.setTimeout(() => setMostradas((n) => n + 1), ritmoDaFala(pedacos.length - contadas))
    return () => window.clearTimeout(t)
  }, [contadas, pedacos.length, fim])

  // Texto longo: acompanha a última linha.
  useEffect(() => {
    const el = caixa.current
    if (el) el.scrollTop = el.scrollHeight
  }, [mostradas])

  const base = antes.replace(/\s+$/, '')
  return (
    <div ref={caixa} className={fim ? 'c5-falado c5-falado-fim' : 'c5-falado'} aria-hidden>
      {base}
      {pedacos.slice(0, mostradas).map((p, i) => {
        const espaco = i === 0 && base ? ' ' : (p.match(/^\s*/)?.[0] ?? '')
        return (
          <span key={i} className="c5-dito">
            {espaco}
            <span className="c5-palavra">{p.trimStart()}</span>
          </span>
        )
      })}
    </div>
  )
}
