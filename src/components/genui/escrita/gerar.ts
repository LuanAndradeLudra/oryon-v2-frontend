// O pedido de tela escrita ao gateway do Copiloto (contrato §6): `POST /copiloto/tela/gerar`, resposta
// em SSE no padrão do gateway (`event:` + `data:` JSON). Eventos: `parcial` (um trecho do código, para
// a tela mostrar o progresso), `pronto` `{ codigo, resumo, alertas, custo, modelo }` e `erro`
// `{ codigo, mensagem }`. Qualquer falha (recusa HTTP, rede, corte no meio, formato) vira UM evento
// `erro`: quem chama mantém a versão anterior.
//
// No modo de desenvolvimento sem gateway, `gerarExemplo` faz o mesmo papel com o código de exemplo.

import { getAgentToken } from '@/services/agentsApi'
import { COPILOTO_BASE, TEXTO_DA_RECUSA, lerBlocoSse } from '@/components/copiloto/api'
import { MAX_CODIGO } from './armazenamento'
import { EXEMPLO_DO_ACEITE } from './exemploAceite'

export const VERSAO_DA_GERACAO = 1
export const MAX_PEDIDO = 2000

export interface CorpoDaGeracao {
  versao: typeof VERSAO_DA_GERACAO
  pedido?: string
  /** No lugar do pedido: o desenho que o agente pediu numa conversa; o gateway já tem o pedido dele. */
  desenho?: { conversaId: string; id: string }
  /** Com `desenho`: escreve de novo o que já está pronto. */
  refazer?: boolean
  codigoAtual?: string
  selecionado?: string
  catalogo: CatalogoDoGateway
}

export type EventoDaGeracao =
  /** `tentativa` mudou (o gateway recomeçou depois da conferência): o progresso anterior é descartado. */
  | { tipo: 'parcial'; trecho: string; tentativa: number }
  | { tipo: 'pronto'; codigo: string; resumo: string; alertas: string[]; modelo?: string }
  | { tipo: 'erro'; codigo: string; mensagem: string }

export type Gerador = (corpo: CorpoDaGeracao, aoEvento: (ev: EventoDaGeracao) => void, signal: AbortSignal) => Promise<void>

/** Os códigos do gateway (recusa HTTP antes do SSE e evento `erro`) nas palavras da tela. */
const TEXTO_DO_ERRO: Record<string, string> = {
  ...TEXTO_DA_RECUSA,
  pedido_invalido: 'O pedido não pôde ser lido pelo Copiloto.',
  grande_demais: 'O pedido (com a tela atual) passou do tamanho que o Copiloto aceita.',
  limite_de_uso: 'Você fez pedidos demais em pouco tempo. Espere um pouco e peça de novo.',
  tempo_esgotado: 'O Copiloto demorou demais para escrever a tela.',
  ia_indisponivel: 'A IA está indisponível agora. Tente de novo em alguns minutos.',
  recusado_pela_ia: 'A IA não quis escrever esta tela. Tente descrever o pedido de outro jeito.',
  codigo_recusado: 'O código da tela não passou na conferência de segurança.',
  falha: 'O Copiloto não conseguiu escrever a tela.',
  http_401: 'A sua sessão expirou. Entre de novo.',
  http_413: 'O pedido (com a tela atual) passou do tamanho que o Copiloto aceita.',
}

// ─── O catálogo no formato do gateway ────────────────────────────────────────

export interface CatalogoDoGateway {
  metricas: Array<{ id: string; nome: string; unidade: string; descricao?: string; serie: boolean; distribuicoes: string[] }>
  conjuntos: Array<{ id: string; nome: string; descricao?: string; colunas: Array<{ id: string; rotulo: string }> }>
  porUnidade: boolean
}

const LIMITES_DO_CATALOGO = { metricas: 150, conjuntos: 40, colunas: 30, texto: 200 } as const
/** O gateway recusa nome e rótulo acima disto. */
const NOME_MAX = 120
const ID_DO_CATALOGO = /^[a-z][a-z0-9_.:-]{0,79}$/i

/**
 * A resposta de `oryon.catalogo()` (ou a falha dela) no formato que o gateway aceita. O backend manda
 * `{ id, nome, unidade, formato, tipo, series, quebras, chamadas, disponivel }`; vão só as disponíveis,
 * `serie` = tem alguma série, `distribuicoes` = as quebras; `porUnidade` = alguma quebra por unidade.
 */
export function catalogoParaOGateway(bruto: unknown): CatalogoDoGateway {
  const c = (bruto && typeof bruto === 'object' && !('erro' in bruto) ? bruto : {}) as Record<string, unknown>
  const txt = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, LIMITES_DO_CATALOGO.texto) : '')
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ID_DO_CATALOGO.test(x)) : [])
  const metricas = lista(c.metricas).filter((m) => typeof m.id === 'string' && ID_DO_CATALOGO.test(m.id) && m.disponivel !== false).slice(0, LIMITES_DO_CATALOGO.metricas).map((m) => {
    const descricao = txt(m.descricao ?? m.definicao)
    const serie = typeof m.serie === 'boolean' ? m.serie : Array.isArray(m.series) ? m.series.length > 0 : false
    return { id: m.id as string, nome: txt(m.nome).slice(0, NOME_MAX) || (m.id as string), unidade: txt(m.unidade) || 'count', ...(descricao ? { descricao } : {}), serie, distribuicoes: ids(m.distribuicoes ?? m.quebras) }
  })
  const conjuntos = lista(c.conjuntos).filter((x) => typeof x.id === 'string' && ID_DO_CATALOGO.test(x.id)).slice(0, LIMITES_DO_CATALOGO.conjuntos).map((x) => {
    const descricao = txt(x.descricao)
    return {
      id: x.id as string, nome: txt(x.nome).slice(0, NOME_MAX) || (x.id as string), ...(descricao ? { descricao } : {}),
      colunas: lista(x.colunas).filter((k) => typeof k.id === 'string').slice(0, LIMITES_DO_CATALOGO.colunas).map((k) => ({ id: k.id as string, rotulo: txt(k.rotulo).slice(0, NOME_MAX) || (k.id as string) })),
    }
  })
  const porUnidade = typeof c.porUnidade === 'boolean' ? c.porUnidade : metricas.some((m) => m.distribuicoes.includes('unidade'))
  return { metricas, conjuntos, porUnidade }
}

