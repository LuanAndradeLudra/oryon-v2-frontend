// "Consultou as métricas" vira "Consultando as métricas" enquanto ainda está acontecendo.

const PROPRIOS: Record<string, string> = { viu: 'Vendo', leu: 'Lendo', abriu: 'Abrindo', fez: 'Fazendo', escreveu: 'Escrevendo', refez: 'Refazendo', deu: 'Dando', pôs: 'Pondo' }

export function emCurso(rotulo: string): string {
  const comecou = /^Começou a ([a-zà-ú]+)r\b/i.exec(rotulo)
  if (comecou) return `${comecou[1][0].toUpperCase()}${comecou[1].slice(1)}ndo${rotulo.slice(comecou[0].length)}`
  const m = /^([\p{L}]+)(?=\s|$)/u.exec(rotulo)
  if (!m) return rotulo
  const verbo = PROPRIOS[m[1].toLowerCase()] ?? (/ou$/.test(m[1]) ? m[1].replace(/ou$/, 'ando') : /iu$/.test(m[1]) ? m[1].replace(/iu$/, 'indo') : null)
  return verbo ? `${verbo}${rotulo.slice(m[1].length)}` : rotulo
}
