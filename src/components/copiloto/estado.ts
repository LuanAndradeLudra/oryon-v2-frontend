// ─── A conversa a partir da trilha (ORY-198) ─────────────────────────────────
//
// O gateway grava cada evento em ordem; a tela é uma função deles. Reabrir a conversa (ou a aba)
// relê a trilha do começo e chega exatamente ao mesmo lugar: plano, linhas da trilha, cartões abertos
// e resposta. Sem IA e sem estado escondido no navegador.

import { TEXTO_PARCIAL, lerAutomacoes, lerMotivoDaAprovacao, type AutomacoesDaEscrita, type EscopoDaMemoria, type TipoDeMemoria, type EventoDaTrilha, type FaltaDeOrigem, type ItemDaFila, type MotivoDaAprovacao, type NotaDaResposta, type PerguntaDoCopiloto } from './api'
import { lerConsumo, type ConsumoDoPedido } from './consumo'
import { aplicarDesenho, type DesenhoNaTela } from './blocos/desenhos'
import { semCercas } from './blocos/segmentos'
import { mensagemEmTexto } from './blocos/texto'
import { lerBlocos, type BlocoGravado } from './blocos/tipos'
import { textoDaInterface } from './interface/palavras'
import { lerInterface, type InterfaceGravada } from './interface/tipos'
import { lerDias, lerFiltros, lerPeriodo, limpo } from './fontes'
import { lerDestino, type Destino } from './destinos'
import { lerRefDoPlano, type RefDoPlano } from './planos'
import { lerDocumento, type DocumentoNaTela } from './documentos'
import { aplicarAtividade, type AtividadeNaInternet } from './atividadeWeb'

export type ItemDaTrilha =
  /** `blocos`: os blocos visuais que o gateway validou, pela posição da cerca no `texto`. `ui`: a resposta é em interface. `bloco`: o do texto ao vivo que ela fechou. */
  | { tipo: 'mensagem'; seq: number; texto: string; blocos?: BlocoGravado[]; ui?: InterfaceGravada; bloco?: number }
  | { tipo: 'etapa'; seq: number; id: string; nome?: string; texto: string; icone: string; menor: boolean; fonte: string | null; erro: boolean; pronta?: boolean; em?: string; fimEm?: string; saida?: string }
  | { tipo: 'passo'; seq: number; texto: string }
  | { tipo: 'aviso'; seq: number; texto: string }
  | { tipo: 'revisao'; seq: number; porOrigem: boolean }

/** `vencida`: ninguém decidiu no prazo da espera (onda 3, §2.4); `expirada`: o trabalho parou antes da decisão. */
export type EstadoDaAprovacao = 'aberta' | 'aprovada' | 'recusada' | 'expirada' | 'vencida'
export interface AprovacaoNaTela {
  acaoId: string
  seq: number
  nome: string
  entrada: Record<string, unknown>
  risco: string
  /** `comum`, `acesso` ou `paciente` (contrato da onda 1, §5); vazio quando o gateway não mandou. */
  classe: string
  critica: boolean
  contaminada: boolean
  semOrigem: FaltaDeOrigem[]
  estado: EstadoDaAprovacao
  /** Onda 2, §3: o que o gateway consultou (nulo: não consultou). A prévia, mais nova, tem a vez no cartão. */
  automacoes: AutomacoesDaEscrita | null
  motivo: MotivoDaAprovacao
  /** Onda 3, §2.1: até quando a espera vale (nulo: o gateway não mandou). */
  venceEm?: string | null
  /** Onda 3, §9.3: o que aconteceu com cada item depois de aprovada (evento `resultado_da_acao`). */
  resultado?: ResultadoDoItem[] | null
  /** O arquivo não subiu e a ação não saiu (`decidido.naoFeita`): não foi a pessoa que recusou. */
  naoFeita?: boolean
  /** Onda 5 (evento `devolvida`): a decisão não chegou ao trabalho e o cartão voltou a ficar aberto; o texto é do gateway. */
  devolvida?: string
  /** Onda 6, §3.5: o plano de mudança que a aprovação executa ou desfaz (o evento o traz quando o gateway o sabe). */
  plano?: RefDoPlano
}

/** Um item do resultado da ação aprovada (onda 3, §9.3); no lote, os feitos vêm juntos ("48 itens"). */
export interface ResultadoDoItem {
  acao: string
  desfecho: 'feita' | 'nao_feita' | 'confira'
  /** Da tabela fixa do gateway, em português. */
  motivo: string | null
}
const DESFECHOS = new Set(['feita', 'nao_feita', 'confira'])
/** Os itens como o contrato diz; o que vier torto sai. */
function lerResultado(v: unknown): ResultadoDoItem[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is ResultadoDoItem => {
    const r = (x ?? {}) as Record<string, unknown>
    return typeof r.acao === 'string' && DESFECHOS.has(r.desfecho as string) && (r.motivo === null || typeof r.motivo === 'string')
  }).map(({ acao, desfecho, motivo }) => ({ acao, desfecho, motivo }))
}

/** A resposta da rota `chamar` do formulário, lida como o contrato diz (`repetida`: o mesmo clique, sem mudança nova). */
export function lerRespostaDoFormulario(corpo: unknown): { resultado: unknown; acaoId: string | null; itens: ResultadoDoItem[]; repetida: boolean } {
  const c = (corpo ?? {}) as Record<string, unknown>
  return { resultado: c.resultado ?? null, acaoId: typeof c.acaoId === 'string' ? c.acaoId : null, itens: lerResultado(c.itens), repetida: c.repetida === true }
}

export interface PerguntaNaTela {
  id: string
  seq: number
  rotulo: string
  motivo: string
  entrevista: boolean
  rodada: { n: number; nome: string } | null
  perguntas: PerguntaDoCopiloto[]
  entendi: string[]
  /** 24/12: a proposta para aprovar antes de executar (estratégia, texto das peças, direção visual). */
  proposta?: { titulo: string; texto: string } | null
  respondida: { resumo: string; acao: string } | null
  /** Onda 3, §2.1: até quando a espera vale (nulo: o gateway não mandou). */
  venceEm?: string | null
  /** Onda 5 (evento `devolvida`): a resposta não chegou ao trabalho e a pergunta voltou a ficar aberta. */
  devolvida?: string
}

/** O evento `memoria` (onda 3, §3.3): o que a conversa gravou ou tirou, ou o cartão que espera a pessoa. */
export interface MemoriaNaConversa {
  seq: number
  id: string
  acao: 'gravada' | 'proposta' | 'esquecida' | 'pedido_de_esquecer'
  escopo: EscopoDaMemoria
  tipo: TipoDeMemoria
  titulo: string
  conteudo: string
  validaAte: string | null
  parecidos: Array<{ id: string; titulo: string }>
  /** O item é da empresa: na gestão, "Para a equipe"; fora dela, "Pedir à gestão". */
  podeParaEquipe: boolean
  /** A versão que a decisão leva (a do evento; sem ela, a proposta nova é a 1). */
  versao: number
  /** Evento `memoria_decidida`: a proposta já foi decidida, e o cartão abre fechado. */
  decidida?: { decisao: string; resultado: ResultadoDaProposta }
}
export type ResultadoDaProposta = 'valendo' | 'recusada' | 'com_a_gestao'
const RESULTADOS_DA_PROPOSTA = new Set<string>(['valendo', 'recusada', 'com_a_gestao'])
const ACOES_DA_MEMORIA = new Set(['gravada', 'proposta', 'esquecida', 'pedido_de_esquecer'])
function lerMemoria(ev: EventoDaTrilha): MemoriaNaConversa | null {
  if (!ACOES_DA_MEMORIA.has(s(ev.acao)) || !s(ev.id) || !s(ev.titulo)) return null
  const parecidos = Array.isArray(ev.parecidos) ? (ev.parecidos as Array<{ id?: unknown; titulo?: unknown } | null>) : []
  return {
    seq: ev.seq, id: s(ev.id), acao: ev.acao as MemoriaNaConversa['acao'], escopo: ev.escopo === 'empresa' ? 'empresa' : 'pessoa', tipo: s(ev.tipoDoItem) as TipoDeMemoria,
    titulo: s(ev.titulo), conteudo: s(ev.conteudo), validaAte: s(ev.validaAte) || null,
    parecidos: parecidos.map((p) => ({ id: s(p?.id), titulo: s(p?.titulo) })).filter((p) => p.id && p.titulo),
    podeParaEquipe: ev.podeParaEquipe === true, versao: Number.isInteger(ev.versao) ? Number(ev.versao) : 1,
  }
}

