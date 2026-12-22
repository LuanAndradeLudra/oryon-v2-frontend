// A ponte no app (contrato §2 e §7): escuta as mensagens da caixa isolada, confere cada pedido contra
// o registro e lê `/telas/dados/*` com a sessão da pessoa (o cliente HTTP do app: cookie, renovação e
// auditoria de sempre). A caixa nunca vê token nem URL.
//
// Só vale mensagem que (1) vem da janela DESTA caixa, (2) com a origem opaca de um iframe sem
// same-origin ("null") e (3) com o canal sorteado para este documento. O resto é ignorado em silêncio.
// Limites do lado do app: leituras por minuto e leituras ao mesmo tempo (um laço no código gerado não
// martela o backend); pedidos iguais em sequência curta reaproveitam a mesma leitura.

import axios from 'axios'
import { api } from '@/services/api'
import { conferirPedido, type ArgsDaPonte, type ChamadaDaPonte, type CodigoDoErro, type ErroDaPonte, type Periodo } from './registro'

/** Lê uma chamada já conferida. Devolve o corpo da resposta (ou `{ erro }`); lança em falha de rede/HTTP. */
export type LeitorDaPonte = <C extends ChamadaDaPonte>(chamada: C, args: Extract<ArgsDaPonte, { chamada: C }>['args']) => Promise<unknown>

/** O que a caixa avisa ao app além dos pedidos. */
export type AvisoDaCaixa =
  | { tipo: 'altura'; altura: number }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'bloqueio'; diretiva: string }
  | { tipo: 'carregou' }
  /** O documento da caixa está saindo (beforeunload/pagehide): navegou ou foi recarregado. */
  | { tipo: 'saindo' }
  /** `oryon.pedir`: um pedido novo ao Copiloto, depois de um clique da pessoa no desenho. */
  | { tipo: 'mandar'; texto: string }

export const LIMITES_DO_APP = { porMinuto: 120, aoMesmoTempo: 8, reusoMs: 15_000, alturaMaxima: 20_000 } as const

const CODIGOS: readonly CodigoDoErro[] = ['sem_permissao', 'sem_dado', 'invalido', 'limite', 'falha']

// ─── O leitor de verdade: GET /telas/dados/<chamada> ─────────────────────────

/** Os parâmetros na query: listas separadas por vírgula; período pronto em `periodo`, livre em `de` e `ate`. */
export function paraConsulta(args: Record<string, unknown>): Record<string, string> {
  const q: Record<string, string> = {}
  const periodo = (p: Periodo) => {
    if (typeof p === 'string') q.periodo = p
    else { q.de = p.de; q.ate = p.ate }
  }
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined) continue
    if (k === 'periodo') periodo(v as Periodo)
    else if (k === 'metricas') q.metricas = (v as string[]).join(',')
    else if (k === 'filtros') q.filtros = JSON.stringify(v)
    else q[k] = String(v)
  }
  return q
}

export const leitorDoBackend: LeitorDaPonte = async (chamada, args) => {
  const r = await api.get<unknown>(`/telas/dados/${chamada}`, { params: paraConsulta(args as Record<string, unknown>) })
  return r.data
}

// ─── A resposta em forma de ponte ────────────────────────────────────────────

const erroDoCorpo = (corpo: unknown): ErroDaPonte | null => {
  const e = (corpo as { erro?: { codigo?: unknown; mensagem?: unknown } } | null)?.erro
  if (!e || typeof e !== 'object') return null
  const codigo = CODIGOS.includes(e.codigo as CodigoDoErro) ? (e.codigo as CodigoDoErro) : 'falha'
  return { codigo, mensagem: typeof e.mensagem === 'string' ? e.mensagem.slice(0, 300) : '' }
}

/** Falha de rede ou HTTP no formato da ponte (sem detalhe técnico para a tela). */
export function erroDaFalha(e: unknown): ErroDaPonte {
  if (axios.isAxiosError(e) && e.response) {
    const doCorpo = erroDoCorpo(e.response.data)
    if (doCorpo) return doCorpo
    const s = e.response.status
    if (s === 403) return { codigo: 'sem_permissao', mensagem: '' }
    if (s === 400 || s === 422) return { codigo: 'invalido', mensagem: 'A leitura pedida não é válida.' }
    if (s === 429) return { codigo: 'limite', mensagem: 'Leituras demais em pouco tempo. Recarregue em instantes.' }
    if (s === 401) return { codigo: 'falha', mensagem: 'A sua sessão expirou. Entre de novo.' }
    if (s === 404) return { codigo: 'falha', mensagem: 'A ponte de dados não respondeu.' }
  }
  return { codigo: 'falha', mensagem: 'Não consegui ler agora. Tente de novo em instantes.' }
}

export type Resultado = { ok: true; dados: unknown } | { ok: false; erro: ErroDaPonte }

/** Lê com o leitor e devolve sempre no formato da ponte (nunca lança). */
export async function lerNaPonte(leitor: LeitorDaPonte, chamada: ChamadaDaPonte, args: unknown): Promise<Resultado> {
  const conferido = conferirPedido(chamada, args)
  if (!conferido.ok) return conferido
  try {
    const dados = await leitor(conferido.chamada, conferido.args as never)
    const erro = erroDoCorpo(dados)
    if (erro) return { ok: false, erro }
    if (!dados || typeof dados !== 'object') return { ok: false, erro: { codigo: 'falha', mensagem: 'A resposta veio fora do formato.' } }
    return { ok: true, dados }
  } catch (e) {
    return { ok: false, erro: erroDaFalha(e) }
  }
}

