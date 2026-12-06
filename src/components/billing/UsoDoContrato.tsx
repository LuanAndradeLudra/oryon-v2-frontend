// ─── Uso do contrato fora dos créditos (ORY-84) ──────────────────────────────
// Contas com contrato fechado por fora (mensagens ou interações) veem isto no
// lugar do anel de créditos (menu lateral) e de BillingSettings (Plano &
// faturamento). Dado: GET /settings/billing/uso via useUsoDoContrato.
//
// Definições (épico ORY-82):
//  - mensagem = entregue ou lida pela Meta no mês, paga ou grátis (o mesmo
//    número de "Mensagens entregues" do WhatsApp Manager);
//  - interação = cada contato que escreveu num dia (não é o card "Atendimentos").

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useLayer } from '@/contexts/LayerContext'
import { AlertTriangle, Info, MessageCircle, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSidebar } from '@/components/ui/sidebar'
import { CreditRing, tierColor } from '@/components/layout/AiCreditsIndicator'
import { useComVolta } from '@/hooks/useComVolta'
import { useUsoDoContrato } from '@/hooks/useUsoDoContrato'
import type { UsoDoContrato } from '@/services/billingApi'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

const CATEGORIA: Record<string, string> = {
  service: 'Serviço',
  utility: 'Utilidade',
  marketing: 'Marketing',
  marketing_lite: 'Marketing',
  authentication: 'Autenticação',
  authentication_international: 'Autenticação',
  sem_categoria: 'Sem categoria',
}

const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const int = (n: number) => Math.round(n).toLocaleString('pt-BR')
/** "15,2 mil" a partir de 10 mil; abaixo disso o número cheio. */
export const curto = (n: number) =>
  n >= 10_000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : int(n)

export interface ResumoDoUso {
  modelo: 'mensagens' | 'interacoes'
  rotulo: string
  usado: number
  incluso: number
  pct: number
  /** Acima da franquia até agora. */
  excedenteAgora: number
  excedenteAgoraCents: number
  /** No ritmo do mês até hoje, quanto fecha o mês. */
  previsao: number
  excedentePrevistoCents: number
  diasParaRenovar: number
  mesNome: string
}

/** Conta pura (testável): franquia, ritmo e excedente do mês. */
export function resumir(uso: UsoDoContrato): ResumoDoUso | null {
  const c = uso.contrato
  if (!c) return null
  const usado = c.modelo === 'mensagens' ? (uso.mensagens?.entregues ?? 0) : (uso.interacoes ?? 0)
  const { diaAtual, diasNoMes, mes } = uso.periodo
  const previsao = diaAtual > 0 ? (usado / diaAtual) * diasNoMes : usado
  const excedenteAgora = Math.max(0, usado - c.incluso)
  return {
    modelo: c.modelo,
    rotulo: c.modelo === 'mensagens' ? 'Mensagens' : 'Interações',
    usado,
    incluso: c.incluso,
    pct: c.incluso > 0 ? usado / c.incluso : 0,
    excedenteAgora,
    excedenteAgoraCents: excedenteAgora * c.excedenteCents,
    previsao,
    excedentePrevistoCents: Math.max(0, Math.round(previsao) - c.incluso) * c.excedenteCents,
    diasParaRenovar: Math.max(1, diasNoMes - diaAtual + 1),
    mesNome: MESES[Number(mes.slice(5, 7)) - 1] ?? mes,
  }
}

// ─── Menu lateral ────────────────────────────────────────────────────────────

export function IndicadorDoContrato() {
  const { open, animate } = useSidebar()
  const navigate = useNavigate()
  const irCom = useComVolta()
  const { uso } = useUsoDoContrato()
  return (
    <IndicadorDoContratoView
      uso={uso}
      expanded={!animate || open}
      onAbrir={() => navigate(irCom('/settings/billing', 'Voltar'))}
    />
  )
}

