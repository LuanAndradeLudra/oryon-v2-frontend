// A mesma leitura do gateway (`src/copiloto/gateway/blocos/cerca.ts` do agent-server): mudou lá, muda aqui. Na mensagem
// gravada, quem diz onde está cada bloco é o gateway; esta leitura serve ao texto ao vivo e a esconder o que sobrou.

export interface Cerca {
  inicio: number
  /** Depois do fecho, sem a quebra de linha. Sem fecho: até a primeira linha em branco, ou o fim do texto. */
  fim: number
  miolo: string
  fechada: boolean
  /** Dentro de um artefato: sai do texto dele, e nada é desenhado. */
  dentro: boolean
}

const LINHA_DE_CERCA = /^ {0,3}(`{3,})([^`]*)$/
/** O fecho colado no fim do JSON: `{…}```. */
const FECHO_COLADO = /`{3,}\s*$/
const ehBloco = (info: string): boolean => /^bloco(?![\w-])/i.test(info.trim())
const ehArtefato = (info: string): boolean => /^artefato(?![\w-])/i.test(info.trim())

export function cercasDeBloco(texto: string): Cerca[] {
  const cercas: Cerca[] = []
  if (!/```\s*bloco/i.test(texto)) return cercas
  /** A cerca de fora (artefato ou código), e o bloco aberto. */
  let fora: { crases: number; artefato: boolean } | null = null
  let bloco: { crases: number; inicio: number; miolo: number; vazia: number } | null = null
  const fechar = (fim: number, ateDoMiolo: number, fechada: boolean): void => {
    cercas.push({ inicio: bloco!.inicio, fim, miolo: texto.slice(bloco!.miolo, ateDoMiolo).trim(), fechada, dentro: fora !== null })
    bloco = null
  }
  /** O bloco que nunca fecha não leva o resto da resposta: acaba na primeira linha em branco depois do JSON. */
  const semFecho = (limite: number): void => {
    const fim = bloco!.vazia >= 0 ? bloco!.vazia : limite
    fechar(fim, fim, false)
  }
  for (let de = 0; de <= texto.length;) {
    const quebra = texto.indexOf('\n', de)
    const linha = texto.slice(de, quebra < 0 ? texto.length : quebra).replace(/\r$/, '')
    const m = LINHA_DE_CERCA.exec(linha)
    const abreBloco = m !== null && ehBloco(m[2])
    if (bloco && abreBloco) semFecho(de)
    if (bloco) {
      if (m && !m[2].trim() && m[1].length >= bloco.crases) fechar(de + linha.length, de, true)
      else if (!m && FECHO_COLADO.test(linha)) fechar(de + linha.length, de + linha.search(FECHO_COLADO), true)
      else if (bloco.vazia < 0 && !linha.trim() && texto.slice(bloco.miolo, de).trim()) bloco.vazia = de
    } else if (abreBloco && (!fora || fora.artefato)) {
      // O JSON na mesma linha da abertura também vale: o miolo começa depois da palavra `bloco`.
      bloco = { crases: m![1].length, inicio: de, miolo: de + linha.toLowerCase().indexOf('bloco') + 5, vazia: -1 }
    } else if (m && !fora) fora = { crases: m[1].length, artefato: ehArtefato(m[2]) }
    else if (m && fora && m[1].length >= fora.crases && !m[2].trim()) fora = null
    if (quebra < 0) break
    de = quebra + 1
  }
  if (bloco) semFecho(texto.length)
  return cercas
}
