// Os desenhos escritos da conversa (blocos no chat, fase 2): o que a trilha trouxe e quem pede a escrita.
//
// O agente só diz o que quer mostrar (evento `desenho`). Quem pede o código é a tela, porque só ela lê o catálogo de
// métricas com a sessão da pessoa; o código volta pela trilha (`desenho_pronto`) e fica na conversa. O desenho que nasce
// com a conversa aberta, ou há poucos minutos, é pedido sozinho; num mais antigo, só quando a pessoa clica (cada escrita
// tem custo). Fechar o painel no meio não perde o desenho: o gateway termina, e o código (ou a falha) fica na conversa.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { TEXTO_DA_RECUSA, type EventoDaTrilha } from '../api'
import type { Formato } from '../documentos'

export interface DadoConferido { rotulo: string; valor: number; formato: Formato; texto: string; fonte?: string }
export interface DesenhoNaTela {
  id: string
  /** O turno em que ele foi pedido, e a posição do pedido na trilha. */
  turnoSeq: number
  seq: number
  /** Quando foi pedido (relógio do gateway). */
  em: string
  titulo: string
  dados: DadoConferido[]
  /** O código da última escrita, e a posição dela (para saber se "Refazer" já chegou). Nulo: ainda não há. */
  codigo: string | null
  codigoSeq: number
  resumo: string
  /** O verificador achou número escrito à mão no código. */
  comNumeroFixo: boolean
  /** A última escrita que falhou, e a posição dela. Nula: nenhuma, ou já veio um código depois. */
  falha: { seq: number; mensagem: string } | null
}

const ID = /^D\d{1,4}$/
const MAIOR_CODIGO = 60_000
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** As falhas nas palavras da conversa: quem fala em "tela" é o Dashboard. */
const TEXTO_DA_FALHA: Record<string, string> = {
  tempo_esgotado: 'demorou demais.',
  ia_indisponivel: 'a IA está indisponível agora. Tente em alguns minutos.',
  recusado_pela_ia: 'a IA não quis fazer este desenho. Peça de outro jeito.',
  codigo_recusado: 'o código não passou na conferência de segurança.',
  nao_encontrado: 'ele não está mais nesta conversa.',
  muitos_pedidos: 'foram muitos desenhos em pouco tempo. Espere um minuto.',
  limite_de_uso: 'foram muitos pedidos em pouco tempo. Espere um pouco.',
  rede: 'não consegui falar com o Copiloto. Confira a conexão.',
  interrompido: 'a resposta parou no meio.',
  cancelado: 'a escrita foi interrompida.',
}
const textoDaFalha = (codigo: string): string => TEXTO_DA_FALHA[codigo] ?? TEXTO_DA_RECUSA[codigo] ?? 'algo falhou do meu lado.'

function lerDados(v: unknown): DadoConferido[] {
  return (Array.isArray(v) ? v : []).slice(0, 20).flatMap((x: Partial<DadoConferido> | null) =>
    x && typeof x.valor === 'number' && Number.isFinite(x.valor) ? [{ rotulo: texto(x.rotulo, 120), valor: x.valor, formato: x.formato ?? 'numero', texto: texto(x.texto, 120), ...(typeof x.fonte === 'string' && /^F\d{1,3}$/.test(x.fonte) ? { fonte: x.fonte } : {}) }] : [])
}

