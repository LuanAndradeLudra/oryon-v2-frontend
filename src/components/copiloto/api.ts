import { criarLeitorDeFrames, TIPO_FRAMES } from './framesNavegador'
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

/** As automações da empresa que uma escrita dispara (contrato da onda 2, §3.1). */
export interface AutomacoesDaEscrita {
  /** false: não deu para ler as automações; o gateway trata como se disparasse e falasse. */
  conferidas: boolean
  disparadas: Array<{
    id: string
    /** Como a empresa chamou a automação. */
    nome: string
    /** Manda mensagem ao paciente ou chama um sistema de fora. */
    fala: boolean
    /** Em português: "Manda o modelo Boas-vindas", "Muda a etapa". */
    efeitos: string[]
    emCascata: boolean
  }>
}
/** Por que o gateway pediu a pessoa numa escrita que, no Automático, rodaria sozinha (onda 2, §3.2). */
export type MotivoDaAprovacao = 'automacao' | 'automacao_nao_conferida' | null

const ehTextoDe = (v: unknown): v is string => typeof v === 'string'
/** As automações como o contrato diz; qualquer coisa fora dele vira nulo. */
export function lerAutomacoes(v: unknown): AutomacoesDaEscrita | null {
  if (v === null || typeof v !== 'object') return null
  const { conferidas, disparadas } = v as Record<string, unknown>
  if (typeof conferidas !== 'boolean' || !Array.isArray(disparadas)) return null
  const valem = disparadas.every((d: unknown) => {
    const x = (d ?? {}) as Record<string, unknown>
    return ehTextoDe(x.id) && ehTextoDe(x.nome) && x.nome.trim() !== '' && typeof x.fala === 'boolean' && typeof x.emCascata === 'boolean'
      && Array.isArray(x.efeitos) && x.efeitos.every(ehTextoDe)
  })
  return valem ? { conferidas, disparadas: disparadas as AutomacoesDaEscrita['disparadas'] } : null
}
export const lerMotivoDaAprovacao = (v: unknown): MotivoDaAprovacao => (v === 'automacao' || v === 'automacao_nao_conferida' ? v : null)

/** O que uma ação vai fazer, nas palavras do servidor (contrato da onda 1, §4). */
export interface PreviaDaAcao {
  ferramenta: string
  titulo: string
  efeito: string
  alvo: string | null
  campos: Array<{ rotulo: string; valor: string }>
  mudancas: Array<{ rotulo: string; antes: string | null; depois: string | null }>
  texto: string | null
  /** Onda 3, §9.1: `lista` traz todos os itens até 200, com o nome mascarado (ausente no gateway antigo). */
  itens: { total: number; amostra: string[]; lista?: Array<{ nome: string; detalhe: string | null }> | null } | null
  semVolta: boolean
  expiraEm: string | null
  /** Onda 2, §3: null quando a escrita não pode disparar automação; ausente no gateway antigo. */
  automacoes?: AutomacoesDaEscrita | null
  /** Onda 3, §8: as regras da empresa que a ação respeita ("Respeita: sem disparo às sextas"); entram no hash. */
  regras?: Array<{ texto: string; respeitada: true }> | null
  /** Onda 5, §5.4: só na aprovação de `preparar_kit_da_marca` (lido por `lerKit`; vem de uma página de fora). */
  kit?: unknown
  /** Onda 6, §3.5: o plano de mudança que a aprovação executa ou desfaz (lido por `lerRefDoPlano`; ausente no backend de antes). */
  plano?: unknown
  /** Onda 6, §3.4: a prévia do desfazer, item a item (lida por `lerPreviaDoDesfazer`; ausente no backend de antes). */
  desfazer?: unknown
  /** 26/12: só na publicação de uma página (lido por `lerPagina`). */
  pagina?: unknown
}

/** Aprovar exige o hash da prévia que a pessoa viu; recusar, não. */
export type DecisaoDaPessoa = { aprovar: true; previa: string } | { aprovar: false; motivo?: string }

