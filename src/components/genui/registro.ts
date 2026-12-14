import type { ReactElement } from 'react'
import { Alerta, Barras, Ficha, Horarios, Lista, Mensagem, Metrica, ProximoPasso, Publico, Resumo, Sugestoes } from './catalogo'
import type { TipoDeBloco } from './tipos'

// O registro do catálogo: tipo de bloco → componente. Bloco fora daqui não é desenhado.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const COMPONENTES: Record<TipoDeBloco, (p: any) => ReactElement> = {
  metrica: Metrica,
  lista: Lista,
  resumo: Resumo,
  ficha: Ficha,
  proximo_passo: ProximoPasso,
  horarios: Horarios,
  mensagem: Mensagem,
  publico: Publico,
  alerta: Alerta,
  barras: Barras,
  sugestoes: Sugestoes,
}
