// ─── O QR code de um link, desenhado aqui ────────────────────────────────────
//
// Sem biblioteca e sem serviço de fora: o endereço da página não sai do app. Só o que um link precisa: texto em bytes,
// correção de erro média (M, aguenta ~15% do desenho sujo ou rasgado) e versões 1 a 10 (até 213 bytes).

/** Por versão (1 a 10), na correção M. */
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346]
const CORRECAO_POR_BLOCO = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26]
const BLOCOS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5]
const ALINHAMENTO = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]

/** A margem branca que o leitor precisa em volta, em módulos. */
export const MARGEM_DO_QR = 4

function vezes(a: number, b: number): number {
  let r = 0
  for (let i = 7; i >= 0; i--) r = ((r << 1) ^ ((r >>> 7) * 0x11d)) ^ (((b >>> i) & 1) * a)
  return r & 0xff
}

function divisor(grau: number): number[] {
  const r = new Array<number>(grau).fill(0)
  r[grau - 1] = 1
  let raiz = 1
  for (let i = 0; i < grau; i++) {
    for (let j = 0; j < grau; j++) r[j] = vezes(r[j], raiz) ^ (r[j + 1] ?? 0)
    raiz = vezes(raiz, 2)
  }
  return r
}

function resto(dados: number[], div: number[]): number[] {
  const r = div.map(() => 0)
  for (const b of dados) {
    const f = b ^ r.shift()!
    r.push(0)
    div.forEach((c, i) => { r[i] ^= vezes(c, f) })
  }
  return r
}

/** Os bytes do texto com cabeçalho, enchimento e correção, na ordem em que entram no desenho. */
function palavras(bytes: Uint8Array, v: number): number[] {
  const nBlocos = BLOCOS[v - 1]
  const nCorrecao = CORRECAO_POR_BLOCO[v - 1]
  const cabem = TOTAL[v - 1] - nBlocos * nCorrecao
  const bits: number[] = []
  const por = (valor: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((valor >>> i) & 1) }
  por(4, 4)
  por(bytes.length, v < 10 ? 8 : 16)
  bytes.forEach((b) => por(b, 8))
  por(0, Math.min(4, cabem * 8 - bits.length))
  por(0, (8 - (bits.length % 8)) % 8)
  const dados: number[] = []
  for (let i = 0; i < bits.length; i += 8) dados.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  for (let enche = 0xec; dados.length < cabem; enche ^= 0xec ^ 0x11) dados.push(enche)

  const curtos = nBlocos - (TOTAL[v - 1] % nBlocos)
  const tamanhoCurto = Math.floor(TOTAL[v - 1] / nBlocos) - nCorrecao
  const div = divisor(nCorrecao)
  const blocos: Array<{ d: number[]; c: number[] }> = []
  for (let i = 0, k = 0; i < nBlocos; i++) {
    const d = dados.slice(k, k += tamanhoCurto + (i < curtos ? 0 : 1))
    blocos.push({ d, c: resto(d, div) })
  }
  const saida: number[] = []
  for (let i = 0; i <= tamanhoCurto; i++) for (const b of blocos) if (i < b.d.length) saida.push(b.d[i])
  for (let i = 0; i < nCorrecao; i++) for (const b of blocos) saida.push(b.c[i])
  return saida
}

const MASCARAS: Array<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

/** Quanto o desenho atrapalha o leitor (as quatro regras da norma): vence a máscara com menos. */
function custo(m: boolean[][]): number {
  const n = m.length
  let total = 0
  let pretos = 0
  for (const linhas of [m, m[0].map((_, x) => m.map((l) => l[x]))]) {
    for (const l of linhas) {
      for (let i = 0; i < n;) {
        let j = i
        while (j < n && l[j] === l[i]) j++
        if (j - i >= 5) total += j - i - 2
        i = j
      }
      const s = l.map((p) => (p ? '1' : '0')).join('')
      for (let i = 0; i + 11 <= n; i++) if (s.startsWith('10111010000', i) || s.startsWith('00001011101', i)) total += 40
    }
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (m[y][x]) pretos++
      if (x + 1 < n && y + 1 < n && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) total += 3
    }
  }
  return total + Math.floor(Math.abs((pretos * 100) / (n * n) - 50) / 5) * 10
}

