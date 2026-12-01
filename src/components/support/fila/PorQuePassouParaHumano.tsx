import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Info, Lock } from 'lucide-react'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe, EvidenciasDoChamado } from '@/types/support'
import { BlocoDoCartao } from './LinhaDoTempoDoChamado'
import { picoDaEvidencia } from './picoDaOcorrencia'

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/**
 * OCO DE PICO (ORY-146), no cartão de abertura: POR QUE a IA passou para humano
 * (ou falhou) — os motivos agrupados com a contagem e "esperado" ou "revisar",
 * quantos turnos e conversas a janela teve e a dica de feriado e fim de semana.
 * Só números: a evidência não guarda o que o contato escreveu nem a resposta da
 * IA (revisão de privacidade de 01/12) — para ler uma conversa, o acesso auditado.
 * A leitura fica registrada, por isso busca uma vez por chamado (não na
 * atualização periódica).
 */
export function PorQuePassouParaHumano({ c }: { c: ChamadoDaEquipe }) {
  const [dados, setDados] = useState<{ id: string; e: EvidenciasDoChamado | null } | null>(null)
  useEffect(() => {
    let vivo = true
    Promise.resolve().then(() => adminSupportApi.evidencia(c.id)).then((e) => { if (vivo) setDados({ id: c.id, e: e ?? null }) }).catch(() => { if (vivo) setDados({ id: c.id, e: null }) })
    return () => { vivo = false }
  }, [c.id])
  const pico = dados?.id === c.id ? picoDaEvidencia(dados.e) : null
  if (!pico || !pico.motivos.length) return null

  return (
    <BlocoDoCartao rotulo={pico.tipo === 'falha' ? 'Por que a IA falhou' : 'Por que passou para humano'}>
      <ul className="flex flex-col divide-y divide-surface-800 rounded-[8px] bg-surface-950 px-3">
        {pico.motivos.map((g) => (
          <li key={g.motivo} className="flex items-center gap-3 py-1.5">
            <span className="w-8 text-right text-[14px] font-semibold text-surface-50 tabular-nums">{g.contagem}</span>
            <span className="flex-1 min-w-0 text-[13px] text-surface-200">{g.rotulo}</span>
            {g.esperado
              ? <span className="text-[11.5px] text-[var(--fila-ok-fg)] flex items-center gap-1 flex-shrink-0"><Check className="w-3.5 h-3.5" aria-hidden />esperado</span>
              : <span className="text-[11.5px] text-[var(--fila-atencao-fg)] flex items-center gap-1 flex-shrink-0"><AlertTriangle className="w-3.5 h-3.5" aria-hidden />revisar</span>}
          </li>
        ))}
      </ul>
      <p className="text-[12px] text-surface-400 flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" aria-hidden />Feriados e fins de semana baixam a média e podem disparar o alerta sem problema real.
      </p>
      {pico.turnos && pico.turnos.total > 0 && (
        <p className="text-[12px] text-surface-300">
          Na janela: {plural(pico.turnos.total, 'turno', 'turnos')} em {plural(pico.turnos.conversas, 'conversa', 'conversas')}.
        </p>
      )}
      <p className="text-[11px] text-surface-500 flex items-center gap-1">
        <Lock className="w-3 h-3" aria-hidden />Só contagens, sem o texto das conversas · esta leitura fica registrada
      </p>
    </BlocoDoCartao>
  )
}
