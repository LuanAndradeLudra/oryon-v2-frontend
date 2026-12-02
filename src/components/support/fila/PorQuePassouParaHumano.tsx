import { useCallback, useRef, useState } from 'react'
import { AlertTriangle, Check, Info, Lock } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe, EvidenciasDoChamado } from '@/types/support'
import { BlocoDoCartao } from './LinhaDoTempoDoChamado'
import { picoDaEvidencia } from './picoDaOcorrencia'

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** A leitura da evidência do pico: só no clique, e uma vez enquanto o chamado está aberto. */
export type LeituraDoPico =
  | { fase: 'nao_lida' }
  | { fase: 'lendo' }
  | { fase: 'lida'; e: EvidenciasDoChamado | null }
  | { fase: 'erro'; erro: string }

/**
 * Revisão de 01/12: ler a evidência grava "viu a evidência" no registro de acesso (dado de
 * contato). Por isso nada é buscado ao montar — só quando a pessoa pede — e o resultado fica
 * guardado aqui (em quem vive enquanto o chamado está aberto), para trocar de aba ou a
 * atualização periódica não registrarem de novo.
 */
export function useLeituraDoPico(id: string) {
  const [leitura, setLeitura] = useState<{ id: string; l: LeituraDoPico }>({ id, l: { fase: 'nao_lida' } })
  const pedida = useRef<string | null>(null)
  const ler = useCallback(() => {
    if (pedida.current === id) return
    pedida.current = id
    setLeitura({ id, l: { fase: 'lendo' } })
    adminSupportApi.evidencia(id)
      .then((e) => setLeitura((x) => (x.id === id ? { id, l: { fase: 'lida', e: e ?? null } } : x)))
      .catch((err) => {
        pedida.current = null // pode tentar de novo
        setLeitura((x) => (x.id === id ? { id, l: { fase: 'erro', erro: getApiErrorMessage(err, 'Não foi possível ler agora.') } } : x))
      })
  }, [id])
  return { leitura: leitura.id === id ? leitura.l : { fase: 'nao_lida' } as LeituraDoPico, ler }
}

/** OCO que pode ser de pico: o alerta automático que não é o de bloqueio repetido. */
export function podeSerPico(c: Pick<ChamadoDaEquipe, 'kind' | 'origem' | 'motivosDaPrioridade'>): boolean {
  return c.kind === 'oco' && c.origem === 'sinal_automatico' && !(c.motivosDaPrioridade ?? []).some((m) => /bloqueio/i.test(m))
}

/**
 * OCO DE PICO (ORY-146), no cartão de abertura: POR QUE a IA passou para humano
 * (ou falhou) — os motivos agrupados com a contagem e "esperado" ou "revisar",
 * quantos turnos e conversas a janela teve e a dica de feriado e fim de semana.
 * Só números: a evidência não guarda o que o contato escreveu nem a resposta da
 * IA (revisão de privacidade de 01/12) — para ler uma conversa, o acesso auditado.
 * A leitura fica registrada: só sai no clique em "Ver os motivos do pico".
 */
export function PorQuePassouParaHumano({ leitura, onLer }: { leitura: LeituraDoPico; onLer: () => void }) {
  if (leitura.fase === 'nao_lida' || leitura.fase === 'lendo' || leitura.fase === 'erro') {
    return (
      <BlocoDoCartao rotulo="Por que o alerta disparou">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button size="sm" variant="secondary" onClick={onLer} loading={leitura.fase === 'lendo'}>
            {leitura.fase === 'erro' ? 'Tentar de novo' : 'Ver os motivos do pico'}
          </Button>
          <span className="text-[11.5px] text-surface-500 flex items-center gap-1">
            <Lock className="w-3 h-3" aria-hidden />Só contagens · a leitura fica registrada
          </span>
        </div>
        {leitura.fase === 'erro' && <p className="text-[12px] text-danger" role="alert">{leitura.erro}</p>}
      </BlocoDoCartao>
    )
  }
  const pico = picoDaEvidencia(leitura.e)
  if (!pico || !pico.motivos.length) {
    return (
      <BlocoDoCartao rotulo="Por que o alerta disparou">
        <p className="text-[12.5px] text-surface-300">Este alerta não traz os motivos agrupados. Os dados estão na aba Evidência.</p>
      </BlocoDoCartao>
    )
  }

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
