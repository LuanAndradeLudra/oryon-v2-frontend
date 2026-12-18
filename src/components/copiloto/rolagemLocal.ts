import { copilotoApi, type FaixaNavegador } from './api'

// A superfície tem uma tela acima e até uma e meia abaixo. O vídeo continua
// chegando por baixo. Margens fixas e áreas de rolagem interna continuam remotas.
export function deslocar(f: FaixaNavegador, y: number, passo: number) {
  return Math.max(f.inicio, Math.min(f.fim - f.altura, y + passo))
}

export function rolagemLocal(camada: HTMLDivElement, img: HTMLImageElement, conversa: string, guia: number, endereco: string) {
  let faixa: FaixaNavegador | undefined
  let faixaImg: HTMLImageElement | undefined
  let remoto: number | undefined
  let atual = 0, destino = 0, anterior = 0, gesto = 0, limite = 0, gerar = 0, geracao = 0
  let rAF = 0, ativo = false, encerrado = false, buscando = false
  let pico = 0
  const tempos: number[] = []

  function preparar(espera: number) {
    window.clearTimeout(gerar)
    gerar = window.setTimeout(async () => {
      if (encerrado || document.hidden) return
      if (buscando || ativo) { preparar(300); return }
      buscando = true
      const g = geracao
      try {
        const { faixa: f } = await copilotoApi.controlarNavegador(conversa, 'faixa', { guia, endereco })
        if (!f || encerrado || g !== geracao || !f.imagem.startsWith('/9j/') || f.imagem.length > 1000000) return
        const nova = new Image()
        nova.src = 'data:image/jpeg;base64,' + f.imagem
        await nova.decode()
        if (encerrado || geracao !== g || nova.naturalWidth !== f.largura || nova.naturalHeight !== f.fim - f.inicio ||
            img.naturalWidth !== f.largura || img.naturalHeight !== f.altura) return
        nova.alt = ''
        nova.style.height = (f.fim - f.inicio) * 100 / f.altura + '%'
        camada.style.clipPath = 'inset(' + f.topo * 100 / f.altura + '% 0 ' + f.rodape * 100 / f.altura + '% 0)'
        camada.replaceChildren(nova)
        faixa = f
        faixaImg = nova
        remoto = f.y
      } catch { /* Sem faixa, a roda continua no Chromium. */ }
      finally { buscando = false }
    }, espera)
  }

  function ocultar() {
    ativo = false
    cancelAnimationFrame(rAF)
    rAF = 0
    window.clearTimeout(limite)
    camada.style.visibility = 'hidden'
  }
  function limpar() {
    geracao++
    ocultar()
    faixa = undefined
    faixaImg = undefined
    camada.replaceChildren()
    if (!encerrado) preparar(650)
  }
  function desenhar(agora: number) {
    rAF = 0
    if (!ativo || !faixa || !faixaImg) return
    const dt = Math.max(1, Math.min(40, agora - anterior))
    anterior = agora
    const distancia = destino - atual
    atual = Math.abs(distancia) < 1 ? destino : atual + distancia * (1 - Math.exp(-dt / 36))
    faixaImg.style.transform = 'translate3d(0,' + (faixa.inicio - atual) * 100 / (faixa.fim - faixa.inicio) + '%,0)'
    camada.style.visibility = 'visible'
    tempos.push(agora)
    while (tempos.length && tempos[0] < agora - 1000) tempos.shift()
    if (tempos.length >= 6) {
      const inicio = Math.max(0, tempos.length - 10)
      const intervalo = agora - tempos[inicio]
      if (intervalo > 60) pico = Math.max(pico, Math.round(1000 * (tempos.length - inicio - 1) / intervalo))
    }
    if (atual !== destino) rAF = requestAnimationFrame(desenhar)
    else if (remoto !== undefined && Math.abs(remoto - destino) < 2) ocultar()
  }
  function rolar(passo: number, y: number) {
    geracao++
    preparar(520)
    const f = faixa
    if (!f || remoto === undefined || !faixaImg || img.naturalWidth !== f.largura || img.naturalHeight !== f.altura ||
        y * f.altura < f.topo || y * f.altura > f.altura - f.rodape) return
    const w = img.clientWidth, h = img.clientHeight
    if (Math.abs(w - h * f.largura / f.altura) > 3) return
    if (!ativo) {
      if (remoto < f.inicio || remoto > f.fim - f.altura) return
      atual = destino = remoto
      anterior = performance.now() - 12
      tempos.length = 0
    }
    const novo = deslocar(f, destino, passo)
    if (novo === destino) return
    destino = novo
    gesto = performance.now()
    ativo = true
    if (!rAF) rAF = requestAnimationFrame(desenhar)
    window.clearTimeout(limite)
    limite = window.setTimeout(ocultar, 450)
  }
  function quadro(y?: number) {
    if (y === undefined) return
    remoto = y
    if (!ativo || rAF) return
    if (Math.abs(y - destino) < 2 || performance.now() - gesto > 300) ocultar()
  }
  preparar(650)
  return {
    rolar, quadro, limpar,
    diagnostico: () => pico ? ' · rolagem local até ' + pico + ' FPS' : faixa ? ' · rolagem local pronta' : '',
    fechar() { encerrado = true; limpar(); window.clearTimeout(gerar) },
  }
}
