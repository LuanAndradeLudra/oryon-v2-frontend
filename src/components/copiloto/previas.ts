// ─── A prévia da ação que espera aprovação (contrato da onda 1, §4) ──────────
//
// Quem descreve a ação é o servidor, não o modelo que a pediu. A tela busca a prévia ao abrir o cartão
// e só oferece aprovar com a prévia completa; aprovar manda o hash do que está à vista. Ela não é
// gravada em lugar nenhum: fica aqui, enquanto a conversa está aberta, para a linha de depois da decisão.

import { useCallback, useEffect, useRef, useState } from 'react'
import { copilotoApi, lerAutomacoes, type PreviaDaAcao } from './api'

export type EstadoDaPrevia =
  | { fase: 'carregando' }
  | { fase: 'erro' }
  /** Veio sem tudo o que a pessoa precisa ver (ou o prazo passou): não dá para aprovar. */
  | { fase: 'incompleta'; previas: PreviaDaAcao[]; vencida: boolean }
  /**
   * `atualizada`: não é a mesma que a pessoa já tinha visto; ela confere de novo.
   * `conferida`: é a mesma, mas o gateway pediu a conferência de novo (a aprovação voltou `previa_necessaria`).
   */
  | { fase: 'pronta'; previas: PreviaDaAcao[]; hash: string; atualizada: boolean; conferida?: boolean }

const ehTexto = (v: unknown): v is string => typeof v === 'string'
const ehTextoOuNulo = (v: unknown) => v === null || ehTexto(v)
const temTexto = (v: unknown) => ehTexto(v) && v.trim() !== ''
const todos = (v: unknown, vale: (x: Record<string, unknown>) => boolean) => Array.isArray(v) && v.every((x) => x !== null && typeof x === 'object' && vale(x))

/** As mesmas regras do `previaConferida` do gateway (a tela não aceita menos do que ele exige). */
function ehPrevia(v: unknown): v is PreviaDaAcao {
  if (v === null || typeof v !== 'object') return false
  const p = v as Record<string, unknown>
  const itens = p.itens as PreviaDaAcao['itens'] | undefined
  return ehTexto(p.ferramenta) && temTexto(p.titulo) && temTexto(p.efeito) && typeof p.semVolta === 'boolean'
    && ehTextoOuNulo(p.alvo) && ehTextoOuNulo(p.texto) && ehTextoOuNulo(p.expiraEm)
    && todos(p.campos, (c) => ehTexto(c.rotulo) && ehTexto(c.valor))
    && todos(p.mudancas, (m) => ehTexto(m.rotulo) && ehTextoOuNulo(m.antes) && ehTextoOuNulo(m.depois))
    && (itens === null || (typeof itens?.total === 'number' && Array.isArray(itens.amostra) && itens.amostra.every(ehTexto)))
    // Automações tortas tiram o botão de aprovar, como no gateway: a pessoa aprovaria sem saber o que dispara.
    && (p.automacoes === undefined || p.automacoes === null || lerAutomacoes(p.automacoes) !== null)
}

/** O primeiro prazo a vencer (o lote inteiro depende dele). */
export function prazoDaPrevia(previas: PreviaDaAcao[]): number | null {
  const prazos = previas.map((p) => Date.parse(p.expiraEm ?? '')).filter(Number.isFinite)
  return prazos.length ? Math.min(...prazos) : null
}

/** Uma prévia que falta ou veio torta deixa o conjunto incompleto: na dúvida, não se aprova. */
export function lerPreviaParaAprovar(corpo: unknown): Extract<EstadoDaPrevia, { fase: 'pronta' | 'incompleta' }> {
  const { previas: lista, completa, hash } = (corpo ?? {}) as Record<string, unknown>
  const recebidas = Array.isArray(lista) ? lista : []
  const previas = recebidas.filter(ehPrevia)
  if (completa === true && ehTexto(hash) && hash && previas.length > 0 && previas.length === recebidas.length) return { fase: 'pronta', previas, hash, atualizada: false }
  return { fase: 'incompleta', previas, vencida: (prazoDaPrevia(previas) ?? Infinity) <= Date.now() }
}

/** O backend atende poucas leituras ao mesmo tempo por pessoa: o lote grande busca aos poucos. */
const BUSCAS_JUNTAS = 3
/** O relógio do servidor decide; a folga evita perguntar um instante antes de vencer. */
const FOLGA_DO_PRAZO_MS = 1_000
const MAIOR_ESPERA_MS = 2 ** 31 - 1
/**
 * Com o cartão aberto, relê a prévia em silêncio a cada tanto: o gateway renova a conferência (vale 10 minutos) e
 * o cartão não vence sob os olhos da pessoa. Mesmo hash: nada muda na tela.
 */
