// A métrica do bloco, lida na hora pela ponte do app (`/telas/dados/*`, com a sessão da pessoa). O modelo só disse qual
// métrica e qual período; o número nunca passa por ele. O backend confere papel, métrica e período.

import axios from 'axios'
import { useEffect, useState } from 'react'
import { aoSairDaSessao } from '@/lib/limpezaDaSessao'
import { api } from '@/services/api'
import type { Formato } from '../documentos'
import { diaEHora } from '../quando'
import type { LeituraDeDistribuicao, LeituraDeSerie, LeituraDeValor } from './tipos'

export interface ValorLido { valor: number | null; anterior: number | null; formato: Formato; nome: string }
export interface ResultadoDaLeitura {
  /** Por métrica (os cartões de número). */
  valores?: Record<string, ValorLido>
  /** Os pontos de uma série ou as barras de uma distribuição. */
  pontos?: Array<{ rotulo: string; valor: number | null; anterior?: number | null }>
  formato?: Formato
  /** O nome da métrica na Oryon (nos gráficos): o título é do modelo e pode dizer outra coisa. */
  nome?: string
  /** Quando a métrica é o retrato de agora (fila, conversas em aberto), a hora da leitura: o período do pedido não vale. */
  deAgora?: string
}
export type EstadoDaLeitura =
  | { fase: 'lendo' }
  | { fase: 'pronto'; dados: ResultadoDaLeitura }
  | { fase: 'erro'; texto: string; tentarDeNovo: boolean }

export type PedidoDaLeitura =
  | ({ chamada: 'valores' } & LeituraDeValor)
  | ({ chamada: 'serie' } & LeituraDeSerie)
  | ({ chamada: 'distribuicao' } & LeituraDeDistribuicao)

type Objeto = Record<string, unknown>
const objeto = (v: unknown): Objeto => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Objeto) : {})
const lista = (v: unknown): Objeto[] => (Array.isArray(v) ? v.map(objeto) : [])
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const escrito = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 200) : '')

/** A unidade da ponte no formato da tela: segundos viram minutos. */
const FORMATO: Record<string, { formato: Formato; fator: number }> = {
  count: { formato: 'numero', fator: 1 }, percent: { formato: 'percentual', fator: 1 }, seconds: { formato: 'minutos', fator: 1 / 60 }, currency: { formato: 'reais', fator: 1 },
}
function conversor(unidade: unknown): { formato: Formato; de: (v: unknown) => number | null } {
  const u = Object.hasOwn(FORMATO, String(unidade)) ? FORMATO[String(unidade)] : FORMATO.count
  // Uma casa basta: "18,4 min", "90,6%"; centavos ficam com duas.
  const casas = u.formato === 'reais' ? 100 : 10
  return { formato: u.formato, de: (v) => { const n = numero(v); return n === null ? null : Math.round(n * u.fator * casas) / casas } }
}

/** A ponte escreve "agora" no fim da fonte quando o número não é do período (`fonteDe`, em `ponte-de-dados.ts` do backend). */
const SO_AGORA = /(?:^|· )agora$/
function momento(c: Objeto): { deAgora?: string } {
  return SO_AGORA.test(escrito(c.fonte)) ? { deAgora: diaEHora(escrito(c.lidoEm)) || 'agora' } : {}
}

const diaEscrito = (x: string) => (/^\d{4}-\d{2}-\d{2}/.test(x) ? `${x.slice(8, 10)}/${x.slice(5, 7)}` : x)

/** O corpo da ponte no que os blocos desenham. Nulo: veio fora do formato. */
export function lerCorpo(chamada: PedidoDaLeitura['chamada'], corpo: unknown): ResultadoDaLeitura | null {
  const c = objeto(corpo)
  const base = { ...momento(c), ...(escrito(c.nome) ? { nome: escrito(c.nome) } : {}) }
  if (chamada === 'valores') {
    if (!Array.isArray(c.itens)) return null
    const valores = Object.fromEntries(lista(c.itens).filter((i) => typeof i.metrica === 'string').map((i) => {
      const u = conversor(i.unidade)
      return [i.metrica as string, { valor: u.de(i.valor), anterior: u.de(i.anterior), formato: u.formato, nome: escrito(i.nome) }]
    }))
    return { valores, ...momento(c) }
  }
  const u = conversor(c.unidade)
  if (chamada === 'serie') {
    if (!Array.isArray(c.pontos)) return null
    const antes = Array.isArray(c.anterior) ? lista(c.anterior) : null
    return { formato: u.formato, ...base, pontos: lista(c.pontos).map((p, i) => ({ rotulo: diaEscrito(escrito(p.x)), valor: u.de(p.y), ...(antes ? { anterior: u.de(antes[i]?.y) } : {}) })) }
  }
  if (!Array.isArray(c.itens)) return null
  return { formato: u.formato, ...base, pontos: lista(c.itens).map((i) => ({ rotulo: escrito(i.rotulo), valor: u.de(i.valor) })) }
}

