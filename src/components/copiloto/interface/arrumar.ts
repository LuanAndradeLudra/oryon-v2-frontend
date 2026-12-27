// A resposta que veio só em texto, montada com as peças da casa. O nível Rápido às vezes responde em tabela, em lista numerada ou
// em tópicos com números, e pedir de novo ao modelo faria a pessoa ver um texto ser trocado por outro. Aqui a troca é na leitura:
// o mesmo conteúdo, palavra por palavra, já aparece desenhado enquanto chega, sem custo. O que não tem um desenho óbvio fica texto.

const FONTE = /\[(F\d{1,3})\]/g
const TABELA = /^\s*\|.*\|\s*$/
const SEPARADOR = /^\s*\|[\s:|-]*-[\s:|-]*\|\s*$/
const NUMERADO = /^(\d{1,2})\.\s+(.*)$/
const TOPICO = /^[-*]\s+(.*)$/
/** O que vem recuado embaixo de um item é dele. */
const DE_DENTRO = /^\s{2,}(?:[-*]|\d{1,2}\.)?\s*(\S.*)$/
/** "**Título:** resto", "**Título**: resto" e "**Título.** resto". */
const COM_TITULO = /^\*\*([^*\n]{1,90}?)\s*[:.]?\*\*\u200B?\s*[:.–—-]?\s*(.*)$/
/** O valor no começo do tópico: "402", "R$ 5.380", "73%", "16 min 54 s". Não o começo de uma data, de uma faixa ou de "1ª". */
const VALOR = /^(?:(mediana|média) de )?((?:R\$\s?)?\d[\d.,]*\d|(?:R\$\s?)?\d)(\s?%|\s(?:min|h|s)\b(?:\s\d{1,2}\s(?:min|s)\b)?)?(?![\p{L}\p{N}ªº/])(?!\s?(?:a|ou|até|e|x|–|-)\s?(?:R\$\s?)?\d)\s*(.*)$/iu
const MAIS_CARTOES = 6
/** Até aqui a frase cabe no cartão; a maior abre ao tocar. */
const NOTA_CURTA = 80

