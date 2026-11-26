import { Fragment, useState, type ReactNode } from 'react'
import { AlertTriangle, Bot, ChevronDown, Lock, MessageSquare, Paperclip, StickyNote } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { showToast } from '@/hooks/useToast'
import { cn, getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe, EventoDaEquipe } from '@/types/support'
import { MensagensMarcadas } from '../SupportPieces'
import { linhasDoContexto } from '../contextoTecnico'
import { AtividadeRecenteDoChamado } from './AtividadeRecenteDoChamado'
import { classificacaoDe, perguntasDosFatos } from './tipoDoChamado'

const POR_ONDE: Record<string, string> = {
  inbox: 'pelo Inbox', app: 'pela página Suporte', whatsapp_suporte: 'pelo WhatsApp de suporte', sinal_automatico: 'por sinal automático',
}
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Eventos automáticos: agrupados em "+N" (a equipe abre se quiser). */
const AUTOMATICOS = new Set(['evidencia', 'aviso', 'acesso'])
/** Eventos em que alguém escreveu: avatar e cartão. */
const ESCRITOS = new Set(['comentario', 'nota', 'pergunta', 'resposta', 'retorno'])

/** Um item da linha do tempo: avatar à esquerda, trilho vertical, conteúdo à direita. */
function Item({ avatar, cabeca, children, ultimo }: { avatar: ReactNode; cabeca: ReactNode; children?: ReactNode; ultimo?: boolean }) {
  return (
    <li className="relative flex gap-3">
      {!ultimo && <span className="absolute left-[14px] top-8 bottom-[-12px] w-px bg-surface-800" aria-hidden />}
      <span className="relative z-[1] flex-shrink-0">{avatar}</span>
      <div className="min-w-0 flex-1 pb-1">
        <p className="text-[12.5px] text-surface-400 leading-7">{cabeca}</p>
        {children}
      </div>
    </li>
  )
}

/** Um bloco rotulado do cartão de abertura: rótulo (um estilo só) e o conteúdo; separado por divisória fina. */
export function BlocoDoCartao({ rotulo, nota, tom, children }: { rotulo: string; nota?: string; tom?: 'ok'; children: ReactNode }) {
  return (
    <section className="py-3 flex flex-col gap-1.5" aria-label={rotulo}>
      <p className="flex items-baseline gap-2 text-[11.5px]">
        <span className={cn('font-semibold', tom === 'ok' ? 'text-[var(--fila-ok-fg)]' : 'text-surface-400')}>{rotulo}</span>
        {nota && <span className="text-surface-500 truncate">{nota}</span>}
      </p>
      {children}
    </section>
  )
}

const Bolinha = ({ children, interno = false }: { children: ReactNode; interno?: boolean }) => (
  <span className={cn('w-[30px] h-[30px] rounded-full flex items-center justify-center',
    interno ? 'bg-[var(--fila-tipo-int-bg)] text-[var(--fila-tipo-int-fg)]' : 'bg-surface-800 text-surface-300')}>{children}</span>
)

/**
 * LINHA DO TEMPO (ORY-140): o chamado lido como uma conversa. O 1º item é a
 * ABERTURA — "{quem} abriu pelo {canal}" — com o cartão dividido em blocos
 * rotulados: Relato do cliente (é o título na fila) e o complemento · O que
 * deveria acontecer · Impacto informado (pergunta → resposta) · Classificação ·
 * Mensagens marcadas · Anexos e ambiente. Bloco vazio não aparece. Depois, os
 * eventos: quem escreveu ganha avatar e cartão (o interno em laranja) e os
 * automáticos se agrupam em "+N eventos automáticos".
 * `extraDaAbertura` entra no cartão (ex.: "Por que passou para humano" na OCO de pico).
 */
