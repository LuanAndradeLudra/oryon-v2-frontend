import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ArrowLeft, Eye, History, Lock, MoreHorizontal, PanelRightClose, PanelRightOpen, Wrench, X } from 'lucide-react'
import { Drawer } from '@/components/ui/Drawer'
import { Dropdown, DropdownItem } from '@/components/ui/Dropdown'
import { showToast } from '@/hooks/useToast'
import { cn, getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe } from '@/types/support'
import { STATUS_NA_FILA } from './modeloDaFila'
import { IconeDoTipo, PontoDaSituacao, SeloP } from './PecasDaFila'
import { PainelDoChamado } from './PainelDoChamado'
import { CompositorDoChamado, type CampoDaFilaRef } from './CompositorDoChamado'
import { AbaEvidencia } from './AbaEvidencia'
import { AbaConversaDoCliente } from './AbaConversaDoCliente'
import { LinhaDoTempoDoChamado } from './LinhaDoTempoDoChamado'
import { PorQuePassouParaHumano, podeSerPico, useLeituraDoPico } from './PorQuePassouParaHumano'
import { TIPOS, fechado, prazoEmTexto, tipoDe } from './tipoDoChamado'
import type { Desfecho } from './textosPadrao'

type Aba = 'historico' | 'evidencia' | 'conversa'

/** Painel escondido ou à vista: lembrado neste navegador (sem armazenamento, à vista). */
const CHAVE_DO_PAINEL = 'oryon:fila:painel-escondido'
const lerPainelEscondido = () => { try { return localStorage.getItem(CHAVE_DO_PAINEL) === '1' } catch { return false } }

/**
 * TELA DO CHAMADO (ORY-133). Sem cabeçalho que ocupa espaço: no centro, uma
 * BARRA FIXA de 44 px (ícone do tipo, número, "Tipo · Empresa", "a empresa não
 * vê" na OCO, abas Histórico · Evidência · Conversa em ícone — a ativa com
 * nome —, esconder o painel e ⋯). O relato é o 1º item do Histórico e rola
 * junto; o estado (dono, situação, prioridade, prazo) mora no topo do painel.
 * Com o painel escondido, a barra mostra situação, P0/P1 e prazo. O compositor
 * fica no pé; enviar volta ao Histórico e rola até a resposta.
 *
 * Revisão de 01/12: abaixo de 1280 px (e no celular) as propriedades abrem numa
 * GAVETA por cima (fechar, Esc, foco), nunca numa coluna que esmaga a conversa.
 */
