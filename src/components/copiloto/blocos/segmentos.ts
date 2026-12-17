// A mensagem em pedaços: texto, artefato e bloco, na ordem. O leitor de artefatos continua como é; os blocos são
// separados antes dele.

import { segmentosDaMensagem, type Segmento } from '../leitorDeArtefatos'
import { cercasDeBloco } from './cerca'
import { TIPOS_DO_CHAT, type BlocoDoChat, type BlocoGravado, type TipoDoChat } from './tipos'

export type SegmentoDaResposta =
  | Segmento
  /** `conferir`: os números não passaram na conferência; sai em texto, com o aviso. */
  | { tipo: 'bloco'; bloco: BlocoDoChat; conferir: false | 'nao_bateu' | 'sem_comparar' }
  /** O bloco ainda chegando, ou à espera da conferência: só a planta dele. */
  | { tipo: 'montando_bloco'; visual: TipoDoChat | null }

/** O tipo já escrito no começo do JSON, para a planta ter a forma certa. */
function visualDe(miolo: string): TipoDoChat | null {
  const t = /"tipo"\s*:\s*"(\w+)"/.exec(miolo.slice(0, 200))?.[1]
  return TIPOS_DO_CHAT.find((x) => x === t) ?? null
}

/** A mensagem gravada. A cerca que o gateway não listou (versão antiga dele) some: o número dela ninguém conferiu. */
export function segmentosDaResposta(texto: string, seq: number, blocos: readonly BlocoGravado[] = []): SegmentoDaResposta[] {
  const out: SegmentoDaResposta[] = []
  // O bloco que sai (inválido, ou dentro de um artefato) é tirado do texto antes de ler o artefato: não o parte ao meio.
  let trecho = ''
  let de = 0
  for (const b of blocos) {
    trecho += texto.slice(de, b.inicio)
    de = b.fim
    if (!b.bloco) continue
    out.push(...segmentosDaMensagem(semCercas(trecho), seq), { tipo: 'bloco', bloco: b.bloco, conferir: b.estado !== 'texto' ? false : b.semComparar ? 'sem_comparar' : 'nao_bateu' })
    trecho = ''
  }
  return [...out, ...segmentosDaMensagem(semCercas(trecho + texto.slice(de)), seq)]
}

/** O texto ao vivo: cada cerca vira a planta do bloco até a mensagem gravada chegar com ele conferido. */
export function segmentosAoVivo(texto: string): SegmentoDaResposta[] {
  const out: SegmentoDaResposta[] = []
  let trecho = ''
  let de = 0
  for (const c of cercasDeBloco(texto)) {
    trecho += texto.slice(de, c.inicio)
    de = c.fim
    if (c.dentro) continue
    out.push(...segmentosDaMensagem(trecho, 0), { tipo: 'montando_bloco', visual: visualDe(c.miolo) })
    trecho = ''
  }
  // A abertura ainda pela metade ("``", "```blo") não pisca como código.
  out.push(...segmentosDaMensagem((trecho + texto.slice(de)).replace(/(^|\n) {0,3}`{1,3}(?:b|bl|blo|bloc)?$/, '$1'), 0))
  return out
}

/** O texto sem nenhuma cerca de bloco (para a trilha, e o que sobrou). */
export function semCercas(texto: string): string {
  let out = ''
  let de = 0
  for (const c of cercasDeBloco(texto)) {
    out += texto.slice(de, c.inicio)
    de = c.fim
  }
  return de ? out + texto.slice(de) : texto
}
