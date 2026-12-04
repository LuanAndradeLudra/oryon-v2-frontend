// ─── O que o Copiloto está fazendo (visual v5) ───────────────────────────────
//
// Uma linha com a marca: trabalhando, a etapa atual em brilho e as etapas abertas embaixo; no fim,
// vira o recibo recolhido ("Concluído · N etapas · 14 s ▾"), que a pessoa abre se quiser. Etapa com
// erro em vermelho; as que não chegaram a rodar ficam apagadas. Aviso e revisão aparecem sempre.

import { useEffect, useId, useState } from 'react'
import { cn } from '@/lib/utils'
import { duracao, type EtapaDoPlano, type ItemDaTrilha } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'

function useAgora(ativo: boolean) {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    if (!ativo) return
    const t = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [ativo])
  return agora
}

function Ponto({ estado }: { estado: 'feito' | 'agora' | 'erro' | 'nao-feito' | 'pendente' }) {
  return <span className="c5-p" aria-hidden="true">{estado === 'feito' ? <IconeC5 nome="check" tamanho={14} /> : estado === 'erro' ? <IconeC5 nome="fechar" tamanho={14} /> : <i />}</span>
}

export function Atividade({ plano, trilha, emAndamento, suaVez, inicioEm, fimEm, motivoDoFim, aoVivo }: {
  plano: EtapaDoPlano[]
  trilha: ItemDaTrilha[]
  emAndamento: boolean
  /** Pergunta ou aprovação aberta: a marca fica âmbar e a linha diz que espera a pessoa. */
  suaVez: boolean
  inicioEm: string
  fimEm: string | null
  motivoDoFim: string | null
  aoVivo: boolean
}) {
  const [aberto, setAberto] = useState<boolean | null>(null)
  const idCorpo = useId()
  const agora = useAgora(emAndamento)
  if (!plano.length && !trilha.length && !emAndamento) return null

  const etapas = trilha.filter((x): x is Extract<ItemDaTrilha, { tipo: 'etapa' }> => x.tipo === 'etapa')
  const falhas = etapas.filter((x) => x.erro).length
  const inicio = new Date(inicioEm).getTime()
  const tempo = Number.isFinite(inicio) ? duracao((fimEm ? new Date(fimEm).getTime() : agora) - inicio) : ''
  const mostrar = aberto ?? (emAndamento || motivoDoFim === 'erro')
  const avisos = trilha.filter((x): x is Extract<ItemDaTrilha, { tipo: 'aviso' }> => x.tipo === 'aviso')
  const revisou = trilha.some((x) => x.tipo === 'revisao')
  const ultimaLinha = [...trilha].reverse().find((x): x is Extract<ItemDaTrilha, { tipo: 'etapa' | 'passo' }> => x.tipo === 'etapa' || x.tipo === 'passo')
  const atual = plano.find((e) => e.estado === 'fazendo')?.texto ?? ultimaLinha?.texto ?? 'Pensando'
  const n = etapas.length
  const nEtapas = `${n} ${n === 1 ? 'etapa' : 'etapas'}`
  const estadoDaMarca = emAndamento ? (suaVez ? 'espera' : 'vivo') : falhas || motivoDoFim === 'erro' ? 'erro' : 'parado'
  const titulo = emAndamento
    ? null
    : motivoDoFim === 'erro' ? <><b>Não consegui terminar</b>{n ? ` · ${nEtapas}` : ''}</>
      : motivoDoFim === 'interrupted' ? <><b>Parado</b> · depois de {nEtapas}</>
        : falhas ? <><b>Concluído com {falhas} {falhas === 1 ? 'falha' : 'falhas'}</b> · {nEtapas}</>
          : <><b>Concluído</b> · {nEtapas}</>

  return (
    <div className="c5-turno-ativ">
      <div className={cn('c5-atividade', mostrar && 'c5-aberta')}>
        <Marca estado={estadoDaMarca} />
        <span className="sr-only">{emAndamento ? 'Copiloto trabalhando:' : 'Copiloto:'}</span>
        {emAndamento ? (
          <button type="button" aria-expanded={mostrar} aria-controls={idCorpo} onClick={() => setAberto(!mostrar)}>
            {suaVez ? <span><b>Esperando a sua decisão</b></span> : <span className="c5-brilho">{atual}</span>}
            {tempo && <span>· {tempo}</span>}
          </button>
        ) : (
          <button type="button" aria-expanded={mostrar} aria-controls={idCorpo} onClick={() => setAberto(!mostrar)}>
            <span>{titulo}{tempo ? ` · ${tempo}` : ''}</span>
            <IconeC5 nome="chev" tamanho={14} className="c5-chev" />
          </button>
        )}
      </div>
      {(plano.length > 0 || trilha.some((x) => x.tipo === 'etapa' || x.tipo === 'passo' || x.tipo === 'mensagem')) && (
        <div id={idCorpo} className={cn('c5-etapas', !mostrar && 'c5-recolhida')}>
          <ul aria-label="O que o Copiloto fez" aria-live={aoVivo ? 'polite' : undefined}>
            {plano.map((e, i) => {
              const est = e.estado === 'feito' ? 'feito' : e.estado === 'fazendo' ? 'agora' : e.estado === 'nao_feito' ? 'nao-feito' : 'pendente'
              return <li key={`p${i}`} className={cn(est !== 'pendente' && `c5-${est}`)}><Ponto estado={est} /><span className="sr-only">{{ feito: 'feito', agora: 'fazendo agora', 'nao-feito': 'não feito', pendente: 'a fazer' }[est]}: </span>{e.texto}</li>
            })}
            {trilha.map((x) => {
              if (x.tipo === 'etapa') return <li key={x.seq} className={x.erro ? 'c5-erro' : 'c5-feito'}><Ponto estado={x.erro ? 'erro' : 'feito'} />{x.texto}{x.erro ? <span className="c5-fonte"> · não deu certo</span> : x.fonte ? <span className="c5-fonte"> · {x.fonte}</span> : null}</li>
              if (x.tipo === 'passo') return <li key={x.seq} className="c5-feito"><Ponto estado="feito" />{x.texto}</li>
              if (x.tipo === 'mensagem') return <li key={x.seq}><Ponto estado="pendente" /><span style={{ fontStyle: 'italic' }}>{x.texto}</span></li>
              return null
            })}
          </ul>
        </div>
      )}
      {avisos.map((a) => <div key={a.seq} className="c5-trilha-aviso c5-entra"><IconeC5 nome="espera" /><span>{a.texto}</span></div>)}
      {revisou && !emAndamento && <div className="c5-revisao"><IconeC5 nome="conferido" />Conferi os números de novo antes de responder.</div>}
    </div>
  )
}