export const RELEITURA_COM_CARTAO_ABERTO_MS = 5 * 60_000

/** As prévias das ações abertas da conversa, pelo id da ação. */
export function usePrevias(conversaId: string | null, abertas: string[]) {
  const [previas, setPrevias] = useState<Record<string, EstadoDaPrevia>>({})
  const pedidas = useRef(new Set<string>())
  const ultimaBusca = useRef<Record<string, number>>({})
  const hashVisto = useRef<Record<string, string>>({})

  /** `emSilencio`: relê sem tirar da tela o que a pessoa está vendo (só muda se a prévia mudou). */
  const buscar = useCallback(async (acaoId: string, conferirDeNovo = false, emSilencio = false) => {
    if (!conversaId) return
    const vez = (ultimaBusca.current[acaoId] ?? 0) + 1
    ultimaBusca.current[acaoId] = vez
    const guardar = (p: EstadoDaPrevia) => setPrevias((l) => ({ ...l, [acaoId]: p }))
    if (!emSilencio) guardar({ fase: 'carregando' })
    const p = await copilotoApi.previa(conversaId, acaoId).then(lerPreviaParaAprovar, (): EstadoDaPrevia => ({ fase: 'erro' }))
    if (ultimaBusca.current[acaoId] !== vez) return // outra busca começou depois: vale a dela
    if (p.fase === 'pronta') {
      const antes = hashVisto.current[acaoId]
      const mudou = antes !== undefined && antes !== p.hash
      p.atualizada = mudou || (conferirDeNovo && antes === undefined)
      if (conferirDeNovo && !mudou && antes !== undefined) p.conferida = true
      hashVisto.current[acaoId] = p.hash
    }
    if (!emSilencio) return guardar(p)
    // Em silêncio, o que a pessoa vê só muda se a prévia mudou: igual, fica como está (avisos incluídos); a
    // falha de uma releitura não tira o botão de uma prévia que já estava boa.
    setPrevias((l) => {
      const atual = l[acaoId]
      if (atual?.fase === 'pronta' && (p.fase === 'erro' || (p.fase === 'pronta' && p.hash === atual.hash))) return l
      return { ...l, [acaoId]: p }
    })
  }, [conversaId])

  const chave = abertas.join(' ')
  useEffect(() => {
    const faltam = chave.split(' ').filter((id) => id && !pedidas.current.has(id))
    faltam.forEach((id) => pedidas.current.add(id))
    const seguir = async () => { for (let id = faltam.shift(); id; id = faltam.shift()) await buscar(id) }
    for (let i = 0; i < BUSCAS_JUNTAS; i++) void seguir()
  }, [chave, buscar])

  // O prazo passou com o cartão aberto: pergunta de novo ao gateway (ele diz se venceu ou se renovou).
  useEffect(() => {
    const esperas = chave.split(' ').flatMap((id) => {
      const p = previas[id]
      const falta = p?.fase === 'pronta' ? (prazoDaPrevia(p.previas) ?? 0) - Date.now() : 0
      return falta > 0 && falta < MAIOR_ESPERA_MS - FOLGA_DO_PRAZO_MS ? [window.setTimeout(() => void buscar(id), falta + FOLGA_DO_PRAZO_MS)] : []
    })
    return () => esperas.forEach((t) => window.clearTimeout(t))
  }, [chave, previas, buscar])

  // Cartão aberto por muito tempo, sem trocar de aba: relê aos poucos, uma de cada vez, em silêncio.
  useEffect(() => {
    const ids = chave.split(' ').filter(Boolean)
    if (!ids.length) return
    const relogio = window.setInterval(() => { void (async () => { for (const id of ids) await buscar(id, false, true) })() }, RELEITURA_COM_CARTAO_ABERTO_MS)
    return () => window.clearInterval(relogio)
  }, [chave, buscar])

  // A aba voltou a ficar visível: o "antes", os nomes e a contagem podem ter mudado enquanto o cartão
  // esperava (a prévia sem prazo nunca seria relida). Uma de cada vez, como o backend prefere.
  useEffect(() => {
    const reler = async () => {
      if (document.visibilityState !== 'visible') return
      for (const id of chave.split(' ').filter(Boolean)) await buscar(id, false, true)
    }
    const aoMudar = () => void reler()
    document.addEventListener('visibilitychange', aoMudar)
    return () => document.removeEventListener('visibilitychange', aoMudar)
  }, [chave, buscar])

  return { previas, buscar }
}
