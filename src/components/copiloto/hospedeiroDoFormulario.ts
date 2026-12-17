// ─── Hospedeiro dos cartões de formulário (onda 5, §8.1) ──────────────────────────────────────────
//
// O cartão do formulário é o mesmo pacote que a Oryon mostra no Claude e no ChatGPT (backend, `mcp-ui/`): ele fala o
// protocolo de apps do MCP (JSON-RPC 2.0 por `postMessage`) com quem o hospeda. Aqui fica um hospedeiro mínimo, sem a
// biblioteca `@modelcontextprotocol/ext-apps` (a 2.x puxa zod 4 e o SDK 2.x, e o node_modules é compartilhado), só com
// o que os cartões de formulário usam:
//   - `ui/initialize` → o contexto do hospedeiro (tema e cores do app, só a exibição na conversa);
//   - `ui/notifications/initialized` → o hospedeiro manda o `tool-result` com o formulário em `_meta['oryon/cartao']`;
//   - `ui/notifications/size-changed` → a altura pedida, com teto;
//   - `tools/call` → só as ferramentas do formulário, pela rota do gateway, com uma `chave` por clique;
//   - `ping` → `{}`.
// Todo o resto (abrir link, mandar mensagem ou contexto ao modelo, baixar arquivo, tela cheia, ler recurso) volta como
// erro JSON-RPC e não faz nada: o Salvar do cartão é a aprovação da pessoa, e nada do cartão passa pelo modelo.

/** A versão do protocolo de apps que os cartões usam (especificação estável de 2026-01-26). */
export const VERSAO_DO_PROTOCOLO = '2026-01-26'

/** Os formulários que abrem no quadro nesta onda (decisão da coordenação, 17/12): o de agente pede `preparar_*`. */
export const FORMULARIOS_NO_QUADRO = ['lista', 'lote'] as const

/** A política do documento do cartão: nada de rede; só o script e o estilo embutidos, e imagens/fontes `data:`. */
export const CSP_DO_CARTAO = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'"

/** Uma mensagem do cartão maior que isto é recusada (um lote de 200 contatos cabe em poucos kB). */
export const MAX_DA_MENSAGEM = 256_000
/** O mesmo pedido de novo em menos de 1 s é o mesmo clique: não vai à rede outra vez. */
export const JANELA_DO_CLIQUE_MS = 1_000
/** Chamadas do cartão ao mesmo tempo (o lote lê uma amostra de contatos em paralelo). */
const MAX_EM_ANDAMENTO = 24

export const FRASE_DA_APROVACAO = 'Esta mudança precisa da sua aprovação: peça ao Copiloto.'
const FRASE_FORA = 'Este formulário não pode fazer essa mudança.'
const FRASE_OCUPADO = 'O formulário está fazendo muitas coisas ao mesmo tempo. Espere um pouco e tente de novo.'
const FRASE_POR_STATUS: Record<number, string> = {
  403: FRASE_FORA,
  404: 'Este formulário não está mais disponível. Peça o formulário de novo.',
  409: 'Essa mudança já foi enviada. Confira na tela se foi feita.',
  502: 'A Oryon não respondeu agora. Confira na tela se a mudança foi feita.',
}
const FRASE_GERAL = 'Não deu para salvar agora. Tente de novo em instantes.'

type Obj = Record<string, unknown>
const ehObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v)

export interface ResultadoDaFerramenta {
  content: unknown[]
  structuredContent: Obj
  isError: boolean
  _meta?: Obj
}

/** O documento do cartão com a política de conteúdo logo no começo do `<head>` (antes de qualquer script). */
export function documentoDoCartao(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP_DO_CARTAO}">`
  const head = /<head(\s[^>]*)?>/i.exec(html)
  if (head) return html.slice(0, head.index + head[0].length) + meta + html.slice(head.index + head[0].length)
  return `<!doctype html><html><head>${meta}</head><body>${html}</body></html>`
}

