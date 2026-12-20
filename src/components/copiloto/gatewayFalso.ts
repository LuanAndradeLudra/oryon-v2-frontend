// Só para os testes: um gateway de mentira atrás do `fetch`, com a trilha (SSE) na mão do teste.
// Assim os testes da conversa conferem o que sai pela rede, não só o que cada função recebeu.

import { act } from '@testing-library/react'
import { vi } from 'vitest'

export interface Chamada {
  metodo: string
  caminho: string
  corpo: Record<string, unknown>
  /** O que veio depois do "?" (cursor, busca, limite). */
  consulta: Record<string, string>
}
/** 'rede': a chamada chega ao gateway, mas a resposta se perde. Sem retorno: 200 com corpo vazio. */
export type Resposta = { status?: number; corpo?: unknown } | 'rede' | undefined

/**
 * `video`: responde as rotas do vídeo WebRTC (`POST …/navegador/video` e `DELETE …/navegador/video/:sessao`).
 * Sem resposta própria, o DELETE devolve 204.
 */
export function gatewayFalso(responder: (c: Chamada) => Resposta | Promise<Resposta>, opcoes: { video?: (c: Chamada) => Resposta | Promise<Resposta> } = {}) {
  const chamadas: Chamada[] = []
  const codificar = new TextEncoder()
  let trilha: ReadableStreamDefaultController<Uint8Array> | null = null
  let lista: ReadableStreamDefaultController<Uint8Array> | null = null
  let navegador: ReadableStreamDefaultController<Uint8Array> | null = null
  /** Cada conexão do navegador ao vivo, pela consulta ("" ou "?painel=fechado"). */
  const conexoesDoNavegador: string[] = []
  let seq = 0
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const endereco = new URL(url)
    const caminho = endereco.pathname.replace('/copiloto', '')
    // A lista ao vivo (`/eventos`) e o quadro do navegador são trilhas à parte da trilha da conversa.
    if (caminho === '/eventos') return new Response(new ReadableStream<Uint8Array>({ start: (c) => { lista = c } }))
    if (caminho.endsWith('/navegador/ao-vivo')) return conexoesDoNavegador.push(endereco.search), new Response(new ReadableStream<Uint8Array>({ start: (c) => { navegador = c } }))
    if (caminho.endsWith('/eventos')) return new Response(new ReadableStream<Uint8Array>({ start: (c) => { trilha = c } }))
    const c: Chamada = { metodo: init.method ?? 'GET', caminho, corpo: typeof init.body === 'string' ? JSON.parse(init.body) : {}, consulta: Object.fromEntries(endereco.searchParams) }
    chamadas.push(c)
    const doVideo = opcoes.video && /\/navegador\/video(\/[^/]+)?$/.test(caminho)
    const r = doVideo ? (await opcoes.video!(c)) ?? (c.metodo === 'DELETE' ? { status: 204 } : undefined) : await responder(c)
    if (r === 'rede') throw new TypeError('Failed to fetch')
    // 204 não leva corpo (o Response recusa).
    return new Response(r?.status === 204 ? null : JSON.stringify(r?.corpo ?? {}), { status: r?.status ?? 200 })
  }))
  return {
    chamadas,
    conexoesDoNavegador,
    de: (metodo: string, fim: string) => chamadas.filter((c) => c.metodo === metodo && c.caminho.endsWith(fim)),
    /** Grava eventos na trilha da conversa aberta, como o gateway faz. */
    emitir: async (...eventos: Array<[tipo: string, dados?: Record<string, unknown>]>) => {
      await vi.waitFor(() => { if (!trilha) throw new Error('a tela ainda não abriu a trilha') })
      await act(async () => {
        for (const [tipo, dados] of eventos) {
          seq += 1
          trilha!.enqueue(codificar.encode(`id: ${seq}\nevent: ${tipo}\ndata: ${JSON.stringify({ seq, em: new Date().toISOString(), ...dados })}\n\n`))
        }
        await new Promise((r) => setTimeout(r, 0))
      })
    },
    /** Evento da trilha que não é gravado e chega sem `id:` nem `seq` (a fila, por exemplo). */
    emitirSemSeq: async (tipo: string, dados: Record<string, unknown> = {}) => {
      await vi.waitFor(() => { if (!trilha) throw new Error('a tela ainda não abriu a trilha') })
      await act(async () => {
        trilha!.enqueue(codificar.encode(`event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`))
        await new Promise((r) => setTimeout(r, 0))
      })
    },
    /** A lista ao vivo da pessoa (`GET /copiloto/eventos`). */
    emitirNaLista: async (tipo: string, dados: Record<string, unknown> = {}) => {
      await vi.waitFor(() => { if (!lista) throw new Error('a tela ainda não abriu a lista ao vivo') })
      await act(async () => {
        lista!.enqueue(codificar.encode(`event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`))
        await new Promise((r) => setTimeout(r, 0))
      })
    },
    /** Um quadro do navegador (`.../navegador/ao-vivo`). */
    emitirNoNavegador: async (tipo: string, dados: Record<string, unknown> = {}) => {
      await vi.waitFor(() => { if (!navegador) throw new Error('a tela ainda não abriu o quadro ao vivo') })
      await act(async () => {
        navegador!.enqueue(codificar.encode(`event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`))
        await new Promise((r) => setTimeout(r, 0))
      })
    },
    /** O texto ao vivo: não é gravado, então chega sem `id:` e sem `seq` (onda 4, §4.1). */
    emitirParcial: async (dados: { bloco: number; de: number; texto: string }) => {
      await vi.waitFor(() => { if (!trilha) throw new Error('a tela ainda não abriu a trilha') })
      await act(async () => {
        trilha!.enqueue(codificar.encode(`event: texto_parcial\ndata: ${JSON.stringify(dados)}\n\n`))
        await new Promise((r) => setTimeout(r, 0))
      })
    },
  }
}

