// ─── O navegador do Copiloto, ao vivo (onda 5, §5.2) ─────────────────────────
//
// Quando o Copiloto abre uma página da internet para ler, a pessoa vê o quadro, o endereço e pode fechar a
// janela. O quadro chega do gateway só para a dona da conversa (um JPEG reduzido por segundo, sem gravar nada) e só
// existe enquanto há página aberta: a janela some sozinha quando os quadros param. "Fechar" fecha a janela, não o
// que o Copiloto está fazendo; quando a página fecha, a janela volta ao normal e a próxima página a abre de novo.

import { useEffect, useRef, useState } from 'react'
import { acompanharNavegador } from './api'
import type { EstadoDaConversa } from './estado'
import { limpo } from './fontes'
import { IconeC5 } from './IconesDoCopiloto'

/** As ferramentas do Copiloto que abrem ou usam uma página (onda 5, §5.2). */
const FERRAMENTAS_DO_NAVEGADOR = new Set(['abrir_pagina', 'ler_pagina', 'clicar'])
/** Sem quadro por tanto tempo, a página fechou. */
export const SEM_QUADRO_MS = 6_000
/** O contexto do navegador fecha depois de 5 minutos parado: depois disso nem vale ficar esperando quadro. */
const PARADO_MS = 5 * 60_000
/** Um quadro reduzido é pequeno; maior que isto não é o que o gateway manda e não vai à tela. */
const MAIOR_QUADRO = 600_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

export interface QuadroDoNavegador {
  /** Pronto para `<img src>`: só JPEG em base64, nunca um endereço. */
  src: string
  /** O endereço da página, só o que cabe mostrar (sem caractere invisível). */
  endereco: string
}

/** O quadro como o gateway manda (`imagem` em base64 e o `endereco`); o que vier fora disso não vira imagem. */
export function lerQuadro(ev: Record<string, unknown>): QuadroDoNavegador | null {
  const { imagem, endereco } = ev
  if (typeof imagem !== 'string' || imagem.length === 0 || imagem.length > MAIOR_QUADRO || !BASE64.test(imagem)) return null
  return { src: `data:image/jpeg;base64,${imagem}`, endereco: typeof endereco === 'string' ? limpo(endereco, 200) : '' }
}

/** A conversa usou o navegador no último pedido, e ele ainda está andando ou terminou há pouco. */
export function usouONavegadorAgora(e: EstadoDaConversa, agora = Date.now()): boolean {
  const t = e.turnos[e.turnos.length - 1]
  if (!t || e.encerrada) return false
  if (!t.itens.some((x) => x.tipo === 'etapa' && FERRAMENTAS_DO_NAVEGADOR.has(x.nome ?? ''))) return false
  return !t.fim || (t.fimEm !== null && agora - new Date(t.fimEm).getTime() < PARADO_MS)
}

/** O quadro mais novo, enquanto os quadros chegam e a pessoa não fechou a janela. */
export function useNavegadorAoVivo(conversaId: string | null, ativo: boolean) {
  const [quadro, setQuadro] = useState<QuadroDoNavegador | null>(null)
  const [fechado, setFechado] = useState(false)
  const ultimoQuadro = useRef(0)

  useEffect(() => {
    if (!conversaId || !ativo) return
    ultimoQuadro.current = 0
    const parar = acompanharNavegador(conversaId, (ev) => {
      if (ev.tipo !== 'quadro') return
      const q = lerQuadro(ev)
      if (!q) return
      ultimoQuadro.current = Date.now()
      setQuadro(q)
    })
    // Sem quadro novo por um tempo, a página fechou.
    const vigia = window.setInterval(() => {
      if (ultimoQuadro.current && Date.now() - ultimoQuadro.current > SEM_QUADRO_MS) { ultimoQuadro.current = 0; setQuadro(null); setFechado(false) }
    }, 1_000)
    return () => { parar(); window.clearInterval(vigia); setQuadro(null) }
  }, [conversaId, ativo])

  return { quadro: fechado ? null : quadro, fechar: () => setFechado(true) }
}

export function PainelDoNavegador({ quadro, aoFechar }: { quadro: QuadroDoNavegador; aoFechar: () => void }) {
  return (
    <section className="c5-navegador" aria-label="O que o Copiloto está vendo na internet">
      <img src={quadro.src} alt="Página que o Copiloto está lendo" width={320} />
      <div className="c5-navegador-rod">
        <span className="c5-navegador-end" title={quadro.endereco}><IconeC5 nome="externo" tamanho={14} /><bdi>{quadro.endereco || 'Página aberta'}</bdi></span>
        <button type="button" className="c5-bt-sec" onClick={aoFechar}>Fechar</button>
      </div>
    </section>
  )
}