/** As ferramentas que o cartão pode chamar: as do formulário, nunca preparo nem confirmação. */
export function ferramentasDoCartao(ferramentas: readonly string[]): string[] {
  return ferramentas.filter((n) => !n.startsWith('preparar_') && n !== 'confirmar_acao')
}

/**
 * O resultado que abre o cartão: o mesmo formato que a ferramenta `abrir_formulario` entrega ao Claude, sem o código
 * do cartão (que só a sessão OAuth recebe). `podeUsar`: as ferramentas do formulário; sem elas o cartão trava tudo.
 */
export function resultadoInicial(dados: unknown, ferramentas: readonly string[]): ResultadoDaFerramenta | null {
  const d = ehObj(dados) ? dados : {}
  const formulario = d.formulario
  if (typeof formulario !== 'string' || !(FORMULARIOS_NO_QUADRO as readonly string[]).includes(formulario)) return null
  return {
    content: [{ type: 'text', text: 'Formulário pronto para conferir.' }],
    structuredContent: {},
    isError: false,
    _meta: {
      'oryon/cartao': {
        tipo: 'formulario',
        formulario,
        ...(typeof d.id === 'string' ? { id: d.id } : {}),
        valores: ehObj(d.valores) ? d.valores : {},
        podeUsar: ferramentasDoCartao(ferramentas),
      },
    },
  }
}

const comErro = (frase: string): ResultadoDaFerramenta => ({ content: [{ type: 'text', text: frase }], structuredContent: { resposta: frase }, isError: true })

/**
 * A resposta da rota `chamar` como o cartão a lê (o resultado do MCP), só com `content`, `structuredContent` e
 * `isError`. Uma escrita que virou pedido de aprovação volta como erro com a frase do Copiloto: o cartão não segue
 * para o `confirmar_acao` (ele só segue quando o resultado não é erro).
 */
export function resultadoParaOCartao(corpo: unknown): ResultadoDaFerramenta {
  const c = ehObj(corpo) ? corpo : {}
  const r = ehObj(c.resultado) ? c.resultado : {}
  const estruturado = ehObj(r.structuredContent) ? r.structuredContent : {}
  if (estruturado.pedeAprovacao === true) return comErro(FRASE_DA_APROVACAO)
  const isError = r.isError === true
  const content = Array.isArray(r.content) ? r.content : []
  // O mesmo clique chegou de novo ao gateway: nada novo foi feito, e o cartão diz isso em vez de ficar sem texto.
  if (c.repetida === true && typeof estruturado.resposta !== 'string') {
    const frase = isError ? 'Essa mudança já tinha sido enviada e não foi feita.' : 'Essa mudança já tinha sido feita.'
    return { content, structuredContent: { ...estruturado, resposta: frase }, isError }
  }
  return { content, structuredContent: estruturado, isError }
}

/** O erro da rota (`ErroDoCopiloto` ou rede) como um resultado de erro com frase simples. */
export function erroParaOCartao(e: unknown): ResultadoDaFerramenta {
  // Só o erro da rota (com `status`) traz frase da tela; status 0 é a rede ("confira a conexão"). Outro erro não vai ao
  // cartão como veio (pode ter termo técnico).
  const status = ehObj(e) && typeof e.status === 'number' ? e.status : null
  if (status === null) return comErro(FRASE_GERAL)
  return comErro(FRASE_POR_STATUS[status] ?? (status === 0 && e instanceof Error && e.message ? e.message : FRASE_GERAL))
}

/** Uma janela para onde o hospedeiro responde (o `contentWindow` do quadro). */
export interface JanelaDoCartao {
  postMessage: (mensagem: unknown, alvo: string) => void
}

