import type { MensagemDaResposta } from './estado'

export interface Parte { chave: string; mensagem?: MensagemDaResposta; aoVivo?: string }

/** As mensagens gravadas e o texto que chega, com a mesma chave quando são o mesmo bloco do agente. */
export function partesDaResposta(resposta: readonly MensagemDaResposta[], aoVivo: ReadonlyArray<{ bloco: number; texto: string }>): Parte[] {
  const usadas = new Set<string>()
  const chave = (bloco: number | undefined, senao: string): string => {
    const c = bloco === undefined || usadas.has(`b${bloco}`) ? senao : `b${bloco}`
    usadas.add(c)
    return c
  }
  return [
    ...resposta.map((mensagem) => ({ chave: chave(mensagem.bloco, `m${mensagem.seq}`), mensagem })),
    ...aoVivo.map((v) => ({ chave: chave(v.bloco, `v${v.bloco}`), aoVivo: v.texto })),
  ]
}
