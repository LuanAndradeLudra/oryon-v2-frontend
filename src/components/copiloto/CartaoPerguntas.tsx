// ─── Cartão de perguntas (ORY-198) ───────────────────────────────────────────
//
// Uma pergunta por vez, com as abas no topo (✓ nas respondidas) e a revisão antes de enviar; as
// opções numeradas, com a descrição embaixo; "Outra resposta" abre o campo ali mesmo; escolha única
// avança sozinha. "Pode seguir" manda o Copiloto usar as recomendadas. Na entrevista, "Já dá, pode
// montar". No fecho ("O que entendi"), confirmar ou corrigir. Porte de `cartaoPergunta` do laboratório.

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import type { PerguntaNaTela } from './estado'

export interface RespostaDoCartao {
  acao: 'responder' | 'seguir' | 'parar' | 'confirmar' | 'corrigir'
  respostas?: Array<{ escolhas: number[]; livre?: string }>
  texto?: string
}

export function CartaoPerguntas({ p, aoResponder }: { p: PerguntaNaTela; aoResponder: (r: RespostaDoCartao) => Promise<void> }) {
  const fecho = p.entendi.length > 0
  const titulo = fecho ? 'O que entendi' : p.rodada ? `Entrevista · rodada ${p.rodada.n}${p.rodada.nome ? `: ${p.rodada.nome}` : ''}` : 'Antes de começar'
  const [passo, setPasso] = useState(0)
  const [escolhas, setEscolhas] = useState<number[][]>(() => p.perguntas.map(() => []))
  const [livres, setLivres] = useState<string[]>(() => p.perguntas.map(() => ''))
  const [outraAberta, setOutraAberta] = useState<boolean[]>(() => p.perguntas.map(() => false))
  const [corrigindo, setCorrigindo] = useState(false)
  const [correcao, setCorrecao] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (r: RespostaDoCartao) => {
    if (enviando) return
    setEnviando(true)
    try {
      await aoResponder(r)
    } finally {
      setEnviando(false)
    }
  }

  if (p.respondida) {
    return (
      <section aria-label={`Perguntas: ${titulo}`} className="rounded-xl border border-surface-700 bg-surface-900 px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-surface-400">{titulo}</p>
        <p className="mt-1 text-sm text-surface-200">{p.respondida.resumo}</p>
      </section>
    )
  }

  const cabecalho = (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-surface-300">{titulo}</span>
        {!fecho && <span className="text-xs text-surface-400">Nada foi feito ainda</span>}
      </div>
      {p.motivo && <p className="text-sm text-surface-300">{p.motivo}</p>}
    </div>
  )

  if (fecho) {
    return (
      <section aria-label={`Perguntas: ${titulo}`} className="space-y-3 rounded-xl border border-surface-700 bg-surface-900 p-4">
        {cabecalho}
        <ul className="list-disc space-y-1 pl-5 text-sm text-surface-100">{p.entendi.map((x, i) => <li key={i}>{x}</li>)}</ul>
        {corrigindo ? (
          <div className="space-y-2">
            <label htmlFor={`corrigir-${p.id}`} className="block text-xs text-surface-300">O que corrigir?</label>
            <textarea id={`corrigir-${p.id}`} rows={2} value={correcao} onChange={(e) => setCorrecao(e.target.value)} className="w-full rounded-md border border-surface-700 bg-surface-950 p-2 text-sm text-surface-100" />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setCorrigindo(false)} disabled={enviando}>Voltar</Button>
              <Button variant="primary" size="sm" disabled={enviando || !correcao.trim()} onClick={() => enviar({ acao: 'corrigir', texto: correcao.trim() })}>Enviar correção</Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="neutral" size="sm" onClick={() => setCorrigindo(true)} disabled={enviando}>Corrigir</Button>
            <Button variant="primary" size="sm" onClick={() => enviar({ acao: 'confirmar' })} disabled={enviando}>Está certo, pode montar</Button>
          </div>
        )}
      </section>
    )
  }

  const total = p.perguntas.length
  const respondida = (i: number) => escolhas[i].length > 0 || livres[i].trim().length > 0
  const revisando = passo >= total
  const q = p.perguntas[Math.min(passo, total - 1)]

  const escolher = (i: number, k: number) => {
    setEscolhas((atual) => {
      const n = atual.map((x) => x.slice())
      if (p.perguntas[i].varias) n[i] = n[i].includes(k) ? n[i].filter((x) => x !== k) : [...n[i], k]
      else n[i] = [k]
      return n
    })
    // Escolha única avança sozinha.
    if (!p.perguntas[i].varias) setPasso(i + 1)
  }

  return (
    <section aria-label={`Perguntas: ${titulo}`} className="space-y-3 rounded-xl border border-surface-700 bg-surface-900 p-4">
      {cabecalho}
      {total > 1 || revisando ? (
        <div role="tablist" aria-label="Perguntas" className="flex flex-wrap gap-1">
          {p.perguntas.map((x, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={passo === i}
              onClick={() => setPasso(i)}
              className={cn('rounded-md px-2 py-1 text-xs', passo === i ? 'bg-surface-700 text-surface-50' : 'text-surface-300 hover:bg-surface-800')}
            >
              {respondida(i) ? '✓ ' : ''}{x.rotulo || `Pergunta ${i + 1}`}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={revisando} onClick={() => setPasso(total)} className={cn('rounded-md px-2 py-1 text-xs', revisando ? 'bg-surface-700 text-surface-50' : 'text-surface-300 hover:bg-surface-800')}>
            Revisar
          </button>
        </div>
      ) : null}

      {revisando ? (
        <ul className="space-y-1 text-sm">
          {p.perguntas.map((x, i) => (
            <li key={i}>
              <span className="text-surface-400">{x.pergunta} </span>
              <span className="text-surface-100">
                {[...escolhas[i].map((k) => x.opcoes[k]?.texto), ...(livres[i].trim() ? [`"${livres[i].trim()}"`] : [])].filter(Boolean).join(', ') || 'a recomendada'}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-surface-50">{q.pergunta}{q.varias ? ' (pode marcar mais de uma)' : ''}</legend>
          <ol className="space-y-1">
            {q.opcoes.map((o, k) => {
              const marcada = escolhas[passo].includes(k)
              return (
                <li key={k}>
                  <button
                    type="button"
                    aria-pressed={marcada}
                    onClick={() => escolher(passo, k)}
                    className={cn('flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left', marcada ? 'border-[var(--color-brand-500)] bg-surface-800' : 'border-surface-700 hover:bg-surface-800')}
                  >
                    <span className="mt-0.5 w-4 shrink-0 text-xs text-surface-400">{k + 1}</span>
                    <span className="min-w-0">
                      <span className="block text-sm text-surface-100">{o.texto}{k === 0 ? <span className="ml-2 text-xs text-surface-400">recomendada</span> : null}</span>
                      {o.detalhe && <span className="block text-xs text-surface-400">{o.detalhe}</span>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          {outraAberta[passo] ? (
            <textarea
              aria-label="Outra resposta"
              rows={2}
              value={livres[passo]}
              onChange={(e) => setLivres((l) => l.map((x, i) => (i === passo ? e.target.value : x)))}
              className="w-full rounded-md border border-surface-700 bg-surface-950 p-2 text-sm text-surface-100"
            />
          ) : (
            <button type="button" className="text-xs text-surface-300 underline-offset-2 hover:underline" onClick={() => setOutraAberta((a) => a.map((x, i) => (i === passo ? true : x)))}>
              Outra resposta
            </button>
          )}
        </fieldset>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => enviar({ acao: 'seguir' })} disabled={enviando}>Pode seguir</Button>
          {p.entrevista && <Button variant="ghost" size="sm" onClick={() => enviar({ acao: 'parar' })} disabled={enviando}>Já dá, pode montar</Button>}
        </div>
        {revisando || total === 1 ? (
          <Button
            variant="primary"
            size="sm"
            disabled={enviando}
            onClick={() => enviar({ acao: 'responder', respostas: p.perguntas.map((_, i) => ({ escolhas: escolhas[i], ...(livres[i].trim() ? { livre: livres[i].trim() } : {}) })) })}
          >
            Enviar respostas
          </Button>
        ) : (
          <Button variant="neutral" size="sm" onClick={() => setPasso(passo + 1)}>Próxima</Button>
        )}
      </div>
    </section>
  )
}
