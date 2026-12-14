// O painel da pessoa desenhado na direção A (Stripe): grupos com título, faixas números → gráficos →
// listas pelo organizador (sem buracos, alturas iguais por linha), três estados distintos, a planta em
// contornos durante a montagem e a transição suave quando um bloco muda de lugar, de tamanho ou de
// representação — a MESMA caixa anima do antes ao depois (Motion `layout`, a técnica FLIP), sem
// desmontar o bloco. Com `prefers-reduced-motion`, nada anima (MotionConfig reducedMotion="user").
//
// Editar por clique (menu do bloco, arrastar) gera AS MESMAS operações que o Copiloto.

import { useMemo, useState } from 'react'
import { LayoutGroup, MotionConfig, motion } from 'framer-motion'
import {
  ArrowDown, ArrowUp, Ban, Check, Circle, CircleSlash, Columns2, GripVertical, MoreHorizontal, PanelTop, Sparkles, Star, Trash2, Undo2, WifiOff,
} from 'lucide-react'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { BarrasPorHora, Comparativo, LinhaNoTempo, MapaDeCalor, Metas, Rosca, Tabela, ValorContado } from '../direcoes/graficos'
import { NOME_DO_VISUAL, fonteDoBloco, type VisualDoBloco } from './fontesDoPainel'
import type { LeituraDoBloco } from './leituras'
import { comporPainel } from './organizador'
import { DIAS_DO_PERIODO, blocosDe, type BlocoDaTela, type Operacao, type TelaSpec } from '../tela'

export type SituacaoDoBloco = 'feito' | 'atual' | 'futuro'
export type Operar = (op: Operacao, descricao: string) => void

const ICONE_DO_ESTADO = { sem_dado: CircleSlash, sem_permissao: Ban, erro: WifiOff } as const
const ROTULO_DO_ESTADO = { zero: 'Zero no período', sem_dado: 'Sem dado', sem_permissao: 'Sem permissão', erro: 'Falhou' } as const

function EstadoDoBloco({ l }: { l: LeituraDoBloco }) {
  if (l.estado === 'ok') return null
  const Icone = l.estado === 'zero' ? Circle : ICONE_DO_ESTADO[l.estado]
  return (
    <div className="dv-estado" data-estado={l.estado}>
      <span className="dv-estado-rotulo"><Icone size={14} aria-hidden="true" />{ROTULO_DO_ESTADO[l.estado]}</span>
      <p>{l.motivo}</p>
    </div>
  )
}

function Conteudo({ l, dias }: { l: LeituraDoBloco; dias: number }) {
  const c = l.conteudo
  if (!c || l.estado === 'sem_dado' || l.estado === 'sem_permissao' || l.estado === 'erro') return <EstadoDoBloco l={l} />
  switch (c.tipo) {
    case 'numero': {
      const v = c.variacao
      return (
        <div className="dv-num">
          <div className="dv-num-linha">
            <span className="dv-num-valor dv-num-tab"><ValorContado de={c.anterior} para={c.valor} formato={c.formato} contar={false} /></span>
            {v.tipo === 'comparada'
              ? <span className="dv-var" data-tom={v.tom} data-direcao={v.direcao}>{v.direcao === 'sobe' ? '↑ ' : v.direcao === 'desce' ? '↓ ' : ''}{v.texto}</span>
              : <span className="dv-var" data-tom="sem">sem comparação</span>}
          </div>
          {l.estado === 'zero' && <span className="dv-zero-selo">zero real</span>}
          {c.detalhe && <span className="dv-detalhe">{c.detalhe}</span>}
          {c.meta && (
            <div className="dv-num-meta" data-atingida={c.meta.atingida}>
              <div className="dv-progresso" aria-hidden="true"><span style={{ width: `${c.meta.progresso * 100}%` }} /></div>
              <span>{c.meta.texto}</span>
            </div>
          )}
        </div>
      )
    }
    case 'mapa': return <MapaDeCalor celulas={c.celulas} />
    case 'linha': return <LinhaNoTempo pontos={c.pontos} />
    case 'rosca': return <Rosca fatias={c.fatias} centro="no total" outras="Outras" />
    case 'comparativo': return <Comparativo itens={c.itens} rotulos={{ atual: `Últimos ${dias} dias`, anterior: `${dias} dias anteriores` }} />
    case 'barras': return <BarrasPorHora itens={c.itens} />
    case 'metas': return <Metas itens={c.itens} />
    case 'tabela': return <Tabela colunas={c.colunas} linhas={c.linhas} total={c.total} />
  }
}

