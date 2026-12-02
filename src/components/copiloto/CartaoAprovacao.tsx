// ─── Cartões de aprovação (ORY-198) ──────────────────────────────────────────
//
// Uma mudança que o Copiloto quer fazer e que precisa da pessoa: o nome da ação em português, o risco,
// os campos legíveis, o alerta de conteúdo de fora e o da conferência de origem. Nada é feito antes da
// decisão. Quando várias esperam ao mesmo tempo (um plano com muitas ações), a revisão em lote.

import { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Banner } from '@/components/ui/Banner'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { camposLegiveis, nomeDaAcao, RISCO_EM_PORTUGUES, type AprovacaoNaTela } from './estado'

const varianteDoRisco = (a: Pick<AprovacaoNaTela, 'risco' | 'critica'>) =>
  a.critica || a.risco === 'high' || a.risco === 'critical' ? 'danger' : a.risco === 'medium' ? 'pending' : 'default'

export function SeloDeRisco({ a }: { a: Pick<AprovacaoNaTela, 'risco' | 'critica'> }) {
  return <Badge variant={varianteDoRisco(a)}>risco {RISCO_EM_PORTUGUES[a.risco] ?? a.risco}</Badge>
}

function Alertas({ a }: { a: AprovacaoNaTela }) {
  return (
    <>
      {a.contaminada && (
        <Banner variant="warning">Li conteúdo de fora nesta conversa (mensagens de clientes), então preciso da sua confirmação.</Banner>
      )}
      {a.semOrigem.length > 0 && (
        <Banner variant="warning">
          Confira antes de aprovar: {a.semOrigem.map((f) => `"${f.bruto}"`).join(', ')} não aparece em nenhum dado da conta nem no que você pediu. Fui eu que escolhi.
        </Banner>
      )}
    </>
  )
}

const FIM: Record<AprovacaoNaTela['estado'], string> = {
  aberta: '',
  aprovada: 'Aprovada por você',
  recusada: 'Recusada por você',
  expirada: 'Não foi decidida (o trabalho parou)',
}

export function CartaoAprovacao({ a, aoDecidir }: { a: AprovacaoNaTela; aoDecidir: (aprovar: boolean, motivo?: string) => Promise<void> }) {
  const [enviando, setEnviando] = useState(false)
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const campos = camposLegiveis(a.entrada)
  const decidir = async (aprovar: boolean) => {
    setEnviando(true)
    try {
      await aoDecidir(aprovar, aprovar ? undefined : motivo.trim() || undefined)
    } finally {
      setEnviando(false)
    }
  }
  const aberta = a.estado === 'aberta'
  return (
    <section
      aria-label={`${a.critica ? 'Confirmação' : 'Aprovação'}: ${nomeDaAcao(a.nome)}`}
      className={cn('space-y-3 rounded-xl border bg-surface-900 p-4', a.critica ? 'border-[var(--color-danger)]' : 'border-surface-700', !aberta && 'opacity-80')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-surface-300">
          {a.critica ? 'Precisa da sua confirmação' : 'Precisa da sua aprovação'}
        </span>
        <SeloDeRisco a={a} />
      </div>
      <h4 className="text-sm font-semibold text-surface-50">{nomeDaAcao(a.nome)}</h4>
      {aberta && <p className="text-xs text-surface-400">Nada foi feito ainda.</p>}
      {campos.length > 0 && (
        <dl className="grid grid-cols-[minmax(0,auto)_1fr] gap-x-3 gap-y-1 text-sm">
          {campos.map((c) => (
            <div key={c.rotulo} className="contents">
              <dt className="text-surface-400">{c.rotulo}</dt>
              <dd className="min-w-0 break-words text-surface-100">{c.valor}</dd>
            </div>
          ))}
        </dl>
      )}
      <Alertas a={a} />
      <details className="text-xs text-surface-400">
        <summary className="cursor-pointer select-none">Ver detalhes</summary>
        <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-surface-950 p-2 text-surface-300">{JSON.stringify(a.entrada, null, 2)}</pre>
      </details>
      {aberta ? (
        recusando ? (
          <div className="space-y-2">
            <label className="block text-xs text-surface-300" htmlFor={`motivo-${a.acaoId}`}>O que ajustar? (opcional)</label>
            <textarea
              id={`motivo-${a.acaoId}`}
              className="w-full rounded-md border border-surface-700 bg-surface-950 p-2 text-sm text-surface-100"
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setRecusando(false)} disabled={enviando}>Voltar</Button>
              <Button variant="danger" size="sm" onClick={() => decidir(false)} disabled={enviando}>Recusar</Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="neutral" size="sm" onClick={() => setRecusando(true)} disabled={enviando}>Recusar</Button>
            <Button variant="primary" size="sm" onClick={() => decidir(true)} disabled={enviando}>{a.critica ? 'Confirmar' : 'Aprovar'}</Button>
          </div>
        )
      ) : (
        <p className="text-xs font-medium text-surface-300">{FIM[a.estado]}</p>
      )}
    </section>
  )
}

/** Várias mudanças esperando ao mesmo tempo: marcar as que valem e decidir de uma vez. */
export function RevisaoEmLote({ abertas, aoDecidir }: { abertas: AprovacaoNaTela[]; aoDecidir: (acaoId: string, aprovar: boolean) => Promise<void> }) {
  // A ação crítica nunca vai em lote: cada uma tem o próprio cartão.
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(abertas.map((a) => a.acaoId)))
  const [enviando, setEnviando] = useState(false)
  const alternar = (id: string) => setMarcadas((m) => {
    const n = new Set(m)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })
  const enviar = async () => {
    setEnviando(true)
    try {
      for (const a of abertas) await aoDecidir(a.acaoId, marcadas.has(a.acaoId))
    } finally {
      setEnviando(false)
    }
  }
  return (
    <section aria-label="Revisão em lote" className="space-y-3 rounded-xl border border-surface-700 bg-surface-900 p-4">
      <div>
        <h4 className="text-sm font-semibold text-surface-50">{abertas.length} mudanças esperam a sua aprovação</h4>
        <p className="text-xs text-surface-400">Nada foi feito ainda. Desmarque o que não deve acontecer.</p>
      </div>
      <ul className="space-y-2">
        {abertas.map((a) => (
          <li key={a.acaoId} className="rounded-lg border border-surface-700 bg-surface-950 p-3">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1" checked={marcadas.has(a.acaoId)} onChange={() => alternar(a.acaoId)} />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-surface-100">{nomeDaAcao(a.nome)}</span>
                  <SeloDeRisco a={a} />
                </span>
                <span className="block text-xs text-surface-400">{camposLegiveis(a.entrada).map((c) => `${c.rotulo}: ${c.valor}`).join(' · ')}</span>
                {a.semOrigem.length > 0 && (
                  <span className="block text-xs text-[var(--color-warning)]">Confira: {a.semOrigem.map((f) => `"${f.bruto}"`).join(', ')} não veio de nenhum dado.</span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-surface-400">{marcadas.size} de {abertas.length} marcadas</span>
        <Button variant="primary" size="sm" onClick={enviar} disabled={enviando}>
          {marcadas.size === abertas.length ? 'Aprovar todas' : marcadas.size ? `Aprovar ${marcadas.size} e recusar o resto` : 'Recusar todas'}
        </Button>
      </div>
    </section>
  )
}
