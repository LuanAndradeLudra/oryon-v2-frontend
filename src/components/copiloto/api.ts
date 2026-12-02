// ─── Cliente do gateway do Copiloto (ORY-198) ────────────────────────────────
//
// O Copiloto roda num processo próprio do agent-server (`npm run copiloto:start`), com as rotas em
// /copiloto. O login é o mesmo do agent-server: o JWT curto de /auth/ws-token no header Bearer.
// A trilha chega por SSE lido com fetch (EventSource não manda header), e retoma do último evento
// visto (`?desde=`): fechar a aba no meio do pedido e abrir de novo mostra tudo.

import { getAgentToken } from '@/services/agentsApi'

export const COPILOTO_BASE = (import.meta.env.VITE_COPILOTO_URL as string | undefined)?.replace(/\/+$/, '') || 'http://localhost:3011'

export type NivelDaConversa = 'auto' | 'rapido' | 'avancado'
export type ModoDaConversa = 'perguntar' | 'auto_baixo' | 'auto' | 'planejar'

export interface FaltaDeOrigem {
  tipo: string
  bruto: string
  trecho: string
}

export interface OpcaoDaPergunta {
  texto: string
  detalhe: string
}
export interface PerguntaDoCopiloto {
  rotulo: string
  pergunta: string
  opcoes: OpcaoDaPergunta[]
  varias: boolean
}

export interface EventoDaTrilha {
  seq: number
  tipo: string
  em: string
  [campo: string]: unknown
}

export interface ResumoDaConversa {
  id: string
  nivel: NivelDaConversa
  estado: 'livre' | 'trabalhando' | 'encerrada'
  titulo: string | null
  atualizadaEm: string
}

export interface EstadoDaFranquia {
  mes: string
  usadoPct: number
  projecao: string
  renova: string
  esgotada: boolean
}

export interface PropostaDeMemoria {
  id: string
  userId: string
  caminho: string
  texto: string
  motivo: string
  criadaEm: string
}

export interface ArquivoDeMemoria {
  caminho: string
  conteudo: string
}

/** Erro do gateway, com o status e o código (a tela decide o que oferecer). */
export class ErroDoCopiloto extends Error {
  readonly status: number
  readonly codigo?: string
  constructor(message: string, status: number, codigo?: string) {
    super(message)
    this.status = status
    this.codigo = codigo
  }
}