/** O evento `formulario { id, tipoDoFormulario, recurso, dados, ferramentas }`; `dados` fica como veio, para o quadro isolado desenhar. */
export interface FormularioNaTela {
  seq: number
  id: string
  tipo: string
  recurso: string
  dados: unknown
  /** As únicas ferramentas que o cartão pode chamar (a lista do gateway). */
  ferramentas: string[]
  /** A conversa tinha lido texto de fora quando o formulário abriu: os valores pré-preenchidos podem vir dele. */
  contaminada: boolean
  /** O formulário veio de uma cópia da conversa (edição, ramo): fica à vista, mas só abre na conversa original. */
  encerrado: boolean
}

export interface EtapaDoPlano {
  texto: string
  /** 'nao_feito': o turno acabou (parado, recusado, erro) antes desta etapa (fase 3 da auditoria, I10). */
  estado: 'pendente' | 'fazendo' | 'feito' | 'nao_feito'
  /** O `seq` em que a etapa começou: o que ele fez a partir daí aparece dentro dela. */
  desde?: number
}

/** Onda 4, §6: o que o segundo modelo achou que não fecha (a pergunta do contrato e o trecho da resposta). */
export type PerguntaDoConferente = 'base' | 'causa' | 'contradicao' | 'janela_24h'
export interface PontoAConferir {
  pergunta: PerguntaDoConferente
  trecho: string
}

/** Uma tela que o Copiloto abriu (`abrir`) ou sugeriu (`sugerir`), com o recorte pedido. */
export interface NavegacaoNaTela {
  seq: number
  usoId: string
  modo: 'abrir' | 'sugerir'
  destino: Destino
}

export interface FonteDaConferencia {
  rotulo: string
  periodo: string | null
  lidoEm: string
  /** Os dias do período, para a tela abrir no mesmo intervalo (22/12). */
  dias?: { de: string | null; ate: string | null } | null
  /** Onda 5, §6.2 (ausentes no gateway de antes): o código no turno ("F3"), a tela do app e os filtros que levam ao número. */
  codigo?: string
  tela?: string | null
  filtros?: Record<string, string>
}
/** O que a conferência do gateway concluiu sobre os números da resposta (contrato da onda 1, §7). */
export interface Conferencia {
  estado: 'conferida' | 'com_ressalva' | 'nao_se_aplica'
  conferidos: number
  semFonte: string[]
  /** Valores sem fonte com a suposição dita no texto (bateria de 25/12): a tela os mostra como estimativa. */
  estimados: string[]
  fontes: FonteDaConferencia[]
  /** Onda 4, §6 (ausente no gateway de antes: lista vazia). */
  sentido: PontoAConferir[]
  /**
   * Auditoria de 22/12 (2.1): o que o verificador do fim do turno ainda acha na resposta depois da reescrita, e o número da
   * web fora do fato do link. A garantia, o problema e a correção, quando o código sabe. Ausente no gateway de antes: vazia.
   */
  achados: AchadoDaConferencia[]
}
export interface AchadoDaConferencia {
  g: string
  problema: string
  correcao?: string
}

/** O evento `ponto` (onda 4, §2.4): o que a conversa levou ao continuar numa sessão nova do provedor. */
export interface PontoDaConversa {
  motivo: string
  pedidos: number
  acoes: number
  recusas: number
  arquivos: number
  /** Havia uma nota do agente sobre o que ele estava fazendo. */
  nota: boolean
}
/** O evento `revisao_da_entrega` (onda 4, §7.1): a revisão do arquivo antes de entregar. */
export interface EntregaRevisada {
  volta: 1 | 2
  resultado: 'revisando' | 'passou' | 'refazer' | 'limite'
  pendencias: string[]
}
/** O evento `nao_comecou` (onda 4, §4.2): o pedido foi aceito, mas o preparo falhou antes de começar. */
export interface NaoComecou {
  motivo: string
  texto: string
}

/** O trecho do roteiro que manda desenhar a resposta (`ROTULO_DO_GUIA`, no servidor). */
const ROTEIRO_DESENHADO = 'oryon-blocos: Resposta desenhada'

/** Uma imagem gerada (docs/copiloto-v2/UI-GENERATIVA-IMAGENS-2312.md). `parada`: o pedido terminou antes de ela chegar. */
export interface ImagemNaTela {
  usoId: string
  id: string
  proporcao: string
  estado: 'criando' | 'pronta' | 'falhou' | 'parada'
  /** A arte guardada (a rota de arquivos a serve). */
  arquivoId?: string
  motivo?: string
  /** A imagem que esta substitui (correção da mesma peça: o mesmo quadro). */
  corrige?: string
  /** Quando começou (o relógio da etiqueta). */
  desde: string
}

export interface TurnoNaTela {
  seq: number
  pedido: string
  agente: string
  /** O pedido pode ser respondido com peças (falso: o visual simples, a entrega e a conversa antiga). */
  desenhada?: boolean
  rebaixado: string | null
  plano: EtapaDoPlano[]
  /** O `seq` do último plano que ainda tinha etapa andando. */
  planoAndouEm?: number
  itens: ItemDaTrilha[]
  aprovacoes: AprovacaoNaTela[]
  perguntas: PerguntaNaTela[]
  propostas: Array<{ id: string; texto: string }>
  /** Vale para a resposta que está na tela; nula em conversa antiga ou antes de conferir. */
  conferencia: Conferencia | null
  /** `freio`: o pedido parou no limite de consultas ou de tempo (onda 5, §4: a tela oferece "Continuar como tarefa"). */
  fim: { motivo: string; aviso: string | null; freio?: 'consultas' | 'tempo' } | null
  /** Quando o pedido entrou e quando o turno acabou (o recibo "Concluído em N etapas · 6 s"). */
  inicioEm: string
  fimEm: string | null
  /** Fase 11: os arquivos que foram junto do pedido. */
  anexos: Array<{ id: string; nome: string; tamanho: number }>
  /** Fase 12: os arquivos que o Copiloto gerou neste pedido (para baixar). */
  /** `versao` e `guardado` vêm do gateway (cópia real e teto configurável); evento antigo não os traz. */
  arquivos: Array<{ id: string; nome: string; tipo: string; tamanho: number; versao?: number; guardado?: boolean; origem?: string }>
  /** Onda 3, §2.4: a espera passou do prazo, e o turno fechou sem nada feito. */
  esperaVencida?: boolean
  /** Navegação (22/12): as telas que o Copiloto abriu ou sugeriu neste pedido (`abrir_tela`). */
  navegacoes?: NavegacaoNaTela[]
  /** As imagens que o Copiloto gerou neste pedido (`imagem`, 23/12): o molde, a arte e a falha. */
  imagens?: ImagemNaTela[]
  /** Onda 3, §5: quanto o pedido usou da franquia (`fim_turno.consumo`). */
  consumo?: ConsumoDoPedido | null
  /** Onda 3, §3.3: o que a conversa fez na memória. */
  memorias?: MemoriaNaConversa[]
  /** Onda 3, §4.1: as conversas antigas que a busca leu (só ids e títulos). */
  conversasAntigas?: Array<{ conversaId: string; titulo: string | null }>
  /** Onda 4, §2.4: a conversa continuou numa sessão nova, com o que o ponto levou. */
  ponto?: PontoDaConversa
  /** Onda 4, §7.1: a última revisão do arquivo deste pedido. */
  entrega?: EntregaRevisada
  /** O `seq` da última avaliação do arquivo: a mensagem antes dela, se houver outra depois, é andamento (17/12). */
  entregaSeq?: number
  /**
   * O `seq` da revisão de continuidade (23/12): o gateway pede a nota de continuidade DEPOIS da resposta, e o que vem
   * depois dela (a ferramenta `nota_de_continuidade`) é bastidor. Sem isso, a etapa da nota cortava a resposta, que
   * virava andamento e sumia da tela (pedido 7 da avaliação de 23/12). É o mesmo corte de `respostaFinal` no gateway.
   */
  continuidadeSeq?: number
  /** Onda 4, §4.2: o pedido não chegou a começar. */
  naoComecou?: NaoComecou
  /** Painel de atividade (21/12): o que o Copiloto buscou, leu e conferiu na internet neste pedido. */
  web?: AtividadeNaInternet
  /** Onda 4, §4.1: o texto que está sendo escrito, por bloco (não é gravado; o `mensagem` o substitui). */
  parcial?: Record<number, TextoParcial>
  /** Onda 5, §2.2: o que a pessoa ajustou no meio do trabalho (evento `ajuste`), na ordem em que entrou. */
  ajustes?: Array<{ seq: number; texto: string }>
  /** Onda 5, §8.1: os formulários que o Copiloto abriu neste pedido (o turno segue; o formulário não o segura). */
  formularios?: FormularioNaTela[]
  /** Onda 5, §3.2: o provedor falhou e o gateway está tentando de novo (nº da tentativa); some quando o trabalho segue. */
  tentando?: number
  /** Onda 6, §2.4: o turno é de uma tarefa agendada (`turno.rotina`): ninguém pediu, e a sessão só lê. */
  rotina?: boolean
  /** Onda 6, §2.4: as propostas que a tarefa deixou para a pessoa aprovar (evento `proposta_de_acao`). */
  pendencias?: Array<{ seq: number; id: string; acao: string }>
}

