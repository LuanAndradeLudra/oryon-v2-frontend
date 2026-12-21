// ─── O pedido que está saindo (20/12) ───────────────────────────────────────
//
// No primeiro envio a tela esperava três idas ao servidor (criar a conversa, ajustar o modo, mandar o pedido) e o
// primeiro evento da trilha para sair do início: a caixa limpava e nada mudava. Agora o pedido entra na conversa no
// ato, num turno provisório que o turno de verdade substitui no mesmo lugar (a chave na lista é a posição, então o
// componente continua o mesmo e nada pisca). Se o envio falha, ele sai e o texto volta para a caixa.

import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import type { TurnoNaTela } from './estado'
import { semMovimento } from './saida'

export interface PedidoSaindo { texto: string; em: string; turnosAntes: number; anexos: TurnoNaTela['anexos'] }

/** Aceito, o turno chega pela trilha em instantes; passado isto, o provisório sai (a conexão caiu: a faixa de reconexão explica). */
export const ESPERA_DO_TURNO_MS = 20_000

/** O `seq` do turno provisório: nenhum evento tem número negativo. */
export const SEQ_SAINDO = -1

export const turnoSaindo = (p: PedidoSaindo): TurnoNaTela => ({
  seq: SEQ_SAINDO, pedido: p.texto, agente: '', rebaixado: null, plano: [], itens: [], aprovacoes: [], perguntas: [], propostas: [],
  conferencia: null, fim: null, inicioEm: p.em, fimEm: null, anexos: p.anexos, arquivos: [],
})

/**
 * A caixa de pedido vai do centro do início para o rodapé da conversa num movimento só (ela muda de lugar na árvore, então
 * o ponto de partida é medido antes da troca). O foco também continua nela.
 */
export function useCaixaQueDesce(caixa: RefObject<HTMLDivElement | null>, noInicio: boolean): () => void {
  const partida = useRef<{ topo: number; esquerda: number; foco: boolean } | null>(null)
  useLayoutEffect(() => {
    const p = partida.current
    const el = caixa.current
    if (noInicio || !p || !el) return
    partida.current = null
    if (p.foco) el.querySelector<HTMLElement>('textarea')?.focus({ preventScroll: true })
    if (semMovimento() || typeof el.animate !== 'function') return
    const r = el.getBoundingClientRect()
    el.animate(
      [{ transform: `translate(${p.esquerda - r.left}px, ${p.topo - r.top}px)` }, { transform: 'none' }],
      { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    )
  }, [noInicio, caixa])
  return useCallback(() => {
    const el = caixa.current
    if (!el) return
    const r = el.getBoundingClientRect()
    partida.current = { topo: r.top, esquerda: r.left, foco: el.contains(document.activeElement) }
  }, [caixa])
}
