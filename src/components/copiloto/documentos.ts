// ─── O documento em blocos (onda 6, §4, QUA-9) ───────────────────────────────
//
// O Copiloto entrega um documento como uma lista de blocos: títulos, parágrafos, recomendações e os gráficos e tabelas
// dos painéis da UI generativa. O evento `documento` traz a versão INTEIRA; a pessoa edita um bloco de cada vez (outra
// versão) e o PDF e a planilha saem dos mesmos blocos. Este arquivo é puro: lê o que vem do gateway sem aceitar menos
// que o contrato, limita o tamanho de tudo (o documento pode ter até 200 blocos e 200 linhas por tabela) e faz o texto
// em português e a planilha.
//
// Tudo o que vem do documento pode ter vindo de um site, de um arquivo ou de uma mensagem de cliente: passa pela
// limpeza de caracteres de controle e de direção, e a tela o mostra num <bdi>.

export const TIPOS_DE_VISUAL = ['numero', 'linha', 'barras', 'tabela', 'comparativo', 'mapa', 'metas', 'rosca'] as const
export type Formato = 'numero' | 'reais' | 'percentual' | 'minutos'
export type Selo = 'conferido' | 'com_ressalva' | 'editado'
type Valor = number | null

/** Os três gráficos de uma série só (um valor por item); cada um é um tipo à parte para a tela escolher pelo `tipo`. */
interface Serie<T extends 'linha' | 'barras' | 'rosca'> { tipo: T; titulo: string; formato: Formato; itens: Array<{ rotulo: string; valor: Valor }> }

export type ConteudoDoBloco =
  | { tipo: 'titulo'; texto: string; nivel: 1 | 2 }
  | { tipo: 'paragrafo'; texto: string }
  | { tipo: 'recomendacao'; acao: string; responsavel: string; prazo: string }
  | { tipo: 'numero'; titulo: string; valor: Valor; anterior: Valor; formato: Formato; detalhe?: string }
  | Serie<'linha'>
  | Serie<'barras'>
  | Serie<'rosca'>
  | { tipo: 'comparativo'; titulo: string; formato: Formato; itens: Array<{ rotulo: string; atual: Valor; anterior: Valor }> }
  | { tipo: 'metas'; titulo: string; formato: Formato; itens: Array<{ rotulo: string; valor: Valor; meta: Valor }> }
  | { tipo: 'tabela'; titulo: string; colunas: string[]; linhas: Array<Array<string | number | null>> }
  | { tipo: 'mapa'; titulo: string; celulas: Array<{ dia: number; hora: number; valor: Valor }> }
  /** Internet (§6 do contrato): as cores de um site ou de uma marca, de 1 a 24, com o código `#rrggbb`. */
  | { tipo: 'paleta'; titulo: string; cores: Array<{ hex: string; nome: string; uso: string }> }
  /** Internet (§6): uma captura de tela guardada na conversa (`GET …/capturas/:id`), com a legenda que serve de texto alternativo. */
  | { tipo: 'imagem'; titulo: string; captura: string; legenda: string }
  /** O bloco veio fora do contrato: a tela avisa em vez de esconder (sumir em silêncio perderia parte do documento). */
  | { tipo: 'ilegivel' }

export type BlocoDoDocumento = ConteudoDoBloco & {
  id: string
  selo?: Selo
  /** Com `com_ressalva`: os valores que a conferência não achou em nenhuma fonte, como estão escritos. */
  semFonte?: string[]
}
/** O bloco que a pessoa pode mudar: o que o gateway entende (o ilegível não). */
export type BlocoEditavel = Exclude<BlocoDoDocumento, { tipo: 'ilegivel' }>

export interface DocumentoNaTela {
  documentoId: string
  versao: number
  baseVersao: number | null
  autor: 'copiloto' | 'pessoa'
  /** O texto do primeiro bloco (o título do documento). */
  titulo: string
  blocos: BlocoDoDocumento[]
  /** A conversa tinha lido texto de fora: o documento pode trazer trechos dele. */
  deFora: boolean
  /** O turno em que o documento apareceu (o cartão fica nele); a pessoa e o Copiloto mudam só a versão. */
  turnoSeq: number
}

