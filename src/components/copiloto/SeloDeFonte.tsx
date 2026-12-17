// ─── O selo [F3] no texto da resposta (onda 5, §6.3) ─────────────────────────

import { createContext, useContext } from 'react'
import { Link } from 'react-router-dom'
import { destinoDaFonte, type FonteComTela } from './fontes'

/**
 * As fontes do turno que está na tela. `porCodigo`: as que têm tela (vira link). `conhecidos`: todos os códigos da conferência;
 * nulo, a conferência ainda não chegou (texto ao vivo) e o selo aparece sem abrir nada.
 */
export interface FontesNoTurno {
  porCodigo: Record<string, FonteComTela>
  conhecidos: ReadonlySet<string> | null
}
export const FontesDoTurno = createContext<FontesNoTurno>({ porCodigo: {}, conhecidos: null })

export function SeloDeFonte({ codigo }: { codigo: string }) {
  const { porCodigo, conhecidos } = useContext(FontesDoTurno)
  // "F03" vale por "F3", como na resposta guardada.
  const chave = `F${Number(codigo.slice(1))}`
  // Com a conferência pronta, o código que ela não tem não vira selo: sai do texto, como na resposta guardada.
  if (conhecidos && !conhecidos.has(chave)) return null
  const fonte = porCodigo[chave]
  // Sem tela para abrir: só o rótulo, sem link.
  if (!fonte) return <sup className="c5-selo-fonte" title="Fonte do número">{codigo}</sup>
  const { href, semFiltro } = destinoDaFonte(fonte)
  const dica = [fonte.rotulo, fonte.periodo].filter(Boolean).join(' · ')
  return (
    <sup className="c5-selo-fonte-envolve">
      <Link
        to={href}
        className="c5-selo-fonte"
        aria-label={`Abrir a fonte ${codigo}: ${dica}${semFiltro.length ? `. Abre sem filtro: filtre por ${semFiltro.join(', ')}` : ''}`}
        title={`${dica}${semFiltro.length ? ` — abre sem filtro; filtre por ${semFiltro.join(', ')}` : ''}`}
      >
        {codigo}
      </Link>
    </sup>
  )
}
