import type { EventoDaTrilha } from './api'

export const TIPO_FRAMES = 'application/vnd.oryon.frames'

// Uma leitura HTTP pode terminar no meio de um JPEG ou trazer vários quadros.
// Buffer fixo por transmissão. O Blob copia apenas os bytes válidos da imagem.
export function criarLeitorDeFrames(receber: (ev: EventoDaTrilha) => void) {
  const buffer = new Uint8Array(8 + 16384 + 450000)
  const view = new DataView(buffer.buffer)
  const decoder = new TextDecoder()
  let usados = 0, tamanho = 8, meta = 0, jpeg = 0
  return (dados: Uint8Array) => {
    let pos = 0
    while (pos < dados.length) {
      const n = Math.min(tamanho - usados, dados.length - pos)
      buffer.set(dados.subarray(pos, pos + n), usados)
      usados += n
      pos += n
      if (usados < tamanho) continue
      if (usados === 8) {
        meta = view.getUint32(0)
        jpeg = view.getUint32(4)
        if (!meta || meta > 16384 || jpeg > 450000) throw new Error('Quadro fora do limite.')
        tamanho = 8 + meta + jpeg
        continue
      }
      const ev = JSON.parse(decoder.decode(buffer.subarray(8, 8 + meta)))
      usados = 0
      tamanho = 8
      // `pagina` (modo vídeo) vem como a legenda e o ponteiro: com comprimento de JPEG 0.
      if (ev.tipo === 'quadro') {
        if (jpeg < 3 || buffer[8 + meta] !== 255 || buffer[9 + meta] !== 216 || buffer[10 + meta] !== 255) continue
        ev.jpeg = new Blob([buffer.subarray(8 + meta, 8 + meta + jpeg)], { type: 'image/jpeg' })
      } else if (ev.tipo !== 'legenda' && ev.tipo !== 'ponteiro' && ev.tipo !== 'pagina') continue
      receber({ ...ev, seq: 0, em: '' })
    }
  }
}