/** Os módulos (linha por linha, sem a margem); nulo quando o texto não cabe. */
export function qrDoTexto(texto: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(texto)
  const v = TOTAL.findIndex((t, i) => 4 + (i < 9 ? 8 : 16) + bytes.length * 8 <= (t - BLOCOS[i] * CORRECAO_POR_BLOCO[i]) * 8) + 1
  if (!v || !bytes.length) return null
  const n = v * 4 + 17
  const m = Array.from({ length: n }, () => new Array<boolean>(n).fill(false))
  const fixo = Array.from({ length: n }, () => new Array<boolean>(n).fill(false))
  const marcar = (x: number, y: number, preto: boolean) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = preto; fixo[y][x] = true } }

  for (let i = 0; i < n; i++) { marcar(6, i, i % 2 === 0); marcar(i, 6, i % 2 === 0) }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy))
      marcar(cx + dx, cy + dy, d !== 2 && d !== 4)
    }
  }
  const al = ALINHAMENTO[v - 1]
  al.forEach((cy, i) => al.forEach((cx, j) => {
    const noCanto = (i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)
    if (!noCanto) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) marcar(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }))
  if (v >= 7) {
    let r = v
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25)
    const bits = (v << 12) | r
    for (let i = 0; i < 18; i++) {
      const preto = ((bits >>> i) & 1) === 1
      marcar(n - 11 + (i % 3), Math.floor(i / 3), preto)
      marcar(Math.floor(i / 3), n - 11 + (i % 3), preto)
    }
  }
  /** A correção (M = 0) e a máscara, escritas duas vezes. */
  const formato = (mascara: number) => {
    let r = mascara
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537)
    const bits = ((mascara << 10) | r) ^ 0x5412
    const bit = (i: number) => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) marcar(8, i, bit(i))
    marcar(8, 7, bit(6)); marcar(8, 8, bit(7)); marcar(7, 8, bit(8))
    for (let i = 9; i < 15; i++) marcar(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) marcar(n - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) marcar(8, n - 15 + i, bit(i))
    marcar(8, n - 8, true)
  }
  formato(0)

  const dados = palavras(bytes, v)
  let i = 0
  for (let direita = n - 1; direita >= 1; direita -= 2) {
    if (direita === 6) direita = 5
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = direita - j
      const y = ((direita + 1) & 2) === 0 ? n - 1 - k : k
      if (!fixo[y][x] && i < dados.length * 8) { m[y][x] = ((dados[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++ }
    }
  }

  const inverter = (mascara: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixo[y][x] && MASCARAS[mascara](x, y)) m[y][x] = !m[y][x] }
  let melhor = 0
  let menor = Infinity
  for (let k = 0; k < 8; k++) {
    inverter(k); formato(k)
    const c = custo(m)
    if (c < menor) { menor = c; melhor = k }
    inverter(k)
  }
  inverter(melhor); formato(melhor)
  return m
}

/** O desenho num `path` só, com a margem branca já contada na `viewBox` (0 0 lado lado). */
export function desenhoDoQr(m: boolean[][]): { lado: number; d: string } {
  const d = m.flatMap((l, y) => l.map((p, x) => (p ? `M${x + MARGEM_DO_QR} ${y + MARGEM_DO_QR}h1v1h-1z` : ''))).join('')
  return { lado: m.length + 2 * MARGEM_DO_QR, d }
}

/** A imagem para imprimir: cada módulo com 24 pontos, sem borrar. */
export function imagemDoQr(m: boolean[][], ponto = 24): Promise<Blob> {
  const lado = (m.length + 2 * MARGEM_DO_QR) * ponto
  const tela = document.createElement('canvas')
  tela.width = tela.height = lado
  const c = tela.getContext('2d')
  if (!c) return Promise.reject(new Error('sem_canvas'))
  c.fillStyle = '#fff'
  c.fillRect(0, 0, lado, lado)
  c.fillStyle = '#000'
  m.forEach((l, y) => l.forEach((p, x) => { if (p) c.fillRect((x + MARGEM_DO_QR) * ponto, (y + MARGEM_DO_QR) * ponto, ponto, ponto) }))
  return new Promise((ok, erro) => tela.toBlob((b) => (b ? ok(b) : erro(new Error('sem_imagem'))), 'image/png'))
}
