// ─── O plano de mudança na tela (onda 6, §3.5) ───────────────────────────────
//
// Vários cadastros numa aprovação só. O backend guarda o plano (`GET/PATCH /copiloto/planos/:id`, pela sessão da
// pessoa); executar e desfazer são ações críticas e passam pela aprovação de sempre. Aqui ficam o formato, a leitura
// que não aceita menos do que o contrato, os textos em português. A chamada ao backend fica em `planosApi.ts` (este arquivo é puro: o estado da conversa o lê).
//
// Tudo o que o plano traz pode vir de um site, de um arquivo ou de um texto colado: passa pela limpeza de caracteres de
// controle e de direção, e a tela o mostra num <bdi>.

export type EstadoDoPlano = 'rascunho' | 'enfileirado' | 'executando' | 'executado' | 'executado_com_falhas' | 'desfazendo' | 'desfeito' | 'parcialmente_desfeito'
export type NivelDaValidacao = 'ok' | 'aviso' | 'erro'

export interface ValorDoItem {
  valor: string
  origem: string
  fonte: string | null
}

export interface ItemDoPlano {
  chave: string
  tipo: string
  titulo: string
  /** O que o cadastro era antes (resumo do backend), quando o item mexe num que já existe. */
  antes: string | null
  valores: Array<{ campo: string } & ValorDoItem>
  dependeDe: string[]
  marcado: boolean
  validacao: { nivel: NivelDaValidacao; mensagens: string[] }
  estado: string
  resultado: { mensagem: string | null; desfazer: { estado: string; motivo: string | null; usos: number | null } | null }
}

export interface PlanoNaTela {
  id: string
  versao: number
  estado: EstadoDoPlano
  executadoEm: string | null
  desfazerAte: string | null
  itens: ItemDoPlano[]
}

/** O plano a que uma aprovação se refere (a prévia do backend o traz; ausente no backend de antes). */
export interface RefDoPlano {
  id: string
  versao: number
  acao: 'executar' | 'desfazer'
}

export interface ItemDoDesfazer {
  chave: string
  titulo: string
  acao: 'sai' | 'volta' | 'fica'
  motivo: string | null
  usos: number
  conflito: boolean
  cadastro: string | null
}
export interface PreviaDoDesfazer {
  itens: ItemDoDesfazer[]
  totais: { sai: number; volta: number; fica: number; conflitos: number }
}

// ─── Limpeza e leitura ───────────────────────────────────────────────────────

/** Controle e direção: não se vê, mas inverte linhas ou esconde texto. Ficam a quebra de linha e o tab. */
// eslint-disable-next-line no-control-regex
const INVISIVEIS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]/g
export const limpo = (v: string): string => v.replace(INVISIVEIS, ' ').trim()
/** Texto de uma linha só (nome, rótulo, mensagem). */
export const umaLinha = (v: string): string => limpo(v).replace(/\s+/g, ' ')

const texto = (v: unknown, max = 500): string => (typeof v === 'string' ? umaLinha(v).slice(0, max) : '')
const textoOuNulo = (v: unknown, max = 500): string | null => (typeof v === 'string' && umaLinha(v) ? umaLinha(v).slice(0, max) : null)
const objeto = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const inteiro = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CHAVE = /^[a-z0-9][a-z0-9_-]{0,39}$/i
export const ehId = (v: unknown): v is string => typeof v === 'string' && ID.test(v)

const ESTADOS_DO_PLANO: readonly string[] = ['rascunho', 'enfileirado', 'executando', 'executado', 'executado_com_falhas', 'desfazendo', 'desfeito', 'parcialmente_desfeito']