export interface VersaoDoHistorico {
  versao: number
  baseVersao: number | null
  autor: 'copiloto' | 'pessoa'
  criadoEm: string
}

// ── Tetos (o gateway valida o mesmo; a tela confere porque o texto é de fora) ─────────────────────────────────────

export const MAX_BLOCOS = 200
export const MAX_LINHAS_DA_TABELA = 200
export const MAX_COLUNAS = 12
export const MAX_ITENS = 60
export const MAX_CELULAS_DO_MAPA = 7 * 24
const MAX_TEXTO = 4_000
const MAX_ROTULO = 300
const MAX_SEM_FONTE = 20
export const MAX_CORES = 24

// Controle e direção de texto, menos a quebra de linha (o parágrafo a usa).
const INVISIVEL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f؜​-‏‪-‮⁦-⁩﻿]/g
/** Texto de fora para a tela: sem caractere de controle nem de direção, com teto. */
export const textoLimpo = (v: unknown, max = MAX_ROTULO): string => (typeof v === 'string' ? v.slice(0, max * 2).replace(INVISIVEL, '').slice(0, max) : '')

const ehObjeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ehUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const inteiro = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null)
const valor = (v: unknown): Valor => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const FORMATOS: readonly Formato[] = ['numero', 'reais', 'percentual', 'minutos']
const formato = (v: unknown): Formato => (FORMATOS.includes(v as Formato) ? (v as Formato) : 'numero')

/** A lista do contrato, sem passar do teto; o que não é lista vira vazia. */
export const HEX = /^#[0-9a-f]{6}$/i
const lista = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])

