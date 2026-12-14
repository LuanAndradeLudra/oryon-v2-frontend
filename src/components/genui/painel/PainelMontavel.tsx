// Um painel da pessoa no Dashboard: a zona `livre` em grade de 12 colunas (uma no celular), com os
// blocos do catálogo e os dados lidos por referência. Editar por clique (arrastar, menu do bloco,
// remover) gera AS MESMAS operações que o Copiloto (desenho v2 §5.4).

import { useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowUp, Check, GripVertical, History, MoreHorizontal, Pencil, RotateCcw, Trash2, Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/Button'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { CabecalhoDoPainel } from '@/components/dashboard/CabecalhoDoPainel'
import type { AbaDoPainel } from '@/lib/abaDoPainel'
import { BlocoGerado } from '../BlocoGerado'
import { CONSULTAS } from '../consultas'
import { fonteDoBloco, montarBloco, PERIODOS_DO_PAINEL, type BlocoDoPainel, type Colunas, type FonteDoPainel, type PeriodoDoPainel } from '../fontes'
import { useVisao } from '../motor'
import { horaDeBrasilia } from '../regras'
import { blocosDe, visaoDoPainel, type Operacao, type TelaSpec } from '../tela'
import type { VersaoDoPainel } from '../armazenamento'
import type { TipoDeBloco } from '../tipos'
import '../genui.css'

const COLUNAS: Record<Colunas, string> = { 4: 'lg:col-span-4', 6: 'lg:col-span-6', 8: 'lg:col-span-8', 12: 'lg:col-span-12' }
const PERIODO_CURTO: Record<PeriodoDoPainel, string> = { hoje: 'Hoje', ontem: 'Ontem', '7d': '7 dias', '30d': '30 dias', mes: 'Este mês', mes_anterior: 'Mês anterior', '90d': '90 dias' }
const TIPO: Partial<Record<TipoDeBloco, string>> = { metrica: 'Número', barras: 'Barras', lista: 'Lista', alerta: 'Aviso' }
const LARGURA: Array<{ v: Colunas; rotulo: string }> = [{ v: 4, rotulo: 'Um terço' }, { v: 6, rotulo: 'Metade' }, { v: 8, rotulo: 'Dois terços' }, { v: 12, rotulo: 'Inteira' }]

type Operar = (op: Operacao, descricao: string) => void

function Rotulo({ children }: { children: ReactNode }) {
  return <div className="px-2 pt-2 pb-1 text-2xs font-semibold uppercase tracking-[0.04em] text-surface-400">{children}</div>
}

/** O menu do bloco: período, como mostrar, largura, ordem e remover. Cada escolha é uma operação. */
function MenuDoBloco({ bloco, indice, total, operar }: { bloco: BlocoDoPainel; indice: number; total: number; operar: Operar }) {
  const [aberto, setAberto] = useState(false)
  const fonte = fonteDoBloco(bloco)
  const fazer = (op: Operacao, descricao: string) => { setAberto(false); operar(op, descricao) }
  const nome = `“${bloco.titulo}”`
  const item = 'h-11 sm:h-8'
  return (
    <Dropdown
      open={aberto}
      onClose={() => setAberto(false)}
      align="right"
      className="w-60"
      anchor={
        <button
          type="button"
          onClick={() => setAberto((a) => !a)}
          aria-label={`Opções de ${bloco.titulo}`}
          aria-haspopup="menu"
          aria-expanded={aberto}
          className="w-11 h-11 sm:w-7 sm:h-7 -my-2 sm:my-0 inline-flex items-center justify-center rounded-[6px] text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent-dark)]"
        >
          <MoreHorizontal className="w-4 h-4" aria-hidden />
        </button>
      }
    >
      {fonte?.segue && (
        <>
          <Rotulo>Período</Rotulo>
          {PERIODOS_DO_PAINEL.map((p) => (
            <DropdownItem key={p} className={item} active={bloco.periodo === p} icon={bloco.periodo === p ? Check : undefined}
              onClick={() => fazer({ op: 'configurar', blocoId: bloco.id, mudancas: { periodo: p } }, `${nome}: ${PERIODO_CURTO[p].toLowerCase()}`)}>
              {PERIODO_CURTO[p]}
            </DropdownItem>
          ))}
          <DropdownSeparator />
        </>
      )}
      {fonte && Object.keys(fonte.tipos).length > 1 && (
        <>
          <Rotulo>Mostrar como</Rotulo>
          {(Object.keys(fonte.tipos) as TipoDeBloco[]).map((t) => (
            <DropdownItem key={t} className={item} active={bloco.tipo === t} icon={bloco.tipo === t ? Check : undefined}
              onClick={() => fazer({ op: 'configurar', blocoId: bloco.id, mudancas: { tipo: t, ...(t === 'barras' && bloco.colunas < 6 ? { colunas: 6 as Colunas } : {}) } }, `${nome} em ${(TIPO[t] ?? t).toLowerCase()}`)}>
              {TIPO[t] ?? t}
            </DropdownItem>
          ))}
          <DropdownSeparator />
        </>
      )}
      <Rotulo>Largura</Rotulo>
      {LARGURA.map((l) => (
        <DropdownItem key={l.v} className={cn(item, 'hidden lg:flex')} active={bloco.colunas === l.v} icon={bloco.colunas === l.v ? Check : undefined}
          onClick={() => fazer({ op: 'configurar', blocoId: bloco.id, mudancas: { colunas: l.v } }, `${nome}: largura ${l.rotulo.toLowerCase()}`)}>
          {l.rotulo}
        </DropdownItem>
      ))}
      <p className="px-2 pb-1 text-2xs text-surface-400 lg:hidden">No celular, cada bloco ocupa a linha inteira.</p>
      <DropdownSeparator />
      <DropdownItem className={item} icon={ArrowUp} disabled={indice === 0} onClick={() => fazer({ op: 'mover', blocoId: bloco.id, posicao: indice - 1 }, `${nome} subiu`)}>Subir</DropdownItem>
      <DropdownItem className={item} icon={ArrowDown} disabled={indice === total - 1} onClick={() => fazer({ op: 'mover', blocoId: bloco.id, posicao: indice + 1 }, `${nome} desceu`)}>Descer</DropdownItem>
      <DropdownSeparator />
      <DropdownItem className={item} icon={Trash2} danger onClick={() => fazer({ op: 'remover', blocoId: bloco.id }, `${nome} saiu do painel`)}>Remover do painel</DropdownItem>
    </Dropdown>
  )
}

/** O menu do painel: renomear, histórico, voltar ao padrão e excluir. */
function MenuDoPainel({ spec, historico, aoRenomear, aoRestaurar, aoVoltarAoPadrao, aoExcluir }: {
  spec: TelaSpec
  historico: VersaoDoPainel[]
  aoRenomear: (titulo: string) => void
  aoRestaurar: (v: VersaoDoPainel) => void
  aoVoltarAoPadrao: () => void
  aoExcluir: () => void
}) {
  const [aberto, setAberto] = useState(false)
  const [janela, setJanela] = useState<'nome' | 'historico' | null>(null)
  const [nome, setNome] = useState(spec.titulo)
  const item = 'h-11 sm:h-8'
  return (
    <>
      <Dropdown
        open={aberto}
        onClose={() => setAberto(false)}
        align="right"
        className="w-60"
        anchor={
          <Button variant="neutral" size="sm" iconOnly aria-label="Opções do painel" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((a) => !a)} className="max-sm:h-11 max-sm:w-11">
            <MoreHorizontal className="w-4 h-4" aria-hidden />
          </Button>
        }
      >
        <DropdownItem className={item} icon={Pencil} onClick={() => { setAberto(false); setNome(spec.titulo); setJanela('nome') }}>Renomear</DropdownItem>
        <DropdownItem className={item} icon={History} disabled={!historico.length} onClick={() => { setAberto(false); setJanela('historico') }}>Histórico</DropdownItem>
        <DropdownSeparator />
        <DropdownItem className={item} icon={RotateCcw} onClick={() => { setAberto(false); aoVoltarAoPadrao() }}>Voltar ao padrão</DropdownItem>
        <DropdownItem className={item} icon={Trash2} danger onClick={() => { setAberto(false); aoExcluir() }}>Excluir este painel</DropdownItem>
      </Dropdown>

      <Modal
        open={janela === 'nome'}
        onClose={() => setJanela(null)}
        title="Renomear o painel"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="neutral" size="sm" onClick={() => setJanela(null)}>Cancelar</Button>
            <Button size="sm" disabled={!nome.trim()} onClick={() => { aoRenomear(nome.trim()); setJanela(null) }}>Salvar</Button>
          </div>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); if (nome.trim()) { aoRenomear(nome.trim()); setJanela(null) } }}>
          <label htmlFor="genui-nome-do-painel" className="block text-xs font-medium text-surface-300 mb-1.5">Nome</label>
          <Input id="genui-nome-do-painel" size="lg" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} autoFocus />
        </form>
      </Modal>

      <Modal open={janela === 'historico'} onClose={() => setJanela(null)} title="Histórico do painel">
        <p className="text-xs text-surface-400 mb-3">As últimas mudanças, da mais nova para a mais antiga. Voltar a uma versão também pode ser desfeito.</p>
        <ol className="flex flex-col divide-y divide-surface-700/60">
          {historico.map((v, i) => (
            <li key={`${v.em}-${i}`} className="flex items-center gap-3 py-2.5">
              <span className="text-xs tabular-nums text-surface-400 w-11 flex-shrink-0">{horaDeBrasilia(v.em)}</span>
              <span className="flex-1 min-w-0 text-[13px] text-surface-100 break-words">{v.descricao}</span>
              {i === 0
                ? <span className="text-2xs text-surface-400">atual</span>
                : <Button variant="neutral" size="sm" onClick={() => { aoRestaurar(v); setJanela(null) }}>Voltar a esta</Button>}
            </li>
          ))}
        </ol>
      </Modal>
    </>
  )
}