export interface OpcoesDoHospedeiro {
  /** O `contentWindow` do quadro: só as mensagens dele valem. */
  janela: () => JanelaDoCartao | null
  /** O tema e as cores do app agora. */
  contexto: () => Obj
  /** O resultado que abre o formulário (`resultadoInicial`). */
  inicial: ResultadoDaFerramenta
  ferramentas: readonly string[]
  /** A rota `chamar` do gateway (com a chave do clique). */
  chamar: (ferramenta: string, argumentos: Obj, chave: string) => Promise<unknown>
  aoPedirAltura: (altura: number) => void
  agora?: () => number
  novaChave?: () => string
}

type Id = string | number

/** O hospedeiro de um quadro: recebe as mensagens da janela, valida e responde. */
export function criarHospedeiro(o: OpcoesDoHospedeiro) {
  const agora = o.agora ?? (() => Date.now())
  const novaChave = o.novaChave ?? (() => crypto.randomUUID())
  const permitidas = new Set(ferramentasDoCartao(o.ferramentas))
  const recentes = new Map<string, { em: number; resposta: Promise<ResultadoDaFerramenta> }>()
  let emAndamento = 0
  let desligado = false
  let iniciou = false

  const enviar = (mensagem: Obj) => {
    const j = o.janela()
    // O documento do quadro não tem origem própria (sandbox sem `allow-same-origin`): o alvo só pode ser "*". Quem
    // garante o destino é a janela (o `contentWindow` deste quadro) e o quadro que navega para fora é desligado.
    if (j && !desligado) j.postMessage(mensagem, '*')
  }
  const responder = (id: Id, result: unknown) => enviar({ jsonrpc: '2.0', id, result })
  const recusar = (id: Id, code: number, message: string) => enviar({ jsonrpc: '2.0', id, error: { code, message } })

  function chamarFerramenta(params: Obj): Promise<ResultadoDaFerramenta> {
    const nome = params.name
    const argumentos = params.arguments === undefined ? {} : params.arguments
    if (typeof nome !== 'string' || !ehObj(argumentos)) return Promise.resolve(comErro(FRASE_GERAL))
    // Fora da lista do formulário: recusado aqui, sem ir à rede.
    if (!permitidas.has(nome)) return Promise.resolve(comErro(FRASE_FORA))
    const momento = agora()
    for (const [k, v] of recentes) if (momento - v.em >= JANELA_DO_CLIQUE_MS) recentes.delete(k)
    const chaveDoPedido = `${nome} ${JSON.stringify(argumentos)}`
    const anterior = recentes.get(chaveDoPedido)
    if (anterior) return anterior.resposta
    if (emAndamento >= MAX_EM_ANDAMENTO) return Promise.resolve(comErro(FRASE_OCUPADO))
    emAndamento++
    const resposta = o.chamar(nome, argumentos, novaChave())
      .then(resultadoParaOCartao, erroParaOCartao)
      .finally(() => { emAndamento-- })
    recentes.set(chaveDoPedido, { em: momento, resposta })
    return resposta
  }

  function tratar(m: Obj) {
    const id = m.id
    const temId = (typeof id === 'string' && id.length <= 100) || (typeof id === 'number' && Number.isFinite(id))
    const params = m.params === undefined ? {} : m.params
    if (m.jsonrpc !== '2.0' || typeof m.method !== 'string' || !ehObj(params)) {
      // Resposta do cartão a um pedido nosso (não fazemos nenhum) ou formato que não vale.
      if (temId && !('result' in m) && !('error' in m)) recusar(id as Id, -32600, 'Pedido inválido.')
      return
    }
    if (!temId) {
      // Notificações do cartão.
      if (m.method === 'ui/notifications/initialized' && !iniciou) {
        iniciou = true
        enviar({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: o.inicial })
      } else if (m.method === 'ui/notifications/size-changed') {
        const h = params.height
        if (typeof h === 'number' && Number.isFinite(h) && h > 0) o.aoPedirAltura(h)
      }
      return
    }
    switch (m.method) {
      case 'ui/initialize': {
        const pedida = params.protocolVersion
        return responder(id as Id, {
          protocolVersion: typeof pedida === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : VERSAO_DO_PROTOCOLO,
          hostInfo: { name: 'Oryon', version: '1.0.0' },
          hostCapabilities: { serverTools: {} },
          hostContext: o.contexto(),
        })
      }
      case 'ping':
        return responder(id as Id, {})
      case 'tools/call':
        return void chamarFerramenta(params).then((r) => responder(id as Id, r))
      default:
        // Abrir link, mensagem ao modelo, contexto do modelo, baixar, tela cheia, recursos: nada disso existe aqui.
        return recusar(id as Id, -32601, 'Isso não está disponível neste formulário.')
    }
  }

  return {
    /** Uma mensagem que chegou na janela do app. Só vale a do quadro, dentro do teto e em JSON-RPC 2.0. */
    receber(ev: { source: unknown; data: unknown }) {
      if (desligado || !ev.source || ev.source !== o.janela()) return
      const m = ev.data
      if (!ehObj(m)) return
      let tamanho: number
      try {
        tamanho = JSON.stringify(m).length
      } catch {
        return
      }
      if (tamanho > MAX_DA_MENSAGEM) {
        if ((typeof m.id === 'string' && m.id.length <= 100) || typeof m.id === 'number') recusar(m.id as Id, -32600, 'Mensagem grande demais.')
        return
      }
      tratar(m)
    },
    /** O tema do app mudou: o cartão troca as cores. */
    mudouOContexto() {
      if (iniciou) enviar({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: o.contexto() })
    },
    /** O quadro saiu da tela ou navegou para fora: nada mais vai para ele. */
    desligar() {
      desligado = true
    },
  }
}

