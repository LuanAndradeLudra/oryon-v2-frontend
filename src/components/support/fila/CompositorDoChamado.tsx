import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Archive, Building2, ChevronDown, FileText, HelpCircle, Lock, MessageSquareReply, Stethoscope } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dropdown, DropdownItem } from '@/components/ui/Dropdown'
import { showToast } from '@/hooks/useToast'
import { aoSairDaSessao } from '@/lib/limpezaDaSessao'
import { cn, getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe } from '@/types/support'
import type { StatusChamado } from '../supportModel'
import { CAUSAS, MODELOS_DE_RESPOSTA, STATUS_AO_RESPONDER, STATUS_NA_FILA, ehConflito, type CausaRaiz } from './modeloDaFila'

export type ModoDoCompositor = 'responder' | 'perguntar' | 'nota' | 'encerrar' | 'empresa'
/** A página e o painel abrem o compositor num modo (R responde; "Escrever a resposta…" do Resolver ▾). */
export interface CampoDaFilaRef { focar: (m: ModoDoCompositor) => void }

const MODOS: Record<ModoDoCompositor, { nome: string; rotulo: string; icone: typeof Lock; campo: string; placeholder: string; minimo: number; interno: boolean }> = {
  responder: {
    nome: 'Responder', rotulo: 'Responder à empresa', icone: MessageSquareReply, campo: 'Resposta à empresa', minimo: 10, interno: false,
    placeholder: 'Responder à empresa: o que aconteceu, o que a Oryon fez e o que vem a seguir',
  },
  perguntar: {
    nome: 'Perguntar', rotulo: 'Perguntar', icone: HelpCircle, campo: 'Pergunta para a empresa', minimo: 5, interno: false,
    placeholder: 'O que a Oryon precisa saber? (o chamado fica aguardando a empresa)',
  },
  nota: { nome: 'Nota', rotulo: 'Nota interna', icone: Lock, campo: 'Texto da nota interna', minimo: 1, interno: true, placeholder: 'Nota interna: só a equipe Oryon vê' },
  encerrar: {
    nome: 'Encerrar', rotulo: 'Encerrar ocorrência', icone: Archive, campo: 'Motivo do encerramento', minimo: 5, interno: true,
    placeholder: 'Por que encerrar? Ex.: esperado pela regra de negócio',
  },
  empresa: {
    nome: 'Chamado para a empresa', rotulo: 'Abrir chamado para a empresa', icone: Building2, campo: 'O que a empresa vai ler', minimo: 10, interno: false,
    placeholder: 'O que a empresa vai ler no chamado novo: o que aconteceu, o que a Oryon já está fazendo e o que vem a seguir',
  },
}

type Rascunho = Record<ModoDoCompositor, string> & { causa: CausaRaiz | null }
const VAZIO: Rascunho = { responder: '', perguntar: '', nota: '', encerrar: '', empresa: '', causa: null }
/** Rascunho POR chamado e por modo, na sessão: trocar de chamado não leva nem perde o texto. Sai no logout. */
const rascunhos = new Map<string, Rascunho>()
aoSairDaSessao(() => rascunhos.clear())

/** Altura da caixa: 1 linha fechada; aberta começa com 3 linhas e cresce com o texto até 30% da tela. */
const ALTURA_FECHADA = 22
const ALTURA_MINIMA = 66
const alturaMaxima = () => Math.round(window.innerHeight * 0.3)

/**
 * COMPOSITOR ÚNICO (ORY-141), no pé do chamado.
 *  • SUP: Responder · Perguntar · Nota interna. Responder =
 *    [Causa ▾] [Enviar e resolver | ▾ Enviar e manter aberto]; sem causa, o
 *    menu de causas abre sozinho.
 *  • OCO: Encerrar · Chamado para a empresa · Nota interna (modos internos em laranja).
 *  • Fechado: os modos em ícone e uma caixa de 1 linha. Aberto: a caixa primeiro
 *    (3 linhas, cresce até 30% da tela) e uma barra única com modos, Modelos,
 *    Descartar e as ações. Ctrl+Enter envia; Esc recolhe e mantém o rascunho.
 *  • ABRE NO CLIQUE, não no foco: abrir no mousedown/focus mudava o layout no
 *    meio do clique e o clique caía no botão "Causa" que surgia embaixo do
 *    mouse. Pelo teclado (Tab), abre ao receber o foco.
 */