function lerConteudo(b: Record<string, unknown>): ConteudoDoBloco | null {
  const titulo = () => textoLimpo(b.titulo, 160)
  switch (b.tipo) {
    case 'titulo':
      return { tipo: 'titulo', texto: textoLimpo(b.texto, 160), nivel: b.nivel === 1 ? 1 : 2 }
    case 'paragrafo':
      return { tipo: 'paragrafo', texto: textoLimpo(b.texto, MAX_TEXTO) }
    case 'recomendacao':
      return { tipo: 'recomendacao', acao: textoLimpo(b.acao, 400), responsavel: textoLimpo(b.responsavel, 120), prazo: textoLimpo(b.prazo, 120) }
    case 'numero':
      return { tipo: 'numero', titulo: titulo(), valor: valor(b.valor), anterior: valor(b.anterior), formato: formato(b.formato), ...(typeof b.detalhe === 'string' && b.detalhe.trim() ? { detalhe: textoLimpo(b.detalhe, 300) } : {}) }
    case 'linha':
    case 'barras':
    case 'rosca':
      return { tipo: b.tipo, titulo: titulo(), formato: formato(b.formato), itens: lista(b.itens, MAX_ITENS).map((x) => ({ rotulo: textoLimpo((x as { rotulo?: unknown })?.rotulo, 120), valor: valor((x as { valor?: unknown })?.valor) })) }
    case 'comparativo':
      return { tipo: 'comparativo', titulo: titulo(), formato: formato(b.formato), itens: lista(b.itens, MAX_ITENS).map((x) => ({ rotulo: textoLimpo((x as { rotulo?: unknown })?.rotulo, 120), atual: valor((x as { atual?: unknown })?.atual), anterior: valor((x as { anterior?: unknown })?.anterior) })) }
    case 'metas':
      return { tipo: 'metas', titulo: titulo(), formato: formato(b.formato), itens: lista(b.itens, MAX_ITENS).map((x) => ({ rotulo: textoLimpo((x as { rotulo?: unknown })?.rotulo, 120), valor: valor((x as { valor?: unknown })?.valor), meta: valor((x as { meta?: unknown })?.meta) })) }
    case 'tabela': {
      const colunas = lista(b.colunas, MAX_COLUNAS).map((c) => textoLimpo(c, 120))
      if (!colunas.length) return null
      // Linha de outro tamanho que as colunas é completada ou cortada: a tabela nunca desalinha.
      const linhas = lista(b.linhas, MAX_LINHAS_DA_TABELA).map((l) => colunas.map((_, k) => {
        const c = Array.isArray(l) ? (l as unknown[])[k] : null
        return typeof c === 'string' ? textoLimpo(c, 300) : valor(c)
      }))
      return { tipo: 'tabela', titulo: titulo(), colunas, linhas }
    }
    case 'mapa': {
      const vistas = new Set<string>()
      const celulas = lista(b.celulas, MAX_CELULAS_DO_MAPA).flatMap((x) => {
        const o = ehObjeto(x) ? x : {}
        const dia = inteiro(o.dia, 0, 6)
        const hora = inteiro(o.hora, 0, 23)
        if (dia === null || hora === null || vistas.has(`${dia}:${hora}`)) return []
        vistas.add(`${dia}:${hora}`)
        return [{ dia, hora, valor: valor(o.valor) }]
      })
      return { tipo: 'mapa', titulo: titulo(), celulas }
    }
    case 'paleta': {
      // Cor com código fora de #rrggbb sai; sem nenhuma cor boa, o bloco é ilegível (uma paleta vazia não diz nada).
      const cores = lista(b.cores, MAX_CORES).flatMap((x) => {
        const o = ehObjeto(x) ? x : {}
        const hex = typeof o.hex === 'string' ? o.hex.trim() : ''
        return HEX.test(hex) ? [{ hex: hex.toUpperCase(), nome: textoLimpo(o.nome, 80), uso: textoLimpo(o.uso, 200) }] : []
      })
      return cores.length ? { tipo: 'paleta', titulo: titulo(), cores } : null
    }
    case 'imagem':
      return ehUuid(b.captura) ? { tipo: 'imagem', titulo: titulo(), captura: b.captura, legenda: textoLimpo(b.legenda, 300) } : null
    default:
      return null
  }
}

/** Um bloco como o contrato diz; fora dele, o bloco ilegível (o id fica para a tela numerar). */
export function lerBloco(v: unknown, posicao = 0): BlocoDoDocumento {
  const b = ehObjeto(v) ? v : {}
  const id = ehUuid(b.id) ? b.id : `sem-id-${posicao}`
  const conteudo = ehObjeto(v) ? lerConteudo(b) : null
  if (!conteudo || !ehUuid(b.id)) return { id, tipo: 'ilegivel' }
  const selo = b.selo === 'conferido' || b.selo === 'com_ressalva' || b.selo === 'editado' ? b.selo : undefined
  const semFonte = Array.isArray(b.semFonte) ? b.semFonte.slice(0, MAX_SEM_FONTE).map((x) => textoLimpo(x, 120)).filter(Boolean) : []
  return { ...conteudo, id, ...(selo ? { selo } : {}), ...(semFonte.length ? { semFonte } : {}) }
}

/**
 * O documento do evento `documento` ou da rota (`GET …/documentos/:id`). Sem o formato do contrato, nulo: a versão
 * torta não substitui a que a tela já tem.
 */
export function lerDocumento(v: unknown, turnoSeq = 0): DocumentoNaTela | null {
  if (!ehObjeto(v) || !ehUuid(v.documentoId) || !Array.isArray(v.blocos)) return null
  const versao = inteiro(v.versao, 1, 1_000_000)
  if (versao === null) return null
  const blocos = v.blocos.slice(0, MAX_BLOCOS).map(lerBloco)
  const primeiro = blocos[0]
  return {
    documentoId: v.documentoId,
    versao,
    baseVersao: inteiro(v.baseVersao, 1, 1_000_000),
    autor: v.autor === 'pessoa' ? 'pessoa' : 'copiloto',
    titulo: textoLimpo(v.titulo, 160) || (primeiro?.tipo === 'titulo' ? primeiro.texto : ''),
    blocos,
    deFora: v.deFora === true,
    turnoSeq,
  }
}

