// ─── Útil ou não útil: o que aparece (as regras estão em useAvaliacao.ts) ────

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import type { MotivoDaAvaliacao } from './api'
import { IconeC5 } from './IconesDoCopiloto'
import type { AvaliacaoDaResposta } from './useAvaliacao'

const MOTIVOS: Array<[MotivoDaAvaliacao, string]> = [
  ['numero_errado', 'Número errado'],
  ['nao_respondeu', 'Não respondeu o que pedi'],
  ['dificil_de_entender', 'Difícil de entender'],
  ['outro', 'Outro motivo'],
]
/** O mesmo limite do gateway. */
const MAIOR_COMENTARIO = 1_000

/** Na linha de ações da resposta. Ao fechar a pergunta do motivo, o foco volta ao "Não útil". */
export function BotoesDeAvaliacao({ av }: { av: AvaliacaoDaResposta }) {
  const naoUtil = useRef<HTMLButtonElement>(null)
  const perguntava = useRef(false)
  useEffect(() => {
    if (perguntava.current && !av.perguntando) naoUtil.current?.focus()
    perguntava.current = av.perguntando
  }, [av.perguntando])
  return (
    <>
      <button type="button" className="c5-icbt c5-util" aria-pressed={av.nota === 'boa'} aria-disabled={av.enviando} onClick={() => void av.marcarUtil()} aria-label="Resposta útil" title="Útil"><IconeC5 nome="util" tamanho={16} /></button>
      <button ref={naoUtil} type="button" className="c5-icbt c5-util" aria-pressed={av.nota === 'ruim'} aria-disabled={av.enviando} onClick={() => void av.marcarNaoUtil()} aria-label="Resposta não foi útil" title="Não foi útil"><span style={{ display: 'inline-grid', transform: 'scaleY(-1)' }}><IconeC5 nome="util" tamanho={16} /></span></button>
    </>
  )
}

/** Embaixo da linha de ações, depois que o "Não útil" foi gravado. */
export function PerguntaDoMotivo({ av }: { av: AvaliacaoDaResposta }) {
  const [motivo, setMotivo] = useState<MotivoDaAvaliacao | null>(null)
  const [comentario, setComentario] = useState('')
  const primeiro = useRef<HTMLInputElement>(null)
  useEffect(() => primeiro.current?.focus(), [])
  const texto = comentario.trim()
  return (
    <form
      className="c5-motivo c5-entra"
      onSubmit={(e) => { e.preventDefault(); void av.enviarMotivo({ ...(motivo ? { motivo } : {}), ...(texto ? { comentario: texto } : {}) }) }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); av.fecharPergunta() } }}
    >
      <fieldset>
        <legend>O que não ajudou?</legend>
        <div className="c5-ops">
          {MOTIVOS.map(([valor, nome], i) => (
            <label key={valor} className="c5-op"><input ref={i === 0 ? primeiro : undefined} type="radio" name="motivo" className="sr-only" checked={motivo === valor} onChange={() => setMotivo(valor)} />{nome}</label>
          ))}
        </div>
      </fieldset>
      <label className="c5-motivo-mais">Quer contar mais? (opcional, sem dados de pacientes)
        <textarea rows={2} maxLength={MAIOR_COMENTARIO} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </label>
      <div className="c5-acoes-d">
        <button type="submit" className={cn('c5-bt-pri', av.enviando && 'c5-carregando')} disabled={av.enviando || (!motivo && !texto)}>Enviar</button>
        <button type="button" className="c5-bt-sec" onClick={av.fecharPergunta}>Agora não</button>
      </div>
    </form>
  )
}