/** `furado`: faltou um pedaço no meio (aviso perdido ou troca de instância): o bloco espera o `mensagem` final. */
export interface TextoParcial {
  texto: string
  furado: boolean
}
/** Teto do que a tela guarda de um bloco (o gateway manda até 4.000 bytes por aviso). */
const MAIOR_PARCIAL = 200_000

/** Junta um pedaço do texto ao vivo ao bloco dele, pela posição `de` (em caracteres). */
function aplicarTextoParcial(estado: EstadoDaConversa, ev: EventoDaTrilha): EstadoDaConversa {
  const i = estado.turnos.length - 1
  const t = estado.turnos[i]
  const { bloco, de, texto } = ev
  if (!t || t.fim || typeof texto !== 'string' || typeof bloco !== 'number' || typeof de !== 'number') return estado
  if (!Number.isInteger(bloco) || !Number.isInteger(de) || bloco < 0 || de < 0) return estado
  const atual = t.parcial?.[bloco] ?? { texto: '', furado: false }
  if (atual.furado) return estado
  const novo: TextoParcial = de > atual.texto.length
    ? { texto: '', furado: true }
    // Pedaço repetido ou que se sobrepõe: só entra o que passa do que a tela já tem.
    : { texto: (atual.texto + texto.slice(atual.texto.length - de)).slice(0, MAIOR_PARCIAL), furado: false }
  const turnos = estado.turnos.slice()
  turnos[i] = { ...t, parcial: { ...t.parcial, [bloco]: novo } }
  delete turnos[i].tentando
  return { ...estado, turnos }
}

/** O texto ao vivo que dá para mostrar, na ordem dos blocos (bloco furado e vazio ficam de fora). */
export const textoAoVivo = (t: TurnoNaTela): Array<{ bloco: number; texto: string }> =>
  Object.entries(t.parcial ?? {}).sort(([a], [b]) => Number(a) - Number(b)).flatMap(([bloco, p]) => (!p.furado && p.texto.trim() ? [{ bloco: Number(bloco), texto: p.texto }] : []))

/** A internet é o que ele faz agora? Não, se a etapa acabou, se já começou outra coisa depois dela ou se está escrevendo. */
export function internetViva(t: TurnoNaTela): boolean {
  const e = t.web?.etapas[t.web.etapas.length - 1]
  if (!e || t.fim || (e.tipo === 'pesquisa' ? e.numeros : e.fim) || textoAoVivo(t).length) return false
  return !t.itens.some((x) => (x.tipo === 'mensagem' || x.tipo === 'etapa') && x.seq > t.web!.ultimoSeq)
}

export interface EstadoDaConversa {
  ultimoSeq: number
  turnos: TurnoNaTela[]
  contaminada: boolean
  /** De onde veio o texto de fora (`web`, `clientes`, `anexo`, `conversas`); o evento de antes não diz: lista vazia. */
  leuDeFora: string[]
  encerrada: boolean
  avaliacoes: Record<number, NotaDaResposta>
  /** Onda 5, §2.1: os pedidos que esperam a vez (o evento `fila` traz a lista inteira a cada mudança). */
  fila: ItemDaFila[]
  /** Onda 6, §4: os documentos em blocos da conversa, cada um na versão mais nova que a trilha trouxe. */
  documentos?: DocumentoNaTela[]
  /** Os desenhos escritos da conversa, cada um com a última escrita. */
  desenhos?: DesenhoNaTela[]
}

export const estadoVazio = (): EstadoDaConversa => ({ ultimoSeq: 0, turnos: [], contaminada: false, leuDeFora: [], encerrada: false, avaliacoes: {}, fila: [] })

const LIDO_DE_FORA: Record<string, string> = { web: 'páginas da internet', clientes: 'mensagens de clientes', anexo: 'um arquivo anexado', conversas: 'conversas antigas que tinham lido texto de fora' }
/** O que foi lido de fora, em palavras (bateria de 25/12: a faixa dizia "mensagens de clientes" quando só a internet foi lida). */
export function oQueLiDeFora(origens: readonly string[]): string {
  const ditas = [...new Set(origens.map((o) => LIDO_DE_FORA[o]).filter(Boolean))]
  if (!ditas.length) return 'texto de fora da sua equipe'
  return ditas.length === 1 ? ditas[0] : `${ditas.slice(0, -1).join(', ')} e ${ditas[ditas.length - 1]}`
}

/** O texto de um pedido da fila já vem cortado do gateway (120); a tela confere, porque o texto é de fora. */
const MAIOR_TEXTO_DA_FILA = 120
function lerFila(v: unknown): ItemDaFila[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x: unknown) => {
    const { id, texto, criadoEm } = (x ?? {}) as Record<string, unknown>
    if (typeof id !== 'string' || !id || typeof texto !== 'string') return []
    return [{ id, texto: texto.length > MAIOR_TEXTO_DA_FILA ? `${texto.slice(0, MAIOR_TEXTO_DA_FILA)}…` : texto, criadoEm: typeof criadoEm === 'string' ? criadoEm : '' }]
  })
}

const s = (v: unknown) => (typeof v === 'string' ? v : '')
const ehIdDaPendencia = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

/**
 * Sem o código interno que confirma uma ação crítica (`token`, "ocf.…"): ele não diz nada à pessoa e não
 * pode aparecer, nem nos dados técnicos. Conversa antiga ainda o traz na trilha, por isso sai na entrada.
 */
function semCodigoInterno(v: unknown): unknown {
  if (typeof v === 'string') return v.replace(/\bocf\.[\w.-]+/g, '…')
  if (Array.isArray(v)) return v.map(semCodigoInterno)
  if (v === null || typeof v !== 'object') return v
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'token').map(([k, x]) => [k, semCodigoInterno(x)]))
}