/** "01 dez" — dia da renovação (início do mês seguinte, em Brasília). */
function diaDaRenovacao(fimIso: string): string {
  const d = new Date(fimIso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', timeZone: 'America/Sao_Paulo' }).replace('.', '').replace(' de ', ' ')
}

/** Parte visual do indicador (sem hook): recebe o uso pronto. */
export function IndicadorDoContratoView({ uso, expanded, onAbrir }: { uso: UsoDoContrato | null; expanded: boolean; onAbrir: () => void }) {
  const prefersReducedMotion = useReducedMotion()
  // Janela de detalhes no hover — mesmo comportamento do anel de créditos (AiCreditsIndicator).
  const [hovered, setHovered] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const anchorRef = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null)
  const close = useCallback(() => setHovered(false), [])
  const { zIndex } = useLayer(hovered, close)
  const cancelClose = () => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null }
  }
  const scheduleClose = () => {
    cancelClose()
    closeTimer.current = setTimeout(() => setHovered(false), 150)
  }
  const handleEnter = () => {
    cancelClose()
    const el = anchorRef.current
    if (el) {
      const rect = el.getBoundingClientRect()
      setPos({ left: Math.min(rect.left, window.innerWidth - 300 - 12), bottom: window.innerHeight - rect.top + 8 })
    }
    setHovered(true)
  }
  useEffect(() => () => cancelClose(), [])

  const r = uso ? resumir(uso) : null
  if (!r || !uso?.contrato) return null
  const c = uso.contrato

  const color = tierColor(r.pct)
  const detalhe = `${curto(r.usado)} / ${curto(r.incluso)}${
    r.pct >= 1 ? ' · acima da franquia' : ` · renova em ${r.diasParaRenovar} d`
  }`
  const pctLabel = Math.round(r.pct * 100)
  const mensagens = r.modelo === 'mensagens'
  const ritmo = uso.periodo.diaAtual > 0 ? r.usado / uso.periodo.diaAtual : r.usado
  const cabe = r.previsao <= r.incluso
  const renova = diaDaRenovacao(uso.periodo.fim)

  return (
    <div className="relative mt-1" onMouseEnter={handleEnter} onMouseLeave={scheduleClose}>
      <div className={expanded ? 'mb-2 border-t border-surface-700' : 'w-5 h-px mx-auto mb-2 bg-surface-700'} />
      <button
        ref={anchorRef}
        type="button"
        onClick={onAbrir}
        aria-label={`${r.rotulo} do mês: ${int(r.usado)} de ${int(r.incluso)}`}
        title={`${r.rotulo} em ${r.mesNome}: ${int(r.usado)} de ${int(r.incluso)}`}
        className={cn(
          'w-full flex items-center gap-2.5 mx-1.5 rounded-[6px] transition-colors text-left',
          'bg-white/[0.06] hover:bg-white/[0.1]',
          expanded ? 'h-10 px-2' : 'h-9 px-2 justify-center mx-auto',
        )}
        style={{ width: expanded ? 'calc(100% - 12px)' : 36 }}
      >
        <CreditRing size={expanded ? 22 : 24} pct={r.pct} color={color} />
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -6 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col min-w-0 overflow-hidden flex-1"
            >
              <span className="text-xs font-semibold text-white truncate whitespace-pre">{r.rotulo}</span>
              <span
                className="text-[11px] text-surface-500 truncate whitespace-pre"
                style={r.pct >= 0.7 ? { color } : undefined}
              >
                {detalhe}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </button>

      {hovered && pos && typeof document !== 'undefined' && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex, pointerEvents: 'none' }}>
          <motion.div
            role="dialog"
            aria-label={`${r.rotulo} do mês`}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.13, ease: 'easeOut' }}
            style={{ position: 'fixed', left: pos.left, bottom: pos.bottom, width: 300, pointerEvents: 'auto' }}
            className="overlay-surface overlay-vidro border rounded-[10px] p-3.5 flex flex-col gap-2.5 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <CreditRing size={36} pct={r.pct} color={r.pct >= 0.9 ? 'var(--color-danger)' : r.pct >= 0.7 ? 'var(--color-warning)' : 'var(--color-brand-500)'} track="var(--bd)" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-surface-100 truncate">
                  {r.rotulo} do mês
                </p>
                <p className="text-surface-400">
                  Renova em {r.diasParaRenovar} {r.diasParaRenovar === 1 ? 'dia' : 'dias'}{renova ? ` · ${renova}` : ''}
                </p>
              </div>
              <div className="text-right flex-shrink-0">
                <div className={cn(
                  'text-base font-semibold tabular-nums tracking-[-0.02em] leading-[1.1]',
                  r.pct >= 0.9 ? 'text-danger' : r.pct >= 0.7 ? 'text-warning' : 'text-surface-100',
                )}>
                  {pctLabel}%
                </div>
                <div className="text-2xs text-surface-500">da franquia</div>
              </div>
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 pt-2 border-t border-surface-700 tabular-nums">
              <span className="text-surface-400">{mensagens ? 'Entregues no mês' : 'Interações no mês'}</span>
              <span className="font-semibold text-surface-100 text-right">{int(r.usado)}</span>
              <span className="text-surface-400">Franquia</span>
              <span className="font-semibold text-surface-100 text-right">{int(r.incluso)}</span>
              {r.excedenteAgora > 0 ? (
                <>
                  <span className="text-surface-400">Acima da franquia</span>
                  <span className="font-semibold text-warning text-right">{int(r.excedenteAgora)}</span>
                </>
              ) : (
                <>
                  <span className="text-surface-400">Restam</span>
                  <span className="font-semibold text-surface-100 text-right">{int(r.incluso - r.usado)}</span>
                </>
              )}
              <span className="text-surface-400">Ritmo</span>
              <span className="font-semibold text-surface-100 text-right">
                {`≈ ${ritmo.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}/dia `}
                <span className={cabe ? 'text-success' : 'text-warning'}>{cabe ? '· sobra' : '· passa'}</span>
              </span>
              <span className="text-surface-400">Excedente previsto</span>
              <span className="font-semibold text-surface-100 text-right">
                {r.excedentePrevistoCents > 0 ? brl(r.excedentePrevistoCents) : 'Nenhum'}
              </span>
            </div>

            <p className="text-2xs text-surface-500 leading-snug">
              {mensagens
                ? `Acima de ${int(c.incluso)}, ${brl(c.excedenteCents)} por mensagem. A Meta está incluída.`
                : `Acima de ${int(c.incluso)}, ${brl(c.excedenteCents)} por interação. A Meta é cobrada no cartão da unidade.`}
            </p>

            <div className="flex gap-1.5 pt-2 border-t border-surface-700">
              <button
                type="button"
                onClick={() => { setHovered(false); onAbrir() }}
                className="inline-flex items-center h-7 px-[9px] rounded-[6px] border border-[var(--bd2)] text-xs font-semibold text-surface-100 hover:bg-[var(--rowhover)] transition-colors"
              >
                Ver faturamento
              </button>
            </div>
          </motion.div>
        </div>,
        document.body,
      )}
    </div>
  )
}

