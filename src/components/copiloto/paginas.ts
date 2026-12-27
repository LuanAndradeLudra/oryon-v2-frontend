// ─── As páginas publicadas na conversa (26/12) ───────────────────────────────
//
// A página que o Copiloto escreveu é publicada pelo servidor da Oryon, com a aprovação da pessoa. Aqui: o que a prévia
// diz da página, a página como vai ficar, a senha do Wi-Fi (vai do cartão direto ao servidor, sem passar pela conversa)
// e a página do link que o Copiloto escreveu na resposta. Só dono e administrador; para os outros, o servidor recusa.

import { api } from '@/services/api'
import type { PreviaDaAcao } from './api'

export interface PaginaDaPrevia {
  arquivoId: string
  nova: boolean
  /** `pedir`: a página entrega o Wi-Fi e falta a senha; `manter`: continua a que já está guardada. */
  wifi: 'pedir' | 'manter' | null
}
export interface Wifi { rede: string; senha: string }
export interface PaginaNoAr {
  /** Nulo: o servidor não disse qual é; o cartão fica sem o botão de pausar. */
  id: string | null
  endereco: string
  link: string
  titulo: string
  pausada: boolean
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Nulo: não é publicação de página, ou veio torta (`previas.ts` recusa a torta). */
export function lerPagina(v: unknown): PaginaDaPrevia | null {
  const { arquivoId, nova, wifi } = obj(v)
  if (typeof arquivoId !== 'string' || !UUID.test(arquivoId) || typeof nova !== 'boolean') return null
  return wifi === 'pedir' || wifi === 'manter' || wifi === null ? { arquivoId, nova, wifi } : null
}

/** As páginas desta aprovação que ainda esperam o Wi-Fi. */
export const pedemWifi = (previas: readonly PreviaDaAcao[]): string[] =>
  previas.flatMap((p) => { const pg = lerPagina(p.pagina); return pg?.wifi === 'pedir' ? [pg.arquivoId] : [] })
export const wifiCompleto = (w: Wifi | undefined): w is Wifi => Boolean(w?.rede.trim() && w.senha.trim())

const NO_LINK = /https?:\/\/[^\s/"'<>()[\]]+\/p\/([a-z0-9][a-z0-9-]{0,70}[a-z0-9])(?![a-z0-9/_-])/g
/** Mais que isso é uma lista de páginas: a resposta já diz, e os cartões só alongariam. */
const CARTOES_POR_RESPOSTA = 2

/** Os endereços de página que a resposta cita. O link do cartão é sempre o que o servidor devolve, nunca o do texto. */
export function enderecosNoTexto(texto: string): string[] {
  const achados = [...new Set([...texto.matchAll(NO_LINK)].map((m) => m[1]))]
  return achados.length > CARTOES_POR_RESPOSTA ? [] : achados
}

export const paginasApi = {
  /** A página limpa, como o servidor vai publicar. */
  previa: async (arquivoId: string): Promise<string> => {
    const { data } = await api.get<unknown>(`/paginas/do-copiloto/${encodeURIComponent(arquivoId)}`)
    const { html } = obj(data)
    if (typeof html !== 'string' || !html) throw new Error('pagina_torta')
    return html
  },
  guardarWifi: async (arquivoId: string, w: Wifi): Promise<void> => {
    await api.put(`/paginas/do-copiloto/${encodeURIComponent(arquivoId)}/wifi`, { rede: w.rede.trim(), senha: w.senha.trim() })
  },
  /** Nulo: não é da empresa, a pessoa não pode ver, ou ainda não tem link. */
  noAr: async (endereco: string): Promise<PaginaNoAr | null> => {
    const { data } = await api.get<unknown>(`/paginas/pelo-endereco/${encodeURIComponent(endereco)}`).catch(() => ({ data: null }))
    const { id, link, titulo, situacao } = obj(data)
    if (typeof link !== 'string' || !/^https?:\/\//.test(link) || typeof titulo !== 'string') return null
    return { id: typeof id === 'string' && UUID.test(id) ? id : null, endereco, link, titulo, pausada: situacao !== 'no_ar' }
  },
  /**
   * Pausar ou voltar ao ar, direto no servidor (27/12): não passa pelo Copiloto, então funciona com o limite do dia
   * esgotado e sem gastar a franquia. Devolve se a página ficou pausada, como o servidor gravou.
   */
  mudarSituacao: async (id: string, pausada: boolean): Promise<boolean> => {
    const { data } = await api.patch<unknown>(`/paginas/${encodeURIComponent(id)}`, { situacao: pausada ? 'pausada' : 'no_ar' })
    return obj(data).situacao !== 'no_ar'
  },
}
