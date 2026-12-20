// A imagem usa object-fit:contain. Descontar as margens também no zoom e durante a troca de largura.
export function pontoNaImagem(img: HTMLImageElement | HTMLCanvasElement, clientX: number, clientY: number) {
  const largura = 'naturalWidth' in img ? img.naturalWidth : img.width
  const altura = 'naturalHeight' in img ? img.naturalHeight : img.height
  const r = img.getBoundingClientRect()
  if (!largura || !altura || !r.width || !r.height) return null
  const escala = Math.min(r.width / largura, r.height / altura)
  const x = (clientX - r.left - r.width / 2) / (largura * escala) + 0.5
  const y = (clientY - r.top - r.height / 2) / (altura * escala) + 0.5
  return x >= 0 && x < 1 && y >= 0 && y < 1 ? { x, y, largura, altura } : null
}
