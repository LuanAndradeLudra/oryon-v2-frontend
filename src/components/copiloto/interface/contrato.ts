// O contrato das peças de dado: o que cada uma aceita, de que tipo é cada campo e para que ele serve. É a única declaração. O
// catálogo do compilador, o reparo (`normalizar.ts`), a conferência, a versão em palavras, a espera na tela e os testes derivam
// daqui. Peça nova: uma entrada aqui, o desenho dela na tela e a linha do guia. O teste do contrato acusa a que faltar.
//
// O mesmo arquivo vive no agent-server e no app (ver `compilador.ts`).

export type TipoDoCampo =
  /** O que a pessoa lê. Nunca some: sem lugar próprio, vai para o apoio do item. */
  | 'texto'
  /** Um número da conta: tem formato e se confere. */
  | 'dado'
  /** Limite, posição ou tamanho: não é dado da conta. */
  | 'medida'
  | 'formato' | 'sim' | 'escolha' | 'fonte'
  /** A frase que o botão manda; `tela`: a que o botão abre. */
  | 'pedido' | 'tela'
  | 'cor' | 'icone' | 'id' | 'funcao'
  | 'lista' | 'objeto'

export interface Campo {
  tipo: TipoDoCampo
  /** `lista`: o que há em cada item; `objeto`: os campos dele. */
  de?: Campos
  /** `lista` de valores soltos ("7h", 12), e não de objetos. */
  solta?: 'texto' | 'dado' | 'grade'
  opcoes?: readonly string[]
}
export type Campos = Readonly<Record<string, Campo>>
export interface Contrato {
  props: Campos
  /** A propriedade com os itens. Ela é lida item por item: um erro não derruba os outros. */
  lista?: string
  /**
   * Quantos itens a peça mostra ao vivo antes de estar completa. Sem ele, só inteira: na rosca, cada fatia muda a
   * proporção e a cor das outras. O item nunca muda o lugar dos que já estavam: é a tela que garante (`colunas`).
   */
  aoVivo?: number
  /** Peça em colunas: quantas ela costuma ter. A grade já nasce com elas, e o item que chega ocupa um lugar vazio. */
  colunas?: number
  /** A forma da espera, enquanto nenhum item chegou. */
  planta: 'cartoes' | 'barras' | 'linhas' | 'grade' | 'cartao' | 'grafico' | 'texto'
}

const T: Campo = { tipo: 'texto' }
const D: Campo = { tipo: 'dado' }
const M: Campo = { tipo: 'medida' }
const S: Campo = { tipo: 'sim' }
const F: Campo = { tipo: 'formato', opcoes: ['porcento', 'reais', 'segundos', 'minutos'] }
const TOM: Campo = { tipo: 'escolha', opcoes: ['bom', 'atencao', 'ruim', 'fraco'] }
const PEDIDO: Campo = { tipo: 'pedido' }
const ICONE: Campo = { tipo: 'icone' }
const lista = (de: Campos): Campo => ({ tipo: 'lista', de })
const solta = (s: NonNullable<Campo['solta']>): Campo => ({ tipo: 'lista', solta: s })
/** Toda peça de dado tem nome, período ou unidade, e a fonte. */
const MOLDURA: Campos = { titulo: T, sub: T, fonte: { tipo: 'fonte' } }

const RAMO: Campos = { quando: T, titulo: T, detalhe: T, icone: ICONE, tom: TOM, pedido: PEDIDO }

