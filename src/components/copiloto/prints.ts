// Os prints que o Copiloto tirou de uma página, guardados nesta aba: a faixa e a tela cheia usam a mesma imagem, e
// reabrir o painel não baixa de novo.

import { copilotoApi } from './api'
import type { PrintDaPagina } from './atividadeWeb'

const MAX_GUARDADOS = 80
const guardados = new Map<string, Promise<string>>()

/** O endereço local da imagem. A falha não fica guardada: abrir de novo tenta de novo. */
export function urlDoPrint(conversaId: string, id: string): Promise<string> {
  const k = `${conversaId}:${id}`
  const ja = guardados.get(k)
  if (ja) return ja
  const nova = copilotoApi.baixarCaptura(conversaId, id).then((b) => URL.createObjectURL(b))
  guardados.set(k, nova)
  nova.catch(() => guardados.delete(k))
  if (guardados.size > MAX_GUARDADOS) {
    const [velha, dela] = guardados.entries().next().value!
    guardados.delete(velha)
    void dela.then((u) => URL.revokeObjectURL(u), () => undefined)
  }
  return nova
}

/** Só para os testes. */
export const esquecerPrints = (): void => guardados.clear()

/** "Início, topo", "Nossa equipe, meio", "Início, no celular". As conversas antigas não dizem a página nem a parte. */
export function nomeDoPrint(c: PrintDaPagina): string {
  const celular = c.tela === 'celular'
  if (!c.pagina) return celular ? 'No celular' : 'No computador'
  let ultimo = c.pagina.split(/[?#]/)[0].split('/').filter(Boolean).pop() ?? ''
  try { ultimo = decodeURIComponent(ultimo) } catch { /* fica como veio */ }
  const nome = ultimo.replace(/\.\w{2,5}$/, '').replace(/[-_]+/g, ' ').trim()
  const pagina = nome ? nome[0].toUpperCase() + nome.slice(1) : 'Início'
  return `${pagina}, ${celular ? 'no celular' : c.parte || 'no computador'}`
}
