// ─── "Fazer como tarefa" (onda 5, §4) ────────────────────────────────────────
//
// Trabalho longo vira tarefa só quando a pessoa pede: pelo "+" da caixa, ou no "Continuar como tarefa" de um
// pedido que parou no limite de consultas ou de tempo. Antes de começar, a tela mostra o que costuma custar e o
// teto da tarefa, em % da franquia do mês; o pedido sai com o teto que a pessoa viu (`aceitouPct`).

import type { EstadoDaFranquia } from './api'
import { ModalC5 } from './Camada'
import { pctLegivel } from './consumo'

/** Quanto tempo, no máximo, uma tarefa trabalha quando o gateway não diz (o dele é `COPILOTO_TAREFA_MINUTOS`, 13). */
const MINUTOS_DA_TAREFA = 13

const ehNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/** O que a confirmação mostra; `tetoPct` nulo: o gateway não disse o teto, e a tarefa não começa sem ele. */
export function resumoDaTarefa(f: EstadoDaFranquia | null, tetoNovoPct?: number | null): { tetoPct: number | null; tipicoPct: number | null; restantePct: number | null } {
  return {
    // O teto que o gateway acabou de dizer (409 `custo_mudou`) vale mais que o da franquia lida antes.
    tetoPct: ehNumero(tetoNovoPct) ? tetoNovoPct : ehNumero(f?.tarefaPct) ? f.tarefaPct : null,
    tipicoPct: ehNumero(f?.tipicoPct?.analise) ? f.tipicoPct.analise : null,
    restantePct: typeof f?.restantePct === 'number' ? f.restantePct : null,
  }
}

export function ConfirmarTarefa({ aberta, pedido, franquia, tetoNovoPct = null, aoConfirmar, aoFechar }: {
  aberta: boolean
  /** O texto que vai virar tarefa (a caixa ou o "continue de onde parou"). */
  pedido: string
  franquia: EstadoDaFranquia | null
  /** O custo mudou entre a confirmação e o pedido: o teto novo, que a pessoa precisa confirmar de novo. */
  tetoNovoPct?: number | null
  aoConfirmar: (aceitouPct: number) => void
  aoFechar: () => void
}) {
  const { tetoPct, tipicoPct, restantePct } = resumoDaTarefa(franquia, tetoNovoPct)
  const passaDoQueResta = tetoPct !== null && restantePct !== null && tetoPct > restantePct
  return (
    <ModalC5 aberto={aberta} aoFechar={aoFechar} rotulo="Fazer como tarefa" tipo="confirma">
      <div className="c5-corpo">
        <h2>Fazer como tarefa?</h2>
        <p>
          A tarefa trabalha por mais tempo, até {ehNumero(franquia?.tarefaMinutos) ? Math.round(franquia.tarefaMinutos) : MINUTOS_DA_TAREFA} minutos, e avisa quando terminar. Só uma por vez.
          {pedido.trim() && <> Pedido: “<bdi>{pedido.trim().length > 140 ? `${pedido.trim().slice(0, 140)}…` : pedido.trim()}</bdi>”.</>}
        </p>
        {tetoNovoPct !== null && <p role="status"><b>O custo da tarefa mudou desde a última vez.</b> Confirme de novo para começar.</p>}
        {tetoPct !== null ? (
          <p>
            {tipicoPct !== null && <>Uma análise costuma usar cerca de {pctLegivel(tipicoPct)} da franquia do mês. </>}
            Esta tarefa para em {pctLegivel(tetoPct)} da franquia, no máximo.
            {restantePct !== null && <> Ainda restam {pctLegivel(restantePct)} neste mês.</>}
          </p>
        ) : (
          <p>Não consegui ver agora quanto da franquia uma tarefa pode usar. Tente de novo em instantes.</p>
        )}
        {passaDoQueResta && <p>O teto passa do que resta da franquia: a tarefa pode parar antes de terminar.</p>}
      </div>
      <div className="c5-pe">
        <button type="button" className="c5-bt-sec" onClick={aoFechar}>Agora não</button>
        <button type="button" className="c5-bt-pri" autoFocus disabled={tetoPct === null} onClick={() => { if (tetoPct !== null) aoConfirmar(tetoPct) }}>Começar a tarefa</button>
      </div>
    </ModalC5>
  )
}
