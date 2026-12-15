// O registro da ponte (contrato §2): as únicas chamadas que a tela escrita pode fazer, com os
// parâmetros permitidos e os limites. O app confere CADA pedido que sai da caixa antes de ler o backend
// (o backend confere de novo: sessão, papel, catálogo). Parâmetro desconhecido recusa o pedido inteiro:
// nada de nome de campo livre, nada de SQL. Funções puras, testáveis.

export const CHAMADAS = ['catalogo', 'valores', 'serie', 'distribuicao', 'lista'] as const
export type ChamadaDaPonte = (typeof CHAMADAS)[number]

export const PERIODOS_PRONTOS = ['hoje', '7d', '30d', '90d', 'mes', 'mes_anterior'] as const
export type PeriodoPronto = (typeof PERIODOS_PRONTOS)[number]
export type Periodo = PeriodoPronto | { de: string; ate: string }

export const POR_DA_SERIE = ['dia', 'semana', 'mes'] as const
export const POR_DA_DISTRIBUICAO = ['dia_da_semana', 'hora', 'dia_hora', 'etapa', 'unidade'] as const

export type CodigoDoErro = 'sem_permissao' | 'sem_dado' | 'invalido' | 'limite' | 'falha'
export interface ErroDaPonte { codigo: CodigoDoErro; mensagem: string }

export const LIMITES_DA_PONTE = {
  metricas: 30,
  pontos: 62,
  diasNoPeriodo: 400,
  linhas: 50,
  filtros: 10,
  texto: 120,
} as const

/** Dias de cada período pronto, no pior caso (para o limite de pontos da série). */
const DIAS_DO_PRONTO: Record<PeriodoPronto, number> = { hoje: 1, '7d': 7, '30d': 30, '90d': 90, mes: 31, mes_anterior: 31 }

const ID = /^[a-z][a-z0-9_.:-]{0,79}$/i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ORDEM = /^-?[a-z][a-z0-9_.]{0,59}$/i
const DATA = /^(\d{4})-(\d{2})-(\d{2})$/

export type ArgsDaPonte =
  | { chamada: 'catalogo'; args: Record<string, never> }
  | { chamada: 'valores'; args: { metricas: string[]; periodo: Periodo; comparar?: 'anterior'; porUnidade?: boolean } }
  | { chamada: 'serie'; args: { metrica: string; por: (typeof POR_DA_SERIE)[number]; periodo: Periodo; comparar?: 'anterior' } }
  | { chamada: 'distribuicao'; args: { metrica: string; por: (typeof POR_DA_DISTRIBUICAO)[number]; periodo: Periodo; funil?: string } }
  | { chamada: 'lista'; args: { conjunto: string; periodo?: Periodo; filtros?: Record<string, ValorDeFiltro>; ordem?: string; limite?: number } }

type Primitivo = string | number | boolean
/** O filtro é igualdade com um valor só (o backend recusa lista). */
export type ValorDeFiltro = Primitivo

export type Conferencia = ({ ok: true } & ArgsDaPonte) | { ok: false; erro: ErroDaPonte }

class Recusa extends Error {
  readonly codigo: CodigoDoErro
  constructor(codigo: CodigoDoErro, mensagem: string) {
    super(mensagem)
    this.codigo = codigo
  }
}
const invalido = (mensagem: string): never => { throw new Recusa('invalido', mensagem) }

const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function soAs(args: Record<string, unknown>, permitidas: readonly string[], chamada: string) {
  const fora = Object.keys(args).filter((k) => !permitidas.includes(k))
  if (fora.length) invalido(`${chamada}: parâmetro fora do registro (${fora.slice(0, 3).join(', ')})`)
}

function id(v: unknown, campo: string): string {
  if (typeof v !== 'string' || !ID.test(v)) invalido(`${campo} inválido`)
  return v as string
}

