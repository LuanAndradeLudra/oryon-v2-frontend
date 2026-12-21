import type { criarCanal } from './canalNavegador'
import { pontoNaImagem } from './geometriaNavegador'

type Ponto = NonNullable<ReturnType<typeof pontoNaImagem>>
type Rolagem = { ponto: Ponto; delta: number }

// A janela do navegador é para assistir (20/12): a pessoa só rola para ler (roda, teclas de rolagem, toque).
// Clique, movimento e digitação não saem daqui; navegar é com o Copiloto.
export function ouvirEntrada(el: HTMLDivElement, tela: HTMLElement, canal: ReturnType<typeof criarCanal>, guia: number) {
  let vivo = true, emVoo = 0, timer = 0, proximo = 0
  const fila: Rolagem[] = []
  function ponto(e: { clientX: number; clientY: number }) {
    return tela.dataset.pronta && pontoNaImagem(tela, e.clientX, e.clientY)
  }

  // Um único relógio também limita telas de 120/144 Hz; a janela de envios cobre a latência da rede.
  function agendar() {
    if (!vivo || !fila.length) return
    const ws = canal.conectado()
    if (emVoo >= (ws ? 7 : 1)) return
    const espera = Math.ceil(proximo - performance.now())
    if (espera > 0) {
      if (!timer) timer = window.setTimeout(() => { timer = 0; agendar() }, espera)
      return
    }
    const { ponto: alvo, delta } = fila.shift()!
    proximo = performance.now() + (ws ? 16 : 50)
    emVoo++
    void canal.enviar('rolar', { guia, ...alvo, delta }).catch(() => undefined).finally(() => {
      emVoo--
      agendar()
    })
    if (fila.length) agendar()
  }
  function rolar(p: Ponto, delta: number) {
    const anterior = fila.at(-1)
    // Não fundir trocas de sentido ou de alvo, inclusive em listas aninhadas.
    if (anterior && Math.sign(anterior.delta) === Math.sign(delta) &&
        anterior.ponto.x === p.x && anterior.ponto.y === p.y &&
        anterior.ponto.largura === p.largura && anterior.ponto.altura === p.altura) {
      const soma = anterior.delta + delta
      anterior.delta = Math.max(-1600, Math.min(1600, soma))
      delta = soma - anterior.delta
    }
    if (delta) {
      if (fila.length >= 12) return
      fila.push({ ponto: p, delta: Math.max(-1600, Math.min(1600, delta)) })
    }
    // HTTP não garante a ordem entre chamadas simultâneas. Agrupar uma
    // rajada curta no mesmo lote e esperar a resposta antes do envio seguinte.
    if (!canal.conectado() && !timer && !emVoo) {
      timer = window.setTimeout(() => { timer = 0; agendar() }, 0)
    } else if (canal.conectado() || !timer) agendar()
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
  el.addEventListener('wheel', girar, { passive: false })
  el.addEventListener('keydown', tecla)
  el.addEventListener('touchstart', toque)
  el.addEventListener('touchmove', toque)
  return () => {
    vivo = false
    window.clearTimeout(timer)
    el.removeEventListener('wheel', girar)
    el.removeEventListener('keydown', tecla)
    el.removeEventListener('touchstart', toque)
    el.removeEventListener('touchmove', toque)
  }
}