const PERGUNTAS_DO_CONFERENTE = new Set<string>(['base', 'causa', 'contradicao', 'janela_24h'])
const MAIOR_TRECHO = 300
const MAIS_PONTOS = 10
/** O texto do modelo, cortado para caber no cartão: só o fim sai. */
const cortado = (v: string) => (v.length > MAIOR_TRECHO ? `${v.slice(0, MAIOR_TRECHO)}…` : v)

function lerSentido(v: unknown): PontoAConferir[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x: unknown) => {
    const { pergunta, trecho } = (x ?? {}) as Record<string, unknown>
    return typeof pergunta === 'string' && PERGUNTAS_DO_CONFERENTE.has(pergunta) && typeof trecho === 'string' && trecho.trim()
      ? [{ pergunta: pergunta as PerguntaDoConferente, trecho: cortado(trecho.trim()) }] : []
  }).slice(0, MAIS_PONTOS)
}

const contagem = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0)
function lerPonto(ev: EventoDaTrilha): PontoDaConversa {
  return { motivo: s(ev.motivo), pedidos: contagem(ev.pedidos), acoes: contagem(ev.acoes), recusas: contagem(ev.recusas), arquivos: contagem(ev.arquivos), nota: ev.nota === true }
}

const RESULTADOS_DA_ENTREGA = new Set<string>(['revisando', 'passou', 'refazer', 'limite'])
function lerEntrega(ev: EventoDaTrilha): EntregaRevisada | null {
  if ((ev.volta !== 1 && ev.volta !== 2) || !RESULTADOS_DA_ENTREGA.has(s(ev.resultado))) return null
  const pendencias = Array.isArray(ev.pendencias) ? ev.pendencias.flatMap((p: unknown) => (typeof p === 'string' && p.trim() ? [cortado(p.trim())] : [])) : []
  return { volta: ev.volta, resultado: ev.resultado as EntregaRevisada['resultado'], pendencias: pendencias.slice(0, MAIS_PONTOS) }
}

/** Frase da tela para quando o `devolvida` vem sem o texto (o gateway manda o texto; isto é só a rede de segurança). */
const DEVOLVIDA_SEM_TEXTO = 'Não consegui levar a sua decisão ao trabalho. Decida de novo.'

/** Frase da tela para quando o evento vem sem o texto (o gateway manda o texto; isto é só a rede de segurança). */
const NAO_COMECOU_SEM_TEXTO = 'Não consegui começar este pedido. Tente de novo.'

function lerConferencia(ev: EventoDaTrilha): Conferencia {
  const fontes = Array.isArray(ev.fontes) ? (ev.fontes as Array<Partial<FonteDaConferencia> | null>) : []
  return {
    estado: ev.estado === 'conferida' || ev.estado === 'com_ressalva' ? ev.estado : 'nao_se_aplica',
    conferidos: Number(ev.conferidos) || 0,
    semFonte: Array.isArray(ev.semFonte) ? ev.semFonte.map(s).filter(Boolean) : [],
    estimados: Array.isArray(ev.estimados) ? ev.estimados.map(s).filter(Boolean).slice(0, 12) : [],
    fontes: fontes.map((f) => ({
      rotulo: limpo(s(f?.rotulo), 120), periodo: lerPeriodo(f?.periodo), lidoEm: s(f?.lidoEm), dias: lerDias(f?.periodo),
      ...(typeof f?.codigo === 'string' ? { codigo: limpo(f.codigo, 8) } : {}),
      ...(typeof f?.tela === 'string' ? { tela: f.tela } : {}),
      ...(f?.filtros ? { filtros: lerFiltros(f.filtros) } : {}),
    })).filter((f) => f.rotulo),
    sentido: lerSentido(ev.sentido),
    achados: lerAchados(ev.achados),
  }
}

/** O código da garantia ("G1", "G14"): o resto é texto do gateway, curto e sem invisível. */
const GARANTIA = /^G\d{1,2}L?$/
/** As garantias cuja correção é o valor certo; nas outras, ela é ordem ao modelo ("troque o botão…") e o gestor não a vê. */
const CORRECAO_PARA_O_GESTOR = new Set(['G1', 'G5', 'G14'])
function lerAchados(v: unknown): AchadoDaConferencia[] {
  if (!Array.isArray(v)) return []
  const vistos = new Set<string>()
  return v.flatMap((x: unknown) => {
    const { g, problema, correcao } = (x ?? {}) as Record<string, unknown>
    if (typeof g !== 'string' || !GARANTIA.test(g) || typeof problema !== 'string' || !problema.trim()) return []
    const certo = CORRECAO_PARA_O_GESTOR.has(g) && typeof correcao === 'string' && correcao.trim() ? { correcao: limpo(correcao.trim(), MAIOR_TRECHO) } : {}
    const achado = { g, problema: limpo(problema.trim(), MAIOR_TRECHO), ...certo }
    const chave = `${achado.g}|${achado.problema}|${achado.correcao ?? ''}`
    return vistos.has(chave) ? [] : (vistos.add(chave), [achado])
  }).slice(0, MAIS_PONTOS)
}

function semOBloco(parcial: TurnoNaTela['parcial'], bloco: unknown): TurnoNaTela['parcial'] {
  const blocos = Object.keys(parcial ?? {}).map(Number).sort((a, b) => a - b)
  if (!parcial || !blocos.length) return parcial
  // Com `bloco` no evento, sai o texto ao vivo desse bloco; sem ele (evento antigo), o mais antigo.
  const alvo = typeof bloco === 'number' && Number.isInteger(bloco) && bloco >= 0 ? bloco : blocos[0]
  const resto = { ...parcial }
  delete resto[alvo]
  return resto
}

const SEGUIU_O_TRABALHO = new Set(['mensagem', 'ferramenta', 'resultado', 'passo', 'plano', 'aprovacao', 'pergunta', 'arquivo', 'fim_turno', 'nao_comecou'])

/** Ferramenta própria do gateway (abrir página, pesquisar…) só é etapa da trilha quando traz rótulo; as outras (`atualizar_plano`) seguem fora. */
const ehEtapaPropria = (ev: EventoDaTrilha) => ev.tipo === 'ferramenta_propria' && s(ev.rotulo).trim() !== ''

