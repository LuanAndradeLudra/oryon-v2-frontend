// UI generativa (prévia funcional, 14/12/2026) — a spec e os resultados.
//
// Princípio do desenho (docs/ui-generativa/DESENHO-UI-GENERATIVA.md §1): quem monta a visão escolhe
// componentes de um catálogo FECHADO e diz QUAIS dados cada um mostra (consulta + argumentos). Nunca
// escreve números, nomes ou HTML. O app desenha com o próprio design system; os números vêm da API.

/** O catálogo fechado desta prévia. Bloco com tipo fora daqui é descartado com aviso. */
export const TIPOS_DO_CATALOGO = [
  'metrica',
  'lista',
  'resumo',
  'ficha',
  'proximo_passo',
  'horarios',
  'mensagem',
  'publico',
  'alerta',
  'barras',
  'sugestoes',
] as const

export type TipoDeBloco = (typeof TIPOS_DO_CATALOGO)[number]

/** O dado de um bloco vai POR REFERÊNCIA: o nome de uma leitura registrada e os argumentos dela. */
export interface ReferenciaDeDados {
  consulta: string
  args?: Record<string, unknown>
}

export interface Bloco {
  id: string
  tipo: TipoDeBloco
  titulo: string
  /** Largura na grade de 12 colunas (no celular tudo vira uma coluna). */
  colunas?: 4 | 6 | 8 | 12
  dados: ReferenciaDeDados
}

export interface OryonView {
  /** Muda quando os parâmetros mudam (trocar de conversa gera outra visão). */
  id: string
  titulo: string
  /** A receita que montou a spec (sem IA nesta prévia). */
  receita: string
  /** 'passos': os blocos viram as etapas de um plano (componente Passos). */
  layout: 'grade' | 'coluna' | 'passos'
  parametros: Record<string, unknown>
  blocos: Bloco[]
  versao: 1
}

/** De onde o dado veio — o rodapé discreto do bloco. */
export interface Proveniencia {
  /** Em linguagem de gente, nunca a rota: "Conversas", "Métrica agendamentos", "Funil “Vendas”". */
  fonte: string
  /** De quando é o dado: "agora", "ontem", "este mês"… (sem recorte, vale só a hora da leitura). */
  recorte?: string
  /** Epoch ms de quando foi lido. */
  lidoEm: number
  /** O dado veio direto da API, sem regra nossa no meio: ganha o selo "Conferido". */
  conferido: boolean
}

/** A ação declarada por um componente. Nesta prévia, toda ação abre o cartão de aprovação. */
export interface AcaoDoBloco {
  id: string
  rotulo: string
  /** A ação principal ganha o gradiente; as outras são neutras. */
  principal?: boolean
  /** O que a ação faria na versão final (a ferramenta `preparar_*` do caminho de aprovação). */
  ferramenta: string
  /** O resumo mostrado no cartão de aprovação. */
  resumo: string
  detalhes?: Array<{ rotulo: string; valor: string }>
  /** Texto da mensagem que seria enviada, quando houver. */
  mensagem?: string
}

/** O resultado de resolver um bloco. `props` é o que o componente do catálogo desenha. */
export type ResultadoDoBloco =
  | { estado: 'ok'; props: Record<string, unknown>; proveniencia: Proveniencia }
  | { estado: 'vazio'; mensagem: string; proveniencia: Proveniencia }
  /** Não há fonte para isso nesta prévia: "[sem dado nesta prévia]". */
  | { estado: 'sem_dado'; mensagem: string }
  | { estado: 'sem_permissao'; mensagem?: string }
  | { estado: 'erro'; mensagem: string }

export type EstadoDoBloco = { estado: 'carregando' } | ResultadoDoBloco

/** Uma leitura registrada. Recebe os argumentos do bloco e um contexto com cache por visão. */
export type Consulta = (args: Record<string, unknown>, ctx: ContextoDaConsulta) => Promise<ResultadoDoBloco>

export interface ContextoDaConsulta {
  /** A mesma leitura pedida por vários blocos da visão vai à rede uma vez só. */
  umaVez<T>(chave: string, ler: () => Promise<T>): Promise<T>
  agora: () => number
}