/** O funil é um id do catálogo ou o UUID do funil. */
function funilValido(v: unknown): string {
  if (typeof v === 'string' && UUID.test(v)) return v
  return id(v, 'funil')
}

function dataValida(v: unknown): Date | null {
  if (typeof v !== 'string') return null
  const m = DATA.exec(v)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d : null
}

/** O período e quantos dias ele cobre (contando o primeiro e o último). */
export function conferirPeriodo(v: unknown): { periodo: Periodo; dias: number } {
  if (typeof v === 'string' && (PERIODOS_PRONTOS as readonly string[]).includes(v)) return { periodo: v as PeriodoPronto, dias: DIAS_DO_PRONTO[v as PeriodoPronto] }
  if (objeto(v)) {
    soAs(v, ['de', 'ate'], 'periodo')
    const de = dataValida(v.de)
    const ate = dataValida(v.ate)
    if (!de || !ate) invalido('periodo: datas no formato AAAA-MM-DD')
    const dias = Math.round((ate!.getTime() - de!.getTime()) / 86_400_000) + 1
    if (dias < 1) invalido('periodo: "de" depois de "ate"')
    if (dias > LIMITES_DA_PONTE.diasNoPeriodo) throw new Recusa('limite', `período maior que ${LIMITES_DA_PONTE.diasNoPeriodo} dias`)
    return { periodo: { de: v.de as string, ate: v.ate as string }, dias }
  }
  return invalido('periodo inválido')
}

function pontosDaSerie(dias: number, por: (typeof POR_DA_SERIE)[number]) {
  if (por === 'dia') return dias
  if (por === 'semana') return Math.ceil(dias / 7) + 1
  return Math.ceil(dias / 28) + 1
}

function conferirComparar(v: unknown): 'anterior' | undefined {
  if (v === undefined) return undefined
  if (v !== 'anterior') invalido('comparar só aceita "anterior"')
  return 'anterior'
}

function conferirFiltros(v: unknown): Record<string, ValorDeFiltro> | undefined {
  if (v === undefined) return undefined
  if (!objeto(v)) return invalido('filtros: um objeto')
  const chaves = Object.keys(v)
  if (chaves.length > LIMITES_DA_PONTE.filtros) throw new Recusa('limite', `mais de ${LIMITES_DA_PONTE.filtros} filtros`)
  const primitivo = (x: unknown): x is Primitivo =>
    (typeof x === 'string' && x.length <= LIMITES_DA_PONTE.texto) || (typeof x === 'number' && Number.isFinite(x)) || typeof x === 'boolean'
  const limpos: Record<string, ValorDeFiltro> = {}
  for (const k of chaves) {
    id(k, 'filtro')
    const x = v[k]
    if (primitivo(x)) limpos[k] = x
    else invalido(`filtro ${k} inválido (um valor só: texto, número ou sim/não)`)
  }
  return limpos
}