/** Um valor do item, em uma linha (lista e objeto não cabem: vira a contagem). */
function textoDoValor(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'vazio'
  if (typeof v === 'string') return limpo(v).slice(0, 4_000) || 'vazio'
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? 'item' : 'itens'}`
  return umaLinha(JSON.stringify(v)).slice(0, 200)
}

function lerItem(v: unknown): ItemDoPlano | null {
  const i = objeto(v)
  const validacao = objeto(i?.validacao)
  const resultado = objeto(i?.resultado) ?? {}
  if (!i || typeof i.chave !== 'string' || !CHAVE.test(i.chave) || typeof i.tipo !== 'string' || typeof i.marcado !== 'boolean' || typeof i.estado !== 'string') return null
  const nivel = validacao?.nivel
  if (nivel !== 'ok' && nivel !== 'aviso' && nivel !== 'erro') return null
  const valores = Object.entries(objeto(i.valores) ?? {}).flatMap(([campo, x]) => {
    const c = objeto(x)
    return c ? [{ campo: texto(campo, 40), valor: textoDoValor(c.valor), origem: texto(c.origem, 20), fonte: textoOuNulo(c.fonte, 200) }] : []
  })
  const d = objeto(resultado.desfazer)
  return {
    chave: i.chave,
    tipo: i.tipo,
    titulo: texto(i.titulo, 80) || i.tipo,
    antes: textoOuNulo(objeto(i.alvo)?.antes, 200),
    valores,
    dependeDe: Array.isArray(i.dependeDe) ? i.dependeDe.filter((x): x is string => typeof x === 'string' && CHAVE.test(x)) : [],
    marcado: i.marcado,
    validacao: { nivel, mensagens: (Array.isArray(validacao?.mensagens) ? validacao.mensagens : []).map((m) => texto(m, 300)).filter(Boolean) },
    estado: i.estado,
    resultado: {
      mensagem: textoOuNulo(resultado.mensagem, 300),
      desfazer: d && typeof d.estado === 'string' ? { estado: d.estado, motivo: textoOuNulo(d.motivo, 300), usos: inteiro(d.usos) ? d.usos : null } : null,
    },
  }
}

/** O plano como o backend o manda; torto, é nulo (a tela não mostra uma lista que pode estar incompleta). */
export function lerPlano(corpo: unknown): PlanoNaTela | null {
  const p = objeto(corpo)
  if (!p || !ehId(p.id) || !inteiro(p.versao) || typeof p.estado !== 'string' || !ESTADOS_DO_PLANO.includes(p.estado) || !Array.isArray(p.itens)) return null
  const itens = p.itens.map(lerItem)
  if (itens.includes(null)) return null
  return {
    id: p.id,
    versao: p.versao,
    estado: p.estado as EstadoDoPlano,
    executadoEm: textoOuNulo(p.executadoEm, 40),
    desfazerAte: textoOuNulo(p.desfazerAte, 40),
    itens: itens as ItemDoPlano[],
  }
}

/** `plano` da prévia ou do evento da aprovação. */
export function lerRefDoPlano(v: unknown): RefDoPlano | null {
  const r = objeto(v)
  if (!r || !ehId(r.id) || !inteiro(r.versao) || (r.acao !== 'executar' && r.acao !== 'desfazer')) return null
  return { id: r.id, versao: r.versao, acao: r.acao }
}

/** A prévia do desfazer (`itens {acao, motivo, usos, conflito, cadastro}` e `totais`). Torta: nula. */
export function lerPreviaDoDesfazer(v: unknown): PreviaDoDesfazer | null {
  const d = objeto(v)
  if (!d || !Array.isArray(d.itens)) return null
  const itens: ItemDoDesfazer[] = []
  for (const x of d.itens) {
    const i = objeto(x)
    if (!i || typeof i.chave !== 'string' || !CHAVE.test(i.chave) || (i.acao !== 'sai' && i.acao !== 'volta' && i.acao !== 'fica') || typeof i.conflito !== 'boolean') return null
    itens.push({ chave: i.chave, titulo: texto(i.titulo, 80) || i.chave, acao: i.acao, motivo: textoOuNulo(i.motivo, 300), usos: inteiro(i.usos) ? i.usos : 0, conflito: i.conflito, cadastro: textoOuNulo(i.cadastro, 200) })
  }
  const conta = (acao: ItemDoDesfazer['acao']) => itens.filter((i) => i.acao === acao).length
  return { itens, totais: { sai: conta('sai'), volta: conta('volta'), fica: conta('fica'), conflitos: itens.filter((i) => i.conflito).length } }
}

// ─── Textos ──────────────────────────────────────────────────────────────────

export const ESTADO_DO_PLANO: Record<EstadoDoPlano, string> = {
  rascunho: 'Esperando a sua aprovação',
  enfileirado: 'Na fila para começar',
  executando: 'Fazendo as mudanças',
  executado: 'Tudo feito',
  executado_com_falhas: 'Feito, com falhas',
  desfazendo: 'Desfazendo',
  desfeito: 'Desfeito',
  parcialmente_desfeito: 'Desfeito em parte',
}

const ESTADO_DO_ITEM: Record<string, string> = {
  pendente: 'Esperando a vez',
  executando: 'Fazendo agora',
  feito: 'Feito',
  ja_existia: 'Já existia',
  falhou: 'Falhou',
  conflito: 'Não feito: mudou por fora',
  pulado: 'Pulado',
  nao_feito: 'Não feito',
  desfeito: 'Desfeito',
}
export const estadoDoItem = (e: string): string => ESTADO_DO_ITEM[e] ?? 'Confira no app'

const ESTADO_DO_DESFAZER: Record<string, string> = {
  pedido: 'Desfazer pedido',
  desfazendo: 'Desfazendo',
  desfeito: 'Desfeito',
  ficou: 'Ficou como está',
  falhou: 'Não deu para desfazer',
  conflito: 'Ficou: mudou depois do plano',
}
export const estadoDoDesfazer = (e: string): string => ESTADO_DO_DESFAZER[e] ?? 'Confira no app'

const ORIGEM: Record<string, string> = {
  dito: 'você disse',
  editado: 'você editou',
  conta: 'já estava na conta',
  sugerido: 'sugestão do Copiloto',
  assumido: 'valor padrão',
  externo: 'veio de um site, arquivo ou texto colado',
}
export const origemDoValor = (o: string): string => ORIGEM[o] ?? 'origem não informada'
/** Valor que o Copiloto escolheu ou que veio de fora merece o olhar da pessoa. */
export const origemPedeOlhar = (o: string): boolean => o === 'sugerido' || o === 'assumido' || o === 'externo' || !(o in ORIGEM)

/** O nome de cada item na lista: o primeiro valor que parece nome, ou o que o cadastro era antes. */
export function nomeDoItem(i: ItemDoPlano): string | null {
  const v = ['nome', 'rotulo', 'titulo', 'atalho'].map((k) => i.valores.find((x) => x.campo === k)?.valor).find((x) => x && x !== 'vazio')
  return v ?? i.antes
}

// ─── Andamento ───────────────────────────────────────────────────────────────

/** O trabalhador está mexendo (a tela consulta a cada 2 s até sair daqui). */
export const planoEmAndamento = (e: EstadoDoPlano): boolean => e === 'enfileirado' || e === 'executando' || e === 'desfazendo'
/** Os estados em que o plano já foi executado e ainda pode ser desfeito (dentro do prazo). */
export const PODE_DESFAZER: readonly EstadoDoPlano[] = ['executado', 'executado_com_falhas', 'parcialmente_desfeito']
export const planoDeixaDesfazer = (p: PlanoNaTela, agora = Date.now()): boolean =>
  PODE_DESFAZER.includes(p.estado)
  && p.itens.some((i) => i.estado === 'feito')
  && p.desfazerAte !== null && Date.parse(p.desfazerAte) > agora

/** Quantos itens já passaram da vez (na execução) ou do pedido de desfazer (no desfazer). */
export function andamentoDoPlano(p: PlanoNaTela): { feitos: number; total: number } {
  if (p.estado === 'desfazendo') {
    const pedidos = p.itens.filter((i) => i.resultado.desfazer !== null)
    return { feitos: pedidos.filter((i) => !['pedido', 'desfazendo'].includes(i.resultado.desfazer!.estado)).length, total: pedidos.length }
  }
  const marcados = p.itens.filter((i) => i.marcado)
  return { feitos: marcados.filter((i) => i.estado !== 'pendente' && i.estado !== 'executando').length, total: marcados.length }
}

export const CONSULTA_DO_PLANO_MS = 2_000

/** O pedido que leva o Copiloto a preparar o desfazer (a prévia chega como aprovação, na conversa). */
export const pedidoDeDesfazer = (id: string, chaves: string[]): string =>
  `Quero desfazer o plano de mudança ${id}${chaves.length ? `, só os itens ${chaves.join(', ')}` : ''}. Prepare o desfazer para eu conferir.`

/** Depois de a pessoa escolher "desfazer mesmo assim": a recusa que o Copiloto lê para preparar de novo. */
export const motivoDoMesmoAssim = (id: string, chaves: string[]): string =>
  `a pessoa quer desfazer mesmo assim os itens ${chaves.join(', ')} do plano ${id}. Prepare o desfazer de novo com mesmoAssim para esses itens e peça a aprovação.`
export const MOTIVO_DO_PLANO_MUDOU = 'a pessoa mudou os itens marcados do plano. Prepare a execução de novo, na versão atual do plano, e peça a aprovação.'

// ─── Erros do backend ────────────────────────────────────────────────────────

/** O backend recusou por versão velha ou estado (409): a tela relê o plano e avisa. */
export const ehConflito = (e: unknown): boolean => (e as { response?: { status?: number } })?.response?.status === 409

export function mensagemDoErro(e: unknown, padrao: string): string {
  const m = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message
  return typeof m === 'string' && umaLinha(m) ? umaLinha(m).slice(0, 300) : padrao
}


// ─── Qual plano é o desta aprovação ──────────────────────────────────────────

const CHAVE_GUARDADA = 'copiloto.plano.'

/**
 * O plano de uma aprovação é lido da prévia (ou do evento). A prévia não é gravada: ao reabrir a conversa, a linha da
 * aprovação decidida só acha o plano pelo que este navegador guardou quando a pessoa a viu.
 */
export function guardarRefDoPlano(acaoId: string, ref: RefDoPlano): void {
  try { localStorage.setItem(CHAVE_GUARDADA + acaoId, JSON.stringify(ref)) } catch { /* sem armazenamento: a linha decidida fica sem o andamento */ }
}
export function refGuardadaDoPlano(acaoId: string): RefDoPlano | null {
  try {
    const bruto = localStorage.getItem(CHAVE_GUARDADA + acaoId)
    return bruto ? lerRefDoPlano(JSON.parse(bruto)) : null
  } catch { return null }
}