/** A lista de versões da rota (`versoes: [{ versao, baseVersao, autor, criadoEm }]`), da mais nova para a mais velha. */
export function lerHistorico(v: unknown): VersaoDoHistorico[] {
  return lista(v, 500).flatMap((x) => {
    const o = ehObjeto(x) ? x : {}
    const versao = inteiro(o.versao, 1, 1_000_000)
    return versao === null ? [] : [{ versao, baseVersao: inteiro(o.baseVersao, 1, 1_000_000), autor: o.autor === 'pessoa' ? 'pessoa' as const : 'copiloto' as const, criadoEm: typeof o.criadoEm === 'string' ? o.criadoEm : '' }]
  }).sort((a, b) => b.versao - a.versao)
}

/** A resposta da rota: o documento e as versões. Sem o documento, nulo. */
export function lerRespostaDoDocumento(v: unknown, turnoSeq = 0): { documento: DocumentoNaTela; versoes: VersaoDoHistorico[] } | null {
  const o = ehObjeto(v) ? v : {}
  const documento = lerDocumento(o.documento, turnoSeq)
  return documento ? { documento, versoes: lerHistorico(o.versoes) } : null
}

/** A versão mais nova entre duas (a do evento e a que a rota devolveu depois de salvar). */
export const maisNova = (a: DocumentoNaTela, b: DocumentoNaTela | null): DocumentoNaTela => (b && b.versao > a.versao ? { ...b, turnoSeq: a.turnoSeq } : a)

export const ehEditavel = (b: BlocoDoDocumento): b is BlocoEditavel => b.tipo !== 'ilegivel'

// ── Números e textos em português ────────────────────────────────────────────

/** "1.234,5" em português, com milhar; inteiro sem casas. */
export function numeroEmPortugues(v: number, casas = Number.isInteger(v) ? 0 : 2): string {
  const [inteiroTexto, decimal] = Math.abs(v).toFixed(casas).split('.')
  return `${v < 0 ? '-' : ''}${inteiroTexto.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${decimal ? `,${decimal}` : ''}`
}

/** O valor no formato do bloco; sem dado é "Sem dado", nunca zero. */
export function valorEmTexto(v: Valor, f: Formato): string {
  if (v === null) return 'Sem dado'
  if (f === 'reais') return `R$ ${numeroEmPortugues(v)}`
  if (f === 'percentual') return `${numeroEmPortugues(v)}%`
  if (f === 'minutos') return `${numeroEmPortugues(v)} min`
  return numeroEmPortugues(v)
}

/** Uma casa decimal, sem o ",0" quando o número é redondo. */
const umaCasa = (v: number) => numeroEmPortugues(v, 1).replace(/,0$/, '')

/** Para o eixo do gráfico: 1.200.000 vira "1,2 mi", 15.000 vira "15 mil". */
export function valorCurto(v: number, f: Formato): string {
  const a = Math.abs(v)
  const curto = a >= 1_000_000 ? `${umaCasa(v / 1_000_000)} mi` : a >= 10_000 ? `${umaCasa(v / 1_000)} mil` : umaCasa(v)
  return f === 'reais' ? `R$ ${curto}` : f === 'percentual' ? `${curto}%` : f === 'minutos' ? `${curto} min` : curto
}

/** "+12,5%" ou "-3%" contra o valor de antes; sem antes (ou antes zero), vazio. */
export function variacaoEmTexto(atual: Valor, anterior: Valor): string {
  if (atual === null || anterior === null || anterior === 0) return ''
  const p = ((atual - anterior) / Math.abs(anterior)) * 100
  return `${p > 0 ? '+' : ''}${umaCasa(p)}%`
}

export const DIAS_DA_SEMANA = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