const linha = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Um evento cru do SSE no formato do app (o que vier fora dele vira erro). */
export function lerEventoDaGeracao(tipo: string, d: Record<string, unknown>): EventoDaGeracao | null {
  if (tipo === 'parcial') {
    const trecho = [d.trecho, d.codigo, d.texto].find((x) => typeof x === 'string') as string | undefined
    return trecho ? { tipo: 'parcial', trecho, tentativa: typeof d.tentativa === 'number' ? d.tentativa : 1 } : null
  }
  if (tipo === 'pronto') {
    if (typeof d.codigo !== 'string' || !d.codigo.trim()) return { tipo: 'erro', codigo: 'formato', mensagem: 'O Copiloto terminou sem devolver a tela.' }
    if (d.codigo.length > MAX_CODIGO) return { tipo: 'erro', codigo: 'formato', mensagem: 'A tela veio maior que o limite.' }
    return {
      tipo: 'pronto',
      codigo: d.codigo,
      resumo: linha(d.resumo, 1200),
      alertas: Array.isArray(d.alertas) ? d.alertas.map((a) => linha(typeof a === 'string' ? a : (a as { mensagem?: unknown })?.mensagem, 300)).filter(Boolean).slice(0, 10) : [],
      ...(typeof d.modelo === 'string' ? { modelo: d.modelo.slice(0, 60) } : {}),
    }
  }
  if (tipo === 'erro') {
    const codigo = linha(d.codigo, 40) || 'erro'
    return { tipo: 'erro', codigo, mensagem: TEXTO_DO_ERRO[codigo] ?? (linha(d.mensagem, 300) || 'O Copiloto não conseguiu escrever a tela.') }
  }
  return null
}

export const gerarPeloGateway: Gerador = async (corpo, aoEvento, signal) => {
  let res: Response
  try {
    const token = await getAgentToken()
    res = await fetch(`${COPILOTO_BASE}/copiloto/tela/gerar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
      signal,
    })
  } catch {
    if (!signal.aborted) aoEvento({ tipo: 'erro', codigo: 'rede', mensagem: 'Não consegui falar com o Copiloto. Confira a conexão e tente de novo.' })
    return
  }
  if (!res.ok || !res.body) {
    const d = (await res.json().catch(() => ({}))) as { codigo?: string; error?: string; mensagem?: string }
    const codigo = d.codigo ?? `http_${res.status}`
    aoEvento({ tipo: 'erro', codigo, mensagem: TEXTO_DO_ERRO[codigo] ?? (linha(d.mensagem ?? d.error, 300) || 'O Copiloto não respondeu como esperado.') })
    return
  }
  const leitor = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let terminou = false
  try {
    for (;;) {
      const { value, done } = await leitor.read()
      if (done) break
      buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      let i = buf.indexOf('\n\n')
      while (i !== -1) {
        const bruto = lerBlocoSse(buf.slice(0, i))
        buf = buf.slice(i + 2)
        const ev = bruto ? lerEventoDaGeracao(bruto.tipo, bruto as unknown as Record<string, unknown>) : null
        if (ev) {
          aoEvento(ev)
          if (ev.tipo !== 'parcial') { terminou = true; break }
        }
        i = buf.indexOf('\n\n')
      }
      if (terminou) break
    }
  } catch {
    if (signal.aborted) return
  } finally {
    if (terminou) void leitor.cancel().catch(() => undefined)
  }
  if (!terminou && !signal.aborted) aoEvento({ tipo: 'erro', codigo: 'interrompido', mensagem: 'A resposta do Copiloto parou no meio.' })
}

/** Só no desenvolvimento: "escreve" o código de exemplo em trechos, no ritmo de uma geração de verdade. */
export const gerarExemplo: Gerador = async (corpo, aoEvento, signal) => {
  const pedaco = 420
  for (let i = 0; i < EXEMPLO_DO_ACEITE.length; i += pedaco) {
    if (signal.aborted) return
    aoEvento({ tipo: 'parcial', trecho: EXEMPLO_DO_ACEITE.slice(i, i + pedaco), tentativa: 1 })
    await new Promise((r) => setTimeout(r, 90))
  }
  if (signal.aborted) return
  aoEvento({
    tipo: 'pronto',
    codigo: EXEMPLO_DO_ACEITE,
    resumo: corpo.codigoAtual
      ? 'Modo de exemplo (sem gateway): o pedido não foi lido pela IA; a tela de exemplo foi escrita de novo.'
      : 'Modo de exemplo (sem gateway): a tela do pedido de aceite, com dois cartões lado a lado, a semana por dia e o mapa de calor das mensagens.',
    alertas: [],
    modelo: 'exemplo',
  })
}