async function chamar<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const token = await getAgentToken()
  let res: Response
  try {
    res = await fetch(`${COPILOTO_BASE}${caminho}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    })
  } catch {
    throw new ErroDoCopiloto('Não consegui falar com o Copiloto. Confira a conexão e tente de novo.', 0)
  }
  const corpo = (await res.json().catch(() => ({}))) as { error?: string; codigo?: string }
  if (!res.ok) throw new ErroDoCopiloto(corpo.error ?? 'O Copiloto não respondeu como esperado.', res.status, corpo.codigo)
  return corpo as T
}

const json = (corpo: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(corpo) })

export const copilotoApi = {
  conversas: () => chamar<{ conversas: ResumoDaConversa[] }>('/copiloto/conversas').then((r) => r.conversas),
  novaConversa: (p: { nivel?: NivelDaConversa; continuarDe?: string } = {}) =>
    chamar<{ id: string; nivel: NivelDaConversa; continuou?: boolean }>('/copiloto/conversas', json(p)),
  estado: (id: string) =>
    chamar<{ id: string; nivel: NivelDaConversa; modo: ModoDaConversa; estado: ResumoDaConversa['estado'] }>(`/copiloto/conversas/${id}`),
  ajustar: (id: string, campos: { modo?: ModoDaConversa; nivel?: NivelDaConversa }) =>
    chamar<{ modo: ModoDaConversa; nivel: NivelDaConversa }>(`/copiloto/conversas/${id}`, { method: 'PATCH', body: JSON.stringify(campos) }),
  pedir: (id: string, texto: string) => chamar<{ classe: string; agente: string }>(`/copiloto/conversas/${id}/pedidos`, json({ texto })),
  parar: (id: string) => chamar<{ ok: true }>(`/copiloto/conversas/${id}/parar`, json({})),
  decidir: (id: string, acaoId: string, aprovar: boolean, motivo?: string) =>
    chamar<{ estado: string }>(`/copiloto/conversas/${id}/acoes/${acaoId}`, json({ aprovar, ...(motivo ? { motivo } : {}) })),
  responder: (id: string, perguntaId: string, corpo: { acao: string; respostas?: Array<{ escolhas: number[]; livre?: string }>; texto?: string }) =>
    chamar<{ resumo: string }>(`/copiloto/conversas/${id}/perguntas/${perguntaId}`, json(corpo)),
  avaliar: (id: string, seq: number, nota: 'boa' | 'ruim', comentario?: string) =>
    chamar<{ ok: true }>(`/copiloto/conversas/${id}/avaliacao`, json({ seq, nota, ...(comentario ? { comentario } : {}) })),
  franquia: () => chamar<EstadoDaFranquia>('/copiloto/franquia'),
  propostas: () => chamar<{ propostas: PropostaDeMemoria[] }>('/copiloto/propostas').then((r) => r.propostas),
  decidirProposta: (id: string, aprovar: boolean) => chamar<{ estado: string }>(`/copiloto/propostas/${id}`, json({ aprovar })),
  memoria: () => chamar<{ conta: ArquivoDeMemoria[]; pessoa: ArquivoDeMemoria[] }>('/copiloto/memoria'),
}

/** Separa um bloco SSE ("id: 3\nevent: x\ndata: {...}") no evento da trilha. */
export function lerBlocoSse(bloco: string): EventoDaTrilha | null {
  let tipo = ''
  let dados = ''
  for (const linha of bloco.split('\n')) {
    if (linha.startsWith('event: ')) tipo = linha.slice(7).trim()
    else if (linha.startsWith('data: ')) dados += linha.slice(6)
  }
  if (!tipo || !dados) return null
  try {
    const d = JSON.parse(dados) as Record<string, unknown>
    return { ...d, tipo, seq: Number(d.seq), em: String(d.em ?? '') }
  } catch {
    return null
  }
}

/**
 * Acompanha a trilha da conversa a partir de `desde`. Reconecta sozinho (com espera crescente) do
 * último evento visto. Devolve a função que encerra.
 */
export function acompanharTrilha(
  conversaId: string,
  desde: number,
  aoChegar: (ev: EventoDaTrilha) => void,
  aoMudarConexao?: (conectado: boolean) => void,
): () => void {
  let ultimo = desde
  let parado = false
  let ctrl: AbortController | null = null
  let espera = 1_000
  const ciclo = async () => {
    while (!parado) {
      ctrl = new AbortController()
      try {
        const token = await getAgentToken()
        const res = await fetch(`${COPILOTO_BASE}/copiloto/conversas/${conversaId}/eventos?desde=${ultimo}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: ctrl.signal,
        })
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
        aoMudarConexao?.(true)
        espera = 1_000
        const leitor = res.body.getReader()
        const dec = new TextDecoder()
        let buf = ''
        for (;;) {
          const { value, done } = await leitor.read()
          if (done) break
          buf += dec.decode(value, { stream: true })
          let i = buf.indexOf('\n\n')
          while (i !== -1) {
            const ev = lerBlocoSse(buf.slice(0, i))
            buf = buf.slice(i + 2)
            if (ev && ev.seq > ultimo) {
              ultimo = ev.seq
              aoChegar(ev)
            }
            i = buf.indexOf('\n\n')
          }
        }
      } catch {
        if (parado) return
      }
      aoMudarConexao?.(false)
      if (parado) return
      await new Promise((r) => setTimeout(r, espera))
      espera = Math.min(espera * 2, 15_000)
    }
  }
  void ciclo()
  return () => {
    parado = true
    ctrl?.abort()
  }
}
