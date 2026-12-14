// Início: "O que importa agora". O briefing é montado na hora com dados reais (fila, IA, negócios
// parados, mês, metas); "Fixar" leva qualquer bloco para o topo; "Pergunte ou peça uma visão" escolhe
// uma receita por palavras-chave (sem IA nesta prévia) e monta a visão com a mesma animação.

import { useMemo, useState, type FormEvent } from 'react'
import { Pin, PinOff, RotateCw, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { ProvedorDeAprovacao } from '../AprovacaoDaPrevia'
import { useFixados } from '../fixados'
import { escolherReceita } from '../regras'
import { SUGESTOES_DO_INICIO, receitaBriefing, receitaDoInicio } from '../receitas'
import { Visao } from '../Visao'
import type { Bloco, OryonView } from '../tipos'

function BotaoFixar({ fixado, onClick }: { fixado: boolean; onClick: () => void }) {
  const Icone = fixado ? PinOff : Pin
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={fixado}
      className={cn(
        'inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 text-[11px] font-medium transition-colors',
        fixado ? 'text-accent-dark bg-[var(--sel)]' : 'text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)]',
      )}
    >
      <Icone className="w-3.5 h-3.5" aria-hidden />
      {fixado ? 'Desfixar' : 'Fixar'}
    </button>
  )
}

export function BriefingDoInicio() {
  const { fixados, fixado, alternar } = useFixados()
  const [rodada, setRodada] = useState(0)
  const briefing = useMemo(() => ({ ...receitaBriefing(), id: `briefing:${rodada}` }), [rodada])
  const visaoDosFixados = useMemo<OryonView>(() => ({
    id: 'fixados', titulo: 'Fixados por você', receita: 'fixados', layout: 'grade', parametros: {}, blocos: fixados, versao: 1,
  }), [fixados])
  const [pedido, setPedido] = useState('')
  const [pedida, setPedida] = useState<OryonView | null>(null)
  const [semReceita, setSemReceita] = useState<string | null>(null)

  const acoes = (b: Bloco) => <BotaoFixar fixado={fixado(b)} onClick={() => alternar(b)} />

  const montar = (texto: string) => {
    const t = texto.trim()
    if (!t) return
    const receita = escolherReceita(t)
    if (!receita) { setPedida(null); setSemReceita(t); return }
    setSemReceita(null)
    setPedida(receitaDoInicio(receita, t))
  }
  const enviar = (e: FormEvent) => { e.preventDefault(); montar(pedido) }

  return (
    <ProvedorDeAprovacao>
      <section aria-labelledby="genui-briefing" className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <h2 id="genui-briefing" className="text-[15px] font-semibold text-surface-100">O que importa agora</h2>
            <p className="text-xs text-surface-400 mt-0.5">Montado agora com os dados da sua conta. Prévia: nenhuma ação é executada.</p>
          </div>
          <Button variant="ghost" size="sm" leftIcon={<RotateCw className="w-3.5 h-3.5" />} onClick={() => setRodada((r) => r + 1)}>Atualizar</Button>
        </div>

        <form onSubmit={enviar} className="flex flex-col gap-2">
          <label htmlFor="genui-pedido" className="sr-only">Pergunte ou peça uma visão</label>
          <div className="flex gap-2">
            <input
              id="genui-pedido"
              value={pedido}
              onChange={(e) => setPedido(e.target.value)}
              placeholder="Pergunte ou peça uma visão. Ex.: “mostre o funil e os parados”"
              className="flex-1 min-w-0 h-9 rounded-[6px] border border-[var(--bd2)] bg-surface-900 px-3 text-[13px] text-surface-100 placeholder:text-surface-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-btn-primary-bg)]"
            />
            <Button type="submit" disabled={!pedido.trim()}>Montar</Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SUGESTOES_DO_INICIO.map((s) => (
              <button
                key={s.receita}
                type="button"
                onClick={() => { setPedido(s.pedido); montar(s.pedido) }}
                className="rounded-full border border-surface-700 px-2.5 py-1 text-xs text-surface-300 hover:bg-[var(--sel)] hover:text-surface-100"
              >
                {s.pedido}
              </button>
            ))}
          </div>
        </form>

        {semReceita && (
          <p className="text-[13px] text-surface-400" role="status">
            Nesta prévia ainda não sei montar “{semReceita}”. Na versão final, o Copiloto compõe essa visão; aqui, tente uma das sugestões acima.
          </p>
        )}

        {pedida && (
          <div className="rounded-[12px] border border-surface-700 p-3 flex flex-col gap-3" aria-live="polite">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[13px] font-semibold text-surface-100 truncate">{pedida.titulo}</h3>
                <p className="text-[11px] text-surface-400">Receita “{pedida.receita}”, escolhida pelas palavras do pedido, sem IA</p>
              </div>
              <button type="button" onClick={() => setPedida(null)} aria-label="Fechar a visão" className="p-1 rounded-[6px] text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <Visao key={pedida.id} visao={pedida} acoesDoBloco={acoes} />
          </div>
        )}

        {!!fixados.length && (
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold text-surface-400">Fixados por você</h3>
            <Visao visao={visaoDosFixados} acoesDoBloco={acoes} />
          </div>
        )}

        <Visao key={briefing.id} visao={briefing} acoesDoBloco={acoes} />
      </section>
    </ProvedorDeAprovacao>
  )
}