export function CompositorDoChamado({ c, onAtualizar, onRecarregar, onAbrir, campoRef, onEnviou }: {
  c: ChamadoDaEquipe
  onAtualizar: (c: ChamadoDaEquipe) => void
  onRecarregar: () => void
  onAbrir: (id: string) => void
  campoRef: RefObject<CampoDaFilaRef | null>
  /** Depois de enviar: a tela volta ao Histórico e rola até a resposta. */
  onEnviou?: () => void
}) {
  const ocorrencia = c.kind === 'oco' || !c.visivelParaEmpresa
  const encerrado = c.status === 'closed'
  const modos: ModoDoCompositor[] = ocorrencia
    ? (encerrado ? ['nota'] : c.chamadoDaEmpresa ? ['encerrar', 'nota'] : ['encerrar', 'empresa', 'nota'])
    : (encerrado ? ['nota'] : ['responder', 'perguntar', 'nota'])
  const [modoEscolhido, setModo] = useState<ModoDoCompositor>(modos[0])
  const modo = modos.includes(modoEscolhido) ? modoEscolhido : modos[0]
  const M = MODOS[modo]
  const [rascunho, setRascunho] = useState<Rascunho>(() => rascunhos.get(c.id) ?? VAZIO)
  const mudar = (parcial: Partial<Rascunho>) => setRascunho((r) => {
    const novo = { ...r, ...parcial }
    rascunhos.set(c.id, novo)
    return novo
  })
  /** Depois do envio, limpa só se o campo ainda é o texto enviado: o que foi escrito durante a requisição fica (revisão do Portão 3). */
  /**
   * O rascunho guardado (módulo) é limpo DIRETO, pelo id do chamado: se a pessoa trocou de chamado
   * durante o envio, o compositor já desmontou e o updater do estado nunca roda — o texto enviado
   * ficaria como rascunho e poderia ser enviado de novo.
   */
  const limparEnviado = (campo: ModoDoCompositor, enviado: string, extra: Partial<Rascunho> = {}) => {
    const limpo = (r: Rascunho): Rascunho => (r[campo].trim() === enviado ? { ...r, [campo]: '', ...extra } : r)
    const guardado = rascunhos.get(c.id)
    if (guardado) rascunhos.set(c.id, limpo(guardado))
    setRascunho(limpo)
  }
  const [ativo, setAtivo] = useState(false)
  const [menu, setMenu] = useState<'causa' | 'enviar' | 'modelos' | null>(null)
  const [enviando, setEnviando] = useState(false)
  const enviandoAgora = useRef(false)
  const caixa = useRef<HTMLTextAreaElement>(null)
  const apertando = useRef(false)

  const abrir = (m?: ModoDoCompositor) => {
    if (m && modos.includes(m)) setModo(m)
    setAtivo(true)
    requestAnimationFrame(() => caixa.current?.focus())
  }
  useEffect(() => {
    campoRef.current = { focar: (m) => abrir(m === 'responder' && ocorrencia ? 'encerrar' : m) }
    return () => { campoRef.current = null }
  })

  const valor = rascunho[modo]
  const temRascunho = modos.some((m) => rascunho[m].trim())
  useLayoutEffect(() => {
    const t = caixa.current
    if (!t) return
    if (!ativo) { t.style.height = `${ALTURA_FECHADA}px`; return }
    t.style.height = 'auto'
    t.style.height = `${Math.min(Math.max(t.scrollHeight, ALTURA_MINIMA), alturaMaxima())}px`
  }, [valor, ativo, modo])

  const perguntaAberta = modo === 'perguntar' && !!c.perguntaPendente
  const causa = rascunho.causa ?? c.causaRaiz ?? null
  const semCausa = !causa && !c.problemaId
  const pronto = valor.trim().length >= M.minimo && !perguntaAberta
  // "Manter aberto": o chamado fica como está (ou em análise) — Resolvido só pelo botão principal.
  const manterComo: StatusChamado = STATUS_AO_RESPONDER.includes(c.status) && c.status !== 'resolved' ? c.status : 'investigating'

  const enviar = async (resolver = true) => {
    if (!pronto || enviandoAgora.current) return
    if (modo === 'responder' && resolver && semCausa) {
      setMenu('causa')
      showToast('Escolha a causa para resolver: ela alimenta a Qualidade.', 'info')
      return
    }
    enviandoAgora.current = true
    setEnviando(true)
    const corpo = valor.trim()
    try {
      if (modo === 'responder') {
        const deixarComo: StatusChamado = resolver ? 'resolved' : manterComo
        onAtualizar(await adminSupportApi.responder(c.id, {
          resumo: corpo, dependeDaClinica: null, deixarComo, version: c.version,
          ...(resolver && causa && causa !== c.causaRaiz ? { causaRaiz: causa } : {}),
        }))
        limparEnviado('responder', corpo, { causa: null })
        showToast(resolver ? 'Resposta enviada e chamado resolvido. A empresa vai confirmar.' : `Resposta enviada. Chamado: ${STATUS_NA_FILA[deixarComo]}.`, 'success')
      } else if (modo === 'perguntar') {
        onAtualizar(await adminSupportApi.perguntar(c.id, corpo, c.version))
        limparEnviado('perguntar', corpo)
        showToast('Pergunta enviada. O chamado aguarda a empresa.', 'success')
      } else if (modo === 'nota') {
        onAtualizar(await adminSupportApi.anotar(c.id, corpo))
        limparEnviado('nota', corpo)
        showToast('Nota interna registrada.', 'success')
      } else if (modo === 'encerrar') {
        onAtualizar(await adminSupportApi.encerrarOcorrencia(c.id, corpo, c.version))
        limparEnviado('encerrar', corpo)
        showToast('Ocorrência encerrada. O motivo ficou no histórico.', 'success')
      } else {
        const novo = await adminSupportApi.abrirParaEmpresa(c.id, corpo, c.version)
        limparEnviado('empresa', corpo)
        showToast(`Chamado ${novo.numero} aberto para a empresa. Ela recebe o aviso.`, 'success')
        onAbrir(novo.id)
      }
      setAtivo(false)
      setMenu(null)
      onEnviou?.()
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Não foi possível enviar. Tente de novo.'), 'error')
      if (ehConflito(err)) onRecarregar()
    } finally {
      enviandoAgora.current = false
      setEnviando(false)
    }
  }

  const seletorDeModo = (
    <div className="flex items-center gap-0.5 flex-shrink-0" role="group" aria-label="O que escrever">
      {modos.map((m) => {
        const X = MODOS[m]
        const marcado = modo === m && ativo
        return (
          <button key={m} type="button" title={X.rotulo} aria-label={X.rotulo} aria-pressed={modo === m}
            onMouseDown={(e) => e.preventDefault()} onClick={() => abrir(m)}
            className={cn('h-7 rounded-[6px] text-[12px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap',
              marcado ? 'px-2 text-surface-50 bg-[var(--rowhover)]' : 'w-7 justify-center text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)]')}>
            <X.icone className="w-3.5 h-3.5" aria-hidden />{marcado && X.nome}
          </button>
        )
      })}
    </div>
  )

  const tomInterno = M.interno
  return (
    <div className="flex-shrink-0 px-4 md:px-6 pb-3 pt-2">
      <div className={cn('max-w-[820px] mx-auto rounded-[12px] transition-colors',
        tomInterno ? 'bg-[var(--fila-tipo-int-bg)]' : 'bg-surface-900', ativo && !tomInterno && 'ring-1 ring-surface-600')}>
        {perguntaAberta && ativo ? (
          <p className="px-3 pt-3 pb-1 text-xs text-surface-300">
            Já existe uma pergunta esperando a empresa: “{c.perguntaPendente}”. A resposta dela aparece no Histórico.
          </p>
        ) : encerrado && !ocorrencia && ativo ? (
          <p className="px-3 pt-3 pb-1 text-xs text-surface-300">Chamado encerrado: só a empresa reabre. A nota interna continua disponível.</p>
        ) : null}
        <div className={cn('flex gap-2 px-3', ativo ? 'pt-2.5' : 'items-center py-1.5', perguntaAberta && ativo && 'hidden')}>
          {!ativo && seletorDeModo}
          <textarea ref={caixa} value={valor} onChange={(e) => mudar({ [modo]: e.target.value } as Partial<Rascunho>)}
            maxLength={modo === 'perguntar' ? 2000 : 5000}
            // Abre no CLIQUE (depois do mouseup), nunca no meio dele; pelo teclado, ao receber o foco.
            onMouseDown={() => { apertando.current = true }}
            onClick={() => { apertando.current = false; if (!ativo) setAtivo(true) }}
            onFocus={() => { if (!apertando.current) setAtivo(true) }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void enviar(true) }
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAtivo(false); setMenu(null); e.currentTarget.blur() }
            }}
            aria-label={M.campo}
            placeholder={!ativo && temRascunho && !valor ? 'Rascunho guardado em outro modo…' : M.placeholder}
            className="flex-1 resize-none bg-transparent text-[13.5px] text-surface-50 placeholder:text-surface-500 outline-none leading-[22px] py-0 min-w-0" />
          {!ativo && <kbd className="font-mono text-[11px] text-surface-500 flex-shrink-0">R</kbd>}
        </div>
        {ativo && (
          <div className="flex items-center gap-1.5 px-2 pb-2 pt-1 flex-wrap">
            {seletorDeModo}
            {modo === 'responder' && (
              <Dropdown open={menu === 'modelos'} onClose={() => setMenu(null)} className="w-[260px]" anchor={(
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setMenu(menu === 'modelos' ? null : 'modelos')}
                  aria-label="Modelos de resposta" title="Modelos de resposta" aria-haspopup="menu" aria-expanded={menu === 'modelos'}
                  className="h-7 w-7 rounded-[6px] flex items-center justify-center text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)]">
                  <FileText className="w-3.5 h-3.5" />
                </button>
              )}>
                {MODELOS_DE_RESPOSTA.map((m) => (
                  <DropdownItem key={m.id} onClick={() => { mudar({ responder: m.texto }); setMenu(null); requestAnimationFrame(() => caixa.current?.focus()) }}>{m.titulo}</DropdownItem>
                ))}
              </Dropdown>
            )}
            <span className="ml-auto flex items-center gap-1.5">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { mudar({ [modo]: '' } as Partial<Rascunho>); setAtivo(false); setMenu(null) }}
                className="h-8 px-2 text-[12px] text-surface-400 hover:text-surface-100">Descartar</button>
              {perguntaAberta ? null : modo === 'responder' ? (
                <>
                  <Dropdown open={menu === 'causa'} onClose={() => setMenu(null)} align="right" anchor={(
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setMenu(menu === 'causa' ? null : 'causa')}
                      aria-haspopup="menu" aria-expanded={menu === 'causa'} aria-label={`Causa da resolução: ${causa ? CAUSAS[causa] : c.problemaId ? 'a do problema' : 'escolher'}`}
                      className={cn('h-8 px-2.5 rounded-[7px] text-[12px] flex items-center gap-1.5 max-w-[200px]',
                        causa || c.problemaId ? 'bg-surface-800 text-surface-100' : 'bg-[var(--fila-atencao-bg)] text-[var(--fila-atencao-fg)]')}>
                      <Stethoscope className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
                      <span className="truncate">{causa ? CAUSAS[causa] : c.problemaId ? 'A do problema' : 'Causa'}</span>
                      <ChevronDown className="w-3 h-3 flex-shrink-0" aria-hidden />
                    </button>
                  )}>
                    {(Object.keys(CAUSAS) as CausaRaiz[]).map((k) => (
                      <DropdownItem key={k} active={causa === k} onClick={() => { mudar({ causa: k }); setMenu(null); requestAnimationFrame(() => caixa.current?.focus()) }}>{CAUSAS[k]}</DropdownItem>
                    ))}
                  </Dropdown>
                  <span className="flex">
                    <Button size="sm" className="rounded-r-none" disabled={!pronto} loading={enviando}
                      onMouseDown={(e) => e.preventDefault()} onClick={() => void enviar(true)}>Enviar e resolver</Button>
                    <Dropdown open={menu === 'enviar'} onClose={() => setMenu(null)} align="right" anchor={(
                      <Button size="sm" className="rounded-l-none border-l border-black/20 px-1.5" disabled={!pronto} aria-label="Outras formas de enviar"
                        aria-haspopup="menu" aria-expanded={menu === 'enviar'} onMouseDown={(e) => e.preventDefault()} onClick={() => setMenu(menu === 'enviar' ? null : 'enviar')}>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </Button>
                    )}>
                      <DropdownItem onClick={() => { setMenu(null); void enviar(false) }}>
                        <span className="flex flex-col"><span>Enviar e manter aberto</span><span className="text-[11px] text-surface-400">Fica como: {STATUS_NA_FILA[manterComo]}</span></span>
                      </DropdownItem>
                    </Dropdown>
                  </span>
                </>
              ) : (
                <Button size="sm" variant={modo === 'nota' || modo === 'encerrar' ? 'neutral' : 'primary'} disabled={!pronto} loading={enviando}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => void enviar()}>
                  {{ perguntar: 'Enviar pergunta', nota: 'Registrar nota', encerrar: 'Encerrar com este motivo', empresa: 'Abrir chamado', responder: '' }[modo]}
                </Button>
              )}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
