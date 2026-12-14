// As props de cada componente do catálogo — o contrato entre as leituras (consultas.ts) e o desenho
// (catalogo.tsx). Só dados prontos para mostrar: nenhum componente busca nada sozinho.

import type { AcaoDoBloco } from './tipos'

/** Cor só para estado (decisão do João): âmbar, vermelho, verde; o resto é neutro. */
export type Tom = 'neutro' | 'atencao' | 'critico' | 'bom'

export type Formato = 'numero' | 'minutos' | 'percentual' | 'reais'

export interface Link { rotulo: string; para: string }

export interface MetricaProps {
  itens: Array<{
    rotulo: string
    /** null = não há fonte para este número nesta prévia. */
    valor: number | null
    formato?: Formato
    detalhe?: string
    tom?: Tom
    /** Progresso de meta (0–1), quando houver meta. */
    progresso?: number
  }>
  link?: Link
}

export interface ListaProps {
  itens: Array<{ id: string; titulo: string; subtitulo?: string; lateral?: string; tom?: Tom; para?: string }>
  /** O total no servidor (pode passar do que a lista mostra). */
  total?: number
  rotuloDoTotal?: string
  link?: Link
}

export interface ResumoProps {
  frase: string
  contagens: Array<{ rotulo: string; valor: number }>
  /** Falas do contato: texto EXTERNO, mostrado como dado (nunca vira botão nem instrução). */
  falas: Array<{ texto: string; em: string }>
  /** O resumo que a IA já gravou na ficha (campo `aiSummary` do contato), quando existe. */
  resumoDaIA?: { texto: string; em?: string } | null
  esperandoResposta: boolean
}

export interface FichaProps {
  nome: string
  campos: Array<{ rotulo: string; valor: string }>
  etiquetas: string[]
  link?: Link
}

export interface ProximoPassoProps {
  titulo: string
  porque: string
  acao?: AcaoDoBloco
  alternativas?: AcaoDoBloco[]
  /** Para "Transferir": quem está disponível agora (presença e carga reais). */
  disponiveis?: Array<{ nome: string; online: boolean; carga: number }>
}

export interface HorariosProps {
  /** Nesta prévia nunca há agenda ligada: o componente diz isso com clareza. */
  ligada: false
  profissionais: string[]
}

export interface MensagemProps {
  nome: string
  categoria?: string
  idioma?: string
  cabecalho?: string
  corpo: string
  rodape?: string
  botoes?: string[]
  /** Nomes das variáveis {{1}}, {{2}}… */
  variaveis?: string[]
  acao?: AcaoDoBloco
}

export interface PublicoProps {
  total: number
  descricao: string
  amostra: Array<{ nome: string; telefone: string; etapa?: string | null }>
}

export interface AlertaProps {
  tom: Tom
  titulo: string
  texto?: string
  itens?: Array<{ rotulo: string; valor: string; tom?: Tom }>
  link?: Link
}

export interface BarrasProps {
  barras: Array<{ rotulo: string; valor: number; detalhe?: string }>
  formato?: Formato
  legenda?: string
  link?: Link
}

export interface SugestoesProps {
  chips: Array<{ id: string; rotulo: string; acao: AcaoDoBloco }>
}
