/** O tamanho da página em px: o natural da imagem, o do canvas, ou o `data-pronta` da moldura do vídeo (de `pagina.tela`). */
function tamanhoDaPagina(el: HTMLElement): [number, number] {
  if ('naturalWidth' in el) return [Number(el.naturalWidth), Number((el as HTMLImageElement).naturalHeight)]
  if ('width' in el && typeof el.width === 'number') return [el.width, (el as HTMLCanvasElement).height]
  const m = /^(\d+)x(\d+)$/.exec(el.dataset?.pronta ?? '')
  return m ? [Number(m[1]), Number(m[2])] : [0, 0]
}

// A imagem usa object-fit:contain. Descontar as margens também no zoom e durante a troca de largura.
// No vídeo, a moldura já é a área da página (o recorte): o ponto é relativo a ela, e o tamanho é o de `pagina.tela`.
export function pontoNaImagem(img: HTMLElement, clientX: number, clientY: number) {
  const [largura, altura] = tamanhoDaPagina(img)
  const r = img.getBoundingClientRect()
  if (!largura || !altura || !r.width || !r.height) return null
  const escala = Math.min(r.width / largura, r.height / altura)
  const x = (clientX - r.left - r.width / 2) / (largura * escala) + 0.5
  const y = (clientY - r.top - r.height / 2) / (altura * escala) + 0.5
  return x >= 0 && x < 1 && y >= 0 && y < 1 ? { x, y, largura, altura } : null
}

/**
 * O tamanho do `<video>` dentro da moldura (que tem a proporção da página): o vídeo ocupa `videoWidth/largura` dela,
 * ancorado no topo à esquerda. Vale para o vídeo de 1440×1080 (a página no canto) e para o do tamanho exato da página.
 * Sem as medidas do vídeo ainda, ele ocupa a moldura.
 */
export function recorteDoVideo(video: { videoWidth: number; videoHeight: number }, tela: { largura: number; altura: number }) {
  const largura = video.videoWidth || tela.largura, altura = video.videoHeight || tela.altura
  return { largura: (100 * largura) / tela.largura + '%', altura: (100 * altura) / tela.altura + '%' }
}
