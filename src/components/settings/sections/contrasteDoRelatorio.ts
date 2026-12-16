// Contraste (WCAG) para a prévia do relatório decidir a cor do texto sobre a cor da marca,
// do mesmo jeito que o PDF.
const luminancia = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contraste(a: string, b: string): number {
  const [la, lb] = [luminancia(a), luminancia(b)]
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

export const TEXTO_ESCURO = '#111827'

/** Texto sobre a cor da marca: branco ou #111827, o que der mais contraste. */
export const textoSobre = (fundo: string): string =>
  contraste('#FFFFFF', fundo) >= contraste(TEXTO_ESCURO, fundo) ? '#FFFFFF' : TEXTO_ESCURO

/** Cor da marca usada como texto no branco: ela mesma se der 4,5:1, senão #111827. */
export const textoNoBranco = (cor: string): string => (contraste(cor, '#FFFFFF') >= 4.5 ? cor : TEXTO_ESCURO)