export function LinhaDoTempoDoChamado({ c, extraDaAbertura }: { c: ChamadoDaEquipe; extraDaAbertura?: ReactNode }) {
  const [verAutomaticos, setVerAutomaticos] = useState(false)
  const [verAmbiente, setVerAmbiente] = useState(false)
  const interno = c.kind === 'oco'
  const perguntas = perguntasDosFatos(c)
  const eventos = c.eventos.filter((e) => e.tipo !== 'aberto')
  const automaticos = eventos.filter((e) => AUTOMATICOS.has(e.tipo))
  const visiveis = verAutomaticos ? eventos : eventos.filter((e) => !AUTOMATICOS.has(e.tipo))
  const comoAcontece = c.tipoDePedido === 'defeito' || c.tipoDePedido === 'lentidao'
  const baixar = (id: string, nome: string) => {
    adminSupportApi.baixarAnexo(c.id, id, nome).catch((err) => showToast(getApiErrorMessage(err, 'Não foi possível baixar o anexo.'), 'error'))
  }

  return (
    <ol className="flex flex-col gap-3" aria-label="Histórico do chamado">
      <Item
        avatar={interno ? <Bolinha interno><Bot className="w-3.5 h-3.5" /></Bolinha> : <Avatar name={c.abertoPor} size="30" />}
        cabeca={<><b className="text-surface-100 font-semibold">{c.abertoPor}</b> abriu {POR_ONDE[c.origem] ?? ''} · {dataHora(c.abertoEm)}</>}
        ultimo={!visiveis.length && !automaticos.length}>
        <article className="mt-1 rounded-[12px] bg-surface-900 px-4 py-1 flex flex-col divide-y divide-surface-800" aria-label="Abertura do chamado">
          <BlocoDoCartao rotulo={interno ? 'O que o robô mediu' : 'Relato do cliente'} nota={interno ? undefined : 'é o título na fila'}>
            <h2 className="text-[16px] font-semibold text-surface-50 leading-snug break-words">{c.descricao}</h2>
            {c.complemento && (
              <p className="text-[13.5px] text-surface-200 leading-relaxed break-words">
                <span className="text-surface-400">{comoAcontece ? 'Como acontece: ' : 'Mais detalhes: '}</span>{c.complemento}
              </p>
            )}
          </BlocoDoCartao>
          {c.oQueSeriaCerto && (
            <BlocoDoCartao rotulo="O que deveria acontecer" tom="ok">
              <p className="rounded-[8px] bg-[var(--fila-ok-bg)] px-3 py-2 text-[13.5px] text-surface-50 leading-relaxed break-words">{c.oQueSeriaCerto}</p>
            </BlocoDoCartao>
          )}
          {perguntas.length > 0 && (
            <BlocoDoCartao rotulo="Impacto informado pelo cliente">
              <dl className="grid grid-cols-[minmax(140px,auto)_1fr] gap-x-4 gap-y-1 text-[13px]">
                {perguntas.map(([q, r]) => <Fragment key={q}><dt className="text-surface-400">{q}</dt><dd className="text-surface-100 break-words">{r}</dd></Fragment>)}
              </dl>
            </BlocoDoCartao>
          )}
          <BlocoDoCartao rotulo="Classificação">
            <div className="flex flex-wrap gap-1.5">
              {classificacaoDe(c).map(([k, v]) => (
                <span key={k} className="inline-flex items-center gap-1 h-[22px] px-2 rounded-[6px] bg-[var(--fila-neutro-bg)] text-[11.5px]">
                  <span className="text-surface-400">{k}:</span><span className="text-[var(--fila-neutro-fg)] font-medium">{v}</span>
                </span>
              ))}
              {c.camposExtras.map((x) => (
                <span key={x.rotulo} className="inline-flex items-center gap-1 h-[22px] px-2 rounded-[6px] bg-[var(--fila-neutro-bg)] text-[11.5px]">
                  <span className="text-surface-400">{x.rotulo}:</span><span className="text-[var(--fila-neutro-fg)] font-medium">{x.valor}</span>
                </span>
              ))}
            </div>
          </BlocoDoCartao>
          {extraDaAbertura}
          {c.mensagens.length > 0 && (
            <BlocoDoCartao rotulo={c.origem === 'whatsapp_suporte' ? 'Conversa no WhatsApp de suporte' : 'Mensagens marcadas'}>
              <MensagensMarcadas mensagens={c.mensagens} />
            </BlocoDoCartao>
          )}
          {(c.anexos.length > 0 || c.contextoTecnico) && (
            <BlocoDoCartao rotulo="Anexos e ambiente">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {c.anexos.map((a) => (
                  <button key={a.id} type="button" onClick={() => baixar(a.id, a.nome)}
                    className="inline-flex items-center gap-1.5 text-[12.5px] text-surface-200 hover:text-surface-50 hover:underline break-all text-left">
                    <Paperclip className="w-3.5 h-3.5 text-surface-400 flex-shrink-0" aria-hidden />{a.nome}
                  </button>
                ))}
                {c.contextoTecnico && (
                  <button type="button" onClick={() => setVerAmbiente((v) => !v)} aria-expanded={verAmbiente}
                    className="inline-flex items-center gap-1 text-[12.5px] text-surface-400 hover:text-surface-100">
                    <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', verAmbiente && 'rotate-180')} aria-hidden />
                    {[c.contextoTecnico.navegador, c.contextoTecnico.sistema, c.contextoTecnico.tela].filter(Boolean).join(' · ') || 'Ambiente'}
                  </button>
                )}
              </div>
              {verAmbiente && c.contextoTecnico && (
                <div className="flex flex-col gap-2 mt-1">
                  <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-[12px]">
                    {linhasDoContexto(c.contextoTecnico).map(([r, v]) => <Fragment key={r}><dt className="text-surface-400">{r}</dt><dd className="text-surface-200 break-all">{v}</dd></Fragment>)}
                  </dl>
                  {c.contextoTecnico.recentes && <AtividadeRecenteDoChamado a={c.contextoTecnico.recentes} />}
                </div>
              )}
            </BlocoDoCartao>
          )}
        </article>
      </Item>

      {automaticos.length > 0 && !verAutomaticos && (
        <li className="pl-[42px]">
          <button type="button" onClick={() => setVerAutomaticos(true)} className="text-[12px] text-surface-500 hover:text-surface-200">
            +{automaticos.length} {automaticos.length === 1 ? 'evento automático' : 'eventos automáticos'}
          </button>
        </li>
      )}
      {visiveis.map((e, i) => <Evento key={e.id} e={e} ultimo={i === visiveis.length - 1} />)}
    </ol>
  )
}