/** Aplica um evento (puro: devolve um estado novo). Evento repetido ou fora de ordem é ignorado. */
export function aplicarEvento(estado: EstadoDaConversa, ev: EventoDaTrilha): EstadoDaConversa {
  // Sem `seq`: não mexe na ordem da trilha.
  if (ev.tipo === TEXTO_PARCIAL) return aplicarTextoParcial(estado, ev)
  // A fila vale pela lista inteira do último evento; gravado ou não, o que vem depois substitui o que veio antes.
  if (ev.tipo === 'fila') return ev.seq > 0 && ev.seq <= estado.ultimoSeq ? estado : { ...estado, fila: lerFila(ev.itens), ultimoSeq: Math.max(estado.ultimoSeq, ev.seq) }
  if (ev.seq <= estado.ultimoSeq) return estado
  const novo: EstadoDaConversa = { ...estado, ultimoSeq: ev.seq, turnos: estado.turnos.slice() }
  if (ev.tipo === 'turno') {
    novo.turnos.push({
      seq: ev.seq, pedido: s(ev.pedido), agente: s(ev.agente), ...(Array.isArray(ev.roteiro) && ev.roteiro.includes(ROTEIRO_DESENHADO) ? { desenhada: true } : {}), rebaixado: (ev.rebaixado as string | null) ?? null,
      arquivos: [],
      anexos: Array.isArray(ev.anexos) ? (ev.anexos as Array<{ id?: unknown; nome?: unknown; tamanho?: unknown }>).map((a) => ({ id: String(a.id ?? ''), nome: String(a.nome ?? 'arquivo'), tamanho: Number(a.tamanho ?? 0) })) : [],
      plano: [], itens: [], aprovacoes: [], perguntas: [], propostas: [], conferencia: null, fim: null,
      inicioEm: s(ev.em), fimEm: null,
      ...(ev.rotina ? { rotina: true } : {}),
    })
    return novo
  }
  if (ev.tipo === 'contaminada') return { ...novo, contaminada: true, leuDeFora: typeof ev.origem === 'string' && !novo.leuDeFora.includes(ev.origem) ? [...novo.leuDeFora, ev.origem] : novo.leuDeFora }
  if (ev.tipo === 'encerrada') return { ...novo, encerrada: true }
  // O resultado chega depois da decisão, e o turno pode já ser outro: vai para o cartão da ação, onde estiver.
  if (ev.tipo === 'resultado_da_acao') {
    const resultado = lerResultado(ev.itens)
    novo.turnos = novo.turnos.map((t) => (t.aprovacoes.some((a) => a.acaoId === ev.acaoId)
      ? { ...t, aprovacoes: t.aprovacoes.map((a) => (a.acaoId === ev.acaoId ? { ...a, resultado } : a)) }
      : t))
    return novo
  }
  // A decisão da proposta pode chegar em outro turno (ou ao reabrir a conversa): vai para o cartão daquele item.
  if (ev.tipo === 'memoria_decidida') {
    if (!RESULTADOS_DA_PROPOSTA.has(s(ev.resultado))) return novo
    const decidida = { decisao: s(ev.decisao), resultado: ev.resultado as ResultadoDaProposta }
    novo.turnos = novo.turnos.map((t) => (t.memorias?.some((m) => m.acao === 'proposta' && m.id === s(ev.id))
      ? { ...t, memorias: t.memorias.map((m) => (m.acao === 'proposta' && m.id === s(ev.id) ? { ...m, decidida } : m)) }
      : t))
    return novo
  }
  if (ev.tipo === 'desenho' || ev.tipo === 'desenho_pronto' || ev.tipo === 'desenho_falhou') {
    novo.desenhos = aplicarDesenho(estado.desenhos ?? [], ev, estado.turnos[estado.turnos.length - 1]?.seq ?? 0)
    return novo
  }
  // O documento vale pela versão inteira do último evento; a pessoa e o Copiloto mudam só a versão, e o cartão fica no turno em que ele nasceu.
  if (ev.tipo === 'documento') {
    const atual = estado.documentos?.find((d) => d.documentoId === ev.documentoId)
    const d = lerDocumento(ev, atual?.turnoSeq ?? estado.turnos[estado.turnos.length - 1]?.seq ?? 0)
    if (!d || (atual && d.versao <= atual.versao)) return novo
    novo.documentos = atual ? (estado.documentos ?? []).map((x) => (x.documentoId === d.documentoId ? d : x)) : [...(estado.documentos ?? []), d]
    return novo
  }
  if (ev.tipo === 'avaliacao') return { ...novo, avaliacoes: { ...estado.avaliacoes, [Number(ev.alvoSeq)]: ev.nota === 'ruim' ? 'ruim' : 'boa' } }

  const i = novo.turnos.length - 1
  if (i < 0) return novo
  const t: TurnoNaTela = { ...novo.turnos[i] }
  novo.turnos[i] = t
  // Qualquer sinal de que o trabalho andou desfaz o "tentando de novo".
  if (t.tentando !== undefined && (SEGUIU_O_TRABALHO.has(ev.tipo) || ehEtapaPropria(ev))) delete t.tentando
  switch (ev.tipo) {
    case 'mensagem':
      if (s(ev.texto).trim()) {
        // Onda 2, §8: a reescrita da conferência substitui a resposta anterior, e a anterior sai da tela.
        const substituida = typeof ev.substitui === 'number' ? ev.substitui : null
        const ui = lerInterface(ev.ui)
        t.itens = [...t.itens.filter((x) => x.tipo !== 'mensagem' || x.seq !== substituida), { tipo: 'mensagem', seq: ev.seq, texto: s(ev.texto), ...(Array.isArray(ev.blocos) ? { blocos: lerBlocos(ev.blocos, s(ev.texto).length) } : {}), ...(ui ? { ui } : {}), ...(typeof ev.bloco === 'number' ? { bloco: ev.bloco } : {}) }]
        t.conferencia = null // texto novo ainda não foi conferido
        // A mensagem gravada vale no lugar do texto ao vivo do bloco que ela fechou (o `bloco` do evento; sem ele, o mais antigo aberto).
        t.parcial = semOBloco(t.parcial, ev.bloco)
      }
      break
    case 'ferramenta_propria':
    case 'ferramenta':
      if (ev.tipo === 'ferramenta_propria' && !ehEtapaPropria(ev)) break
      t.itens = [...t.itens, {
        tipo: 'etapa', seq: ev.seq, id: s(ev.id), nome: s(ev.nome), texto: s(ev.rotulo) || s(ev.nome).replace(/_/g, ' '), icone: s(ev.icone) || 'dados',
        menor: Boolean(ev.menor), fonte: (ev.fonte as string | null) ?? null, erro: false, ...(ev.em ? { em: s(ev.em) } : {}), ...(s(ev.saida).trim() ? { saida: s(ev.saida).trim() } : {}),
      }]
      break
    case 'resultado':
      // O fim pode trazer um nome melhor (23/12: a página lida do site guardado vira "Leu /caminho").
      t.itens = t.itens.map((x) => (x.tipo === 'etapa' && x.id === ev.usoId ? { ...x, pronta: true, ...(ev.erro ? { erro: true } : {}), ...(ev.em ? { fimEm: s(ev.em) } : {}), ...(s(ev.rotulo).trim() ? { texto: s(ev.rotulo) } : {}) } : x))
      break
    case 'atividade':
      t.web = aplicarAtividade(t.web, ev)
      break
    case 'navegar': {
      const destino = lerDestino(ev.destino)
      if (destino && !(t.navegacoes ?? []).some((n) => n.usoId === s(ev.usoId))) {
        t.navegacoes = [...(t.navegacoes ?? []), { seq: ev.seq, usoId: s(ev.usoId), modo: ev.modo === 'abrir' ? 'abrir' : 'sugerir', destino }]
      }
      break
    }
    case 'passo':
      t.itens = [...t.itens, { tipo: 'passo', seq: ev.seq, texto: s(ev.texto) }]
      break
    case 'aviso':
      t.itens = [...t.itens, { tipo: 'aviso', seq: ev.seq, texto: s(ev.texto) }]
      break
    case 'origem':
      if (ev.momento === 'escrita') {
        const faltam = (ev.faltam as FaltaDeOrigem[] | undefined) ?? []
        t.itens = [...t.itens, { tipo: 'passo', seq: ev.seq, texto: `Segurei uma mudança: ${faltam.map((f) => `“${f.bruto}”`).join(', ')} não vinha de nenhum dado lido` }]
      }
      break
    case 'revisao':
      // revisão cancelada ou do fechamento não refez a resposta: nada de "Refiz a resposta"
      // (a de continuidade, que o gateway grava depois da resposta ao pedir a nota, também não refez nada)
      if (ev.etapa === 'continuidade' && ev.cancelada !== true && t.continuidadeSeq === undefined) t.continuidadeSeq = ev.seq
      if (ev.cancelada === true || ev.etapa === 'fechamento' || ev.etapa === 'continuidade') break
      t.itens = [...t.itens, { tipo: 'revisao', seq: ev.seq, porOrigem: ev.motivo === 'origem' }]
      t.conferencia = null
      break
    case 'conferencia':
      t.conferencia = lerConferencia(ev)
      break
    case 'ponto':
      t.ponto = lerPonto(ev)
      break
    case 'ajuste':
      if (s(ev.texto).trim()) t.ajustes = [...(t.ajustes ?? []), { seq: ev.seq, texto: s(ev.texto) }]
      break
    case 'formulario':
      if (s(ev.id) && !t.formularios?.some((f) => f.id === s(ev.id))) t.formularios = [...(t.formularios ?? []), { seq: ev.seq, id: s(ev.id), tipo: s(ev.tipoDoFormulario), recurso: s(ev.recurso), dados: ev.dados, ferramentas: Array.isArray(ev.ferramentas) ? ev.ferramentas.filter((n): n is string => typeof n === 'string') : [], contaminada: ev.contaminada === true, encerrado: ev.encerrado === true }]
      break
    case 'devolvida': {
      // O turno fechado já não espera ninguém: o gateway só devolve com o trabalho em andamento.
      if (t.fim) break
      const texto = s(ev.texto).trim() || DEVOLVIDA_SEM_TEXTO
      if (s(ev.acaoId)) t.aprovacoes = t.aprovacoes.map((a) => (a.acaoId === ev.acaoId ? { ...a, estado: 'aberta', devolvida: texto, resultado: null, naoFeita: undefined } : a))
      else if (s(ev.perguntaId)) t.perguntas = t.perguntas.map((p) => (p.id === ev.perguntaId ? { ...p, respondida: null, devolvida: texto } : p))
      break
    }
    case 'marca_extraida':
      // Só `{ id, tipo }`: o logo fica guardado no gateway e a prévia da aprovação o traz. Aqui, uma linha na trilha.
      t.itens = [...t.itens, { tipo: 'passo', seq: ev.seq, texto: 'Li a marca do site' }]
      break
    case 'tentando':
      t.tentando = Number.isInteger(ev.tentativa) ? Number(ev.tentativa) : 1
      break
    case 'revisao_da_entrega': {
      const entrega = lerEntrega(ev)
      if (entrega) {
        t.entrega = entrega
        // Só a avaliação concluída divide a resposta: o "revisando" não (o aviso de revisão incompleta soma a ela).
        if (entrega.resultado !== 'revisando') t.entregaSeq = ev.seq
      }
      break
    }
    case 'nao_comecou':
      // O turno fecha sem ter trabalhado: a tela mostra o texto e oferece o mesmo pedido de novo.
      t.naoComecou = { motivo: s(ev.motivo), texto: s(ev.texto).trim() || NAO_COMECOU_SEM_TEXTO }
      if (!t.fim) {
        t.fim = { motivo: 'nao_comecou', aviso: null }
        t.fimEm = s(ev.em) || null
      }
      delete t.parcial
      t.plano = t.plano.map((e) => (e.estado === 'feito' ? e : { ...e, estado: 'nao_feito' }))
      break
    case 'plano':
      t.plano = ((ev.etapas as EtapaDoPlano[] | undefined) ?? []).map((e, i) => {
        const texto = s(e.texto)
        const antes = t.plano[i]?.texto === texto ? t.plano[i].desde : t.plano.find((x) => x.texto === texto)?.desde
        const desde = antes ?? (e.estado === 'fazendo' || e.estado === 'feito' ? ev.seq : undefined)
        return { texto, estado: e.estado, ...(desde === undefined ? {} : { desde }) }
      })
      if (t.plano.some((e) => e.estado === 'fazendo')) t.planoAndouEm = ev.seq
      break
    case 'aprovacao':
      t.aprovacoes = [...t.aprovacoes, {
        acaoId: s(ev.acaoId), seq: ev.seq, nome: s(ev.nome), entrada: semCodigoInterno(ev.entrada ?? {}) as Record<string, unknown>, risco: s(ev.risco), classe: s(ev.classe),
        critica: Boolean(ev.critica), contaminada: Boolean(ev.contaminada), semOrigem: (ev.semOrigem as FaltaDeOrigem[] | undefined) ?? [], estado: 'aberta',
        automacoes: lerAutomacoes(ev.automacoes), motivo: lerMotivoDaAprovacao(ev.motivo), venceEm: s(ev.venceEm) || null,
        ...(lerRefDoPlano(ev.plano) ? { plano: lerRefDoPlano(ev.plano)! } : {}),
      }]
      break
    case 'proposta_de_acao':
      // Só `{ acao, pendenciaId }`: o resto (o que será feito, o resultado) a tela lê da Pendência, no backend.
      if (ehIdDaPendencia(ev.pendenciaId) && !t.pendencias?.some((p) => p.id === ev.pendenciaId)) t.pendencias = [...(t.pendencias ?? []), { seq: ev.seq, id: ev.pendenciaId, acao: s(ev.acao).slice(0, 60) }]
      break
    case 'decidido':
      t.aprovacoes = t.aprovacoes.map((a) => (a.acaoId === ev.acaoId ? { ...a, estado: ev.aprovada ? 'aprovada' : 'recusada', ...(ev.naoFeita === true ? { naoFeita: true } : {}) } : a))
      break
    case 'pergunta':
      t.perguntas = [...t.perguntas, {
        id: s(ev.id), seq: ev.seq, rotulo: s(ev.rotulo), motivo: s(ev.motivo), entrevista: Boolean(ev.entrevista),
        rodada: (ev.rodada as PerguntaNaTela['rodada']) ?? null, perguntas: (ev.perguntas as PerguntaDoCopiloto[] | undefined) ?? [],
        entendi: (ev.entendi as string[] | undefined) ?? [], respondida: null, venceEm: s(ev.venceEm) || null,
        proposta: ev.proposta && typeof ev.proposta === 'object' ? { titulo: s((ev.proposta as Record<string, unknown>).titulo) || 'Proposta', texto: s((ev.proposta as Record<string, unknown>).texto) } : null,
      }]
      break
    case 'respondido':
      t.perguntas = t.perguntas.map((p) => (p.id === ev.id ? { ...p, respondida: { resumo: s(ev.resumo), acao: s(ev.acao) } } : p))
      break
    case 'memoria': {
      const m = lerMemoria(ev)
      if (m) t.memorias = [...(t.memorias ?? []), m]
      break
    }
    case 'conversas_encontradas': {
      const itens = Array.isArray(ev.itens) ? (ev.itens as Array<{ conversaId?: unknown; titulo?: unknown } | null>) : []
      const novas = itens.map((x) => ({ conversaId: s(x?.conversaId), titulo: s(x?.titulo) || null })).filter((x) => x.conversaId)
      t.conversasAntigas = [...(t.conversasAntigas ?? []), ...novas.filter((x) => !t.conversasAntigas?.some((y) => y.conversaId === x.conversaId))]
      break
    }
    case 'espera_vencida':
      t.esperaVencida = true
      break
    case 'arquivo':
      if (!t.arquivos.some((a) => a.id === s(ev.id))) t.arquivos = [...t.arquivos, { id: s(ev.id), nome: s(ev.nome) || 'arquivo', tipo: s(ev.mime), tamanho: Number(ev.tamanho ?? 0), ...(typeof ev.versao === 'number' && Number.isInteger(ev.versao) && ev.versao > 0 ? { versao: ev.versao } : {}), ...(typeof ev.guardado === 'boolean' ? { guardado: ev.guardado } : {}), ...(typeof ev.origem === 'string' && /^I\d{1,4}$/.test(ev.origem) ? { origem: ev.origem } : {}) }]
      break
    case 'proposta':
      t.propostas = [...t.propostas, { id: s(ev.id), texto: s(ev.texto) }]
      break
    case 'imagem': {
      const usoId = s(ev.usoId)
      if (!usoId) break
      const estado = ev.estado === 'pronta' || ev.estado === 'falhou' ? ev.estado : 'criando'
      const antes = (t.imagens ?? []).find((i) => i.usoId === usoId)
      const nova: ImagemNaTela = {
        usoId, id: s(ev.id) || antes?.id || '', proporcao: s(ev.proporcao) || antes?.proporcao || '1:1', estado, desde: antes?.desde ?? s(ev.em),
        ...(s(ev.arquivoId) ? { arquivoId: s(ev.arquivoId) } : {}), ...(s(ev.motivo) ? { motivo: s(ev.motivo) } : {}),
        ...(s(ev.corrige) || antes?.corrige ? { corrige: s(ev.corrige) || antes?.corrige } : {}),
      }
      t.imagens = antes ? (t.imagens ?? []).map((i) => (i.usoId === usoId ? nova : i)) : [...(t.imagens ?? []), nova]
      break
    }
    case 'fim_turno':
      // A imagem que ainda estava sendo criada não chega mais: o molde encolhe para a linha de "parou".
      if (t.imagens?.some((i) => i.estado === 'criando')) t.imagens = t.imagens.map((i) => (i.estado === 'criando' ? { ...i, estado: 'parada' } : i))
      t.fim = { motivo: s(ev.motivo), aviso: (ev.aviso as string | undefined) ?? null, ...(ev.freio === 'consultas' || ev.freio === 'tempo' ? { freio: ev.freio } : {}) }
      delete t.parcial
      t.fimEm = s(ev.em) || null
      t.consumo = lerConsumo(ev.consumo)
      // O plano não fica preso em "fazendo": o que não terminou vira "não feito".
      t.plano = t.plano.map((e) => (e.estado === 'feito' ? e : { ...e, estado: 'nao_feito' }))
      // O que ficou esperando a pessoa não vale mais.
      t.aprovacoes = t.aprovacoes.map((a) => (a.estado === 'aberta' ? { ...a, estado: ev.motivo === 'espera_vencida' ? 'vencida' : 'expirada' } : a))
      break
    default:
      break
  }
  return novo
}