function conferirOuRecusar(chamada: unknown, bruto: unknown): ArgsDaPonte {
  if (typeof chamada !== 'string' || !(CHAMADAS as readonly string[]).includes(chamada)) invalido('chamada fora do registro')
  const args = bruto === undefined ? {} : bruto
  if (!objeto(args)) invalido('os parâmetros vão num objeto')
  const a = args as Record<string, unknown>
  switch (chamada as ChamadaDaPonte) {
    case 'catalogo':
      soAs(a, [], 'catalogo')
      return { chamada: 'catalogo', args: {} }
    case 'valores': {
      soAs(a, ['metricas', 'periodo', 'comparar', 'porUnidade'], 'valores')
      if (!Array.isArray(a.metricas) || !a.metricas.length) invalido('valores: "metricas" é uma lista de ids')
      const metricas = a.metricas as unknown[]
      if (metricas.length > LIMITES_DA_PONTE.metricas) throw new Recusa('limite', `mais de ${LIMITES_DA_PONTE.metricas} métricas numa leitura`)
      if (a.porUnidade !== undefined && typeof a.porUnidade !== 'boolean') invalido('porUnidade é sim ou não')
      return {
        chamada: 'valores',
        args: {
          metricas: [...new Set(metricas.map((m) => id(m, 'metrica')))],
          periodo: conferirPeriodo(a.periodo).periodo,
          ...(conferirComparar(a.comparar) ? { comparar: 'anterior' as const } : {}),
          ...(a.porUnidade !== undefined ? { porUnidade: a.porUnidade as boolean } : {}),
        },
      }
    }
    case 'serie': {
      soAs(a, ['metrica', 'por', 'periodo', 'comparar'], 'serie')
      if (!(POR_DA_SERIE as readonly unknown[]).includes(a.por)) invalido('serie: "por" é dia, semana ou mes')
      const por = a.por as (typeof POR_DA_SERIE)[number]
      const { periodo, dias } = conferirPeriodo(a.periodo)
      if (pontosDaSerie(dias, por) > LIMITES_DA_PONTE.pontos) throw new Recusa('limite', `a série passaria de ${LIMITES_DA_PONTE.pontos} pontos: use "semana" ou "mes"`)
      return { chamada: 'serie', args: { metrica: id(a.metrica, 'metrica'), por, periodo, ...(conferirComparar(a.comparar) ? { comparar: 'anterior' as const } : {}) } }
    }
    case 'distribuicao': {
      soAs(a, ['metrica', 'por', 'periodo', 'funil'], 'distribuicao')
      if (!(POR_DA_DISTRIBUICAO as readonly unknown[]).includes(a.por)) invalido('distribuicao: "por" fora da lista')
      // `funil` só faz sentido na quebra por etapa (qual funil).
      if (a.funil !== undefined && a.por !== 'etapa') invalido('distribuicao: "funil" só com por "etapa"')
      return {
        chamada: 'distribuicao',
        args: {
          metrica: id(a.metrica, 'metrica'), por: a.por as (typeof POR_DA_DISTRIBUICAO)[number], periodo: conferirPeriodo(a.periodo).periodo,
          ...(a.funil !== undefined ? { funil: funilValido(a.funil) } : {}),
        },
      }
    }
    case 'lista': {
      soAs(a, ['conjunto', 'periodo', 'filtros', 'ordem', 'limite'], 'lista')
      if (a.ordem !== undefined && (typeof a.ordem !== 'string' || !ORDEM.test(a.ordem))) invalido('ordem inválida')
      if (a.limite !== undefined && (!Number.isInteger(a.limite) || (a.limite as number) < 1)) invalido('limite é um inteiro positivo')
      if ((a.limite as number) > LIMITES_DA_PONTE.linhas) throw new Recusa('limite', `no máximo ${LIMITES_DA_PONTE.linhas} linhas`)
      const filtros = conferirFiltros(a.filtros)
      return {
        chamada: 'lista',
        args: {
          conjunto: id(a.conjunto, 'conjunto'),
          ...(a.periodo !== undefined ? { periodo: conferirPeriodo(a.periodo).periodo } : {}),
          ...(filtros ? { filtros } : {}),
          ...(a.ordem !== undefined ? { ordem: a.ordem as string } : {}),
          ...(a.limite !== undefined ? { limite: a.limite as number } : {}),
        },
      }
    }
  }
  return invalido('chamada fora do registro')
}

/** Confere o pedido da caixa contra o registro. Devolve os parâmetros limpos ou o erro no formato da ponte. */
export function conferirPedido(chamada: unknown, args: unknown): Conferencia {
  try {
    return { ok: true, ...conferirOuRecusar(chamada, args) }
  } catch (e) {
    if (e instanceof Recusa) return { ok: false, erro: { codigo: e.codigo, mensagem: e.message } }
    return { ok: false, erro: { codigo: 'invalido', mensagem: 'pedido inválido' } }
  }
}
