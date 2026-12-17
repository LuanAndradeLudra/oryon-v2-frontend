// ─── Rascunho da caixa de pedido, por conversa (onda 5, §2.4) ────────────────
//
// O que a pessoa estava escrevendo fica neste navegador, por conversa, e nunca vai ao servidor. Fica só
// na aba (sessionStorage): o texto pode ter nome de paciente e não deve sobreviver ao fechamento dela.
// Sai no logout e na troca de empresa: o rascunho guarda de quem é, e quem abre com outra pessoa ou
// outra empresa começa do zero.

import { aoSairDaSessao } from '@/lib/limpezaDaSessao'

const PREFIXO = 'copiloto:rascunho:'
const DONO = 'copiloto:rascunho-de'
/** Mais que isto não é um pedido, é um documento colado: não vale guardar. */
export const MAIOR_RASCUNHO = 20_000

const chaveDa = (conversaId: string | null) => `${PREFIXO}${conversaId ?? 'nova'}`

/** Apaga todos os rascunhos (logout e troca de empresa). */
export function apagarRascunhos(): void {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i)
      if (k && (k.startsWith(PREFIXO) || k === DONO)) sessionStorage.removeItem(k)
    }
  } catch {
    // aba sem armazenamento: não há o que apagar
  }
}
aoSairDaSessao(apagarRascunhos)

/** `pessoa` é `empresa:usuário`. Se os rascunhos guardados são de outra, saem antes de qualquer leitura. */
export function garantirDono(pessoa: string): void {
  try {
    if (sessionStorage.getItem(DONO) === pessoa) return
    apagarRascunhos()
    sessionStorage.setItem(DONO, pessoa)
  } catch {
    // sem armazenamento: o rascunho simplesmente não existe
  }
}

export function lerRascunho(pessoa: string | null, conversaId: string | null): string {
  if (!pessoa) return ''
  garantirDono(pessoa)
  try {
    return sessionStorage.getItem(chaveDa(conversaId)) ?? ''
  } catch {
    return ''
  }
}

/** Texto vazio apaga o rascunho. */
export function gravarRascunho(pessoa: string | null, conversaId: string | null, texto: string): void {
  if (!pessoa) return
  try {
    garantirDono(pessoa)
    if (texto.trim() && texto.length <= MAIOR_RASCUNHO) sessionStorage.setItem(chaveDa(conversaId), texto)
    else sessionStorage.removeItem(chaveDa(conversaId))
  } catch {
    // sem armazenamento ou cheio: só não guarda
  }
}