function Evento({ e, ultimo }: { e: EventoDaEquipe; ultimo: boolean }) {
  const interno = !e.visivelParaEmpresa
  const pessoa = e.autorTipo !== 'sistema' && ESCRITOS.has(e.tipo)
  const icone = e.tipo === 'nota' ? <StickyNote className="w-3.5 h-3.5" /> : e.tipo === 'aviso' ? <AlertTriangle className="w-3.5 h-3.5" />
    : interno ? <Lock className="w-3.5 h-3.5" /> : <MessageSquare className="w-3.5 h-3.5" />
  return (
    <Item ultimo={ultimo}
      avatar={pessoa ? <Avatar name={e.autor} size="30" kind={e.autorTipo === 'equipe' ? 'operator' : 'contact'} /> : <Bolinha interno={interno}>{icone}</Bolinha>}
      cabeca={(
        <>
          <b className="text-surface-100 font-semibold">{e.autor}</b> · {e.texto.charAt(0).toLowerCase() + e.texto.slice(1)} · {dataHora(e.em)}
          {interno && <span className="text-[var(--fila-tipo-int-fg)]"> · interno</span>}
        </>
      )}>
      {e.corpo && (
        <p data-evento={e.tipo} className={cn('mt-1 rounded-[12px] px-3.5 py-2.5 text-[13.5px] text-surface-100 whitespace-pre-wrap break-words leading-relaxed',
          interno ? 'bg-[var(--fila-tipo-int-bg)]' : 'bg-surface-900')}>{e.corpo}</p>
      )}
    </Item>
  )
}
