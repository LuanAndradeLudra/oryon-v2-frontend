import type { GuiasDoNavegador } from './api'
import { type criarCanal, pontoNaImagem } from './canalNavegador'

type Ponto = NonNullable<ReturnType<typeof pontoNaImagem>>
type Entrada = { ponto: Ponto; delta: number } | { ponto: Ponto; clique: number }

export function ouvirEntrada(el: HTMLDivElement, tela: HTMLCanvasElement | HTMLImageElement,
  canal: ReturnType<typeof criarCanal>, guia: number, endereco: string,
  concluirEdicao: () => void, aoClique: (resposta: GuiasDoNavegador) => void, avisar: (texto: string) => void) {
  let vivo = true, emVoo = 0, quadro = 0, ultimoClique = 0, movimento = 0, movendo = false
  let posicao: Ponto | null = null
  const fila: Entrada[] = []
  function ponto(e: { clientX: number; clientY: number }) {
    return tela.dataset.pronta && pontoNaImagem(tela, e.clientX, e.clientY)
  }
  function mover() {
    movimento = 0
    if (movendo || !posicao || !vivo || fila.length) return
    movendo = true
    const alvo = posicao
    posicao = null
    void canal.enviar('mover', { guia, ...alvo }).catch(() => {}).finally(() => {
      movendo = false
      if (vivo && posicao && !movimento) movimento = window.setTimeout(mover, 30)
    })
  }
  function apontar(e: MouseEvent) {
    if (e.target instanceof HTMLInputElement || fila.length) return
    posicao = ponto(e) || null
    if (!movimento) movimento = window.setTimeout(mover, canal.conectado() ? 30 : 100)
  }
  function agendar() {
    if (!quadro && vivo && fila.length) quadro = requestAnimationFrame(enviar)
  }
  function enviar() {
    quadro = 0
    if (!vivo || !fila.length || emVoo >= (canal.conectado() ? 4 : 1)) return
    const entrada = fila.shift()!
    const { ponto } = entrada
    emVoo++
    const pedido = 'clique' in entrada
      ? canal.enviar('clicar', { guia, ...ponto, endereco })
      : canal.enviar('rolar', { guia, ...ponto, delta: entrada.delta })
    void pedido.then(r => {
      if (vivo && 'clique' in entrada && entrada.clique === ultimoClique) aoClique(r)
    }, erro => {
      if (vivo && 'clique' in entrada && entrada.clique === ultimoClique) avisar(erro.message)
    }).finally(() => { emVoo--; agendar() })
    agendar()
  }
  function rolar(p: Ponto, delta: number) {
    concluirEdicao()
    ultimoClique++ // não reabrir um campo solicitado antes da rolagem
    posicao = null
    const anterior = fila.at(-1)
    // Não fundir trocas de sentido ou de alvo, inclusive em listas aninhadas.
    if (anterior && 'delta' in anterior && Math.sign(anterior.delta) === Math.sign(delta) &&
        anterior.ponto.x === p.x && anterior.ponto.y === p.y &&
        anterior.ponto.largura === p.largura && anterior.ponto.altura === p.altura) {
      anterior.delta = Math.max(-1600, Math.min(1600, anterior.delta + delta))
    } else {
      if (fila.length >= 12) return
      fila.push({ ponto: p, delta: Math.max(-1600, Math.min(1600, delta)) })
    }
    agendar()
  }
  function girar(e: WheelEvent) {
    if (e.ctrlKey || !e.deltaY) return
    const p = ponto(e)
    if (!p) return
    e.preventDefault()
    const r = tela.getBoundingClientRect()
    const unidade = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? p.altura : Math.max(p.largura / r.width, p.altura / r.height)
    rolar(p, e.deltaY * unidade)
  }
  function tecla(e: KeyboardEvent) {
    if (e.target !== el || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return
    const r = tela.getBoundingClientRect()
    const p = ponto({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })
    if (!p) return
    const pagina = 0.9 * p.altura
    const passos: Record<string, number> = { PageUp: -pagina, PageDown: pagina, ' ': e.shiftKey ? -pagina : pagina, ArrowDown: 40, ArrowUp: -40 }
    if (!Object.hasOwn(passos, e.key)) return
    e.preventDefault()
    rolar(p, passos[e.key])
  }
  let y: number | undefined, toqueInicial: Ponto | null
  function toque(e: TouchEvent) {
    const t = e.touches.length === 1 && e.touches[0]
    if (!t) { y = undefined; return }
    if (e.type === 'touchstart') toqueInicial = ponto(t) || null
    if (e.type === 'touchmove' && toqueInicial && y !== undefined && y !== t.clientY) {
      const r = tela.getBoundingClientRect()
      rolar(toqueInicial, (y - t.clientY) * Math.max(toqueInicial.largura / r.width, toqueInicial.altura / r.height))
    }
    y = t.clientY
  }
  function clicar(e: MouseEvent) {
    if (e.target instanceof HTMLInputElement) return
    const p = ponto(e)
    if (!p) return
    el.focus({ preventScroll: true })
    concluirEdicao()
    posicao = null
    avisar('')
    if (fila.length >= 16) { avisar('Aguarde a página responder e tente de novo.'); return }
    fila.push({ ponto: p, clique: ++ultimoClique })
    if (!quadro) enviar()
  }
  el.addEventListener('click', clicar)
  el.addEventListener('mousemove', apontar)
  el.addEventListener('wheel', girar, { passive: false })
  el.addEventListener('keydown', tecla)
  el.addEventListener('touchstart', toque)
  el.addEventListener('touchmove', toque)
  return () => {
    vivo = false
    cancelAnimationFrame(quadro)
    window.clearTimeout(movimento)
    el.removeEventListener('click', clicar)
    el.removeEventListener('mousemove', apontar)
    el.removeEventListener('wheel', girar)
    el.removeEventListener('keydown', tecla)
    el.removeEventListener('touchstart', toque)
    el.removeEventListener('touchmove', toque)
  }
}
