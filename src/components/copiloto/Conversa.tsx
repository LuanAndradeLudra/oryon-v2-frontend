// ─── A conversa com o Copiloto (ORY-198) ─────────────────────────────────────
//
// Usada na página /copilot e na gaveta. A conversa nasce no primeiro pedido. Tudo o que aparece sai
// da trilha gravada no gateway: fechar e abrir de novo (a aba, a gaveta) mostra o mesmo.

import { useEffect, useRef, useState } from 'react'
import { Banner } from '@/components/ui/Banner'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { copilotoApi, ErroDoCopiloto, type ModoDaConversa, type NivelDaConversa } from './api'
import { Controles } from './Controles'
import { Turno } from './Turno'
import { useConversa } from './useConversa'

const SUGESTOES = [
  'Como foi o atendimento da IA e da equipe este mês?',
  'Quais campanhas trouxeram mais respostas?',
  'O que mais trava as conversas no funil?',
]

export function Conversa({ conversaId, aoMudarConversa, preparado, aoUsarPreparado, compacto, aoTerminarTurno }: {
  conversaId: string | null
  /** A conversa nasceu (primeiro pedido) ou foi trocada (conversa nova com o resumo). */
  aoMudarConversa: (id: string) => void
  /** Um pedido pronto vindo de outra tela ("Perguntar à IA"). Fica na caixa; a pessoa envia. */
  preparado?: string | null
  aoUsarPreparado?: () => void
  compacto?: boolean
  /** Um turno acabou (a lista de conversas atualiza o estado). */
  aoTerminarTurno?: () => void
}) {
  const c = useConversa(conversaId)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<ErroDoCopiloto | null>(null)
  const [nivelInicial, setNivelInicial] = useState<NivelDaConversa>('auto')
  const [modoInicial, setModoInicial] = useState<ModoDaConversa>('perguntar')
  const fim = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (preparado) {
      setTexto(preparado)
      aoUsarPreparado?.()
    }
  }, [preparado, aoUsarPreparado])

  useEffect(() => {
    fim.current?.scrollIntoView?.({ block: 'end' })
  }, [c.estado.ultimoSeq])

  const trabalhavaAntes = useRef(false)
  useEffect(() => {
    if (trabalhavaAntes.current && !c.trabalhando) aoTerminarTurno?.()
    trabalhavaAntes.current = c.trabalhando
  }, [c.trabalhando, aoTerminarTurno])

  const erroVisivel = erro ?? c.erro
  const ocupado = enviando || c.trabalhando

  const enviar = async (pedido = texto) => {
    const t = pedido.trim()
    if (!t || ocupado) return
    setEnviando(true)
    setErro(null)
    c.limparErro()
    try {
      if (!conversaId) {
        const nova = await copilotoApi.novaConversa({ nivel: nivelInicial })
        if (modoInicial !== 'perguntar') await copilotoApi.ajustar(nova.id, { modo: modoInicial })
        await copilotoApi.pedir(nova.id, t)
        aoMudarConversa(nova.id)
      } else {
        await copilotoApi.pedir(conversaId, t)
      }
      setTexto('')
    } catch (e) {
      setErro(e instanceof ErroDoCopiloto ? e : new ErroDoCopiloto('Não deu para enviar o pedido.', 0))
    } finally {
      setEnviando(false)
    }
  }

  const continuarEmNova = async () => {
    if (!conversaId) return
    try {
      const nova = await copilotoApi.novaConversa({ continuarDe: conversaId, nivel: c.nivel })
      setErro(null)
      aoMudarConversa(nova.id)
    } catch (e) {
      if (e instanceof ErroDoCopiloto) setErro(e)
    }
  }

  const acoes = {
    decidir: async (acaoId: string, aprovar: boolean, motivo?: string) => {
      if (!conversaId) return
      try {
        await copilotoApi.decidir(conversaId, acaoId, aprovar, motivo)
      } catch (e) {
        if (e instanceof ErroDoCopiloto) setErro(e)
      }
    },
    responder: async (perguntaId: string, r: Parameters<typeof copilotoApi.responder>[2]) => {
      if (!conversaId) return
      try {
        await copilotoApi.responder(conversaId, perguntaId, r)
      } catch (e) {
        if (e instanceof ErroDoCopiloto) setErro(e)
      }
    },
    avaliar: async (seq: number, nota: 'boa' | 'ruim') => {
      if (conversaId) await copilotoApi.avaliar(conversaId, seq, nota).catch(() => undefined)
    },
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn('flex flex-wrap items-center justify-between gap-2 border-b border-surface-800 py-2', compacto ? 'px-3' : 'px-4')}>
        <Controles
          nivel={conversaId ? c.nivel : nivelInicial}
          modo={conversaId ? c.modo : modoInicial}
          aoAjustar={(campos) => {
            if (conversaId) void c.ajustar(campos)
            else {
              if (campos.nivel) setNivelInicial(campos.nivel)
              if (campos.modo) setModoInicial(campos.modo)
            }
          }}
        />
        {conversaId && !c.conectado && <span className="text-xs text-surface-500" role="status">Reconectando…</span>}
      </div>

      <div className={cn('min-h-0 flex-1 space-y-6 overflow-y-auto py-4', compacto ? 'px-3' : 'px-4')}>
        {c.estado.contaminada && (
          <Banner variant="info">Nesta conversa eu li mensagens de clientes. Mudanças de risco alto vão sempre esperar a sua aprovação.</Banner>
        )}
        {!conversaId && (
          <div className="space-y-3">
            <p className="text-sm text-surface-300">Peça uma análise, uma consulta ou uma mudança na conta. Eu mostro o que fiz e nada muda sem a sua aprovação.</p>
            <div className="flex flex-col gap-2">
              {SUGESTOES.map((s) => (
                <button key={s} type="button" onClick={() => void enviar(s)} className="rounded-lg border border-surface-700 px-3 py-2 text-left text-sm text-surface-200 hover:bg-surface-800">{s}</button>
              ))}
            </div>
          </div>
        )}
        {c.estado.turnos.map((t, i) => (
          <Turno key={t.seq} t={t} ultimo={i === c.estado.turnos.length - 1} aoVivoDesde={c.aoVivoDesde} avaliacoes={c.estado.avaliacoes} acoes={acoes} />
        ))}
        {c.trabalhando && <p className="text-xs text-surface-400" role="status">Trabalhando…</p>}
        <div ref={fim} />
      </div>

      {erroVisivel && (
        <div className={cn('pb-2', compacto ? 'px-3' : 'px-4')}>
          <Banner
            variant={erroVisivel.status === 402 ? 'neutral' : 'warning'}
            action={erroVisivel.codigo === 'conversa_no_limite'
              ? <Button size="sm" variant="neutral" onClick={continuarEmNova}>Abrir conversa nova</Button>
              : undefined}
          >
            {erroVisivel.message}
          </Banner>
        </div>
      )}

      <form
        className={cn('flex items-end gap-2 border-t border-surface-800 py-3', compacto ? 'px-3' : 'px-4')}
        onSubmit={(e) => {
          e.preventDefault()
          void enviar()
        }}
      >
        <label htmlFor="copiloto-pedido" className="sr-only">Seu pedido</label>
        <textarea
          id="copiloto-pedido"
          rows={2}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void enviar()
            }
          }}
          placeholder={c.estado.encerrada ? 'Esta conversa foi encerrada. Abra uma nova.' : 'Peça ao Copiloto…'}
          disabled={c.estado.encerrada}
          className="min-h-[44px] flex-1 resize-none rounded-lg border border-surface-700 bg-surface-900 px-3 py-2 text-sm text-surface-50 placeholder:text-surface-500"
        />
        {c.trabalhando ? (
          <Button type="button" variant="neutral" onClick={() => void c.parar()}>Parar</Button>
        ) : (
          <Button type="submit" variant="primary" disabled={!texto.trim() || ocupado}>Enviar</Button>
        )}
      </form>
    </div>
  )
}