/** Uma resposta do gateway para a oferta de vídeo que deu certo (201, SDP e sessão opaca). */
export const VIDEO_ABERTO = { status: 201, corpo: { sdp: 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n', sessao: 'ab'.repeat(16) } }

/**
 * Um `RTCPeerConnection` de mentira, com a oferta pronta e a coleta já completa (ou não, com `coletaCompleta`).
 * `conexoes` guarda cada uma; o teste muda o estado com `mudarEstado` e entrega a trilha com `entregarTrilha`.
 */
export function webRtcFalso({ coletaCompleta = true } = {}) {
  const conexoes: ConexaoFalsa[] = []
  class ConexaoFalsa extends EventTarget {
    iceGatheringState: RTCIceGatheringState = coletaCompleta ? 'complete' : 'gathering'
    connectionState: RTCPeerConnectionState = 'new'
    localDescription: { type: string; sdp: string } | null = null
    remoteDescription: { type: string; sdp: string } | null = null
    transceptores: Array<{ tipo: string; direcao?: string; preferencias?: unknown[]; receptor: { jitterBufferTarget: number | null; playoutDelayHint?: number } }> = []
    fechada = false
    ontrack: ((ev: { track: unknown; streams: unknown[] }) => void) | null = null
    onconnectionstatechange: (() => void) | null = null
    readonly config: unknown
    constructor(config: unknown) { super(); this.config = config; conexoes.push(this) }
    addTransceiver(tipo: string, init?: { direction?: string }) {
      const t = { tipo, direcao: init?.direction, preferencias: undefined as unknown[] | undefined, receptor: { jitterBufferTarget: null as number | null } as { jitterBufferTarget: number | null; playoutDelayHint?: number } }
      this.transceptores.push(t)
      return { setCodecPreferences: (c: unknown[]) => { t.preferencias = c }, receiver: t.receptor }
    }
    async createOffer() { return { type: 'offer', sdp: 'v=0\r\noferta' } }
    async setLocalDescription(d: { type: string; sdp: string }) { this.localDescription = d }
    async setRemoteDescription(d: { type: string; sdp: string }) { this.remoteDescription = d }
    close() { this.fechada = true; this.connectionState = 'closed' }
    mudarEstado(estado: RTCPeerConnectionState) { this.connectionState = estado; this.onconnectionstatechange?.() }
    completarColeta() { this.iceGatheringState = 'complete'; this.dispatchEvent(new Event('icegatheringstatechange')) }
    entregarTrilha() { this.ontrack?.({ track: {}, streams: [{ id: 'fluxo' }] }) }
  }
  vi.stubGlobal('RTCPeerConnection', ConexaoFalsa)
  vi.stubGlobal('RTCRtpReceiver', { getCapabilities: () => ({ codecs: [
    { mimeType: 'video/VP8', clockRate: 90000 },
    { mimeType: 'video/H264', clockRate: 90000, sdpFmtpLine: 'packetization-mode=0' },
    { mimeType: 'video/H264', clockRate: 90000, sdpFmtpLine: 'packetization-mode=1;profile-level-id=42e01f' },
  ] }) })
  return { conexoes }
}
