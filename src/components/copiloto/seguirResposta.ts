// ─── A tela acompanha a resposta ─────────────────────────────────────────────
//
// Enquanto ele trabalha, a conversa desce junto, com um movimento contínuo. Quando o começo da resposta chega perto do topo, ela
// para: dali em diante o texto cresce para baixo e nada se mexe debaixo dos olhos de quem lê. Quem rola manda: subir solta, e
// ir até o fim volta a acompanhar tudo.

import { useCallback, useEffect, useRef } from 'react'
import { semMovimento } from './saida'

/** Quanto da conversa fica visível acima do começo da resposta. */
const RESPIRO_PX = 56
const PERTO_DO_FIM_PX = 60
/** O tempo em que a tela percorre a maior parte do caminho. */
const SUAVE_MS = 110
const ENVIO_RECENTE_MS = 8_000

export function useSeguirResposta({ ativo, aoFicarParaTras }: {
  /** Ele está trabalhando. */
  ativo: boolean
  /** Verdadeiro: há texto abaixo do que a tela mostra. */
  aoFicarParaTras: (sim: boolean) => void
}) {
  /** O elemento que rola e a coluna que cresce dentro dele. */
  const rolagem = useRef<HTMLDivElement>(null)
  const coluna = useRef<HTMLDivElement>(null)
  const r = useRef({ colado: true, ateOFim: false, quadro: 0, ultimo: 0, pos: 0, topo: 0, mexeu: 0, segurando: false, enviou: -Infinity, ativo, avisar: aoFicarParaTras })
  useEffect(() => { r.current.ativo = ativo; r.current.avisar = aoFicarParaTras }, [ativo, aoFicarParaTras])

  const irParaOFim = useCallback((suave = false) => {
    const el = rolagem.current
    const e = r.current
    e.colado = true
    e.ateOFim = suave
    if (el) {
      if (suave && el.scrollTo) el.scrollTo({ top: el.scrollHeight, behavior: semMovimento() ? 'auto' : 'smooth' })
      else el.scrollTop = el.scrollHeight
    }
    e.avisar(false)
  }, [rolagem])

  useEffect(() => {
    const el = rolagem.current
    const col = coluna.current
    if (!el || !col || typeof ResizeObserver === 'undefined') return
    const e = r.current
    /** Até onde a tela vai sozinha: o fim, ou o começo da resposta perto do topo. */
    const destino = (): { alvo: number; fim: number } => {
      const fim = Math.max(0, el.scrollHeight - el.clientHeight)
      const turnos = col.querySelectorAll('.c5-turno-wrap')
      const resposta = e.ateOFim ? null : turnos[turnos.length - 1]?.querySelector('.c5-turno > .c5-resposta, .c5-parte-ui > .c5-ui')
      if (!resposta) return { alvo: fim, fim }
      return { alvo: Math.min(fim, Math.max(0, el.scrollTop + resposta.getBoundingClientRect().top - el.getBoundingClientRect().top - RESPIRO_PX)), fim }
    }
    const andar = (t: number) => {
      e.quadro = 0
      if (!e.colado || !e.ativo) { e.ultimo = 0; return }
      const { alvo, fim } = destino()
      e.avisar(fim - alvo > PERTO_DO_FIM_PX)
      const dt = Math.min(64, e.ultimo ? t - e.ultimo : 16)
      if (Math.abs(e.pos - el.scrollTop) > 2) e.pos = el.scrollTop
      const falta = alvo - e.pos
      // Só desce: a lista que encolhe já traz a resposta para cima sozinha.
      if (falta <= 0.5) { e.ultimo = 0; return }
      e.ultimo = t
      e.pos = semMovimento() ? alvo : Math.min(alvo, e.pos + Math.max(0.6, falta * (1 - Math.exp(-dt / SUAVE_MS))))
      el.scrollTop = e.topo = e.pos
      e.quadro = requestAnimationFrame(andar)
    }
    const pedir = () => { if (!e.quadro && e.colado && e.ativo) e.quadro = requestAnimationFrame(andar) }
    const obs = new ResizeObserver(pedir)
    obs.observe(col)
    obs.observe(el)
    const mexeu = () => { e.mexeu = performance.now() }
    const segurou = () => { e.segurando = true; mexeu() }
    const soltou = () => { e.segurando = false; mexeu() }
    el.addEventListener('wheel', mexeu, { passive: true })
    el.addEventListener('touchmove', mexeu, { passive: true })
    el.addEventListener('keydown', mexeu)
    el.addEventListener('pointerdown', segurou)
    window.addEventListener('pointerup', soltou)
    return () => {
      cancelAnimationFrame(e.quadro)
      e.quadro = 0
      obs.disconnect()
      el.removeEventListener('wheel', mexeu)
      el.removeEventListener('touchmove', mexeu)
      el.removeEventListener('keydown', mexeu)
      el.removeEventListener('pointerdown', segurou)
      window.removeEventListener('pointerup', soltou)
    }
  }, [rolagem, coluna])

  const aoRolar = useCallback(() => {
    const el = rolagem.current
    if (!el) return
    const e = r.current
    const falta = el.scrollHeight - el.scrollTop - el.clientHeight
    const daPessoa = e.segurando || performance.now() - e.mexeu < 400
    if (!e.ativo) { e.colado = falta < 100; if (e.colado) e.avisar(false) }
    else if (daPessoa && falta < PERTO_DO_FIM_PX) { e.colado = e.ateOFim = true; e.avisar(false) }
    else if (daPessoa && Math.abs(el.scrollTop - e.topo) > 4) { e.colado = false; e.avisar(true) }
    e.topo = el.scrollTop
  }, [rolagem])

  /** A pessoa enviou um pedido: a tela volta a acompanhar, e para no começo da resposta dele. */
  const recomecar = useCallback(() => { const e = r.current; e.colado = true; e.ateOFim = false; e.enviou = performance.now() }, [])
  /** O pedido começou. O da fila começa sozinho: quem ainda lê a resposta anterior não é tirado dela. */
  const aoComecarPedido = useCallback(() => {
    const el = rolagem.current
    const e = r.current
    e.ateOFim = false
    if (el && performance.now() - e.enviou > ENVIO_RECENTE_MS) e.colado = el.scrollHeight - el.scrollTop - el.clientHeight < 100
  }, [rolagem])
  return { rolagem, coluna, irParaOFim, aoRolar, recomecar, aoComecarPedido, estado: r }
}