// ─── Plano & faturamento ─────────────────────────────────────────────────────

function Bloco({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl border border-surface-700 bg-surface-800/40 p-5', className)}>{children}</div>
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 border-b border-surface-800/50 last:border-0 text-sm">
      <span className="text-surface-400">{rotulo}</span>
      <span className="font-medium text-surface-200 tabular-nums text-right">{valor}</span>
    </div>
  )
}

function Categorias({ uso, comGratis }: { uso: UsoDoContrato; comGratis: boolean }) {
  const m = uso.mensagens
  if (!m) return null
  const juntas: Record<string, number> = {}
  for (const [k, n] of Object.entries(m.porCategoria)) {
    const nome = CATEGORIA[k] ?? k
    juntas[nome] = (juntas[nome] ?? 0) + n
  }
  const itens = Object.entries(juntas).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  if (!itens.length) return <p className="text-sm text-surface-500">Nenhuma mensagem entregue neste mês ainda.</p>
  return (
    <div>
      {itens.map(([nome, n]) => <Linha key={nome} rotulo={nome} valor={int(n)} />)}
      {comGratis && m.gratisDaMeta > 0 && (
        <Linha rotulo="Dessas, grátis pela Meta" valor={int(m.gratisDaMeta)} />
      )}
    </div>
  )
}

export function ContratoDaUnidade() {
  const { uso, carregando, erro } = useUsoDoContrato()
  return <ContratoDaUnidadeView uso={uso} carregando={carregando} erro={erro} />
}