export const aplicarEventos = (estado: EstadoDaConversa, evs: EventoDaTrilha[]) => evs.reduce(aplicarEvento, estado)

export interface MensagemDaResposta { seq: number; texto: string; blocos?: BlocoGravado[]; ui?: InterfaceGravada; bloco?: number }

/**
 * A resposta do turno e a trilha antes dela. As mensagens antes de uma ferramenta são andamento
 * ("Vou olhar as campanhas") e ficam na trilha; a resposta é o que veio depois da última ferramenta.
 * Depois de uma revisão (conferência de origem), a resposta antiga sai da tela e a trilha diz que foi refeita.
 */
export function separarResposta(t: TurnoNaTela): { trilha: ItemDaTrilha[]; resposta: MensagemDaResposta[]; revisando: boolean } {
  let corte = 0
  t.itens.forEach((x, i) => { if (x.tipo === 'revisao') corte = i + 1 })
  // Bateria de 25/12: a resposta sumia enquanto a reescrita era escrita, e voltava diferente. Até a nova chegar inteira, a
  // anterior fica na tela (e o texto ao vivo da reescrita não aparece); ela é trocada no mesmo lugar.
  const anterior = corte && !t.itens.slice(corte).some((x) => x.tipo === 'mensagem')
    ? [...t.itens.slice(0, corte)].reverse().find((x): x is Extract<ItemDaTrilha, { tipo: 'mensagem' }> => x.tipo === 'mensagem')
    : undefined
  const antesDaRevisao = t.itens.slice(0, corte).filter((x) => x.tipo !== 'mensagem')
  const itens = t.itens.slice(corte)
  let ultimaEtapa = -1
  // As etapas depois da revisão de continuidade (a nota que o gateway pede ao fim) não cortam a resposta.
  const ate = t.continuidadeSeq ?? Infinity
  itens.forEach((x, i) => { if (x.tipo === 'etapa' && x.seq < ate) ultimaEtapa = i })
  const finais = itens.slice(ultimaEtapa + 1).filter((x): x is Extract<ItemDaTrilha, { tipo: 'mensagem' }> => x.tipo === 'mensagem')
  // Depois da avaliação do arquivo (rubrica), só o que veio depois dela é a entrega: no C1 de 17/12 a resposta saiu em
  // duas, uma contando "o que mudou" e outra a entrega. As de antes vão para a trilha, como andamento.
  const depoisDaAvaliacao = t.entregaSeq === undefined ? [] : finais.filter((m) => m.seq > t.entregaSeq!)
  // Com o trabalho andando, a frase escrita antes de o plano avançar é andamento ("Vou olhar…"), e não a resposta.
  const andou = t.fim ? undefined : t.planoAndouEm
  const candidatas = depoisDaAvaliacao.length ? depoisDaAvaliacao : finais
  const resposta = anterior ? [anterior] : andou === undefined ? candidatas : candidatas.filter((m) => m.seq > andou)
  const andamento = finais.filter((m) => !resposta.includes(m))
  const trilha = [...antesDaRevisao, ...itens.slice(0, ultimaEtapa + 1), ...andamento, ...itens.slice(ultimaEtapa + 1).filter((x) => x.tipo !== 'mensagem')]
  return {
    // O bloco e a interface são da resposta: na trilha, a mensagem de andamento sai só em palavras.
    trilha: trilha.map((x) => (x.tipo === 'mensagem' ? { ...x, texto: x.ui ? textoDaInterface(semCercas(x.texto)) : semCercas(x.texto) } : x)),
    resposta: resposta.map((m) => ({ seq: m.seq, texto: m.texto, ...(m.blocos ? { blocos: m.blocos } : {}), ...(m.ui ? { ui: m.ui } : {}), ...(m.bloco === undefined ? {} : { bloco: m.bloco }) })),
    revisando: Boolean(anterior) && !t.fim,
  }
}