interface Props {
  spec: TelaSpec
  aba: AbaDoPainel
  onAba: (a: AbaDoPainel) => void
  operar: Operar
  fontes: FonteDoPainel[]
  /** O bloco que o Copiloto acabou de mexer (acende uma vez). */
  realce: { id: string; n: number } | null
  historico: VersaoDoPainel[]
  podeDesfazer: boolean
  aoDesfazer: () => void
  aoRenomear: (titulo: string) => void
  aoRestaurar: (v: VersaoDoPainel) => void
  aoVoltarAoPadrao: () => void
  aoExcluir: () => void
}

/** Sugestões do painel vazio: as métricas do catálogo primeiro, depois as mais usadas. */
const SUGERIDAS = ['fila', 'ia', 'parados', 'conversas_novas', 'tempo_resposta', 'metas']

export function PainelMontavel({ spec, aba, onAba, operar, fontes, realce, historico, podeDesfazer, aoDesfazer, aoRenomear, aoRestaurar, aoVoltarAoPadrao, aoExcluir }: Props) {
  const semMovimento = useReducedMotion()
  const visao = useMemo(() => visaoDoPainel(spec), [spec])
  const { estados, atrasos, recarregarBloco } = useVisao(visao, CONSULTAS)
  const blocos = blocosDe(spec)
  const [arrastado, setArrastado] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<string | null>(null)
  const [pegando, setPegando] = useState<string | null>(null)

  const sugeridas = [
    ...fontes.filter((f) => f.id.startsWith('metrica:')).slice(0, 3),
    ...SUGERIDAS.map((id) => fontes.find((f) => f.id === id)).filter((f): f is FonteDoPainel => !!f),
  ].filter((f) => !blocos.some((b) => b.fonte === f.id))

  const soltar = (sobre: string) => {
    if (!arrastado || arrastado === sobre) return
    const destino = blocos.findIndex((b) => b.id === sobre)
    const b = blocos.find((x) => x.id === arrastado)
    if (destino >= 0 && b) operar({ op: 'mover', blocoId: arrastado, posicao: destino }, `“${b.titulo}” mudou de lugar`)
  }

  return (
    <div className="flex flex-col gap-3.5">
      <CabecalhoDoPainel
        aba={aba}
        onAba={onAba}
        subtitulo={<span>{spec.titulo} · seu painel, só você vê</span>}
        direita={
          <>
            {podeDesfazer && (
              <Button variant="neutral" size="sm" onClick={aoDesfazer} leftIcon={<Undo2 className="w-3.5 h-3.5" aria-hidden />} className="max-sm:h-11">
                Desfazer
              </Button>
            )}
            <MenuDoPainel spec={spec} historico={historico} aoRenomear={aoRenomear} aoRestaurar={aoRestaurar} aoVoltarAoPadrao={aoVoltarAoPadrao} aoExcluir={aoExcluir} />
          </>
        }
      />

      {!blocos.length ? (
        <div className="rounded-[10px] border border-dashed border-[var(--bd2)] px-4 py-8 text-center">
          <p className="text-[15px] font-semibold text-surface-100">Este painel está vazio</p>
          <p className="mt-1 text-[13px] text-surface-400">Peça ao Copiloto aqui embaixo o que quer ver, ou comece por um destes:</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {sugeridas.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  const b = montarBloco(f, { id: `b-${f.id.replace(/[^a-z0-9]+/gi, '-')}-${Date.now().toString(36)}`, periodo: spec.parametros.periodo })
                  if (b) operar({ op: 'adicionar', bloco: b }, `“${b.titulo}” entrou no painel`)
                }}
                className="min-h-11 sm:min-h-8 px-3 rounded-full border border-[var(--bd2)] text-[13px] text-surface-100 hover:bg-[var(--rowhover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent-dark)]"
              >
                + {f.rotulo}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 items-start">
          <AnimatePresence initial={false}>
            {blocos.map((b, i) => (
              <motion.div
                key={b.id}
                layout={semMovimento ? false : 'position'}
                initial={semMovimento ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={semMovimento ? undefined : { opacity: 0, scale: 0.98, transition: { duration: 0.15 } }}
                transition={{ duration: 0.18, ease: [0.2, 0.7, 0.2, 1] }}
                className={cn('min-w-0', COLUNAS[b.colunas])}
              >
                {/* Arrastar é o do navegador (o motion.div usa onDragStart para outro gesto): no computador, pela alça. */}
                <div
                  className={cn('relative', arrastado === b.id && 'genui-arrastando', alvo === b.id && arrastado !== b.id && 'genui-alvo-de-soltar')}
                  draggable={pegando === b.id}
                  onDragStart={(e) => { setArrastado(b.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.id) }}
                  onDragEnd={() => { setArrastado(null); setAlvo(null); setPegando(null) }}
                  onDragOver={(e) => { if (arrastado) { e.preventDefault(); setAlvo(b.id) } }}
                  onDragLeave={() => setAlvo((a) => (a === b.id ? null : a))}
                  onDrop={(e) => { e.preventDefault(); soltar(b.id); setArrastado(null); setAlvo(null); setPegando(null) }}
                >
                  {/* O bloco que o Copiloto acabou de mexer acende uma vez (o anel nasce de novo a cada mexida). */}
                  {realce?.id === b.id && <span key={realce.n} className="genui-realce-anel" aria-hidden />}
                  <BlocoGerado
                    bloco={b}
                    estado={estados[b.id]}
                    atraso={atrasos[b.id]}
                    onRecarregar={() => recarregarBloco(b.id)}
                    acoes={
                      <div className="flex items-center gap-0.5 flex-shrink-0">
                        <button
                          type="button"
                          aria-label={`Arrastar ${b.titulo} (ou use Subir e Descer no menu)`}
                          title="Arrastar para mudar de lugar"
                          onPointerDown={() => setPegando(b.id)}
                          onPointerUp={() => setPegando(null)}
                          className="hidden lg:inline-flex w-7 h-7 items-center justify-center rounded-[6px] text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] cursor-grab active:cursor-grabbing"
                        >
                          <GripVertical className="w-4 h-4" aria-hidden />
                        </button>
                        <MenuDoBloco bloco={b} indice={i} total={blocos.length} operar={operar} />
                      </div>
                    }
                  />
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}
