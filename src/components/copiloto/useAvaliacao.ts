// ─── Útil ou não útil: as regras (QUA-5; contrato da onda 1, §8) ─────────────
//
// A nota é gravada no clique e pode mudar (vale a última). No "Não útil", depois de gravar, a tela
// pergunta o motivo: se a pessoa ignorar, a nota já ficou. Ela só agradece depois que o gateway gravou.

import { useState } from 'react'
import type { DetalheDaAvaliacao, NotaDaResposta } from './api'
import { avisar } from './avisos'

export interface AvaliacaoDaResposta {
  nota: NotaDaResposta | undefined
  enviando: boolean
  perguntando: boolean
  marcarUtil: () => Promise<void>
  marcarNaoUtil: () => Promise<void>
  enviarMotivo: (d: DetalheDaAvaliacao) => Promise<void>
  fecharPergunta: () => void
}

export function useAvaliacao(notaDaTrilha: NotaDaResposta | undefined, avaliar: (nota: NotaDaResposta, detalhe?: DetalheDaAvaliacao) => Promise<void>): AvaliacaoDaResposta {
  // A nota gravada agora vale antes de o evento dela chegar pela trilha.
  const [gravada, setGravada] = useState<NotaDaResposta | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [perguntando, setPerguntando] = useState(false)
  const nota = gravada ?? notaDaTrilha

  const gravar = async (nova: NotaDaResposta, detalhe?: DetalheDaAvaliacao): Promise<boolean> => {
    setEnviando(true)
    try {
      await avaliar(nova, detalhe)
      setGravada(nova)
      return true
    } catch {
      avisar('Não consegui registrar a avaliação. Tente de novo.', 'fechar', true)
      return false
    } finally {
      setEnviando(false)
    }
  }
  const agradecer = () => { setPerguntando(false); avisar('Obrigado pelo retorno') }
  return {
    nota,
    enviando,
    perguntando,
    marcarUtil: async () => { if (!enviando && nota !== 'boa' && (await gravar('boa'))) agradecer() },
    marcarNaoUtil: async () => { if (!enviando && (nota === 'ruim' || (await gravar('ruim')))) setPerguntando(true) },
    enviarMotivo: async (d) => { if (!enviando && (await gravar('ruim', d))) agradecer() },
    fecharPergunta: () => setPerguntando(false),
  }
}