function Esqueleto({ papel }: { papel: BlocoDaTela['papel'] }) {
  const linhas = papel === 'numero' ? [60, 35] : papel === 'lista' ? [100, 100, 100, 70] : [100, 85, 92, 60]
  return <div className="dv-esq" aria-hidden="true">{linhas.map((w, i) => <span key={i} style={{ width: `${w}%` }} />)}</div>
}

/** O menu do bloco: cada escolha é uma operação (as mesmas do Copiloto). */
function MenuDoBloco({ bloco, vizinhos, selecionadoOutro, operar, aoMudarComCopiloto }: {
  bloco: BlocoDaTela
  /** Os blocos da mesma faixa no grupo, em ordem (para Subir e Descer). */
  vizinhos: BlocoDaTela[]
  selecionadoOutro: BlocoDaTela | null
  operar: Operar
  aoMudarComCopiloto: () => void
}) {
  const [aberto, setAberto] = useState(false)
  const fonte = fonteDoBloco(bloco)
  const fazer = (op: Operacao, descricao: string) => { setAberto(false); operar(op, descricao) }
  const nome = `“${bloco.titulo}”`
  const i = vizinhos.findIndex((b) => b.id === bloco.id)
  const visuais = fonte ? (Object.keys(fonte.visuais) as VisualDoBloco[]) : []
  return (
    <Dropdown
      open={aberto}
      onClose={() => setAberto(false)}
      align="right"
      className="w-64"
      anchor={
        <button type="button" className="dv-icbt dv-bloco-menu" onClick={(e) => { e.stopPropagation(); setAberto((a) => !a) }} aria-label={`Opções de ${bloco.titulo}`} aria-haspopup="menu" aria-expanded={aberto}>
          <MoreHorizontal size={16} aria-hidden />
        </button>
      }
    >
      {visuais.length > 1 && (
        <>
          <div className="px-2 pt-2 pb-1 text-2xs font-semibold uppercase tracking-[0.04em] text-surface-400">Mostrar como</div>
          {visuais.map((v) => (
            <DropdownItem key={v} active={bloco.visual === v} icon={bloco.visual === v ? Check : undefined}
              onClick={() => bloco.visual !== v && fazer({ op: 'trocar_visual', blocoId: bloco.id, visual: v }, `${nome} virou ${NOME_DO_VISUAL[v]}`)}>
              {NOME_DO_VISUAL[v].charAt(0).toUpperCase() + NOME_DO_VISUAL[v].slice(1)}
            </DropdownItem>
          ))}
          <DropdownSeparator />
        </>
      )}
      {bloco.destaque
        ? <DropdownItem icon={Undo2} onClick={() => fazer({ op: 'posicionar', blocoId: bloco.id, intencao: 'normal' }, `${nome} sem destaque`)}>Tirar o destaque</DropdownItem>
        : <DropdownItem icon={Star} onClick={() => fazer({ op: 'posicionar', blocoId: bloco.id, intencao: 'destaque' }, `${nome} em destaque`)}>Pôr em destaque</DropdownItem>}
      {!bloco.topo && <DropdownItem icon={PanelTop} onClick={() => fazer({ op: 'posicionar', blocoId: bloco.id, intencao: 'topo' }, `${nome} no topo do grupo`)}>Levar ao topo do grupo</DropdownItem>}
      {selecionadoOutro && (
        <DropdownItem icon={Columns2} onClick={() => fazer({ op: 'lado_a_lado', blocoIds: [selecionadoOutro.id, bloco.id] }, `${nome} ao lado de “${selecionadoOutro.titulo}”`)}>
          Pôr ao lado de “{selecionadoOutro.titulo}”
        </DropdownItem>
      )}
      {(bloco.topo || bloco.par) && <DropdownItem icon={Undo2} onClick={() => fazer({ op: 'posicionar', blocoId: bloco.id, intencao: 'normal' }, `${nome} voltou ao lugar`)}>Voltar ao lugar de sempre</DropdownItem>}
      <DropdownSeparator />
      <DropdownItem icon={ArrowUp} disabled={i <= 0} onClick={() => fazer({ op: 'mover', blocoId: bloco.id, antesDe: vizinhos[i - 1]?.id ?? null }, `${nome} subiu`)}>Antes na faixa</DropdownItem>
      <DropdownItem icon={ArrowDown} disabled={i < 0 || i >= vizinhos.length - 1} onClick={() => fazer({ op: 'mover', blocoId: bloco.id, antesDe: vizinhos[i + 2]?.id ?? null }, `${nome} desceu`)}>Depois na faixa</DropdownItem>
      <DropdownSeparator />
      <DropdownItem icon={Sparkles} onClick={() => { setAberto(false); aoMudarComCopiloto() }}>Mudar com o Copiloto</DropdownItem>
      <DropdownItem icon={Trash2} danger onClick={() => fazer({ op: 'remover', blocoId: bloco.id }, `${nome} saiu do painel`)}>Tirar do painel</DropdownItem>
    </Dropdown>
  )
}

