// ─── Nomes de raciocínio e autonomia na tela (ORY-198; visual v5) ────────────
//
// As opções falam do resultado (padrão Claude/Gemini); o check marca a escolhida. A dica longa fica no
// `title` e nas Configurações. O que cada modo faz sozinho vem do gateway (`useModos`).

import { useEffect, useState } from 'react'
import { copilotoApi, type ModoDaConversa, type NivelDaConversa } from './api'
import type { NomeDoIcone } from './IconesDoCopiloto'

export const NIVEIS: Array<{ valor: NivelDaConversa; nome: string; resultado: string; dica: string; icone: NomeDoIcone; padrao?: boolean }> = [
  // "Equilibrado" (22/12): "Automático" era também o nome de um modo de autonomia, e as duas pílulas ficavam lado a lado.
  { valor: 'auto', nome: 'Equilibrado', resultado: 'Escolho pelo pedido', icone: 'n-auto', padrao: true, dica: 'Escolho o nível pelo pedido: o Rápido para perguntas simples, o Avançado para análises.' },
  { valor: 'rapido', nome: 'Rápido', resultado: 'Respostas e consultas diretas', icone: 'n-rapido', dica: 'Respostas curtas e consultas simples. Gasta pouco da franquia.' },
  { valor: 'avancado', nome: 'Avançado', resultado: 'Análises e comparações; gasta mais da franquia', icone: 'n-avancado', dica: 'Análises, comparações e trabalho em várias etapas.' },
]

type OpcaoDoModo = { valor: ModoDaConversa; nome: string; resultado: string; dica: string; quartos: number; padrao?: boolean; /** O que o modo faz sozinho, por extenso, como o gateway decide. */ detalhe?: string }

/**
 * Em ordem crescente de autonomia; `quartos` é a escada (o 4º quarto nunca é automático). `resultado` é a linha do menu:
 * curta e sem prometer nenhum assunto. A lista do que cada modo faz sozinho vem do gateway (`detalhe`, nas Configurações).
 */
export const MODOS: OpcaoDoModo[] = [
  { valor: 'planejar', nome: 'Planejar', resultado: 'Só consulto e mostro o plano', quartos: 0, dica: 'Não mudo nada: consulto o que precisar e mostro o plano para você aprovar depois.' },
  { valor: 'perguntar', nome: 'Perguntar', resultado: 'Toda mudança espera você', quartos: 1, padrao: true, dica: 'Toda mudança na conta espera a sua aprovação.' },
  { valor: 'auto_baixo', nome: 'Baixo risco sozinho', resultado: 'Faço só o que é de baixo risco; o resto espera você', quartos: 2, dica: 'Faço sozinho só o que é de risco baixo; o resto espera você.' },
  { valor: 'auto', nome: 'Automático', resultado: 'Faço as mudanças e conto depois; o crítico espera você', quartos: 3, dica: 'Faço as mudanças sozinho. Ação crítica (como disparar uma campanha) sempre espera você.' },
]

type TextosDosModos = Partial<Record<ModoDaConversa, string>>

/** `{ modos: [{ modo, texto }] }` do gateway; o que vier torto fica de fora (vale o texto daqui). */
function lerTextosDosModos(corpo: unknown): TextosDosModos {
  const lista = (corpo as { modos?: unknown } | null)?.modos
  if (!Array.isArray(lista)) return {}
  const textos: TextosDosModos = {}
  for (const m of lista as Array<{ modo?: unknown; texto?: unknown }>) {
    const modo = MODOS.find((x) => x.valor === m?.modo)?.valor
    if (modo && typeof m.texto === 'string' && m.texto.trim()) textos[modo] = m.texto.trim()
  }
  return textos
}

// Uma leitura por página: o texto sai do mapa publicado, que só muda com uma versão nova do Copiloto.
let textosDoGateway: Promise<TextosDosModos> | null = null

/**
 * Os modos com o texto do gateway (GET /copiloto/modos): o que cada um faz sozinho sai do mesmo mapa e da
 * mesma regra que ele usa para decidir. O texto é longo (o do Automático passa de 500 letras): fica em `detalhe` e na
 * dica, e o menu mostra a linha curta. `ler`: só busca quando a pessoa vai ver.
 */
export function useModos(ler = true): OpcaoDoModo[] {
  const [textos, setTextos] = useState<TextosDosModos>({})
  useEffect(() => {
    if (!ler) return
    let vivo = true
    textosDoGateway ??= copilotoApi.modos().then(lerTextosDosModos, () => {
      textosDoGateway = null // falhou: a próxima abertura tenta de novo
      return {}
    })
    void textosDoGateway.then((t) => { if (vivo) setTextos(t) })
    return () => { vivo = false }
  }, [ler])
  return MODOS.map((m) => {
    const texto = textos[m.valor]
    return texto ? { ...m, dica: texto, detalhe: texto } : m
  })
}

export const NOTA_DA_ACAO_CRITICA = 'Disparar campanha, apagar dados e mexer em cobrança sempre esperam você, em qualquer modo.'