// ─── A escuta das mensagens da caixa ─────────────────────────────────────────

/** O mínimo de uma janela para a ponte (a caixa; nos testes, um dublê). */
export interface JanelaDaCaixa { postMessage: (mensagem: unknown, destino: string) => void }
export interface MensagemRecebida { source: unknown; origin: string; data: unknown }

export interface OpcoesDaPonte {
  /** A janela da caixa agora (muda a cada documento novo). */
  janela: () => JanelaDaCaixa | null
  canal: string
  leitor: LeitorDaPonte
  aoAviso?: (a: AvisoDaCaixa) => void
  agora?: () => number
}

export interface Ponte {
  /** Trata uma mensagem (exportado para teste; `ligarPonte` liga no `window`). */
  receber: (e: MensagemRecebida) => void
  desligar: () => void
}

export function criarPonte(o: OpcoesDaPonte): Ponte {
  const agora = o.agora ?? Date.now
  let ligada = true
  let emVoo = 0
  const recentes: number[] = []
  const reuso = new Map<string, { em: number; resultado: Promise<Resultado> }>()

  const responder = (id: string, r: Resultado) => {
    const janela = o.janela()
    if (!ligada || !janela) return
    // A caixa tem origem opaca: o destino tem de ser "*". Quem recebe é a janela da caixa, e só ela.
    janela.postMessage(r.ok ? { canal: o.canal, tipo: 'resposta', id, ok: true, dados: r.dados } : { canal: o.canal, tipo: 'resposta', id, ok: false, erro: r.erro }, '*')
  }

  const atender = async (id: string, chamada: unknown, args: unknown) => {
    // Primeiro o registro: o que vem fora dele nem chega à conta dos limites.
    const conferido = conferirPedido(chamada, args)
    if (!conferido.ok) { responder(id, conferido); return }
    const t = agora()
    // O pedido igual e recente reaproveita a leitura (e não conta no limite).
    const chave = `${conferido.chamada}|${JSON.stringify(conferido.args)}`
    const igual = reuso.get(chave)
    if (igual && t - igual.em < LIMITES_DO_APP.reusoMs) {
      responder(id, await igual.resultado)
      return
    }
    while (recentes.length && t - recentes[0] > 60_000) recentes.shift()
    if (recentes.length >= LIMITES_DO_APP.porMinuto || emVoo >= LIMITES_DO_APP.aoMesmoTempo) {
      responder(id, { ok: false, erro: { codigo: 'limite', mensagem: 'Leituras demais ao mesmo tempo nesta tela.' } })
      return
    }
    recentes.push(t)
    emVoo += 1
    const resultado = lerNaPonte(o.leitor, conferido.chamada, conferido.args)
    reuso.set(chave, { em: t, resultado })
    try {
      const r = await resultado
      if (!r.ok) reuso.delete(chave)
      responder(id, r)
    } finally {
      emVoo -= 1
    }
  }

  const receber = (e: MensagemRecebida) => {
    if (!ligada) return
    const janela = o.janela()
    if (!janela || e.source !== janela || e.origin !== 'null') return
    const m = e.data as Record<string, unknown> | null
    if (!m || typeof m !== 'object' || m.canal !== o.canal) return
    switch (m.tipo) {
      case 'pedido':
        if (typeof m.id === 'string' && m.id.length <= 40) void atender(m.id, m.chamada, m.args)
        return
      case 'altura':
        if (typeof m.altura === 'number' && Number.isFinite(m.altura)) o.aoAviso?.({ tipo: 'altura', altura: Math.max(0, Math.min(LIMITES_DO_APP.alturaMaxima, Math.ceil(m.altura))) })
        return
      case 'erro':
        o.aoAviso?.({ tipo: 'erro', mensagem: typeof m.mensagem === 'string' && m.mensagem.trim() ? m.mensagem.slice(0, 300) : 'erro no código da tela' })
        return
      case 'bloqueio':
        o.aoAviso?.({ tipo: 'bloqueio', diretiva: typeof m.diretiva === 'string' ? m.diretiva.slice(0, 60) : '' })
        return
      case 'carregou':
        o.aoAviso?.({ tipo: 'carregou' })
        return
      case 'saindo':
        o.aoAviso?.({ tipo: 'saindo' })
        return
      case 'mandar':
        if (typeof m.texto === 'string' && m.texto.trim()) o.aoAviso?.({ tipo: 'mandar', texto: m.texto.replace(/\s+/g, ' ').trim().slice(0, 600) })
    }
  }

  return { receber, desligar: () => { ligada = false; reuso.clear() } }
}

/** Liga a ponte no `window` do app. Devolve a função que desliga. */
export function ligarPonte(o: OpcoesDaPonte): () => void {
  const ponte = criarPonte(o)
  const ouvir = (e: MessageEvent) => ponte.receber(e)
  window.addEventListener('message', ouvir)
  return () => {
    window.removeEventListener('message', ouvir)
    ponte.desligar()
  }
}