const js = (v: unknown): string => JSON.stringify(v)
/** A citação sai com o espaço dela: "a aba Equipe [F1]." termina em "Equipe.". */
const semFonte = (t: string): string => t.replace(/\s*\[F\d{1,3}\]/g, '').trim()
const semMarcas = (t: string): string => semFonte(t).replace(/\*\*|`|\u200B/g, '').replace(/\s+([.,;:])/g, '$1').replace(/\s{2,}/g, ' ').trim()
const maiuscula = (t: string): string => t.replace(/^\p{Ll}/u, (l) => l.toUpperCase())

/** O valor como número, quando a tela o escreve igual; senão, o texto como veio. */
function valorDe(bruto: string, unidade: string): { valor: number | string; formato?: string } {
  const comum = /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d)?$/.test(bruto)
  if (comum && (unidade === '' || unidade === '%')) return { valor: Number(bruto.replace(/\./g, '').replace(',', '.')), ...(unidade ? { formato: 'porcento' } : {}) }
  return { valor: `${bruto}${unidade === '%' ? '%' : unidade ? ` ${unidade}` : ''}` }
}
function numeroDoTopico(t: string): Record<string, unknown> | null {
  const c = COM_TITULO.exec(t)
  const v = c && VALOR.exec(c[2])
  if (!c || !v || semMarcas(c[1]).length > 48) return null
  const nota = maiuscula(semMarcas(v[4]).replace(/^[,;.:–—-]\s*/, ''))
  return { rotulo: `${semMarcas(c[1])}${v[1] ? ` (${v[1].toLowerCase()})` : ''}`, ...valorDe(v[2], (v[3] ?? '').trim()), ...(nota ? { [nota.length > NOTA_CURTA ? 'detalhe' : 'nota']: nota } : {}) }
}

/** A peça, com as fontes que o trecho cita: uma vai no selo da peça; mais de uma, numa linha embaixo. */
function comFontes(nome: string, props: string, trecho: string): string[] {
  const fontes = [...new Set([...trecho.matchAll(FONTE)].map((m) => m[1]))]
  const peca = `<${nome} ${props}${fontes.length === 1 && nome !== 'steps' ? ` fonte=${js(fontes[0])}` : ''}/>`
  return ['', peca, '', ...(fontes.length > 1 || (fontes.length && nome === 'steps') ? [fontes.map((f) => `[${f}]`).join(' '), ''] : [])]
}

/** O texto com as peças no lugar do que elas mostram melhor; o mesmo texto, se não há nada para montar. */
export function arrumarTexto(texto: string): string {
  const linhas = texto.split(/\r?\n/)
  const out: string[] = []
  let montou = false
  let codigo = false
  for (let i = 0; i < linhas.length;) {
    const l = linhas[i]
    if (/^\s*```/.test(l)) codigo = !codigo
    if (codigo || /^\s*(?:```|>)/.test(l)) { out.push(l); i += 1; continue }

    if (TABELA.test(l) && SEPARADOR.test(linhas[i + 1] ?? '')) {
      let f = i + 2
      while (f < linhas.length && TABELA.test(linhas[f])) f += 1
      const celulas = (x: string) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => semFonte(c))
      const colunas = celulas(l).map(semMarcas)
      if (colunas.length > 1) {
        const corpo = linhas.slice(i + 2, f).map(celulas)
        out.push(...comFontes('table', `colunas={${js(colunas)}} linhas={${js(corpo.map((r) => colunas.map((_, k) => r[k] ?? '')))}}`, linhas.slice(i, f).join('\n')))
        montou = true
        i = f
        continue
      }
    }

    const n = NUMERADO.exec(l)
    if (n && n[1] === '1' && COM_TITULO.test(n[2])) {
      const itens: Array<{ titulo: string; detalhe: string }> = []
      let f = i
      while (f < linhas.length) {
        const m = NUMERADO.exec(linhas[f])
        const dentro = !m && itens.length ? DE_DENTRO.exec(linhas[f]) : null
        if (m) {
          const c = COM_TITULO.exec(m[2])
          itens.push(c ? { titulo: semMarcas(c[1]), detalhe: maiuscula(semFonte(c[2])) } : { titulo: semMarcas(m[2]), detalhe: '' })
        } else if (dentro) {
          const ultimo = itens[itens.length - 1]
          ultimo.detalhe = [ultimo.detalhe, semFonte(dentro[1])].filter(Boolean).join(' ')
        } else if (linhas[f].trim() || !(NUMERADO.test(linhas[f + 1] ?? '') || DE_DENTRO.test(linhas[f + 1] ?? ''))) break
        f += 1
      }
      out.push(...comFontes('steps', `dados={${js(itens)}}`, linhas.slice(i, f).join('\n')))
      montou = true
      i = f
      continue
    }

    if (TOPICO.test(l)) {
      const cartoes: Array<Record<string, unknown>> = []
      let f = i
      for (; f < linhas.length && cartoes.length < MAIS_CARTOES; f += 1) {
        const t = TOPICO.exec(linhas[f])
        const c = t && !DE_DENTRO.test(linhas[f + 1] ?? '') ? numeroDoTopico(t[1]) : null
        if (!c) break
        cartoes.push(c)
      }
      if (cartoes.length > 1) {
        out.push(...comFontes('numbers', `dados={${js(cartoes)}}`, linhas.slice(i, f).join('\n')))
        montou = true
        i = f
        continue
      }
      // A lista inteira segue como texto: um cartão no meio dela a partiria em duas.
      while (i < linhas.length && (TOPICO.test(linhas[i]) || DE_DENTRO.test(linhas[i]))) out.push(linhas[i++])
      continue
    }
    out.push(l)
    i += 1
  }
  return montou ? out.join('\n').replace(/\n{3,}/g, '\n\n').trim() : texto
}