export const CONTRATOS: Readonly<Record<string, Contrato>> = {
  numbers: {
    planta: 'cartoes', lista: 'dados', aoVivo: 1,
    props: { ...MOLDURA, comparado: T, dados: lista({ rotulo: T, valor: D, formato: F, antes: D, meta: D, melhor: { tipo: 'escolha', opcoes: ['maior', 'menor'] }, detalhe: T, nota: T, pedido: PEDIDO, fonte: { tipo: 'fonte' } }) },
  },
  stages: {
    planta: 'barras', lista: 'dados', aoVivo: 1,
    props: { ...MOLDURA, dados: lista({ nome: T, valor: D, parado: T, estado: { tipo: 'escolha', opcoes: ['ganho', 'perda', 'rever'] }, significa: T, fazer: T, pedido: PEDIDO, acao: T }) },
  },
  flow: { planta: 'linhas', lista: 'dados', aoVivo: 1, props: { ...MOLDURA, testar: S, dados: lista({ titulo: T, detalhe: T, icone: ICONE, tom: TOM, segue: T, pedido: PEDIDO, desvio: { tipo: 'objeto', de: RAMO } }) } },
  timeline: { planta: 'linhas', lista: 'dados', aoVivo: 1, props: { ...MOLDURA, dados: lista({ quando: T, titulo: T, valor: D, formato: F, detalhe: T, tom: TOM, explica: T }) } },
  schedule: { planta: 'grade', lista: 'dados', aoVivo: 1, colunas: 5, props: { ...MOLDURA, dados: lista({ dia: T, pico: S, turnos: lista({ hora: T, quem: solta('texto'), nota: T }) }) } },
  compare: {
    planta: 'cartoes', lista: 'opcoes', aoVivo: 1, colunas: 3,
    props: { ...MOLDURA, escolhida: M, opcoes: lista({ titulo: T, resumo: T, numero: { tipo: 'objeto', de: { valor: D, formato: F, rotulo: T } }, pros: solta('texto'), contras: solta('texto'), pedido: PEDIDO, acao: T }) },
  },
  simulator: {
    planta: 'cartao', lista: 'campos', aoVivo: 1,
    props: {
      ...MOLDURA, rotulo: T, formato: F, meta: D, conta: { tipo: 'funcao' },
      campos: lista({ id: { tipo: 'id' }, rotulo: T, valor: D, min: M, max: M, passo: M, formato: F, sufixo: T, suposto: S }),
      atalhos: lista({ rotulo: T, valores: { tipo: 'objeto' } }),
    },
  },
  bars: { planta: 'barras', lista: 'dados', aoVivo: 1, props: { ...MOLDURA, formato: F, dados: lista({ rotulo: T, valor: D, formato: F, antes: D, detalhe: T, destaque: S, tom: TOM, explica: T, pedido: PEDIDO }) } },
  line: { planta: 'grafico', lista: 'dados', aoVivo: 2, props: { ...MOLDURA, formato: F, series: solta('texto'), dados: lista({ rotulo: T, valor: D, antes: D, detalhe: T, destaque: S }) } },
  donut: { planta: 'grafico', lista: 'dados', props: { ...MOLDURA, formato: F, dados: lista({ rotulo: T, valor: D, detalhe: T }) } },
  funnel: { planta: 'barras', lista: 'dados', aoVivo: 1, props: { ...MOLDURA, formato: F, dados: lista({ rotulo: T, valor: D, detalhe: T, pedido: PEDIDO }) } },
  heatmap: { planta: 'grade', lista: 'valores', aoVivo: 1, props: { ...MOLDURA, formato: F, linhas: solta('texto'), colunas: solta('texto'), valores: solta('grade') } },
  table: { planta: 'linhas', lista: 'linhas', aoVivo: 1, props: { ...MOLDURA, colunas: solta('texto'), linhas: solta('grade') } },
  matrix: { planta: 'linhas', lista: 'linhas', aoVivo: 1, props: { ...MOLDURA, opcoes: solta('texto'), recomendada: M, linhas: lista({ rotulo: T, valores: solta('grade') }) } },
  steps: { planta: 'linhas', lista: 'dados', aoVivo: 1, props: { ...MOLDURA, marcar: S, dados: lista({ quando: T, titulo: T, detalhe: T, ganho: T, abrir: { tipo: 'tela' }, pedido: PEDIDO, icone: ICONE, tom: TOM }) } },
  calendar: { planta: 'grade', lista: 'dados', aoVivo: 1, props: { ...MOLDURA, mes: { tipo: 'id' }, dados: lista({ dia: M, rotulo: T }) } },
  people: { planta: 'cartoes', lista: 'dados', props: { ...MOLDURA, dados: lista({ nome: T, valor: D, formato: F, detalhe: T, tom: TOM, serie: solta('dado') }) } },
  palette: { planta: 'cartoes', lista: 'dados', aoVivo: 1, props: { ...MOLDURA, dados: lista({ cor: { tipo: 'cor' }, nome: T, uso: T, parte: D, pedido: PEDIDO }) } },
  stat: { planta: 'cartao', props: { ...MOLDURA, rotulo: T, valor: D, formato: F, detalhe: T, tom: TOM, grande: S } },
  goal: { planta: 'cartao', props: { ...MOLDURA, valor: D, meta: D, base: D, rotulo: T, formato: F } },
}

