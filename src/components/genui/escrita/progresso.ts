// O que já dá para mostrar enquanto o código chega: as seções (títulos h1–h3 e `data-titulo`) e, sem
// título, as peças do kit já chamadas. Só leitura de texto, nada é executado. Função pura.

const PECAS: Record<string, string> = {
  numero: 'Número', linha: 'Linha no tempo', barras: 'Barras', rosca: 'Rosca',
  mapaDeCalor: 'Mapa de calor', tabela: 'Tabela', meta: 'Meta e progresso',
}

const limpar = (t: string) => t.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

export function secoesDoCodigo(codigo: string, max = 12): string[] {
  const achadas: string[] = []
  const por = (t: string) => {
    const x = limpar(t).slice(0, 80)
    if (x && !achadas.includes(x)) achadas.push(x)
  }
  const re = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>|data-titulo="([^"]{1,120})"/gi
  for (let m = re.exec(codigo); m && achadas.length < max; m = re.exec(codigo)) por(m[2] ?? m[3] ?? '')
  if (achadas.length) return achadas
  const pecas = /oryon\.ui\.(numero|linha|barras|rosca|mapaDeCalor|tabela|meta)\s*\(/g
  for (let m = pecas.exec(codigo); m && achadas.length < max; m = pecas.exec(codigo)) por(PECAS[m[1]])
  return achadas
}

/** As últimas linhas não vazias do código (o "trecho" que o painel lateral mostra chegando). */
export function ultimasLinhas(codigo: string, n = 6): string[] {
  return codigo.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim()).slice(-n).map((l) => (l.length > 90 ? `${l.slice(0, 89)}…` : l))
}