const TEXTO_DO_ERRO: Record<string, string> = {
  sem_permissao: 'O seu papel não mostra este número.', sem_dado: 'Sem dado neste período.', invalido: 'Esta métrica não está disponível para esta tela.', limite: 'O período é grande demais para esta tela.',
}
function erroDe(e: unknown): Extract<EstadoDaLeitura, { fase: 'erro' }> {
  const r = axios.isAxiosError(e) ? e.response : undefined
  const codigo = escrito(objeto(objeto(r?.data).erro).codigo) || (r?.status === 403 ? 'sem_permissao' : '')
  return Object.hasOwn(TEXTO_DO_ERRO, codigo)
    ? { fase: 'erro', texto: TEXTO_DO_ERRO[codigo], tentarDeNovo: false }
    : { fase: 'erro', texto: 'Não consegui ler agora.', tentarDeNovo: true }
}

/** A mesma leitura em vários cartões (ou ao redesenhar a conversa) sai uma vez só. Sai da memória com a sessão (`limparSessao`). */
const REUSO_MS = 60_000
const MAX_GUARDADAS = 100
const guardadas = new Map<string, { em: number; resultado: Promise<EstadoDaLeitura> }>()
export const limparLeituras = () => guardadas.clear()
aoSairDaSessao(limparLeituras)

async function buscar(p: PedidoDaLeitura): Promise<EstadoDaLeitura> {
  const params = {
    ...(p.chamada === 'valores' ? { metricas: p.metrica } : { metrica: p.metrica, por: p.por }),
    de: p.periodo.de, ate: p.periodo.ate, ...('comparar' in p && p.comparar ? { comparar: 'anterior' } : {}),
  }
  try {
    const { data } = await api.get<unknown>(`/telas/dados/${p.chamada}`, { params })
    const dados = lerCorpo(p.chamada, data)
    return dados ? { fase: 'pronto', dados } : { fase: 'erro', texto: 'Não consegui ler agora.', tentarDeNovo: true }
  } catch (e) {
    return erroDe(e)
  }
}

export function ler(p: PedidoDaLeitura): Promise<EstadoDaLeitura> {
  const chave = JSON.stringify([p.chamada, p.metrica, 'por' in p ? p.por : '', p.periodo.de, p.periodo.ate, 'comparar' in p && !!p.comparar])
  const ja = guardadas.get(chave)
  if (ja && Date.now() - ja.em < REUSO_MS) return ja.resultado
  const resultado = buscar(p)
  guardadas.delete(chave)
  guardadas.set(chave, { em: Date.now(), resultado })
  if (guardadas.size > MAX_GUARDADAS) guardadas.delete(guardadas.keys().next().value as string)
  // A falha não fica guardada: "Tentar de novo" lê de verdade.
  void resultado.then((r) => { if (r.fase === 'erro' && guardadas.get(chave)?.resultado === resultado) guardadas.delete(chave) })
  return resultado
}

/** Lê os pedidos do bloco quando ele chega à tela (`ativo`). O pedido nulo (o item já tem valor) fica de fora. */
export function useLeituras(pedidos: ReadonlyArray<PedidoDaLeitura | null>, ativo: boolean): { estados: Array<EstadoDaLeitura | null>; tentarDeNovo: () => void } {
  const [vez, setVez] = useState(0)
  const chave = JSON.stringify(pedidos)
  const [lido, setLido] = useState<{ chave: string; vez: number; estados: Array<EstadoDaLeitura | null> } | null>(null)
  useEffect(() => {
    const ps = JSON.parse(chave) as Array<PedidoDaLeitura | null>
    if (!ativo || !ps.some(Boolean)) return
    let vale = true
    void Promise.all(ps.map((p) => (p ? ler(p) : null))).then((estados) => { if (vale) setLido({ chave, vez, estados }) })
    return () => { vale = false }
  }, [chave, ativo, vez])
  const pronto = lido?.chave === chave && lido.vez === vez ? lido.estados : null
  return { estados: pronto ?? pedidos.map((p) => (p ? { fase: 'lendo' as const } : null)), tentarDeNovo: () => setVez((v) => v + 1) }
}