/** "De onde vieram os dados": as consultas do turno, sem repetir. */
export const fontesDoTurno = (t: TurnoNaTela): string[] =>
  [...new Set(t.itens.flatMap((x) => (x.tipo === 'etapa' && x.fonte && !x.erro ? [x.fonte] : [])))]

/** O turno que trouxe uma mensagem (a versão de um artefato guarda o seq dela). */
export const turnoDaMensagem = (e: EstadoDaConversa, seq: number): TurnoNaTela | null =>
  e.turnos.find((t) => t.itens.some((x) => x.tipo === 'mensagem' && x.seq === seq)) ?? null

/** As ações que esperam a decisão da pessoa (turno fechado já não espera nada). */
export const acoesAbertas = (e: EstadoDaConversa): string[] =>
  e.turnos.flatMap((t) => (t.fim ? [] : t.aprovacoes.filter((a) => a.estado === 'aberta').map((a) => a.acaoId)))

export const trabalhando = (e: EstadoDaConversa): boolean => {
  const t = e.turnos[e.turnos.length - 1]
  return Boolean(t && !t.fim && !e.encerrada)
}

/** Um arquivo gerado na conversa e a versão dele: o mesmo nome em outro pedido é versão nova (onda 4, §5). */
export interface ArquivoComVersao {
  id: string
  nome: string
  versao: number
  de: number
}
export function arquivosDaConversa(e: EstadoDaConversa): ArquivoComVersao[] {
  const vistos = new Set<string>()
  const lista = e.turnos.flatMap((t) => t.arquivos).filter((a) => !vistos.has(a.id) && vistos.add(a.id))
  const total = new Map<string, number>()
  for (const a of lista) total.set(a.nome, (total.get(a.nome) ?? 0) + 1)
  const maior = new Map<string, number>()
  for (const a of lista) if (a.versao) maior.set(a.nome, Math.max(maior.get(a.nome) ?? 0, a.versao))
  const contados = new Map<string, number>()
  return lista.map((a) => {
    // A versão do gateway (decidida pela cópia real) vale; evento antigo, sem ela, conta pelo nome.
    const versao = a.versao ?? (contados.get(a.nome) ?? 0) + 1
    contados.set(a.nome, versao)
    return { id: a.id, nome: a.nome, versao, de: Math.max(total.get(a.nome) ?? 1, maior.get(a.nome) ?? 0) }
  })
}

