// A imagem de uma peça, sem biblioteca: cada elemento leva o estilo calculado dele para um clone, o clone entra num SVG, e o SVG
// é desenhado num canvas, em dobro (fica nítido na tela de alta densidade). O que é do navegador e não do estilo (a fonte de
// fora, o "::after") pode sair diferente; o resto sai como a pessoa vê. A fonte da marca vai dentro da imagem.

const MAX_DE_ELEMENTOS = 4_000
/** A fonte da marca, do mesmo endereço que o app usa (`index.css`). Na imagem, ela precisa ir dentro: lá o navegador não busca nada. */
const FONTE = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600&display=swap'
let fonteEmbutida: Promise<string> | null = null

const comoDado = async (url: string): Promise<string> => {
  const b = await (await fetch(url)).blob()
  return new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = falha; r.readAsDataURL(b) })
}
/** O `@font-face` latino dos pesos 400 e 600, com o arquivo dentro. Vazio: não deu (sem rede, bloqueado), e a imagem usa a do sistema. */
function fonteDaMarca(): Promise<string> {
  fonteEmbutida ??= (async () => {
    const css = await (await fetch(FONTE)).text()
    const latinas = css.split('@font-face').filter((b) => /U\+0000-00FF/.test(b))
    const faces = await Promise.all(latinas.map(async (b) => {
      const url = /url\((https:[^)]+\.woff2)\)/.exec(b)?.[1]
      const peso = /font-weight:\s*(\d+)/.exec(b)?.[1]
      return url && peso ? `@font-face{font-family:'Plus Jakarta Sans';font-weight:${peso};src:url(${await comoDado(url)}) format('woff2')}` : ''
    }))
    return faces.join('')
  })().catch(() => '')
  return fonteEmbutida
}

function comEstilo(origem: Element, copia: Element): void {
  const s = getComputedStyle(origem)
  const alvo = (copia as HTMLElement).style
  for (let i = 0; i < s.length; i += 1) { const k = s[i]; alvo.setProperty(k, s.getPropertyValue(k), s.getPropertyPriority(k)) }
  // A animação de entrada não roda dentro da imagem: o estado final já vale.
  alvo.setProperty('animation', 'none')
  alvo.setProperty('transition', 'none')
}

/** O PNG da peça. Nulo: o navegador não deixou (ambiente sem canvas, imagem recusada). */
export async function fotografar(el: HTMLElement): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof XMLSerializer === 'undefined') return null
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return null
  const copia = el.cloneNode(true) as HTMLElement
  const [a, b] = [[el, ...el.querySelectorAll('*')], [copia, ...copia.querySelectorAll('*')]]
  if (a.length > MAX_DE_ELEMENTOS) return null
  a.forEach((x, i) => { if (b[i]) comEstilo(x, b[i]) })
  // Os controles e o que só a tela usa (o menu da própria peça) ficam de fora.
  copia.querySelectorAll('[data-fora-da-foto]').forEach((x) => x.remove())
  copia.style.setProperty('margin', '0')
  const fundo = getComputedStyle(el).backgroundColor
  const [w, h] = [Math.ceil(r.width), Math.ceil(r.height)]
  const fonte = await fonteDaMarca()
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${fonte ? `<style>${fonte}</style>` : ''}<foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml">${new XMLSerializer().serializeToString(copia)}</div></foreignObject></svg>`
  const imagem = new Image()
  imagem.decoding = 'async'
  const carregou = new Promise<boolean>((ok) => { imagem.onload = () => ok(true); imagem.onerror = () => ok(false) })
  imagem.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  if (!(await carregou)) return null
  const escala = 2
  const canvas = document.createElement('canvas')
  canvas.width = w * escala
  canvas.height = h * escala
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.scale(escala, escala)
  if (fundo && fundo !== 'rgba(0, 0, 0, 0)') { ctx.fillStyle = fundo; ctx.fillRect(0, 0, w, h) }
  ctx.drawImage(imagem, 0, 0)
  return new Promise((ok) => { try { canvas.toBlob((x) => ok(x), 'image/png') } catch { ok(null) } })
}
