// O que o gateway grava em `mensagem.ui` (`src/copiloto/gateway/interface/index.ts` do agent-server).

/** `i`: o elemento, na ordem em que abre no texto; -1: o texto corrido e o código. */
export interface Apontamento { i: number; numeros: string[] }
/** "Metade", "dobrou" que a conta não sustenta, e a conta certa ("859 de 1.541 é 56%"). */
export interface Exagero { palavra: string; conta: string }
/** `v`: a versão do formato. */
export interface InterfaceGravada { v: 1; semFonte?: Apontamento[]; exageros?: Exagero[] }

/** O evento é de fora da tela: só passa o que tem a forma certa. Nulo: a mensagem é texto. */
export function lerInterface(v: unknown): InterfaceGravada | null {
  if (!v || typeof v !== 'object' || (v as { v?: unknown }).v !== 1) return null
  const { semFonte, exageros } = v as { semFonte?: unknown; exageros?: unknown }
  const lidos = (Array.isArray(semFonte) ? semFonte : []).flatMap((a: unknown): Apontamento[] => {
    const { i, numeros } = (a ?? {}) as Partial<Apontamento>
    return Number.isInteger(i) && Array.isArray(numeros) && numeros.length ? [{ i: i!, numeros: numeros.slice(0, 8).map((n) => String(n).slice(0, 80)) }] : []
  })
  const ditos = (Array.isArray(exageros) ? exageros : []).flatMap((a: unknown): Exagero[] => {
    const { palavra, conta } = (a ?? {}) as Partial<Exagero>
    return typeof palavra === 'string' && typeof conta === 'string' && palavra && conta ? [{ palavra: palavra.slice(0, 40), conta: conta.slice(0, 80) }] : []
  }).slice(0, 3)
  return { v: 1, ...(lidos.length ? { semFonte: lidos } : {}), ...(ditos.length ? { exageros: ditos } : {}) }
}
