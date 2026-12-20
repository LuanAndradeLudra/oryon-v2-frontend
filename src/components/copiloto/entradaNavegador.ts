import type { GuiasDoNavegador } from './api'
import type { criarCanal } from './canalNavegador'
import { pontoNaImagem } from './geometriaNavegador'

type Ponto = NonNullable<ReturnType<typeof pontoNaImagem>>
type Movimento = Ponto & { fora?: true }
type Entrada = { ponto: Ponto; delta: number } | { ponto: Ponto; clique: number }

export function ouvirEntrada(el: HTMLDivElement, tela: HTMLCanvasElement | HTMLImageElement,
  canal: ReturnType<typeof criarCanal>, guia: number, endereco: string,
  concluirEdicao: () => void, aoClique: (resposta: GuiasDoNavegador) => void, avisar: (texto: string) => void) {
  let vivo = true, emVoo = 0, movendo = 0, timer = 0, ultimoClique = 0, proximo = 0
  let posicao: Movimento | null = null
  let dentro: Ponto | null = null
  const fila: Entrada[] = []
  function ponto(e: { clientX: number; clientY: number }) {
    return tela.dataset.pronta && pontoNaImagem(tela, e.clientX, e.clientY)
  }

  // O movimento mais recente substitui todos os intermediários. A janela cobre
  // a latência da rede, deixando vagas livres para a roda, o clique e o teclado.
  // Um único relógio para mouse e roda também limita telas de 120/144 Hz.
  function agendar() {
    if (!vivo || (!fila.length && !posicao)) return
    const ws = canal.conectado()
    if (emVoo >= (ws ? 7 : 1) || (!fila.length && movendo >= 5)) return
    const espera = Math.ceil(proximo - performance.now())
    if (espera > 0 && !(fila.length && 'clique' in fila[0])) {
      if (!timer) timer = window.setTimeout(() => { timer = 0; agendar() }, espera)
      return
    }
    const entrada = fila.shift()
    const alvo = entrada ? entrada.ponto : posicao!
    const clique = entrada && 'clique' in entrada ? entrada.clique : null
    if (!entrada) { movendo++; posicao = null }
    proximo = performance.now() + (ws ? 16 : 50)
    emVoo++
    const pedido = !entrada ? canal.enviar('mover', { guia, ...alvo })
      : 'clique' in entrada ? canal.enviar('clicar', { guia, ...alvo, endereco })
      : canal.enviar('rolar', { guia, ...alvo, delta: entrada.delta })
    void pedido.then(r => {
      if (vivo && clique === ultimoClique) aoClique(r)
    }, erro => {
      if (vivo && clique === ultimoClique) avisar(erro.message)
    }).finally(() => {
      if (!entrada) movendo--
      emVoo--
      agendar()
    })
    if (fila.length || posicao) agendar()
  }
  function sair() {
    if (!dentro) return
    posicao = { ...dentro, x: 0, y: 0, fora: true }
    dentro = null
    agendar()
  }
  function apontar(e: MouseEvent) {
    const p = ponto(e)
    if (!p || e.target instanceof HTMLInputElement) { sair(); return }
    dentro = posicao = p
    agendar()
  }
  function rolar(p: Ponto, delta: number) {
    concluirEdicao()
    ultimoClique++ // não reabrir um campo solicitado antes da rolagem
    dentro = p
    posicao = null
    const anterior = fila.at(-1)
    // Não fundir trocas de sentido ou de alvo, inclusive em listas aninhadas.
    if (anterior && 'delta' in anterior && Math.sign(anterior.delta) === Math.sign(delta) &&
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
    dentro = p
    if (!timer || fila.length === 1) agendar()
  }
  el.addEventListener('click', clicar)
  el.addEventListener('mousemove', apontar, { passive: true })
  el.addEventListener('mouseleave', sair)
  el.addEventListener('wheel', girar, { passive: false })
  el.addEventListener('keydown', tecla)
  el.addEventListener('touchstart', toque)
  el.addEventListener('touchmove', toque)
  return () => {
    vivo = false
    window.clearTimeout(timer)
    el.removeEventListener('click', clicar)
    el.removeEventListener('mousemove', apontar)
    el.removeEventListener('mouseleave', sair)
    el.removeEventListener('wheel', girar)
    el.removeEventListener('keydown', tecla)
    el.removeEventListener('touchstart', toque)
    el.removeEventListener('touchmove', toque)
  }
}
