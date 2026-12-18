import { acompanharMovimento } from './rolagemInterna'

// Usar apenas os quadros que o site já produziu. Não trocar a geometria
// do Chromium, nem avançar o conteúdo além da posição confirmada.
export function rolagemLocal(camada: HTMLDivElement, img: HTMLCanvasElement) {
  let interno: ReturnType<typeof acompanharMovimento>
  let liberar = 0, rAF = 0, anterior = 0, atual = 0, pico = 0
  const tempos: number[] = []

  function limpar() {
    window.clearTimeout(liberar)
    cancelAnimationFrame(rAF)
    rAF = 0
    interno?.faixa.remove()
    interno = undefined
    camada.style.visibility = 'hidden'
  }

  function desenhar(agora: number) {
    rAF = 0
    if (!interno) return
    const { base, faixa, h } = interno
    const dt = Math.max(1, Math.min(40, agora - anterior))
    anterior = agora
    atual += (base - atual) * (1 - Math.exp(-dt / 28))
    tempos.push(agora)
    while (tempos.length > 10) tempos.shift()
    const duracao = agora - tempos[0]
    if (tempos.length >= 6 && duracao > 60) pico = Math.max(pico, Math.round(1000 * (tempos.length - 1) / duracao))
    if (Math.abs(atual - base) < 1) { camada.style.visibility = 'hidden'; return }
    faixa.style.transform = 'translate3d(0,' + (-atual * 50 / h) + '%,0)'
    camada.style.visibility = 'visible'
    rAF = requestAnimationFrame(desenhar)
  }

  function rolar(passo: number) {
    if (!passo || !img.height || Math.abs(img.clientWidth - img.clientHeight * img.width / img.height) > 3) return
    const sentido = Math.sign(passo)
    if (interno?.sentido !== sentido) {
      limpar()
      try { interno = acompanharMovimento(img, sentido) } catch { return }
      if (!interno) return
      atual = interno.base
      tempos.length = 0
    }
    window.clearTimeout(liberar)
    liberar = window.setTimeout(limpar, 500)
  }
  function quadro() {
    if (!interno) return
    try {
      const m = interno.receber()
      if (!m) return
      const { faixa, h, base } = interno
      atual = Math.max(0, Math.min(h, atual - m.delta))
      if (rAF && Math.abs(atual - base) > h * .55) atual = base - m.delta
      camada.style.clipPath = 'inset(' + m.topo * 100 / h + '% 0 ' + m.rodape * 100 / h + '% 0)'
      if (!faixa.parentNode) camada.replaceChildren(faixa)
      if (!rAF) {
        anterior = performance.now() - 8
        desenhar(performance.now())
      }
    } catch { limpar() }
  }
  return {
    rolar, quadro, limpar, fechar: limpar,
    diagnostico: () => pico ? ' · rolagem local até ' + pico + ' FPS' : '',
  }
}