/** O nome que o modelo traz de outras bibliotecas, ou de outra peça da casa, para o mesmo papel. Vale o primeiro que a peça tiver. */
const PAPEIS: ReadonlyArray<{ campos: readonly string[]; apelidos: readonly string[] }> = [
  { campos: ['titulo', 'rotulo', 'nome', 'dia'], apelidos: ['title', 'label', 'name', 'texto', 'text', 'item', 'etapa', 'categoria'] },
  { campos: ['valor', 'parte'], apelidos: ['value', 'total', 'quantidade', 'qtd', 'numero', 'amount', 'count'] },
  { campos: ['detalhe', 'significa', 'resumo', 'uso'], apelidos: ['descricao', 'description', 'desc', 'subtitulo', 'sub', 'obs', 'observacao', 'explicacao'] },
  { campos: ['antes'], apelidos: ['anterior', 'previous', 'prev'] },
  { campos: ['quando'], apelidos: ['when', 'hora', 'data', 'time', 'date', 'prazo'] },
  { campos: ['icone'], apelidos: ['icon'] },
  { campos: ['formato'], apelidos: ['format', 'unidade', 'unit'] },
  { campos: ['destaque'], apelidos: ['highlight'] },
  { campos: ['tom'], apelidos: ['tone', 'cor', 'color'] },
]
/** O campo da peça que faz o papel de `nome`, ou nulo. */
export function campoDe(nome: string, campos: Campos): string | null {
  if (Object.hasOwn(campos, nome)) return nome
  for (const p of PAPEIS) if (p.campos.includes(nome) || p.apelidos.includes(nome)) return p.campos.find((c) => Object.hasOwn(campos, c)) ?? null
  return null
}
/** O campo do próprio dado que faz o papel de `nome` ("label" quando o código pede "rotulo"), ou nulo. */
export function mesmoPapel(nome: string, tem: (campo: string) => boolean): string | null {
  for (const p of PAPEIS) if (p.campos.includes(nome) || p.apelidos.includes(nome)) return [...p.campos, ...p.apelidos].find((c) => c !== nome && tem(c)) ?? null
  return null
}
/** Onde vai o texto que a peça não tem onde pôr. */
export const apoioDe = (campos: Campos): string | null => ['detalhe', 'significa', 'resumo', 'uso', 'nota'].find((c) => Object.hasOwn(campos, c)) ?? null
/** O campo que dá nome ao item. */
export const nomeDe = (campos: Campos): string | null => ['titulo', 'rotulo', 'nome', 'dia'].find((c) => Object.hasOwn(campos, c)) ?? null

const nomesDe = (campos: Campos, tipos: ReadonlySet<TipoDoCampo>): string[] => Object.entries(campos).flatMap(([k, c]) => [...(tipos.has(c.tipo) || (c.solta === 'texto' && tipos.has('texto')) ? [k] : []), ...(c.de ? nomesDe(c.de, tipos) : [])])
/** Todo campo que a pessoa lê, em qualquer peça. */
export const CAMPOS_LIDOS: ReadonlySet<string> = new Set(Object.values(CONTRATOS).flatMap((c) => nomesDe(c.props, new Set<TipoDoCampo>(['texto', 'pedido', 'dado']))))
/** As propriedades de cada peça, para o catálogo do compilador. */
export const PROPS_DO_CONTRATO: Readonly<Record<string, readonly string[]>> = Object.fromEntries(Object.entries(CONTRATOS).map(([k, c]) => [k, Object.keys(c.props)]))
