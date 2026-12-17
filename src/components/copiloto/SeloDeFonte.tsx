// ─── O selo [F3] no texto da resposta (onda 5, §6.3) ─────────────────────────

import { createContext, useContext } from 'react'
import { Link } from 'react-router-dom'
import { destinoDaFonte, type FonteComTela } from './fontes'

/** As fontes do turno que está na tela, por código; vazio fora de um turno (o selo aparece, sem abrir nada). */
export const FontesDoTurno = createContext<Record<string, FonteComTela>>({})

export function SeloDeFonte({ codigo }: { codigo: string }) {
  const fonte = useContext(FontesDoTurno)[codigo]
  // A conferência ainda não chegou (texto ao vivo) ou o código não existe neste turno: só o rótulo, sem link.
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