/** A avaliação de uma resposta (contrato da onda 1, §8): vale a última nota. */
export type NotaDaResposta = 'boa' | 'ruim'
export type MotivoDaAvaliacao = 'numero_errado' | 'nao_respondeu' | 'dificil_de_entender' | 'outro'
export interface DetalheDaAvaliacao {
  motivo?: MotivoDaAvaliacao
  comentario?: string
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

/** Fase 10: o que vai junto do pedido — a tela ao lado, os dados citados com "@" e as chaves do "+". */
export interface ExtrasDoPedido {
  tela?: string | null
  mencoes?: Array<{ tipo: string; id: string; nome: string }>
  entrevista?: boolean
  profunda?: boolean
  /** Fase 11: ids dos anexos já enviados. */
  anexos?: string[]
  /** Onda 5, §2.2: `agora` manda o texto à conversa que está trabalhando, no mesmo turno (só o texto). */
  quando?: 'agora'
  /** Onda 5, §4: o pedido vira uma tarefa; `aceitouPct` é o teto que a pessoa viu e aceitou (sem ele, 400). */
  tarefa?: { aceitouPct: number }
  /** Onda 6, §4: o pedido é sobre um trecho de um documento (o gateway responde com uma versão nova, a partir da base). */
  trecho?: { documentoId: string; blocoId: string }
}

/** O que o gateway responde a um pedido: começou (`classe`, `agente`) ou entrou na fila, atrás de outro (onda 5, §2.1). */
export interface PedidoAceito {
  classe?: string
  agente?: string
  fila?: { id: string; posicao: number }
}

/** Um pedido esperando na fila da conversa (evento `fila`; o texto vem cortado em 120 caracteres). */
export interface ItemDaFila {
  id: string
  texto: string
  criadoEm: string
}

/** Fase 12: Configurações do Copiloto → Personalização (o /perfil.md na memória da pessoa). */
export interface PerfilDoCopiloto {
  tamanho: 'curtas' | 'equilibradas' | 'detalhadas'
  /** 21/12: tomou o lugar de `formato` (tabela, gráfico ou texto). */
  visual: 'completo' | 'simples'
  sobre: string
}

export interface ResumoDaConversa {
  id: string
  nivel: NivelDaConversa
  estado: 'livre' | 'trabalhando' | 'encerrada'
  /** Visual v5: há pergunta ou aprovação esperando a pessoa. */
  esperando?: boolean
  /** Visual v5: de onde a conversa saiu (versão de um pedido ou ramo). */
  origem?: { id: string; seq: number; tipo: 'versao' | 'ramo' } | null
  titulo: string | null
  atualizadaEm: string
  /** Fase 8: fixada no topo da barra. */
  fixada?: boolean
  /** Onda 2, §5: a linha é a família de versões; quantas ela tem (apagar leva todas). */
  versoes?: number
  /** Onda 5, §4: a conversa é uma tarefa (a lista ao vivo traz o `tarefa` de cada mudança). */
  tarefa?: boolean
}

/** Uma página da lista (onda 2, §5): `proximo` é o cursor da seguinte; nulo, acabou. */
export interface PaginaDeConversas {
  conversas: ResumoDaConversa[]
  proximo: string | null
}
const CONVERSAS_POR_PAGINA = 30

/** Onda 3, §2.1: o turno espera a pessoa desde `desde`; o menor prazo do que está aberto é `venceEm`. */
export interface EsperaDaConversa {
  tipo: 'pergunta' | 'aprovacao'
  desde: string
  venceEm: string
}

export interface EstadoDaFranquia {
  mes: string
  usadoPct: number
  projecao: string
  renova: string
  esgotada: boolean
  /** Onda 3, §5 (ausentes no gateway de antes): onde os pedidos param, o que resta e o típico de cada tipo de pedido. */
  paradaPct?: number
  restantePct?: number
  tipicoPct?: Record<'rapido' | 'analise' | 'entrega' | 'configuracao', number>
  /** O aviso de consumo aparece quando o típico passa desta parte (%) do que resta; ausente: 5. */
  avisoPct?: number
  /** Onda 5, §4: até quanto da franquia (%) uma tarefa usa antes de parar. Ausente: a tela não deixa começar a tarefa. */
  tarefaPct?: number
  /** Quanto tempo (min) uma tarefa trabalha, como o gateway está configurado. Ausente: 13. */
  tarefaMinutos?: number
}

export interface PropostaDeMemoria {
  id: string
  userId: string
  caminho: string
  texto: string
  motivo: string
  criadaEm: string
}

/** A memória em itens (contrato da onda 2, §4.2). */
export type EscopoDaMemoria = 'empresa' | 'pessoa'
export type TipoDeMemoria = 'regra' | 'decisao' | 'termo' | 'recusa' | 'preferencia' | 'correcao' | 'trabalho'
export interface ItemDeMemoria {
  id: string
  escopo: EscopoDaMemoria
  tipo: TipoDeMemoria
  titulo: string
  conteudo: string
  /** Substituída e recusada não vêm na lista. */
  estado: 'proposta' | 'ativa' | 'arquivada'
  versao: number
  origem: 'tela' | 'conversa' | 'importada'
  conversaId: string | null
  /** A conversa de onde veio leu mensagens de clientes. */
  leuDeFora: boolean
  autor: { id: string; voce: boolean }
  /** "AAAA-MM-DD". */
  validaAte: string | null
  atualizadaEm: string
  /** Onda 3, §3.4: passou da validade e não entra mais no começo das conversas. */
  vencido?: boolean
}
export interface MemoriaDoCopiloto {
  empresa: ItemDeMemoria[]
  pessoa: ItemDeMemoria[]
  podeEditarEmpresa: boolean
  /** Quanto do espaço do começo da conversa nova a memória ocupa. */
  uso: { tokens: number; teto: number }
  /** Ids dos itens ativos que não couberam. */
  foraDoBloco: string[]
  instrucoesCortadas: boolean
  /** false: a leitura das instruções da Base de conhecimento falhou. */
  instrucoesLidas: boolean
}
export interface VersaoDoItemDeMemoria {
  versao: number
  titulo: string
  conteudo: string
  estado: string
  por: { id: string; voce: boolean }
  em: string
}
export interface NovoItemDeMemoria {
  escopo: EscopoDaMemoria
  tipo: TipoDeMemoria
  titulo: string
  conteudo: string
  validaAte?: string
  /** O item ativo do mesmo assunto, que este troca. */
  substitui?: string
}

/** Erro do gateway, com o status e o código (a tela decide o que oferecer). */
/** O detalhe de uma etapa (`GET /copiloto/conversas/:id/etapas/:usoId`). */
export interface DetalheDaEtapa {
  estado: 'andamento' | 'pronta' | 'erro'
  pedido: Array<{ rotulo: string; valor: string }>
  resultado: { linhas: string[]; mais: number } | null
  fontes: Array<{ tela: string; filtros: Record<string, string>; periodo: { de: string | null; ate: string | null } | null; rotulo: string }>
  duracaoMs: number | null
  /** No lugar do resultado, quando ele não é para a pessoa (o texto de um guia). */
  nota?: string
  /** O trabalho no ambiente de análise (23/12): o objetivo, o que fez e os arquivos; o comando nunca vem. */
  descricao?: {
    objetivo?: string
    feito: string
    arquivos?: string[]
    /** O comando ou o script (como no Claude Code), já limpo pelo gateway. */
    codigo?: { titulo: string; texto: string; linguagem: 'python' | 'bash' | 'texto' }
    /** O que o comando devolveu, inclusive o erro, já limpo. */
    saida?: { texto: string; cortada: boolean }
  }
}

export class ErroDoCopiloto extends Error {
  readonly status: number
  readonly codigo?: string
  /** Em `ja_existe` (memória): o item ativo do mesmo assunto. */
  readonly id?: string
  /** Em `custo_mudou` (onda 5, §4): o teto da tarefa de agora, em % da franquia. */
  readonly tarefaPct?: number
  /** Em `versao_mudou` (onda 6, §4): a versão do documento de agora. */
  readonly versao?: number
  constructor(message: string, status: number, codigo?: string, id?: string, tarefaPct?: number, versao?: number) {
    super(message)
    this.status = status
    this.codigo = codigo
    this.id = id
    this.tarefaPct = tarefaPct
    this.versao = versao
  }
}

/** Por que o vídeo do navegador não abriu, pelo status do gateway (§5 do contrato do WebRTC). */
export type FalhaDoVideo = 'video_desligado' | 'sem_pagina' | 'muitas_ofertas' | 'video_falhou'
const FALHA_DO_VIDEO: Record<number, FalhaDoVideo> = { 404: 'video_desligado', 409: 'sem_pagina', 429: 'muitas_ofertas' }
const SESSAO_DE_VIDEO = /^[0-9a-f]{32}$/i
/** Erro da oferta de vídeo: 404 desligado no ambiente, 409 sem página, 429 ofertas demais; o resto (502, rede) é falha. */
export class ErroDoVideoNavegador extends ErroDoCopiloto {
  readonly falha: FalhaDoVideo
  constructor(status: number) {
    const falha = FALHA_DO_VIDEO[status] ?? 'video_falhou'
    super('O vídeo do navegador não abriu.', status, falha)
    this.falha = falha
  }
}

/** Recusas que a tela explica com as palavras dela (o que houve e o que a pessoa faz). */
export const TEXTO_DA_RECUSA: Record<string, string> = {
  ja_trabalhando: 'Ainda estou trabalhando no pedido anterior desta conversa. Espere eu terminar e envie de novo.',
  muitos_pedidos: 'Há pedidos demais em andamento, seus ou da sua equipe. Espere um deles terminar e envie de novo.',
  // Onda 2, §8: passou do teto do Rápido depois da franquia; a tela mostra o plano, sem "tentar de novo".
  franquia_esgotada: 'A franquia do Copiloto deste mês acabou e o uso passou do limite. Novos pedidos voltam quando a franquia renovar.',
  plataforma_cheia: 'O Copiloto está com muito movimento agora. Tente de novo em alguns minutos.',
  // Onda 5, §2: fila, ajuste e tarefa.
  fila_cheia: 'A fila desta conversa está cheia (até 5 pedidos). Espere um terminar ou tire um da fila.',
  decida_o_cartao: 'Decida o cartão aberto ou cancele antes de ajustar.',
  ajuste_sem_anexo: 'Um ajuste leva só o texto: sem arquivo e sem mudar o modo. Ponha na fila ou tire o arquivo.',
  tarefa_em_andamento: 'Você já tem uma tarefa em andamento. Espere ela terminar para começar outra.',
  trabalho_parando: 'O trabalho está parando. Espere ele terminar e mande de novo.',
}

/** Na decisão, não há o que enviar de novo: o cartão continua esperando, e a pessoa decide outra vez. */
const TEXTO_DA_APROVACAO: Record<string, string> = {
  ...TEXTO_DA_RECUSA,
  muitos_pedidos: 'Há pedidos demais em andamento, seus ou da sua equipe. A sua decisão continua esperando: aprove de novo em instantes.',
}
const TEXTO_DA_RESPOSTA: Record<string, string> = {
  ...TEXTO_DA_RECUSA,
  muitos_pedidos: 'Há pedidos demais em andamento, seus ou da sua equipe. A sua pergunta continua esperando: responda de novo em instantes.',
}

async function chamar<T>(caminho: string, init: RequestInit = {}, textos: Record<string, string> = TEXTO_DA_RECUSA): Promise<T> {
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
  const corpo = (await res.json().catch(() => ({}))) as { error?: string; codigo?: string; id?: unknown; tarefaPct?: unknown; versao?: unknown }
  if (!res.ok) {
    const pct = typeof corpo.tarefaPct === 'number' && Number.isFinite(corpo.tarefaPct) && corpo.tarefaPct > 0 ? corpo.tarefaPct : undefined
    throw new ErroDoCopiloto(textos[corpo.codigo ?? ''] ?? corpo.error ?? 'O Copiloto não respondeu como esperado.', res.status, corpo.codigo, typeof corpo.id === 'string' ? corpo.id : undefined, pct, typeof corpo.versao === 'number' && Number.isInteger(corpo.versao) ? corpo.versao : undefined)
  }
  return corpo as T
}

/** O formulário: o que a pessoa lê quando a chamada do cartão não passa (502: a mudança pode ter sido feita, daí o "confira"). */
const TEXTO_DO_FORMULARIO: Record<string, string> = {
  ...TEXTO_DA_RECUSA,
  ja_enviada: 'Essa mudança já foi enviada. Confira na tela se foi feita.',
  fora_do_formulario: 'Este formulário não pode fazer essa mudança.',
}

const json = (corpo: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(corpo) })