/** Por que o pedido foi no nível Rápido (o gateway manda o código em `turno.rebaixado`; onda 2, §8). */
const MOTIVO_DO_RAPIDO: Record<string, string> = {
  pessoa_dia: 'você chegou ao limite de hoje',
  franquia: 'a franquia do mês acabou',
  plataforma: 'a sua equipe usou muito o Copiloto na última hora',
}
export const textoDoRebaixamento = (codigo: string) =>
  MOTIVO_DO_RAPIDO[codigo] ? `Respondi no nível Rápido: ${MOTIVO_DO_RAPIDO[codigo]}.` : 'Respondi no nível Rápido.'

export const RISCO_EM_PORTUGUES: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto', critical: 'crítico' }

const NOMES_DAS_ACOES: Record<string, string> = {
  salvar_etapa_do_funil: 'Criar ou mudar uma etapa do funil',
  salvar_etiqueta: 'Criar ou mudar uma etiqueta',
  etiquetar_contato: 'Pôr uma etiqueta num contato',
  remover_etiqueta_do_contato: 'Tirar uma etiqueta de um contato',
  salvar_etapa_do_contato: 'Mover o contato de etapa',
  salvar_rascunho_de_campanha: 'Salvar o rascunho de uma campanha',
  salvar_pergunta_do_agente: 'Gravar uma pergunta frequente do agente de IA',
  sincronizar_modelos: 'Sincronizar os modelos de mensagem com a Meta',
  confirmar_acao: 'Confirmar a ação preparada',
}
export const nomeDaAcao = (n: string) => {
  if (NOMES_DAS_ACOES[n]) return NOMES_DAS_ACOES[n]
  const frase = n.replace(/_/g, ' ')
  return frase.charAt(0).toUpperCase() + frase.slice(1)
}
// Fase 4 da auditoria de UI (O7): rótulos com acento e em linguagem de gestor.
const ROTULOS: Record<string, string> = {
  destinatarios: 'Destinatários', horario: 'Horário', publico: 'Público', fora: 'Fora do envio', modelo: 'Modelo de mensagem',
  mensagem: 'Mensagem', nome: 'Nome', campanha: 'Campanha', etiqueta: 'Etiqueta', etapa: 'Etapa', funil: 'Funil', contato: 'Contato',
  pergunta: 'Pergunta', resposta: 'Resposta', descricao: 'Descrição', valor: 'Valor', data: 'Data', quando: 'Quando',
}
/** Nome de campo em linguagem de gestor (nada de snake_case à vista). */
export const rotuloDoCampo = (k: string) => {
  if (ROTULOS[k]) return ROTULOS[k]
  const f = k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
  return f.charAt(0).toUpperCase() + f.slice(1)
}
const ehId = (v: string) => /^[0-9a-f-]{20,}$/i.test(v)
/** O valor em texto, inteiro; vazio para id e objeto, que não dizem nada à pessoa. */
function valorLegivel(v: unknown): string {
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (Array.isArray(v)) return v.map(valorLegivel).filter(Boolean).join(', ')
  return (typeof v === 'string' || typeof v === 'number') && !ehId(String(v)) ? String(v) : ''
}
/**
 * Os campos da entrada, para o registro de uma ação decidida. `codigo`: o valor é um identificador
 * técnico (ex.: o nome de um modelo da Meta, "retorno_checkup") e aparece como tal.
 */
export const camposLegiveis = (entrada: Record<string, unknown>) =>
  Object.entries(entrada)
    .map(([k, v]) => ({ rotulo: rotuloDoCampo(k), valor: valorLegivel(v), codigo: typeof v === 'string' && /^[a-z0-9]+(_[a-z0-9]+)+$/.test(v) }))
    .filter((c) => c.valor)

/** As ações de um `confirmar_acao` como ficaram na conversa: a principal e as outras do lote, todas. */
export function acoesRegistradas(a: Pick<AprovacaoNaTela, 'nome' | 'entrada'>): string[] {
  if (a.nome !== 'confirmar_acao') return []
  const outras = Array.isArray(a.entrada.outras) ? (a.entrada.outras as Array<{ acao?: unknown } | null>) : []
  return [a.entrada.acao, ...outras.map((o) => o?.acao)].map(s).filter(Boolean)
}

const MAIOR_TITULO = 90
/** O título da linha decidida quando a prévia já não está à mão (conversa reaberta). */
export function tituloDoRegistro(a: Pick<AprovacaoNaTela, 'nome' | 'entrada' | 'critica'>): string {
  const [primeira, ...outras] = acoesRegistradas(a)
  if (outras.length) return `${outras.length + 1} ações`
  if (!primeira) return tituloDaAprovacao(a).titulo
  return primeira.length > MAIOR_TITULO ? `${primeira.slice(0, MAIOR_TITULO).trimEnd()}…` : primeira
}

/** O título do cartão enquanto a prévia do servidor não chega: o nome da ação em português. */
export function tituloDaAprovacao(a: Pick<AprovacaoNaTela, 'nome' | 'entrada' | 'critica'>): { titulo: string; botao: string } {
  const e = a.entrada
  // Título com o objeto quando a entrada traz o nome (04/12: "Criar ou mudar uma etiqueta" não dizia qual).
  const nome = typeof e.nome === 'string' && e.nome.trim() ? e.nome.trim().slice(0, 60) : null
  const comNome: Record<string, (x: string) => string> = {
    salvar_etiqueta: (x) => `${e.id ? 'Mudar' : 'Criar'} a etiqueta ${x}`,
    salvar_etapa_do_funil: (x) => `${e.id ? 'Mudar' : 'Criar'} a etapa ${x}`,
    salvar_produto: (x) => `${e.id ? 'Mudar' : 'Cadastrar'} o produto ${x}`,
    salvar_resposta_pronta: (x) => `${e.id ? 'Mudar' : 'Criar'} a resposta pronta ${x}`,
    salvar_setor: (x) => `${e.id ? 'Mudar' : 'Criar'} o setor ${x}`,
    criar_funil: (x) => `Criar o funil ${x}`,
  }
  const titulo = nome && comNome[a.nome] ? comNome[a.nome](nome) : nomeDaAcao(a.nome)
  return { titulo, botao: a.critica ? 'Confirmar' : 'Aprovar' }
}

/** "2026-12" → "dezembro de 2026" (a franquia vinha com o mês cru, 04/12). */
export function mesPorExtenso(mes: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(mes)
  if (!m) return mes
  const nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
  return `${nomes[Number(m[2]) - 1] ?? m[2]} de ${m[1]}`
}

/** A vez é da pessoa: o turno está aberto e há pergunta sem resposta ou aprovação aberta. */
export const esperandoVoce = (e: EstadoDaConversa): boolean => {
  const t = e.turnos[e.turnos.length - 1]
  if (!t || t.fim || e.encerrada) return false
  return t.perguntas.some((p) => !p.respondida) || t.aprovacoes.some((a) => a.estado === 'aberta')
}

/** "6 s", "1 min 20 s". */
export function duracao(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`
}

/**
 * Fase 7 da auditoria de UI: a conversa em Markdown, para "Exportar conversa (.md)". Leva cada pedido
 * e a resposta final (a trilha de ferramentas fica de fora: é bastidor).
 */
export function conversaEmMarkdown(e: EstadoDaConversa, titulo: string | null, agora = new Date()): string {
  const data = agora.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const partes = [`# ${titulo ?? 'Conversa com o Copiloto'}`, '', `_Exportada do Copiloto em ${data}._`]
  for (const t of e.turnos) {
    const { resposta } = separarResposta(t)
    partes.push('', `## ${t.pedido}`, '')
    partes.push(resposta.length ? resposta.map(mensagemEmTexto).join('\n\n') : '_(sem resposta)_')
  }
  return partes.join('\n') + '\n'
}