export function DetalheDaFila({ c, agora, colunaCabe, onAtualizar, onRecarregar, onAbrir, onVoltar, campoRef, onDesfecho, onQualidade }: {
  c: ChamadoDaEquipe
  agora: number
  /** Cabe o painel ao lado (≥ 1280 px). Abaixo disso, ele abre como gaveta por cima. */
  colunaCabe: boolean
  onAtualizar: (c: ChamadoDaEquipe) => void
  onRecarregar: () => void
  onAbrir: (id: string) => void
  onVoltar?: () => void
  campoRef: RefObject<CampoDaFilaRef | null>
  /** Resolver ▾ / Encerrar ▾ do painel: a fila cuida do Desfazer e do avanço. */
  onDesfecho: (d: Desfecho) => void
  onQualidade?: (tenantId: string) => void
}) {
  const [aba, setAba] = useState<Aba>('historico')
  const [escondido, setEscondido] = useState(lerPainelEscondido)
  // Coluna ao lado só quando cabe; estreito, a gaveta (não lembrada: abre quando a pessoa pede).
  const painel = colunaCabe && !escondido
  const [gavetaAberta, setGavetaAberta] = useState(false)
  const gaveta = !colunaCabe && gavetaAberta
  const fecharGaveta = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (gaveta) requestAnimationFrame(() => fecharGaveta.current?.focus()) }, [gaveta])
  const alternarPainel = () => {
    if (!colunaCabe) { setGavetaAberta((v) => !v); return }
    setEscondido((v) => {
      try { localStorage.setItem(CHAVE_DO_PAINEL, v ? '0' : '1') } catch { /* sem armazenamento: vale nesta tela */ }
      return !v
    })
  }
  const { leitura: leituraDoPico, ler: lerPico } = useLeituraDoPico(c.id)
  const [maisAcoes, setMaisAcoes] = useState(false)
  const [baixando, setBaixando] = useState(false)
  const corpo = useRef<HTMLDivElement>(null)
  useEffect(() => { if (corpo.current) corpo.current.scrollTop = 0 }, [c.id])

  const interno = c.kind === 'oco'
  const tipo = tipoDe(c)
  const encerrado = fechado(c)
  const prazo = encerrado ? null : prazoEmTexto(c.proximoPrazo, agora)
  const situacao = STATUS_NA_FILA[c.status].replace(' · falta a confirmação', '')
  const abas: Array<{ id: Aba; rotulo: string; icone: ReactNode }> = [
    { id: 'historico', rotulo: 'Histórico', icone: <History className="w-3.5 h-3.5" aria-hidden /> },
    { id: 'evidencia', rotulo: 'Evidência', icone: <Wrench className="w-3.5 h-3.5" aria-hidden /> },
    ...(c.conversationId ? [{ id: 'conversa' as Aba, rotulo: 'Conversa do cliente', icone: <Eye className="w-3.5 h-3.5" aria-hidden /> }] : []),
  ]
  const irParaOFim = () => {
    setAba('historico')
    setTimeout(() => corpo.current?.scrollTo?.({ top: corpo.current.scrollHeight, behavior: 'smooth' }), 80)
  }

  const baixarDossie = async () => {
    setMaisAcoes(false)
    setBaixando(true)
    try {
      await adminSupportApi.baixarDossie(c.id, c.numero)
      showToast('Dossiê baixado. O acesso ficou registrado no chamado.', 'success')
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Não foi possível gerar o dossiê.'), 'error')
    } finally {
      setBaixando(false)
    }
  }
  const copiarNumero = () => {
    setMaisAcoes(false)
    navigator.clipboard?.writeText(c.numero).then(() => showToast(`${c.numero} copiado.`, 'success')).catch(() => {})
  }

  return (
    <section className="flex-1 min-w-0 flex min-h-0" aria-label={`Chamado ${c.numero}`}>
      <div className="flex-1 min-w-0 flex flex-col min-h-0">
        <header className="h-11 px-3 md:px-5 flex-shrink-0 flex items-center gap-2.5 border-b border-surface-800 min-w-0">
          {onVoltar && (
            <button type="button" onClick={onVoltar} aria-label="Voltar para a fila"
              className="w-7 h-7 -ml-1 rounded-[6px] flex items-center justify-center text-surface-300 hover:bg-[var(--rowhover)] flex-shrink-0">
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <IconeDoTipo tipo={tipo} tamanho={22} />
          <span className="font-mono text-[12.5px] text-surface-200 flex-shrink-0">{c.numero}</span>
          <span className="min-w-0 flex items-center gap-1.5 text-[12.5px] text-surface-400 whitespace-nowrap">
            <span aria-hidden>·</span><span className="hidden lg:inline">{TIPOS[tipo].nome}</span><span aria-hidden className="hidden lg:inline">·</span>
            <span className="truncate">{c.tenantNome}</span>
            {interno && <span className="text-[var(--fila-tipo-int-fg)] flex items-center gap-1 flex-shrink-0"><Lock className="w-3 h-3" aria-hidden />a empresa não vê</span>}
          </span>
          {!painel && (
            <span className="hidden md:flex items-center gap-2 flex-shrink-0 text-[12px]">
              <span className="flex items-center gap-1.5 text-surface-200"><PontoDaSituacao status={c.status} />{situacao}</span>
              <SeloP p={c.prioridade} />
              {prazo && <span className={prazo.tom === 'perigo' ? 'text-danger' : prazo.tom === 'atencao' ? 'text-warning' : 'text-surface-400'}>{prazo.curto}</span>}
            </span>
          )}
          <span className="ml-auto flex items-center gap-0.5 flex-shrink-0" role="tablist" aria-label="Seções do chamado">
            {abas.map((a) => (
              <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} aria-label={a.rotulo} title={a.rotulo} onClick={() => setAba(a.id)}
                className={cn('h-7 rounded-[6px] flex items-center gap-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap',
                  aba === a.id ? 'px-2 bg-[var(--rowhover)] text-surface-50' : 'w-7 justify-center text-surface-400 hover:text-surface-100')}>
                {a.icone}{aba === a.id && (a.id === 'conversa' ? 'Conversa' : a.rotulo)}
              </button>
            ))}
          </span>
          <span className="w-px h-4 bg-surface-800 mx-0.5 flex-shrink-0" aria-hidden />
          <button type="button" onClick={alternarPainel}
            {...(colunaCabe ? { 'aria-pressed': painel } : { 'aria-expanded': gaveta, 'aria-haspopup': 'dialog' as const })}
            aria-label={painel ? 'Esconder as propriedades' : 'Mostrar as propriedades'} title={painel ? 'Esconder as propriedades' : 'Mostrar as propriedades'}
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-surface-400 hover:bg-[var(--rowhover)] hover:text-surface-100 flex-shrink-0">
            {painel ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
          </button>
          <Dropdown open={maisAcoes} onClose={() => setMaisAcoes(false)} align="right" anchor={(
            <button type="button" aria-label="Mais ações do chamado" aria-haspopup="menu" aria-expanded={maisAcoes} onClick={() => setMaisAcoes((v) => !v)}
              className="w-7 h-7 rounded-[6px] flex items-center justify-center text-surface-400 hover:bg-[var(--rowhover)] hover:text-surface-100 flex-shrink-0">
              <MoreHorizontal className="w-4 h-4" />
            </button>
          )}>
            <DropdownItem onClick={() => void baixarDossie()} disabled={baixando}>Baixar o dossiê de auditoria</DropdownItem>
            <DropdownItem onClick={copiarNumero}>Copiar o número</DropdownItem>
          </Dropdown>
        </header>

        <div ref={corpo} className="flex-1 min-h-0 overflow-y-auto">
          <div className="max-w-[780px] mx-auto px-4 md:px-6 py-5 flex flex-col gap-4">
            {aba === 'historico' && <LinhaDoTempoDoChamado c={c} extraDaAbertura={podeSerPico(c) ? <PorQuePassouParaHumano leitura={leituraDoPico} onLer={lerPico} /> : undefined} />}
            {aba === 'evidencia' && <AbaEvidencia c={c} />}
            {aba === 'conversa' && c.conversationId && <AbaConversaDoCliente c={c} onAtualizar={onAtualizar} />}
          </div>
        </div>

        <CompositorDoChamado key={c.id} c={c} onAtualizar={onAtualizar} onRecarregar={onRecarregar} onAbrir={onAbrir} campoRef={campoRef} onEnviou={irParaOFim} />
      </div>

      {painel && (
        <aside className="w-[272px] flex-shrink-0 border-l border-surface-800 bg-surface-950 overflow-y-auto" aria-label="Propriedades do chamado">
          <PainelDoChamado c={c} agora={agora} onAtualizar={onAtualizar} onRecarregar={onRecarregar} onAbrir={onAbrir}
            onDesfecho={onDesfecho} onEscrever={() => campoRef.current?.focar(interno ? 'encerrar' : 'responder')} onQualidade={onQualidade} />
        </aside>
      )}

      {!colunaCabe && (
        <Drawer open={gaveta} onClose={() => setGavetaAberta(false)} side="right" ariaLabel="Propriedades do chamado"
          className="w-[300px] max-w-[88vw] bg-surface-950">
          <div className="h-11 px-3 flex-shrink-0 flex items-center gap-2 border-b border-surface-800">
            <span className="text-[13px] font-semibold text-surface-50">Propriedades</span>
            <span className="font-mono text-[12px] text-surface-400">{c.numero}</span>
            <button ref={fecharGaveta} type="button" onClick={() => setGavetaAberta(false)} aria-label="Fechar as propriedades" title="Fechar (Esc)"
              className="ml-auto w-7 h-7 rounded-[6px] flex items-center justify-center text-surface-400 hover:bg-[var(--rowhover)] hover:text-surface-100">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <PainelDoChamado c={c} agora={agora} onAtualizar={onAtualizar} onRecarregar={onRecarregar} onAbrir={onAbrir}
              onDesfecho={(d) => { setGavetaAberta(false); onDesfecho(d) }}
              onEscrever={() => { setGavetaAberta(false); campoRef.current?.focar(interno ? 'encerrar' : 'responder') }}
              onQualidade={onQualidade && ((tenantId) => { setGavetaAberta(false); onQualidade(tenantId) })} />
          </div>
        </Drawer>
      )}
    </section>
  )
}
