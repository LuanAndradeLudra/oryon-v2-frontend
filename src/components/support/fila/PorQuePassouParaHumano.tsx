import { useEffect, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, Info, Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe, EvidenciasDoChamado } from '@/types/support'
import { BlocoDoCartao } from './LinhaDoTempoDoChamado'
import { picoDaEvidencia } from './picoDaOcorrencia'

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/**
 * OCO DE PICO (ORY-146), no cartão de abertura: POR QUE a IA passou para humano
 * (ou falhou) — os motivos agrupados com a contagem e "esperado" ou "revisar",
 * a lista das conversas da janela e a dica de feriado e fim de semana. Os
 * dados vêm da evidência (mascarados no backend); a leitura fica registrada,
 * por isso busca uma vez por chamado (não na atualização periódica).
 */
export function PorQuePassouParaHumano({ c }: { c: ChamadoDaEquipe }) {
  const [dados, setDados] = useState<{ id: string; e: EvidenciasDoChamado | null } | null>(null)
  const [verConversas, setVerConversas] = useState(false)
  useEffect(() => {
    let vivo = true
    Promise.resolve().then(() => adminSupportApi.evidencia(c.id)).then((e) => { if (vivo) setDados({ id: c.id, e: e ?? null }) }).catch(() => { if (vivo) setDados({ id: c.id, e: null }) })
    return () => { vivo = false }
  }, [c.id])
  const pico = dados?.id === c.id ? picoDaEvidencia(dados.e) : null
  if (!pico || !pico.motivos.length) return null
  const conversas = new Set(pico.turnos.map((t) => t.conversationId).filter(Boolean)).size
  const rotuloDo = new Map(pico.motivos.map((m) => [m.motivo, m.rotulo]))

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
      {pico.turnos.length > 0 && (
        <div>
          <button type="button" onClick={() => setVerConversas((v) => !v)} aria-expanded={verConversas}
            className="inline-flex items-center gap-1 text-[12.5px] text-surface-300 hover:text-surface-50">
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', verConversas && 'rotate-180')} aria-hidden />
            Ver as {conversas || pico.turnos.length} {conversas === 1 ? 'conversa' : 'conversas'}
          </button>
          {verConversas && (
            <ul className="mt-2 flex flex-col gap-2" aria-label="Conversas da janela">
              {pico.turnos.map((t) => (
                <li key={t.traceId} className="rounded-[8px] bg-surface-950 px-3 py-2 flex flex-col gap-1 text-[12.5px]">
                  <span className="flex items-center gap-2 text-[11.5px] text-surface-400">
                    <span>{dataHora(t.em)}</span><span aria-hidden>·</span><span>{rotuloDo.get(t.motivo) ?? t.motivo}</span>
                    {t.ferramentas.some((f) => !f.ok) && <span className="text-[var(--fila-atencao-fg)]">· ferramenta falhou</span>}
                  </span>
                  {t.contato && <span className="text-surface-200 break-words"><span className="text-surface-400">Contato: </span>{t.contato}</span>}
                  {t.ia && <span className="text-surface-200 break-words"><span className="text-surface-400">IA: </span>{t.ia}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-[11px] text-surface-500 flex items-center gap-1"><Lock className="w-3 h-3" aria-hidden />Dados mascarados · esta leitura fica registrada</p>
    </BlocoDoCartao>
  )
}