/** Parte visual da seção (sem hook): recebe o uso pronto. */
export function ContratoDaUnidadeView({ uso, carregando = false, erro = false }: { uso: UsoDoContrato | null; carregando?: boolean; erro?: boolean }) {
  const r = uso ? resumir(uso) : null

  if (!r || !uso?.contrato) {
    return (
      <Bloco>
        <p className="text-sm text-surface-400">
          {carregando ? 'Carregando o uso do mês…' : erro ? 'Não foi possível carregar o uso do mês agora. Tente de novo em alguns minutos.' : 'Sem contrato para mostrar.'}
        </p>
      </Bloco>
    )
  }

  const c = uso.contrato
  const mensagens = r.modelo === 'mensagens'
  const pctBarra = Math.min(100, Math.round(r.pct * 100))
  const corBarra = r.pct >= 0.9 ? 'bg-red-500' : r.pct >= 0.7 ? 'bg-status-pending' : 'bg-brand-500'
  const unidade = mensagens ? 'mensagem' : 'interação'

  return (
    <div className="space-y-4">
      <Bloco>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-xs uppercase tracking-wide text-surface-500">Seu plano</p>
            <p className="text-lg font-semibold text-surface-100 mt-0.5">
              {mensagens ? 'Meta inclusa' : 'Meta pelo uso'} · {brl(c.mensalidadeCents)}/mês
            </p>
            <p className="text-sm text-surface-400 mt-1">
              {int(c.incluso)} {mensagens ? 'mensagens' : 'interações'} por mês · acima disso, {brl(c.excedenteCents)} por {unidade}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-700 px-3 py-1 text-xs font-medium text-surface-200">
            {mensagens ? <MessageCircle className="w-3.5 h-3.5" /> : <Users className="w-3.5 h-3.5" />}
            {mensagens ? 'Por mensagens' : 'Por interações'}
          </span>
        </div>
      </Bloco>

      <Bloco>
        <div className="flex items-center justify-between text-sm">
          <span className="text-surface-300">
            {mensagens ? 'Mensagens entregues' : 'Interações'} em {r.mesNome}
          </span>
          <span className="font-semibold text-surface-100 tabular-nums">
            {int(r.usado)} de {int(r.incluso)}
          </span>
        </div>
        <div className="h-2 bg-surface-800 rounded-full overflow-hidden mt-2" role="progressbar" aria-valuenow={pctBarra} aria-valuemin={0} aria-valuemax={100}>
          <motion.div className={`h-full rounded-full ${corBarra}`} initial={{ width: 0 }} animate={{ width: `${pctBarra}%` }} transition={{ duration: 0.6, ease: 'easeOut' }} />
        </div>
        <div className="mt-3">
          <Linha rotulo="No ritmo atual, fecha o mês em" valor={`~${int(r.previsao)}`} />
          {r.excedenteAgora > 0 && (
            <Linha rotulo="Acima da franquia até agora" valor={`${int(r.excedenteAgora)} · ${brl(r.excedenteAgoraCents)}`} />
          )}
          <Linha rotulo="Excedente previsto no mês" valor={r.excedentePrevistoCents > 0 ? brl(r.excedentePrevistoCents) : 'Nenhum'} />
          <Linha rotulo="Renova em" valor={`${r.diasParaRenovar} ${r.diasParaRenovar === 1 ? 'dia' : 'dias'} (dia 1º)`} />
        </div>
        {r.pct >= 1 && (
          <p className="text-xs text-status-pending flex items-center gap-1.5 mt-3">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            A franquia do mês foi atingida. O atendimento continua e o que passar entra como excedente, conforme o contrato.
          </p>
        )}
        <p className="text-xs text-surface-500 flex items-start gap-1.5 mt-3">
          <Info className="w-3.5 h-3.5 flex-shrink-0 mt-px" />
          {mensagens
            ? 'Contamos cada mensagem que a Meta entregou (de qualquer categoria). É o mesmo número de "Mensagens entregues" do WhatsApp Manager.'
            : 'Interação é cada contato que escreveu para a unidade num dia: o mesmo contato no mesmo dia conta uma vez. Não é o mesmo número do card "Atendimentos" do painel.'}
        </p>
      </Bloco>

      <Bloco>
        <p className="text-sm font-medium text-surface-200">
          {mensagens ? 'Mensagens por categoria da Meta' : 'Mensagens da Meta (só informativo)'}
        </p>
        <p className="text-xs text-surface-500 mt-1 mb-2">
          {mensagens
            ? 'A Meta está incluída na mensalidade e é paga pela Oryon.'
            : 'A Meta é cobrada direto no cartão da unidade. Estes números ajudam a conferir a fatura da Meta; não entram na mensalidade da Oryon.'}
        </p>
        <Categorias uso={uso} comGratis={!mensagens} />
      </Bloco>

      <p className="text-xs text-surface-500">
        Atualizado {new Date(uso.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.
      </p>
    </div>
  )
}