/** Os tokens do Copiloto (v5.css) que viram as variáveis de estilo do protocolo. */
const TOKENS: Array<[string, string]> = [
  ['--color-background-primary', '--bg'],
  ['--color-background-secondary', '--hover'],
  ['--color-background-tertiary', '--side'],
  ['--color-text-primary', '--tx'],
  ['--color-text-secondary', '--tx2'],
  ['--color-text-tertiary', '--tx3'],
  ['--color-border-secondary', '--borda2'],
  ['--color-border-tertiary', '--borda'],
  ['--color-ring-primary', '--brand'],
  ['--color-text-info', '--brand'],
  ['--color-text-danger', '--danger'],
  ['--color-text-success', '--ok'],
  ['--color-text-warning', '--warn'],
  ['--font-sans', '--fonte'],
  ['--border-radius-sm', '--r-sm'],
  ['--border-radius-md', '--r-md'],
  ['--border-radius-lg', '--r-lg'],
]
/** Os fundos de estado: a cor do estado bem clara sobre o fundo (o v5 não tem token próprio para eles). */
const FUNDOS: Array<[string, string]> = [
  ['--color-background-info', '--brand'],
  ['--color-background-danger', '--danger'],
  ['--color-background-success', '--ok'],
  ['--color-background-warning', '--warn'],
]

/** O contexto do hospedeiro: o tema do app e as cores lidas do próprio Copiloto (o elemento fica dentro de `.c5`). */
export function contextoDoApp(elemento: Element): Obj {
  const tema = elemento.closest('[data-theme]')?.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
  const css = getComputedStyle(elemento)
  const ler = (token: string) => css.getPropertyValue(token).trim()
  const variaveis: Record<string, string> = {}
  for (const [nome, token] of TOKENS) {
    const v = ler(token)
    if (v) variaveis[nome] = v
  }
  const fundo = ler('--bg')
  for (const [nome, token] of FUNDOS) {
    const v = ler(token)
    if (v && fundo) variaveis[nome] = `color-mix(in srgb, ${v} 16%, ${fundo})`
  }
  return {
    theme: tema,
    styles: { variables: variaveis },
    displayMode: 'inline',
    availableDisplayModes: ['inline'],
    locale: 'pt-BR',
    timeZone: 'America/Sao_Paulo',
    platform: 'web',
  }
}