/** Aplica `desenho`, `desenho_pronto` e `desenho_falhou` à lista da conversa. O evento fora do formato não muda nada. */
export function aplicarDesenho(lista: readonly DesenhoNaTela[], ev: EventoDaTrilha, turnoSeq: number): DesenhoNaTela[] {
  const id = texto(ev.id, 10)
  if (!ID.test(id)) return [...lista]
  if (ev.tipo === 'desenho') {
    if (lista.some((d) => d.id === id)) return [...lista]
    return [...lista, { id, turnoSeq, seq: ev.seq, em: ev.em, titulo: texto(ev.titulo, 120) || 'Desenho', dados: lerDados(ev.dados), codigo: null, codigoSeq: 0, resumo: '', comNumeroFixo: false, falha: null }]
  }
  if (ev.tipo === 'desenho_falhou') return lista.map((d) => (d.id === id ? { ...d, falha: { seq: ev.seq, mensagem: textoDaFalha(texto(ev.codigo, 40)) } } : d))
  const codigo = typeof ev.codigo === 'string' && ev.codigo.trim() && ev.codigo.length <= MAIOR_CODIGO ? ev.codigo : null
  if (!codigo) return [...lista]
  return lista.map((d) => (d.id === id ? { ...d, codigo, codigoSeq: ev.seq, resumo: texto(ev.resumo, 600), comNumeroFixo: Array.isArray(ev.alertas) && ev.alertas.length > 0, falha: null } : d))
}

/** `desde`: a posição da trilha quando a escrita foi pedida; o código que vier depois dela é o novo. */
export type Escrita = { fase: 'desenhando'; desde: number; inicio: number } | { fase: 'falhou'; desde: number; mensagem: string }
export interface Desenhos {
  lista: readonly DesenhoNaTela[]
  escritas: Readonly<Record<string, Escrita>>
  /** Pede a escrita (de novo, no "Refazer"). Ausente: a conversa não escreve mais (encerrada). */
  pedir?: (id: string, refazer?: boolean) => void
  /** Quem está na tela (o dono dos painéis do Dashboard). */
  dono: string | null
}
export const DesenhosDaConversa = createContext<Desenhos>({ lista: [], escritas: {}, dono: null })
export const useDesenhosDaConversa = () => useContext(DesenhosDaConversa)

/** O gateway desiste em 180 s e grava a falha. Um pouco mais: só vale quando nem ela chegou. */
export const PRAZO_DO_DESENHO_MS = 200_000
const ESPERA_DA_TRILHA_MS = 1_500

/** Lê o catálogo e pede a escrita. Devolve a mensagem da falha; nulo, se o código vem pela trilha. */
async function pedirEscrita(conversaId: string, id: string, refazer: boolean, sinal: AbortSignal): Promise<string | null> {
  // O cliente da tela escrita só carrega quando há desenho.
  const [{ catalogoParaOGateway, gerarPeloGateway, VERSAO_DA_GERACAO }, { leitorDoBackend, lerNaPonte }] = await Promise.all([import('@/components/genui/escrita/gerar'), import('@/components/genui/escrita/ponte')])
  const catalogo = await lerNaPonte(leitorDoBackend, 'catalogo', {})
  // Sem o catálogo (o papel não lê métricas, ou a leitura falhou) ainda dá para desenhar um processo ou um conceito.
  let falha: string | null = textoDaFalha('interrompido')
  await gerarPeloGateway({ versao: VERSAO_DA_GERACAO, catalogo: catalogoParaOGateway(catalogo.ok ? catalogo.dados : null), desenho: { conversaId, id }, ...(refazer ? { refazer } : {}) }, (ev) => {
    if (ev.tipo === 'pronto') falha = null
    // Outra aba já pediu, ou ele já estava pronto: o código chega pela trilha do mesmo jeito.
    if (ev.tipo === 'erro') falha = ev.codigo === 'ja_desenhando' || ev.codigo === 'ja_desenhado' ? null : textoDaFalha(ev.codigo)
  }, sinal)
  return falha
}

