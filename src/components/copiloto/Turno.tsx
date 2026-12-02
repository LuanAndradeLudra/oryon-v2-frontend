// ─── Um pedido e o que o Copiloto fez (ORY-198) ──────────────────────────────

import { useState } from 'react'
import { Banner } from '@/components/ui/Banner'
import { cn } from '@/lib/utils'
import { CartaoAprovacao, RevisaoEmLote } from './CartaoAprovacao'
import { CartaoPerguntas, type RespostaDoCartao } from './CartaoPerguntas'
import { fontesDoTurno, separarResposta, type ItemDaTrilha, type TurnoNaTela } from './estado'
import { EscritaSuave } from './TextoRico'

const MARCA_DO_PLANO = { feito: '✓', fazendo: '●', pendente: '○' } as const
const NOME_DO_PLANO = { feito: 'feito', fazendo: 'fazendo agora', pendente: 'a fazer' } as const

function Plano({ etapas }: { etapas: TurnoNaTela['plano'] }) {
  if (!etapas.length) return null
  return (
    <ol aria-label="Plano" className="space-y-1 rounded-lg border border-surface-700 bg-surface-900 px-3 py-2 text-sm">
      {etapas.map((e, i) => (
        <li key={i} className={cn('flex gap-2', e.estado === 'feito' ? 'text-surface-400' : e.estado === 'fazendo' ? 'text-surface-50' : 'text-surface-300')}>
          <span aria-hidden="true" className={cn('w-4 shrink-0 text-center', e.estado === 'fazendo' && 'text-[var(--color-brand-500)]')}>{MARCA_DO_PLANO[e.estado]}</span>
          <span><span className="sr-only">{NOME_DO_PLANO[e.estado]}: </span>{e.texto}</span>
        </li>
      ))}
    </ol>
  )
}

function LinhaDaTrilha({ x }: { x: ItemDaTrilha }) {
  if (x.tipo === 'revisao') return null
  if (x.tipo === 'aviso') return <li className="text-sm text-[var(--color-warning)]">{x.texto}</li>
  if (x.tipo === 'mensagem') return <li className="text-sm italic text-surface-300">{x.texto}</li>
  if (x.tipo === 'passo') return <li className="text-xs text-surface-400">{x.texto}</li>
  return (
    <li className={cn('flex gap-2', x.menor ? 'text-xs text-surface-500' : 'text-sm text-surface-300', x.erro && 'text-[var(--color-danger)]')}>
      <span aria-hidden="true">·</span>
      <span>{x.texto}{x.erro ? ' (não deu certo)' : ''}</span>
    </li>
  )
}

export interface AcoesDoTurno {
  decidir: (acaoId: string, aprovar: boolean, motivo?: string) => Promise<void>
  responder: (perguntaId: string, r: RespostaDoCartao) => Promise<void>
  avaliar: (seq: number, nota: 'boa' | 'ruim') => Promise<void>
}

export function Turno({ t, ultimo, aoVivoDesde, avaliacoes, acoes }: {
  t: TurnoNaTela
  ultimo: boolean
  aoVivoDesde: number
  avaliacoes: Record<number, 'boa' | 'ruim'>
  acoes: AcoesDoTurno
}) {
  const { trilha, resposta } = separarResposta(t)
  const fontes = fontesDoTurno(t)
  const emAndamento = !t.fim
  const [trilhaAberta, setTrilhaAberta] = useState(false)
  const mostrarTrilha = emAndamento || trilhaAberta
  const abertas = t.aprovacoes.filter((a) => a.estado === 'aberta')
  const emLote = abertas.filter((a) => !a.critica)
  const usarLote = emLote.length >= 3
  const ultimaResposta = resposta[resposta.length - 1]
  const nota = ultimaResposta ? avaliacoes[ultimaResposta.seq] : undefined

  return (
    <article className="space-y-3" aria-label={`Pedido: ${t.pedido}`}>
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-surface-800 px-4 py-2 text-sm text-surface-50">{t.pedido}</div>

      <Plano etapas={t.plano} />

      {trilha.length > 0 && (
        <div>
          {!emAndamento && (
            <button type="button" className="text-xs text-surface-400 hover:text-surface-200" aria-expanded={trilhaAberta} onClick={() => setTrilhaAberta((a) => !a)}>
              {trilhaAberta ? 'Esconder o que fiz' : `Ver o que fiz (${trilha.filter((x) => x.tipo === 'etapa').length} passos)`}
            </button>
          )}
          {mostrarTrilha && <ul className="mt-1 space-y-1 border-l border-surface-700 pl-3" aria-label="O que o Copiloto fez" aria-live={ultimo ? 'polite' : undefined}>{trilha.map((x) => <LinhaDaTrilha key={x.seq} x={x} />)}</ul>}
        </div>
      )}

      {t.perguntas.map((p) => <CartaoPerguntas key={p.id} p={p} aoResponder={(r) => acoes.responder(p.id, r)} />)}

      {usarLote && <RevisaoEmLote abertas={emLote} aoDecidir={(id, aprovar) => acoes.decidir(id, aprovar)} />}
      {t.aprovacoes
        .filter((a) => !(usarLote && a.estado === 'aberta' && !a.critica))
        .map((a) => <CartaoAprovacao key={a.acaoId} a={a} aoDecidir={(aprovar, motivo) => acoes.decidir(a.acaoId, aprovar, motivo)} />)}

      {resposta.map((m) => <EscritaSuave key={m.seq} texto={m.texto} aoVivo={m.seq >= aoVivoDesde} />)}

      {t.propostas.map((p) => (
        <p key={p.id} className="text-xs text-surface-400">Propus para a memória da conta: “{p.texto}”. A gestão decide em Pendências.</p>
      ))}

      {t.fim?.aviso && <Banner variant="warning">{t.fim.aviso}</Banner>}

      {!emAndamento && ultimaResposta && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-800 pt-2">
          {fontes.length > 0 ? (
            <p className="text-xs text-surface-400"><span className="font-medium text-surface-300">De onde vieram os dados:</span> {fontes.join(', ')}.</p>
          ) : <span />}
          <div className="flex items-center gap-1" role="group" aria-label="Avaliar esta resposta">
            {nota ? (
              <span className="text-xs text-surface-400">{nota === 'boa' ? 'Obrigado!' : 'Obrigado, vou usar isso para melhorar.'}</span>
            ) : (
              <>
                <button type="button" aria-label="Resposta boa" className="rounded-md px-2 py-1 text-sm hover:bg-surface-800" onClick={() => acoes.avaliar(ultimaResposta.seq, 'boa')}>👍</button>
                <button type="button" aria-label="Resposta ruim" className="rounded-md px-2 py-1 text-sm hover:bg-surface-800" onClick={() => acoes.avaliar(ultimaResposta.seq, 'ruim')}>👎</button>
              </>
            )}
          </div>
        </div>
      )}
    </article>
  )
}