/** O pacote dos cartões (`GET /copiloto/cartoes`): o HTML único do cartão; o `uri` muda a cada versão. */
export interface PacoteDosCartoes {
  uri: string
  mimeType: string
  text: string
}
const URI_DO_PACOTE = /^ui:\/\/[\w./-]{1,200}$/
/** O gateway recusa acima de 2 MB; a tela também. */
const MAX_DO_PACOTE = 2_000_000

export interface CampoManual {
  id: string
  x: number
  y: number
  largura: number
  altura: number
  valor: string
  pesquisa: boolean
  fonte: number
  limite: number
}
export interface GuiasDoNavegador {
  campo?: CampoManual
  ativa: number
  voltar: boolean
  avancar: boolean
  guias: Array<{ id: number; titulo: string; endereco: string }>
}

export const copilotoApi = {
  /** Uma linha por família de versões; a busca olha o título e os pedidos da pessoa. */
  conversas: ({ cursor, busca }: { cursor?: string | null; busca?: string } = {}) => {
    const q = new URLSearchParams({ limite: String(CONVERSAS_POR_PAGINA), ...(cursor ? { cursor } : {}), ...(busca ? { busca } : {}) })
    return chamar<{ conversas: ResumoDaConversa[]; proximo?: string | null }>(`/copiloto/conversas?${q}`)
      .then((r): PaginaDeConversas => ({ conversas: r.conversas, proximo: r.proximo ?? null }))
  },
  /** Todas as que esperam a pessoa, sem o corte da página. */
  esperando: () => chamar<{ conversas: ResumoDaConversa[] }>('/copiloto/conversas/esperando').then((r) => r.conversas),
  novaConversa: (p: { nivel?: NivelDaConversa; continuarDe?: string } = {}) =>
    chamar<{ id: string; nivel: NivelDaConversa; continuou?: boolean }>('/copiloto/conversas', json(p)),
  estado: (id: string) =>
    chamar<{ id: string; nivel: NivelDaConversa; modo: ModoDaConversa; estado: ResumoDaConversa['estado']; espera?: EsperaDaConversa | null }>(`/copiloto/conversas/${id}`),
  /** Fase 8: renomear (título vazio volta ao 1º pedido) e fixar. */
  marcar: (id: string, campos: { titulo?: string | null; fixada?: boolean }) =>
    chamar<unknown>(`/copiloto/conversas/${id}`, { method: 'PATCH', body: JSON.stringify(campos) }),
  /** Fase 8: apaga a conversa aqui e na Anthropic (não dá para desfazer). */
  apagar: (id: string) => chamar<unknown>(`/copiloto/conversas/${id}`, { method: 'DELETE' }),
  /** O que cada modo faz sozinho e o que espera a pessoa (o corpo cru: quem lê é `useModos`, em opcoes.ts). */
  modos: () => chamar<unknown>('/copiloto/modos'),
  ajustar: (id: string, campos: { modo?: ModoDaConversa; nivel?: NivelDaConversa }) =>
    chamar<{ modo: ModoDaConversa; nivel: NivelDaConversa }>(`/copiloto/conversas/${id}`, { method: 'PATCH', body: JSON.stringify(campos) }),
  /** `chave`: uma por envio. Repetida na nova tentativa, o gateway devolve o mesmo aceite, sem segundo trabalho. */
  pedir: (id: string, texto: string, chave: string, extra: ExtrasDoPedido = {}, nova?: { nivel: NivelDaConversa; modo: ModoDaConversa }) => chamar<PedidoAceito>(`/copiloto/conversas/${id}/pedidos`, json({
    texto,
    chave,
    // O primeiro pedido de uma conversa nova: o gateway cria a conversa com este id, o nível e o modo (22/12).
    ...(nova ? { nova } : {}),
    ...(extra.tela ? { tela: extra.tela } : {}),
    ...(extra.mencoes?.length ? { mencoes: extra.mencoes.map(({ tipo, id: mid, nome }) => ({ tipo, id: mid, nome })) } : {}),
    ...(extra.entrevista ? { entrevista: true } : {}),
    ...(extra.profunda ? { profunda: true } : {}),
    ...(extra.anexos?.length ? { anexos: extra.anexos } : {}),
    ...(extra.quando ? { quando: extra.quando } : {}),
    ...(extra.tarefa ? { tarefa: true, aceitouPct: extra.tarefa.aceitouPct } : {}),
    ...(extra.trecho ? { trecho: { documentoId: extra.trecho.documentoId, blocoId: extra.trecho.blocoId } } : {}),
  })),
  /** Onda 6, §4: o documento (a versão mais nova, ou a `versao` pedida) e a lista de versões. O corpo vem cru: `lerRespostaDoDocumento` o lê. */
  documento: (conversaId: string, documentoId: string, versao?: number) =>
    chamar<unknown>(`/copiloto/conversas/${conversaId}/documentos/${documentoId}${versao ? `?versao=${versao}` : ''}`),
  /** Onda 6, §4: salva um bloco com a versão que a pessoa viu. 409 `versao_mudou` (com `versao`): o documento mudou. O corpo vem cru. */
  editarBlocoDoDocumento: (conversaId: string, documentoId: string, blocoId: string, conteudo: unknown, versao: number) =>
    chamar<unknown>(`/copiloto/conversas/${conversaId}/documentos/${documentoId}/blocos/${blocoId}`, { method: 'PUT', body: JSON.stringify({ conteudo, versao }) }),
  /**
   * Onda 5, §8.1: o cartão do formulário chama uma ferramenta pela rota do gateway (só as que o formulário declarou).
   * `chave`: um UUID novo a cada clique em Salvar; o mesmo clique repetido não grava duas vezes (o gateway devolve `repetida: true`).
   * O corpo vem cru: `lerRespostaDoFormulario` o lê.
   */
  chamarDoFormulario: (id: string, formularioId: string, ferramenta: string, argumentos: Record<string, unknown>, chave: string = crypto.randomUUID()) =>
    chamar<unknown>(`/copiloto/conversas/${id}/formularios/${formularioId}/chamar`, json({ ferramenta, argumentos, chave }), TEXTO_DO_FORMULARIO).catch((e: unknown) => {
      // 404 e 502 chegam sem código: a frase vem do status.
      if (e instanceof ErroDoCopiloto && !e.codigo && e.status === 404) throw new ErroDoCopiloto('Este formulário não está mais disponível. Peça o formulário de novo.', 404)
      throw e
    }),
  /**
   * Onda 5, §8.1: o pacote dos cartões dos formulários (`GET /copiloto/cartoes`). `seNaoMudou`: o `uri` do pacote
   * guardado (o ETag do gateway); 304 volta como 'igual'. O pacote vem do gateway, nunca direto do backend.
   */
  cartoes: async (seNaoMudou?: string): Promise<PacoteDosCartoes | 'igual'> => {
    const token = await getAgentToken()
    const comEtag = seNaoMudou && URI_DO_PACOTE.test(seNaoMudou) ? { 'If-None-Match': `"${seNaoMudou}"` } : undefined
    let res: Response
    try {
      res = await fetch(`${COPILOTO_BASE}/copiloto/cartoes`, { headers: { Authorization: `Bearer ${token}`, ...comEtag } })
    } catch {
      throw new ErroDoCopiloto('Não consegui abrir o formulário. Confira a conexão e tente de novo.', 0)
    }
    if (res.status === 304 && comEtag) return 'igual'
    const corpo = (await res.json().catch(() => ({}))) as Partial<PacoteDosCartoes> & { codigo?: string }
    if (!res.ok) throw new ErroDoCopiloto(res.status === 402 ? 'O Copiloto não está ativo nesta conta.' : 'Não consegui abrir o formulário agora. Tente de novo em instantes.', res.status, corpo.codigo)
    if (typeof corpo.uri !== 'string' || !URI_DO_PACOTE.test(corpo.uri) || typeof corpo.text !== 'string' || !corpo.text || corpo.text.length > MAX_DO_PACOTE || !/^text\/html/.test(String(corpo.mimeType))) {
      throw new ErroDoCopiloto('Não consegui abrir o formulário agora. Tente de novo em instantes.', 502)
    }
    return { uri: corpo.uri, mimeType: String(corpo.mimeType), text: corpo.text }
  },
  /** Onda 5, §2.1: tira um pedido da fila (204; 409 se ele já saiu). */
  tirarDaFila: (id: string, filaId: string) => chamar<unknown>(`/copiloto/conversas/${id}/fila/${filaId}`, { method: 'DELETE' }),
  canalNavegador: (id: string) => chamar<{ ingresso: string }>(`/copiloto/conversas/${id}/navegador/canal`, { method: 'POST' }),
  controlarNavegador: (id: string, acao: string, dados: Record<string, unknown> = {}) => chamar<GuiasDoNavegador>(`/copiloto/conversas/${id}/navegador/controle`, json({ acao, ...dados })),
  fecharNavegador: (id: string) => chamar<unknown>(`/copiloto/conversas/${id}/navegador/fechar`, { method: 'POST' }),
  /** Vídeo WebRTC do navegador: manda a oferta SDP (sem trickle) e recebe a resposta e o id opaco da sessão. */
  abrirVideoNavegador: async (id: string, sdp: string, signal?: AbortSignal): Promise<{ sdp: string; sessao: string }> => {
    let r: { sdp?: unknown; sessao?: unknown }
    try {
      r = await chamar<{ sdp?: unknown; sessao?: unknown }>(`/copiloto/conversas/${id}/navegador/video`, { ...json({ sdp }), signal })
    } catch (e) {
      throw new ErroDoVideoNavegador(e instanceof ErroDoCopiloto ? e.status : 0)
    }
    if (typeof r.sdp !== 'string' || !r.sdp.startsWith('v=0') || typeof r.sessao !== 'string' || !SESSAO_DE_VIDEO.test(r.sessao)) throw new ErroDoVideoNavegador(502)
    return { sdp: r.sdp, sessao: r.sessao }
  },
  /** Encerra a sessão de vídeo (204, idempotente). `keepalive`: vale também ao sair da página. */
  fecharVideoNavegador: (id: string, sessao: string) => chamar<unknown>(`/copiloto/conversas/${id}/navegador/video/${sessao}`, { method: 'DELETE', keepalive: true }),
  /** Onda 5, §2.1: no fim do turno a aba pede o próximo da fila; entre duas abas, só uma ganha. */
  proximoDaFila: (id: string) => chamar<unknown>(`/copiloto/conversas/${id}/fila/proximo`, { method: 'POST' }),
  /** Visual v5: editar um pedido abre uma versão nova da conversa (cópia até antes dele); a tela manda o pedido novo nela. */
  novaVersao: (id: string, seq: number) => chamar<{ id: string }>(`/copiloto/conversas/${id}/versoes`, json({ ate: seq })),
  /** Visual v5: ramificar abre uma conversa nova com tudo até o turno (inclusive). */
  ramificar: (id: string, seq: number) => chamar<{ id: string }>(`/copiloto/conversas/${id}/ramos`, json({ ate: seq })),
  /** Visual v5: as versões de cada pedido editado (para a navegação ‹ 1/2 ›). */
  /** O detalhe de uma etapa para o painel de atividade (o que ele pediu e o que voltou), lido no histórico da sessão. */
  detalheDaEtapa: (id: string, usoId: string) => chamar<DetalheDaEtapa>(`/copiloto/conversas/${id}/etapas/${encodeURIComponent(usoId)}`),
  /** Os detalhes de todas as etapas de um pedido, numa leitura só (27/12). O gateway de antes responde 404. */
  detalhesDoPedido: (id: string, seq: number) => chamar<{ etapas: Record<string, DetalheDaEtapa> }>(`/copiloto/conversas/${id}/etapas?turno=${seq}`).then((r) => r.etapas ?? {}),
  versoes: (id: string) => chamar<{ versoes: Array<{ seq: number; ids: string[]; atual: number }> }>(`/copiloto/conversas/${id}/versoes`).then((r) => r.versoes).catch(() => []),
  /** Fase 11: manda o arquivo (o corpo é o próprio arquivo; o nome vai no cabeçalho). */
  anexar: (arquivo: File) =>
    chamar<{ id: string; nome: string; tipo: string; tamanho: number }>('/copiloto/anexos', {
      method: 'POST',
      body: arquivo,
      headers: { 'Content-Type': arquivo.type || 'application/octet-stream', 'X-Nome-Do-Arquivo': encodeURIComponent(arquivo.name) },
    }),
  /** Fase 12: as preferências que a pessoa define nas Configurações. */
  preferencias: () => chamar<PerfilDoCopiloto>('/copiloto/preferencias'),
  salvarPreferencias: (p: PerfilDoCopiloto) => chamar<PerfilDoCopiloto>('/copiloto/preferencias', { method: 'PUT', body: JSON.stringify(p) }),
  /** Fase 12: baixar um arquivo que o Copiloto gerou (vem como Blob). */
  baixarArquivo: async (conversaId: string, arquivoId: string): Promise<Blob> => {
    const token = await getAgentToken()
    const res = await fetch(`${COPILOTO_BASE}/copiloto/conversas/${conversaId}/arquivos/${arquivoId}`, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) {
      const corpo = (await res.json().catch(() => ({}))) as { error?: string }
      throw new ErroDoCopiloto(corpo.error ?? 'Não deu para baixar agora.', res.status)
    }
    return res.blob()
  },
  /** Internet: uma captura de tela da conversa (`GET /copiloto/conversas/:id/capturas/:capturaId`, JPEG), como o arquivo: blob com o login. */
  baixarCaptura: async (conversaId: string, capturaId: string): Promise<Blob> => {
    const token = await getAgentToken()
    const res = await fetch(`${COPILOTO_BASE}/copiloto/conversas/${encodeURIComponent(conversaId)}/capturas/${encodeURIComponent(capturaId)}`, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) throw new ErroDoCopiloto('Não deu para abrir a imagem agora.', res.status)
    const blob = await res.blob()
    if (!/^image\/(jpeg|png|webp)$/.test(blob.type)) throw new ErroDoCopiloto('A captura não veio como imagem.', 415)
    return blob
  },
  /**
   * Onda 6: o logo da prévia do kit da marca, pelo id (`GET /copiloto/logos/:id`, com o login da pessoa). Só vale imagem
   * PNG, JPEG ou WebP: o que o gateway mandar com outro tipo é recusado aqui.
   */
  logo: async (id: string): Promise<Blob> => {
    const token = await getAgentToken()
    const res = await fetch(`${COPILOTO_BASE}/copiloto/logos/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) throw new ErroDoCopiloto('Não deu para abrir o logo agora.', res.status)
    const blob = await res.blob()
    if (!/^image\/(png|jpeg|webp)$/.test(blob.type)) throw new ErroDoCopiloto('O logo não veio como imagem.', 415)
    return blob
  },
  /** O ícone de um site lido, buscado pelo gateway (`GET /copiloto/icones/:dominio`). Null: o site não tem. */
  icone: async (dominio: string): Promise<Blob | null> => {
    const token = await getAgentToken()
    const res = await fetch(`${COPILOTO_BASE}/copiloto/icones/${encodeURIComponent(dominio)}`, { headers: { Authorization: `Bearer ${token}` } })
    if (res.status === 204) return null
    if (!res.ok) throw new ErroDoCopiloto('O ícone não veio.', res.status)
    const blob = await res.blob()
    return /^image\/(png|x-icon|jpeg|gif|webp)$/.test(blob.type) ? blob : null
  },
  /** A digitação por voz ao vivo (23/12): a senha de uso único da transcrição ao vivo (60 s para conectar). */
  vozAoVivo: () => chamar<{ segredo: string; expiraEm: number | null; modelo: string }>('/copiloto/voz/ao-vivo', { method: 'POST' }),
  /** A digitação por voz (23/12): o áudio gravado na caixa vira texto no gateway (`POST /copiloto/voz`). Nada é guardado. */
  voz: async (audio: Blob, opcoes: { aoVivo?: boolean } = {}): Promise<string> => {
    const token = await getAgentToken()
    const res = await fetch(`${COPILOTO_BASE}/copiloto/voz`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': audio.type || 'audio/webm', ...(opcoes.aoVivo ? { 'X-Voz-Ao-Vivo': '1' } : {}) }, body: audio })
    const corpo = (await res.json().catch(() => ({}))) as { texto?: unknown; error?: unknown }
    if (!res.ok || typeof corpo.texto !== 'string') throw new ErroDoCopiloto(typeof corpo.error === 'string' ? corpo.error : 'Não consegui entender o áudio agora.', res.status)
    return corpo.texto
  },
  /** Tira um anexo antes de enviar (sai também da Anthropic). */
  tirarAnexo: (id: string) => chamar<unknown>(`/copiloto/anexos/${id}`, { method: 'DELETE' }),
  /** Onda 4, §4.2: prepara o acesso, a marca e o perfil da pessoa antes do primeiro pedido (204, sem corpo). */
  aquecer: () => chamar<unknown>('/copiloto/aquecer', { method: 'POST' }),
  /** Deixa o token do gateway pronto enquanto a pessoa escreve: o envio não espera a renovação dele. Falha fica para o envio. */
  manterAcesso: (): void => { void getAgentToken().catch(() => undefined) },
  parar: (id: string) => chamar<{ ok: true }>(`/copiloto/conversas/${id}/parar`, json({})),
  /** O corpo cru: quem decide se a prévia serve para aprovar é `lerPreviaParaAprovar` (previas.ts). */
  previa: (id: string, acaoId: string) => chamar<unknown>(`/copiloto/conversas/${id}/acoes/${acaoId}/previa`),
  decidir: (id: string, acaoId: string, decisao: DecisaoDaPessoa) =>
    chamar<{ estado: string }>(`/copiloto/conversas/${id}/acoes/${acaoId}`, json(decisao), TEXTO_DA_APROVACAO),
  responder: (id: string, perguntaId: string, corpo: { acao: string; respostas?: Array<{ escolhas: number[]; livre?: string }>; texto?: string }) =>
    chamar<{ resumo: string }>(`/copiloto/conversas/${id}/perguntas/${perguntaId}`, json(corpo), TEXTO_DA_RESPOSTA),
  avaliar: (id: string, seq: number, nota: NotaDaResposta, detalhe: DetalheDaAvaliacao = {}) =>
    chamar<{ ok: true }>(`/copiloto/conversas/${id}/avaliacao`, json({ seq, nota, ...detalhe })),
  /**
   * O pedido de tela da UI generativa, entendido pelo Rápido (contrato em `genui/interpretadorComIA.ts`). A resposta
   * volta sem tipo: quem chama confere a forma antes de usar.
   */
  interpretarTela: (corpo: unknown, signal?: AbortSignal) => chamar<unknown>('/copiloto/tela/interpretar', { ...json(corpo), signal }),
  franquia: () => chamar<EstadoDaFranquia>('/copiloto/franquia'),
  /** Onda 3, §5: o uso do mês da equipe (só a gestão; os outros recebem 403). O corpo cru: quem lê é `lerUsoDaEquipe`. */
  usoDaEquipe: (mes?: string) => chamar<unknown>(`/copiloto/franquia/uso${mes ? `?mes=${encodeURIComponent(mes)}` : ''}`),
  propostas: () => chamar<{ propostas: PropostaDeMemoria[] }>('/copiloto/propostas').then((r) => r.propostas),
  decidirProposta: (id: string, aprovar: boolean) => chamar<{ estado: string }>(`/copiloto/propostas/${id}`, json({ aprovar })),
  memoria: () => chamar<MemoriaDoCopiloto>('/copiloto/memoria'),
  criarNaMemoria: (novo: NovoItemDeMemoria) => chamar<ItemDeMemoria>('/copiloto/memoria', json(novo)),
  /** `versao`: a que a pessoa viu; se o item mudou desde então, o gateway recusa com `mudou`. */
  corrigirNaMemoria: (id: string, campos: { titulo: string; conteudo: string; validaAte: string | null; versao: number }) =>
    chamar<ItemDeMemoria>(`/copiloto/memoria/${id}`, { method: 'PATCH', body: JSON.stringify(campos) }),
  arquivarNaMemoria: (id: string) => chamar<ItemDeMemoria>(`/copiloto/memoria/${id}/arquivar`, json({})),
  /** Apaga de vez, com as versões. */
  apagarDaMemoria: (id: string) => chamar<unknown>(`/copiloto/memoria/${id}`, { method: 'DELETE' }),
  /** Onda 3, §3.3: o cartão de uma proposta que veio da conversa (204: ficou para a gestão ou de fora). */
  decidirNaMemoria: (id: string, corpo: { decisao: 'equipe' | 'so_para_mim' | 'agora_nao'; titulo?: string; conteudo?: string; versao: number }) =>
    chamar<unknown>(`/copiloto/memoria/${id}/decidir`, json(corpo)),
  /** Onda 3, §3.3: desfaz o que a conversa gravou ou tirou nas últimas 24 h (409 `nao_da_mais` depois). */
  desfazerNaMemoria: (id: string) => chamar<unknown>(`/copiloto/memoria/${id}/desfazer`, json({})),
  versoesNaMemoria: (id: string) => chamar<{ versoes: VersaoDoItemDeMemoria[] }>(`/copiloto/memoria/${id}/versoes`).then((r) => r.versoes),
}

/** Evento da trilha que não é gravado: não tem `seq` e não entra no `Last-Event-ID`. */
export const TEXTO_PARCIAL = 'texto_parcial'
/** Eventos que o gateway pode mandar sem `seq` (onda 5: a fila e a lista ao vivo). Com `seq`, valem como os gravados. */
// `ponteiro` e `legenda`: o cursor e a legenda do navegador ao vivo (fase 1), que também não são gravados.
// `pagina`: endereço, guia e tamanho da página no modo vídeo (WebRTC), no lugar do quadro; também não é gravado.
const SEM_SEQ_POSSIVEL = new Set(['fila', 'conversa', 'quadro', 'ponteiro', 'legenda', 'pagina'])

/** Separa um bloco SSE ("id: 3\nevent: x\ndata: {...}") no evento da trilha. Comentário (o pulso) não é evento. */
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
    // O texto parcial não é gravado e chega sem `id:` nem `seq`: fica fora da contagem da trilha (onda 4, §4.1).
    // O mesmo vale para o que o gateway mandar sem `seq` entre os eventos que a onda 5 permite (§2.1 `fila`; §4 `conversa`).
    const semSeq = tipo === TEXTO_PARCIAL || (SEM_SEQ_POSSIVEL.has(tipo) && !Number.isFinite(Number(d.seq)))
    // O `tipo` do corpo (o do formulario, por exemplo) não pode apagar o nome do evento: fica em `tipoNoCorpo`.
    return { ...d, tipoNoCorpo: d.tipo, tipo, seq: semSeq ? 0 : Number(d.seq), em: String(d.em ?? '') }
  } catch {
    return null
  }
}

/** Onda 5, §2.4: o gateway manda um pulso a cada 20 s; sem nada por 60 s, a conexão está morta e a tela reconecta. */
export const SEM_PULSO_MS = 60_000
const CONFERE_O_PULSO_MS = 5_000

/**
 * Lê uma trilha SSE com fetch (EventSource não manda header) e reconecta sozinho, com espera crescente.
 * `endereco(ultimo)` monta a URL de cada tentativa a partir do último `seq` visto. Sem nenhum byte por
 * `SEM_PULSO_MS` (nem o comentário do pulso), fecha e reconecta. Devolve a função que encerra.
 */
function acompanharSse(
  endereco: (ultimo: number) => string,
  desde: number,
  aoChegar: (ev: EventoDaTrilha) => void,
  aoMudarConexao?: (conectado: boolean) => void,
  video = false,
): () => void {
  let ultimo = desde
  let parado = false
  let ctrl: AbortController | null = null
  let espera = 1_000
  const ciclo = async () => {
    while (!parado) {
      ctrl = new AbortController()
      const esta = ctrl
      let ultimoByte = Date.now()
      const vigia = window.setInterval(() => { if (Date.now() - ultimoByte > SEM_PULSO_MS) esta.abort() }, CONFERE_O_PULSO_MS)
      try {
        const token = await getAgentToken()
        ultimoByte = Date.now()
        const res = await fetch(`${COPILOTO_BASE}${endereco(ultimo)}`, {
          headers: { Authorization: `Bearer ${token}`, ...(video ? { Accept: TIPO_FRAMES } : {}) },
          signal: esta.signal,
        })
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
        ultimoByte = Date.now()
        aoMudarConexao?.(true)
        espera = 1_000
        const leitor = res.body.getReader()
        const frames = video && res.headers?.get('content-type')?.startsWith(TIPO_FRAMES) ? criarLeitorDeFrames(aoChegar) : null
        const dec = new TextDecoder()
        let buf = ''
        for (;;) {
          const { value, done } = await leitor.read()
          if (done) break
          ultimoByte = Date.now()
          if (frames) { frames(value); continue }
          buf += dec.decode(value, { stream: true })
          let i = buf.indexOf('\n\n')
          while (i !== -1) {
            const ev = lerBlocoSse(buf.slice(0, i))
            buf = buf.slice(i + 2)
            if (ev && ev.seq === 0) aoChegar(ev)
            else if (ev && ev.seq > ultimo) {
              ultimo = ev.seq
              aoChegar(ev)
            }
            i = buf.indexOf('\n\n')
          }
        }
      } catch {
        if (parado) return
      } finally {
        window.clearInterval(vigia)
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

/** Acompanha a trilha da conversa a partir de `desde`: reconecta do último evento visto. */
export const acompanharTrilha = (
  conversaId: string,
  desde: number,
  aoChegar: (ev: EventoDaTrilha) => void,
  aoMudarConexao?: (conectado: boolean) => void,
) => acompanharSse((ultimo) => `/copiloto/conversas/${conversaId}/eventos?desde=${ultimo}`, desde, aoChegar, aoMudarConexao)

/** Onda 5, §5.2: o quadro do navegador da conversa (quadros JPEG em memória, só enquanto há página aberta; nada é gravado). */
// `painelAberto` falso: a pessoa fechou o painel e ficou só a linha; o Copiloto não desacelera para mostrar o cursor.
// `midia: 'webrtc'`: o vídeo vem por WebRTC; o gateway não manda quadros, só `pagina`, `ponteiro` e `legenda`.
export const acompanharNavegador = (conversaId: string, aoChegar: (ev: EventoDaTrilha) => void, aoMudarConexao?: (conectado: boolean) => void, painelAberto = true, opcoes: { midia?: 'webrtc' } = {}) => {
  const consulta = [opcoes.midia === 'webrtc' ? 'midia=webrtc' : '', painelAberto ? '' : 'painel=fechado'].filter(Boolean).join('&')
  return acompanharSse(() => `/copiloto/conversas/${conversaId}/navegador/ao-vivo${consulta ? '?' + consulta : ''}`, 0, aoChegar, aoMudarConexao, true)
}

/** Onda 5, §4: a lista ao vivo da pessoa (`conversa { id, estado, esperando, tarefa }` a cada mudança). */
export const acompanharLista = (aoChegar: (ev: EventoDaTrilha) => void, aoMudarConexao?: (conectado: boolean) => void) =>
  acompanharSse(() => '/copiloto/eventos', 0, aoChegar, aoMudarConexao)
