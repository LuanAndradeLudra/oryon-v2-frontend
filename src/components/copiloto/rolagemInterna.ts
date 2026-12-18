// Em aplicativos que rolam um contêiner de tela inteira, scrollY do documento
// fica em zero. Medir o deslocamento real nas colunas da imagem atual e anterior.
// Amostrar só durante o gesto, sem ler nem transmitir o conteúdo do documento.
const COLUNAS = 32
export function medirDeslocamento(a: Uint8Array, b: Uint8Array, sentido: number) {
  const h = a.length / COLUNAS
  if (a.length !== b.length || !sentido) return
  function erro(y: number, d: number) {
    let soma = 0
    const p = y * COLUNAS, q = (y + d) * COLUNAS
    for (let i = 0; i < COLUNAS; i++) soma += Math.min(50, Math.abs(a[q + i] - b[p + i]))
    return soma
  }
  // Só aceitar movimento vertical predominante, com detalhe suficiente.
  let melhor = 0, delta = 0
  const borda = Math.round(h * .09)
  for (let passo = 2; passo <= h * .70; passo++) {
    const d = passo * sentido
    const ini = borda + Math.max(0, -d), fim = h - borda - Math.max(0, d)
    let ganho = 0, n = 0, ruins = 0
    for (let y = ini; y < fim; y += 7) {
      const fixo = erro(y, 0)
      if (fixo < 70) continue
      const movido = erro(y, d)
      if (movido < fixo * .55) { ganho += Math.min(fixo - movido, 200); n++ }
      else if (movido >= fixo * .85) ruins++
    }
    if (n >= 6 && ruins < n && ganho > melhor) { melhor = ganho; delta = d }
  }
  if (!delta) return
  // Recortar barras que permaneceram imóveis nos dois quadros.
  function margem(inverter: boolean) {
    let ultima = 0, diferentes = 0
    for (let i = 0; i < h * .32; i++) {
      const e = erro(inverter ? h - i - 1 : i, 0)
      if (e < 45) { ultima = i + 1; diferentes = 0 }
      else if (++diferentes >= 4) break
    }
    return ultima
  }
  const topo = margem(false), rodape = margem(true)
  if (topo + rodape + Math.abs(delta) > h - 12) return
  return { delta, topo, rodape }
}

export function acompanharMovimento(img: HTMLCanvasElement, sentido: number) {
  const w = img.width, h = img.height
  if (!w || !h || w > 1440 || h > 1080) return
  const faixa = document.createElement('canvas')
  faixa.width = w
  faixa.height = 2 * h
  const ctx = faixa.getContext('2d', { alpha: false })
  const mini = document.createElement('canvas')
  mini.width = COLUNAS
  mini.height = h
  const amostra = mini.getContext('2d', { willReadFrequently: true })
  if (!ctx || !amostra) return
  amostra.imageSmoothingEnabled = false
  function ler() {
    amostra!.drawImage(img, 0, 0, COLUNAS, h)
    const rgba = amostra!.getImageData(0, 0, COLUNAS, h).data
    const linhas = new Uint8Array(COLUNAS * h)
    for (let i = 0; i < linhas.length; i++) linhas[i] = rgba[i * 4 + 1]
    return linhas
  }
  let antes = ler()
  const base = sentido > 0 ? h : 0
  ctx.drawImage(img, 0, base)
  return {
    sentido, faixa, base, h,
    receber() {
      if (img.height !== h || img.width !== w) return
      const depois = ler()
      const m = medirDeslocamento(antes, depois, sentido)
      if (!m) return
      antes = depois
      // Conservar a parte anterior que ainda está visível. Sobrepor os pixels
      // mais recentes sem repetir as barras fixas na emenda.
      const { delta, topo, rodape } = m
      ctx.drawImage(faixa, 0, -delta)
      const altura = h - topo - rodape
      ctx.drawImage(img, 0, topo, w, altura, 0, base + topo, w, altura)
      return m
    },
  }
}