export function useDesenhos(conversaId: string | null, lista: readonly DesenhoNaTela[], aoVivoDesde: number, dono: string | null, encerrada: boolean): Desenhos {
  const [escritas, setEscritas] = useState<{ conversa: string | null; por: Record<string, Escrita> }>({ conversa: conversaId, por: {} })
  const pedidos = useRef(new Map<string, AbortController>())
  const ultimoSeq = lista.reduce((m, d) => Math.max(m, d.seq, d.codigoSeq, d.falha?.seq ?? 0), 0)

  // Saiu da conversa: para de ouvir. O gateway termina o desenho, e ele chega pela trilha quando a pessoa voltar.
  useEffect(() => {
    const emCurso = pedidos.current
    return () => { for (const c of emCurso.values()) c.abort(); emCurso.clear() }
  }, [conversaId])

  const pedir = useCallback((id: string, refazer = false) => {
    if (!conversaId || pedidos.current.has(id)) return
    const ctrl = new AbortController()
    pedidos.current.set(id, ctrl)
    const desde = ultimoSeq
    const marcar = (e: Escrita) => setEscritas((a) => ({ conversa: conversaId, por: { ...(a.conversa === conversaId ? a.por : {}), [id]: e } }))
    marcar({ fase: 'desenhando', desde, inicio: Date.now() })
    const acabar = (mensagem: string | null) => {
      if (pedidos.current.get(id) !== ctrl) return
      if (mensagem === null) return
      window.clearTimeout(prazo)
      pedidos.current.delete(id)
      marcar({ fase: 'falhou', desde, mensagem })
    }
    const prazo = window.setTimeout(() => { acabar(textoDaFalha('tempo_esgotado')); ctrl.abort() }, PRAZO_DO_DESENHO_MS)
    pedirEscrita(conversaId, id, refazer, ctrl.signal).then(acabar, () => { if (!ctrl.signal.aborted) acabar(textoDaFalha('rede')) })
  }, [conversaId, ultimoSeq])

  // O código novo (ou a falha) chegou pela trilha: a escrita acabou.
  useEffect(() => {
    for (const d of lista) {
      const e = escritas.conversa === conversaId ? escritas.por[d.id] : undefined
      if (e && Math.max(d.codigoSeq, d.falha?.seq ?? 0) > e.desde) pedidos.current.delete(d.id)
    }
  }, [lista, escritas, conversaId])

  // O desenho pedido com a conversa aberta é escrito sozinho, uma vez. O de há poucos minutos também (a pessoa fechou o
  // painel e voltou), depois de um instante: o código ou a falha dele pode vir no pedaço seguinte da trilha.
  const automaticos = useRef(new Set<string>())
  useEffect(() => {
    if (!conversaId || encerrada) return
    const pedirUmaVez = (d: DesenhoNaTela) => {
      const chave = `${conversaId}:${d.id}`
      if (automaticos.current.has(chave)) return
      automaticos.current.add(chave)
      pedir(d.id)
    }
    const faltam = lista.filter((d) => !d.codigo && !d.falha)
    faltam.filter((d) => d.seq >= aoVivoDesde).forEach(pedirUmaVez)
    const recentes = faltam.filter((d) => d.seq < aoVivoDesde && Date.now() - Date.parse(d.em) < PRAZO_DO_DESENHO_MS)
    if (!recentes.length) return
    const espera = window.setTimeout(() => recentes.forEach(pedirUmaVez), ESPERA_DA_TRILHA_MS)
    return () => window.clearTimeout(espera)
  }, [conversaId, lista, aoVivoDesde, encerrada, pedir])

  return useMemo(() => {
    const por = escritas.conversa === conversaId ? escritas.por : {}
    const vivas: Record<string, Escrita> = {}
    for (const d of lista) {
      const e = por[d.id]
      if (e && d.codigoSeq > e.desde) continue
      if (d.falha && (!e || d.falha.seq > e.desde)) vivas[d.id] = { fase: 'falhou', desde: d.falha.seq, mensagem: d.falha.mensagem }
      else if (e) vivas[d.id] = e
    }
    return { lista, escritas: vivas, dono, ...(encerrada || !conversaId ? {} : { pedir }) }
  }, [escritas, conversaId, lista, dono, encerrada, pedir])
}