interface Props {
  spec: TelaSpec
  leituras: Record<string, LeituraDoBloco | undefined>
  colunas: number
  /** Sem edição: celular, "antes" do antes × depois. */
  somenteLeitura?: boolean
  /** Situação de cada bloco na montagem (sem montagem: todos "feito"). */
  situacao?: (id: string) => SituacaoDoBloco
  /** O bloco que o Copiloto está mexendo agora (anel). */
  daVez?: string | null
  selecionado?: string | null
  aoSelecionar?: (id: string | null) => void
  operar?: Operar
  aoMudarComCopiloto?: (id: string) => void
  /** Namespace das animações (dois painéis lado a lado não trocam blocos entre si). */
  idDaAnimacao?: string
}

export function PainelA({ spec, leituras, colunas, somenteLeitura, situacao, daVez, selecionado, aoSelecionar, operar, aoMudarComCopiloto, idDaAnimacao = 'painel' }: Props) {
  const blocos = blocosDe(spec)
  const porId = useMemo(() => new Map(blocos.map((b) => [b.id, b])), [blocos])
  const grupos = useMemo(() => comporPainel(blocos, colunas), [blocos, colunas])
  const [arrastado, setArrastado] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<string | null>(null)
  const [pegando, setPegando] = useState<string | null>(null)
  const dias = DIAS_DO_PERIODO[spec.parametros.periodo]
  const sel = selecionado ? porId.get(selecionado) ?? null : null
  const editavel = !somenteLeitura && !!operar

  const vizinhosDe = (b: BlocoDaTela) => blocos.filter((x) => x.grupo === b.grupo && x.papel === b.papel).sort((a, c) => a.prioridade - c.prioridade)

  const soltar = (sobre: string) => {
    const b = arrastado ? porId.get(arrastado) : null
    const destino = porId.get(sobre)
    if (!b || !destino || b.id === destino.id || !operar) return
    operar({ op: 'mover', blocoId: b.id, antesDe: destino.id }, `“${b.titulo}” mudou de lugar`)
  }

  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.32, ease: [0.2, 0.7, 0.2, 1] }}>
      <LayoutGroup id={idDaAnimacao}>
        {grupos.map((g) => (
          <section key={g.grupo} className="dv-grupo" aria-labelledby={`${idDaAnimacao}-g-${g.grupo}`}>
            <motion.header layout="position" className="dv-grupo-cab">
              <h2 id={`${idDaAnimacao}-g-${g.grupo}`} className="dv-grupo-titulo">{g.titulo}</h2>
              <p className="dv-grupo-desc">{g.descricao}</p>
            </motion.header>
            {g.linhas.map((linha, k) => (
              <div key={`${g.grupo}-${k}`} className="dv-linha" data-faixa={linha.tipo} style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}>
                {linha.itens.map((it) => {
                  const b = porId.get(it.id)!
                  const sit = situacao?.(b.id) ?? 'feito'
                  const l = leituras[b.id]
                  const pronto = sit === 'feito' || (sit === 'atual' && !!l)
                  const podeEditar = editavel && sit === 'feito'
                  return (
                    <motion.section
                      key={b.id}
                      layoutId={`${idDaAnimacao}-${b.id}`}
                      layout
                      className="dv-bloco"
                      data-faixa={b.papel}
                      data-visual={b.visual}
                      data-estado={l?.estado}
                      data-situacao={sit === 'feito' && !l ? 'carregando' : sit}
                      data-selecionado={selecionado === b.id || undefined}
                      data-davez={daVez === b.id || undefined}
                      data-destaque={b.destaque || undefined}
                      data-arrastando={arrastado === b.id || undefined}
                      data-alvo={(alvo === b.id && arrastado !== b.id) || undefined}
                      style={{ gridColumn: `span ${it.colunas}` }}
                      aria-busy={!l}
                      aria-labelledby={`${idDaAnimacao}-b-${b.id}`}
                      onClick={!somenteLeitura && aoSelecionar && sit === 'feito' ? () => aoSelecionar(selecionado === b.id ? null : b.id) : undefined}
                    >
                      <div
                        className="dv-bloco-dentro"
                        draggable={podeEditar && pegando === b.id}
                        onDragStart={(e) => { setArrastado(b.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.id) }}
                        onDragEnd={() => { setArrastado(null); setAlvo(null); setPegando(null) }}
                        onDragOver={(e) => { const a = arrastado ? porId.get(arrastado) : null; if (a && a.papel === b.papel) { e.preventDefault(); setAlvo(b.id) } }}
                        onDragLeave={() => setAlvo((x) => (x === b.id ? null : x))}
                        onDrop={(e) => { e.preventDefault(); soltar(b.id); setArrastado(null); setAlvo(null); setPegando(null) }}
                      >
                        <header className="dv-bloco-cab">
                          <motion.h3 layout="position" id={`${idDaAnimacao}-b-${b.id}`} className="dv-bloco-titulo">{b.titulo}</motion.h3>
                          {podeEditar && (
                            <span className="dv-bloco-acoes" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className="dv-icbt dv-alca"
                                aria-label={`Arrastar ${b.titulo} (ou use Antes e Depois no menu)`}
                                title="Arrastar para mudar de lugar na faixa"
                                onPointerDown={() => setPegando(b.id)}
                                onPointerUp={() => setPegando(null)}
                              >
                                <GripVertical size={15} aria-hidden />
                              </button>
                              <MenuDoBloco
                                bloco={b}
                                vizinhos={vizinhosDe(b)}
                                selecionadoOutro={sel && sel.id !== b.id ? sel : null}
                                operar={operar!}
                                aoMudarComCopiloto={() => aoMudarComCopiloto?.(b.id)}
                              />
                            </span>
                          )}
                        </header>
                        {sit === 'futuro' ? <div className="dv-planta-vazia" aria-hidden="true" />
                          : !pronto || !l ? <Esqueleto papel={b.papel} />
                            : (
                              <motion.div key={`${b.visual}-${dias}`} className="dv-bloco-corpo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
                                <Conteudo l={l} dias={dias} />
                                {l.conteudo && (l.estado === 'ok' || l.estado === 'zero') && <p className="dv-frase">{l.frase}</p>}
                                <footer className="dv-fonte">{l.fonte}</footer>
                              </motion.div>
                            )}
                      </div>
                    </motion.section>
                  )
                })}
              </div>
            ))}
          </section>
        ))}
      </LayoutGroup>
    </MotionConfig>
  )
}
