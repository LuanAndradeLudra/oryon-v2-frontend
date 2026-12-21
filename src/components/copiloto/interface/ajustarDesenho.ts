// O desenho livre é escrito sem ver a letra. Depois de desenhado, cada texto é medido: o que passa da caixa dele encolhe até
// caber, o que entra na caixa vizinha para antes dela, e o que sai do quadro faz o quadro crescer.

import { contraste } from '@/components/settings/sections/contrasteDoRelatorio'

const FOLGA = 7
const MENOR_LETRA = 10.5

/** Preto ou branco, o que se lê melhor sobre uma cor de fora da casa (a amostra de um site). */
function legivelSobre(cor: string): string {
  const h = cor.length === 4 ? `#${[...cor.slice(1)].map((x) => x + x).join('')}` : cor
  return contraste(h, '#ffffff') >= contraste(h, '#000000') ? '#ffffff' : '#000000'
}

export function ajustarDesenho(svg: SVGSVGElement, quadro: readonly [number, number, number, number]): void {
  if (typeof svg.getBBox !== 'function') return
  const desenhadas = [...svg.querySelectorAll<SVGGraphicsElement>('rect, circle, ellipse')].filter((f) => f.getAttribute('fill') !== 'none' || f.hasAttribute('stroke')).map((f) => ({ b: f.getBBox(), cor: f.getAttribute('fill') ?? '' })).filter(({ b }) => b.width > 24 && b.height > 14)
  const formas = desenhadas.map((f) => f.b)
  for (const t of svg.querySelectorAll<SVGTextElement>('text')) {
    const cheio = Number(t.dataset.cheio ?? (parseFloat(getComputedStyle(t).fontSize) || 13))
    t.dataset.cheio = String(cheio)
    t.setAttribute('font-size', String(cheio))
    t.removeAttribute('textLength')
    const b = t.getBBox()
    if (!b.width) continue
    const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2]
    const dentro = formas.filter((f) => cx > f.x && cx < f.x + f.width && cy > f.y && cy < f.y + f.height).sort((a, z) => a.width * a.height - z.width * z.height)[0]
    // Sobre cor cheia, a letra é branca; fora dela, vale a cor escolhida. Quem escreveu não viu o fundo nem o tema.
    const cor = desenhadas.find((f) => f.b === dentro)?.cor ?? ''
    t.setAttribute('fill', /^var\(--ui-f\d\)$/.test(cor) ? 'var(--ui-sobre)' : /^#[\da-f]{3,6}$/i.test(cor) ? legivelSobre(cor) : t.dataset.letra ?? 'var(--tx)')
    let cabe = Infinity
    if (dentro) cabe = dentro.width - 2 * FOLGA
    else {
      const vizinha = formas.filter((f) => f.x > b.x && f.x < b.x + b.width && f.y < b.y + b.height - 2 && f.y + f.height > b.y + 2).sort((a, z) => a.x - z.x)[0]
      if (vizinha && t.getAttribute('text-anchor') !== 'middle' && t.getAttribute('text-anchor') !== 'end') cabe = vizinha.x - FOLGA - b.x
    }
    if (b.width <= cabe || cabe < 20) continue
    t.setAttribute('font-size', String(Math.max(MENOR_LETRA, cheio * (cabe / b.width))))
    if (t.getBBox().width > cabe) { t.setAttribute('textLength', String(cabe)); t.setAttribute('lengthAdjust', 'spacingAndGlyphs') }
  }
  // Dois nomes na mesma linha, um por cima do outro: o segundo desce um degrau.
  const soltos = [...svg.querySelectorAll<SVGTextElement>('text')]
  soltos.forEach((t) => t.removeAttribute('dy'))
  const postos: DOMRect[] = []
  for (const t of soltos.map((x) => ({ x, b: x.getBBox() })).sort((a, z) => a.b.x - z.b.x)) {
    const { b } = t
    const bate = (y: number) => postos.some((q) => Math.min(q.x + q.width, b.x + b.width) - Math.max(q.x, b.x) > 1 && Math.min(q.y + q.height, y + b.height) - Math.max(q.y, y) > 4)
    let y = b.y
    for (let i = 0; i < 3 && bate(y); i += 1) y += b.height
    if (y !== b.y && !bate(y)) t.x.setAttribute('dy', String(y - b.y))
    else y = b.y
    postos.push(new DOMRect(b.x, y, b.width, b.height))
  }
  const tudo = svg.getBBox()
  const [x, y, w, h] = quadro
  const [x0, y0] = [Math.min(x, tudo.x - 4), Math.min(y, tudo.y - 4)]
  svg.setAttribute('viewBox', [x0, y0, Math.max(x + w, tudo.x + tudo.width + 4) - x0, Math.max(y + h, tudo.y + tudo.height + 4) - y0].map((n) => Math.round(n * 10) / 10).join(' '))
}