export const NOME_DO_SELO: Record<Selo, string> = { conferido: 'Conferido', com_ressalva: 'Com ressalva', editado: 'Editado por você' }
export const EXPLICACAO_DO_SELO: Record<Selo, string> = {
  conferido: 'Os números deste trecho batem com o que o Copiloto leu na conta.',
  com_ressalva: 'Algum valor deste trecho não veio de nenhuma consulta. Confira antes de usar.',
  editado: 'Você mudou este trecho. O Copiloto não conferiu a mudança.',
}

/** O que o bloco é, em palavras de gestor (para o botão e o aviso de cada trecho). */
export const NOME_DO_BLOCO: Record<BlocoDoDocumento['tipo'], string> = {
  titulo: 'Título', paragrafo: 'Texto', recomendacao: 'Recomendação', numero: 'Número', linha: 'Gráfico de linha', barras: 'Gráfico de barras',
  rosca: 'Gráfico de pizza', comparativo: 'Comparação', metas: 'Metas', tabela: 'Tabela', mapa: 'Mapa de horários', paleta: 'Paleta de cores', imagem: 'Imagem', ilegivel: 'Trecho',
}

export const nomeDoAutor = (a: 'copiloto' | 'pessoa') => (a === 'pessoa' ? 'Você editou' : 'Copiloto')

// ── Planilha (CSV): uma por tabela ───────────────────────────────────────────

/**
 * Uma célula de texto que o Excel leria como fórmula (começa com = + - @, ou com tabulação ou retorno) vai com um
 * apóstrofo na frente: o texto de fora do documento não vira fórmula na planilha.
 */
const contraFormula = (t: string) => (/^[=+\-@\t\r]/.test(t) ? `'${t}` : t)
const numeroNaPlanilha = (n: number) => n.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 10 })

/** Um CSV no formato do Excel em português: `;`, vírgula decimal, BOM, `null` vazio. */
export function csvDaTabela(colunas: string[], linhas: Array<Array<string | number | null>>): string {
  const celula = (c: string | number | null) => {
    const t = c === null ? '' : typeof c === 'number' ? numeroNaPlanilha(c) : contraFormula(c)
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  return '﻿' + [colunas, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n') + '\r\n'
}

export interface PlanilhaDoDocumento {
  /** Para o nome do arquivo e o menu: o título da tabela. */
  titulo: string
  csv: string
}
/** Uma planilha por tabela do documento, na ordem em que aparecem. */
export function planilhasDoDocumento(d: Pick<DocumentoNaTela, 'blocos'>): PlanilhaDoDocumento[] {
  return d.blocos.flatMap((b) => (b.tipo === 'tabela' ? [{ titulo: b.titulo || 'Tabela', csv: csvDaTabela(b.colunas, b.linhas) }] : []))
}

export const nomeDeArquivo = (t: string, padrao = 'documento') =>
  t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48).replace(/-+$/, '') || padrao

/** Em reais quando o nome da coluna traz "R$" (a mesma regra do texto que o gateway confere). */
export const colunaEmReais = (coluna: string) => coluna.includes('R$')

// ── Edição: o que a pessoa digita vira o conteúdo do bloco ──────────────────

/** Número escrito em português ("1.234,5", "12,5", "-3"); vazio é sem dado; texto que não é número é nulo (erro). */
export function lerNumeroEscrito(t: string): number | null | 'invalido' {
  const s = t.trim()
  if (!s) return null
  const limpo = s.replace(/\s/g, '').replace(/^R\$/, '').replace(/%$/, '')
  if (!/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(limpo)) return 'invalido'
  const n = Number(limpo.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 'invalido'
}

/** O número como a pessoa o escreve ao editar (sem milhar: "1234,5"). */
export const numeroParaEditar = (v: Valor): string => (v === null ? '' : numeroEmPortugues(v, Number.isInteger(v) ? 0 : (String(v).split('.')[1] ?? '').length).replace(/\./g, ''))
