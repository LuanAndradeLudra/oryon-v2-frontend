import type { QuadroDoNavegador } from './PainelDoNavegador'

type Video = NonNullable<QuadroDoNavegador['video']>
type Quadro = { src: string; n: number; jpeg?: Blob }

function comoBlob({ jpeg, src }: Quadro) {
  if (jpeg) return jpeg
  const prefixo = 'data:image/jpeg;base64,'
  if (!src.startsWith(prefixo)) throw new Error('Quadro inválido')
  return new Blob([Uint8Array.from(atob(src.slice(prefixo.length)), c => c.charCodeAt(0))], { type: 'image/jpeg' })
}

// Nunca simular deslocamentos sobre a imagem. Só o Chromium conhece a posição
// de áreas roláveis, cabeçalhos fixos, animações, caixas de diálogo e iframes.
export function exibirVideo(video: Video, tela: HTMLCanvasElement | HTMLImageElement,
  confirmar: (n: number) => void, diagnostico: (texto: string) => void) {
  let vivo = true, frame = 0, decodificando = false
  let recente: Quadro | undefined
  let pronto: { imagem: ImageBitmap; n: number } | undefined
  let inicio = performance.now(), exibidos = 0, descartados = 0
  const canvas = tela instanceof HTMLCanvasElement ? tela : null
  const ctx = canvas?.getContext('2d', { alpha: false })
  const exibido = (n: number, largura: number, altura: number) => {
    if (!vivo) return
    if (!tela.dataset.pronta || tela.dataset.pronta !== largura + 'x' + altura) {
      tela.dataset.pronta = largura + 'x' + altura
      tela.parentElement?.style.setProperty('--proporcao', String(largura / altura))
    }
    confirmar(n)
    exibidos++
    const agora = performance.now()
    if (agora - inicio >= 1000) {
      diagnostico(Math.round(1000 * exibidos / (agora - inicio)) + ' quadros/s · ' + descartados + ' descartados')
      inicio = agora
      exibidos = descartados = 0
    }
  }
  const desenhar = () => {
    frame = 0
    if (!pronto || !canvas || !ctx || !vivo) return
    const { imagem, n } = pronto
    pronto = undefined
    try {
      if (canvas.width !== imagem.width) canvas.width = imagem.width
      if (canvas.height !== imagem.height) canvas.height = imagem.height
      ctx.drawImage(imagem, 0, 0)
      exibido(n, imagem.width, imagem.height)
    } finally { imagem.close() }
  }
  // Uma decodificação por vez, um bitmap pronto e só o JPEG mais recente
  // aguardando. A confirmação cumulativa inclui os quadros substituídos.
  async function decodificar() {
    if (!vivo || !recente || decodificando) return
    const alvo = recente
    recente = undefined
    decodificando = true
    try {
      const imagem = await createImageBitmap(comoBlob(alvo))
      if (!vivo) { imagem.close(); return }
      if (pronto) { pronto.imagem.close(); descartados++ }
      pronto = { imagem, n: alvo.n }
      if (!frame) frame = requestAnimationFrame(desenhar)
    } catch {
      descartados++ // O canvas mantém a última imagem íntegra.
    } finally {
      decodificando = false
      if (recente) void decodificar()
    }
  }
  const parar = video.assinar((src, n, _pos, jpeg) => {
    if (tela instanceof HTMLImageElement) {
      tela.onload = () => exibido(n, tela.naturalWidth, tela.naturalHeight)
      tela.src = src
      return
    }
    if (recente) descartados++
    recente = { src, n, jpeg }
    void decodificar()
  })
  return () => {
    vivo = false
    parar()
    cancelAnimationFrame(frame)
    pronto?.imagem.close()
    if (tela instanceof HTMLImageElement) tela.onload = null
    delete tela.dataset.pronta
  }
}
