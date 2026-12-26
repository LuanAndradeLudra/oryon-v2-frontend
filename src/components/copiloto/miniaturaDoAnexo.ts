// ─── A miniatura da imagem anexada (26/12) ───────────────────────────────────
//
// O balão do pedido mostra a imagem que a pessoa mandou, e não só o nome do arquivo. A miniatura é feita aqui, na hora do
// envio, e fica só na memória desta tela: o anexo pode ter dado de paciente, e nada dele é guardado no navegador
// (a mesma regra de `interface/guardado.ts`). Recarregou a página, volta o nome do arquivo.

const MAIOR_LADO = 360
const MAX_NA_MEMORIA = 40
const feitas = new Map<string, string>()

/** Faz a miniatura sem segurar o envio. Só imagem; falhou, fica o nome do arquivo. */
export function guardarMiniatura(id: string, arquivo: File): void {
  if (!id || !/^image\/(?:png|jpeg|webp)$/.test(arquivo.type) || typeof createImageBitmap !== 'function') return
  void createImageBitmap(arquivo).then((bmp) => {
    const k = Math.min(1, MAIOR_LADO / Math.max(bmp.width, bmp.height))
    const tela = document.createElement('canvas')
    tela.width = Math.max(1, Math.round(bmp.width * k))
    tela.height = Math.max(1, Math.round(bmp.height * k))
    tela.getContext('2d')?.drawImage(bmp, 0, 0, tela.width, tela.height)
    bmp.close()
    if (feitas.size >= MAX_NA_MEMORIA) feitas.delete(feitas.keys().next().value as string)
    feitas.set(id, tela.toDataURL('image/jpeg', 0.8))
  }).catch(() => undefined)
}

export const miniaturaDoAnexo = (id: string): string | null => feitas.get(id) ?? null
