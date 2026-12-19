import { COPILOTO_BASE, copilotoApi, type GuiasDoNavegador } from './api'

export type Posse = 'usuario' | 'copiloto'
export type Controle = { controle: Posse; geracao: number; acao?: string; erro?: string }
type Dados = Record<string, unknown>
type Pedido = { ok: (r: GuiasDoNavegador, detalhe: string) => void; falha: (erro: Error) => void; timer: number }

// Só comandos e confirmações. O vídeo segue em conexão separada para não atrasar o mouse.
export function criarCanal(id: string, aoControle?: (estado: Controle | null) => void) {
  let canal: WebSocket | undefined
  let tempo = 0, prazoControle = 0, geracao = -1
  let duracao = ''
  const consultar = (controle?: Posse) => {
    if (fechado || canal?.readyState !== 1 || prazoControle) return false
    canal.send(JSON.stringify({ tipo: 'controle', controle }))
    prazoControle = window.setTimeout(() => canal?.close(), 8000)
    return true
  }
  let seq = 0, tentativa = 0, timer = 0, fechado = false
  const pendentes = new Map<number, Pedido>()
  const tentar = () => {
    if (!fechado) timer = window.setTimeout(ligar, Math.min(15000, 500 * 2 ** tentativa++))
  }
  async function ligar() {
    try {
      const { ingresso } = await copilotoApi.canalNavegador(id)
      if (fechado || !ingresso) return
      const url = new URL(COPILOTO_BASE + '/copiloto/navegador/canal', window.location.href)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      const socket = canal = new WebSocket(url, ingresso)
      socket.onopen = () => {
        tentativa = 0
        geracao = -1
        if (aoControle) consultar()
      }
      socket.onmessage = e => {
        if (fechado) return
        const { seq, status, corpo, tipo, controle, geracao: atual, acao, erro, filaMs, servicoMs } = JSON.parse(e.data)
        if (tipo === 'controle') {
          if (!Number.isSafeInteger(atual) || atual < geracao || (controle !== 'usuario' && controle !== 'copiloto')) return
          window.clearTimeout(prazoControle)
          prazoControle = 0
          geracao = atual
          aoControle?.({ controle, geracao, acao: typeof acao === 'string' ? acao.slice(0, 160) : undefined,
            erro: typeof erro === 'string' ? erro.slice(0, 160) : undefined })
          return
        }
        const p = pendentes.get(seq)
        if (!p) return
        pendentes.delete(seq)
        window.clearTimeout(p.timer)
        const detalhe = Number.isFinite(filaMs) && Number.isFinite(servicoMs)
          ? ' · fila ' + Math.round(filaMs) + ' ms · serviço ' + Math.round(servicoMs) + ' ms' : ''
        if (status === 200) p.ok(corpo, detalhe)
        else p.falha(new Error(corpo.error))
      }
      socket.onclose = () => {
        window.clearTimeout(prazoControle)
        prazoControle = 0
        if (!fechado) aoControle?.(null)
        for (const p of pendentes.values()) {
          window.clearTimeout(p.timer)
          p.falha(new Error('Conexão interrompida. Confira a página.'))
        }
        pendentes.clear()
        tentar()
      }
    } catch { tentar() }
  }
  if (typeof WebSocket !== 'undefined') void ligar()

  function enviar(acao: string, dados: Dados): Promise<GuiasDoNavegador> {
    const socket = canal
    // Nunca reenviar cliques já transmitidos. Durante a reconexão usar o controle HTTP.
    if (!socket || socket.readyState !== WebSocket.OPEN) return copilotoApi.controlarNavegador(id, acao, dados)
    const n = ++seq, inicio = performance.now()
    return new Promise((ok, falha) => {
      socket.send(JSON.stringify({ ...dados, acao, seq: n }))
      const timer = window.setTimeout(() => {
        pendentes.delete(n)
        falha(new Error('O navegador demorou para responder.'))
        socket.close()
      }, 15000)
      pendentes.set(n, { ok: (r, detalhe) => {
        if (acao === 'mover' || acao === 'rolar' || acao === 'clicar') {
          tempo = Math.round(performance.now() - inicio)
          duracao = detalhe
        }
        ok(r)
      }, falha, timer })
    })
  }
  return {
    enviar,
    solicitarControle: consultar,
    confirmar(quadroId: number) {
      if (quadroId > 0 && canal?.readyState === 1) canal.send(JSON.stringify({ quadroId }))
    },
    diagnostico: () => canal?.readyState === 1 ? 'WebSocket' + (tempo ? ' · último comando em ' + tempo + ' ms' + duracao : '') : 'HTTP',
    conectado: () => canal?.readyState === 1,
    fechar() { fechado = true; window.clearTimeout(prazoControle); window.clearTimeout(timer); canal?.close() },
  }
}

// A imagem usa object-fit:contain. Descontar as margens também no zoom e durante a troca de largura.
export function pontoNaImagem(img: HTMLImageElement | HTMLCanvasElement, clientX: number, clientY: number) {
  const largura = 'naturalWidth' in img ? img.naturalWidth : img.width
  const altura = 'naturalHeight' in img ? img.naturalHeight : img.height
  const r = img.getBoundingClientRect()
  if (!largura || !altura || !r.width || !r.height) return null
  const escala = Math.min(r.width / largura, r.height / altura)
  const x = (clientX - r.left - r.width / 2) / (largura * escala) + 0.5
  const y = (clientY - r.top - r.height / 2) / (altura * escala) + 0.5
  return x >= 0 && x < 1 && y >= 0 && y < 1 ? { x, y, largura, altura } : null
}
