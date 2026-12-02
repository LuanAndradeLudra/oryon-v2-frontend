import { useEffect, useState, type ReactNode } from 'react'
import { Check, LifeBuoy, Search, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { cn } from '@/lib/utils'
import type { ItemDaFila, ResumoDaFila, SituacaoDaFila } from '@/types/support'
import { ORIGENS_DO_PROBLEMA, type OrigemDoProblema } from '../supportModel'
import { STATUS_NA_FILA } from './modeloDaFila'
import { IconeDoTipo, PontoDaSituacao, SeloP } from './PecasDaFila'
import { TIPOS, fechado, prazoEmTexto, tipoDe, type TipoDoChamado } from './tipoDoChamado'
import { VISOES, gruposDaFila, type VisaoDaFila } from './ordemDaFila'

export type { VisaoDaFila } from './ordemDaFila'

export interface FiltrosDaLista {
  situacao: SituacaoDaFila
  empresa: string | null
  origem: OrigemDoProblema | null
  soSinais: boolean
  tipo: TipoDoChamado | null
}

const SITUACOES: Array<[SituacaoDaFila, string]> = [['abertos', 'Em aberto'], ['encerrados', 'Resolvidos e encerrados'], ['todos', 'Todas']]

/**
 * LISTA DA FILA (ORY-137/138). Cada chamado em 3 linhas, com o ícone do tipo à
 * esquerda (como o avatar numa lista de conversas):
 *  1. empresa · P0/P1 (só quando há) · prazo (vermelho vencido, âmbar perto);
 *  2. o relato do cliente em até 2 linhas — em negrito sem 1ª resposta ("não lido");
 *  3. ponto da situação · situação · dono · número.
 * Grupos Prazo vencido / Abertos / Resolvidos e encerrados, pelo prazo. O
 * filtro (tipo, situação, empresa, origem) fica dentro da busca. Seleção em
 * lote: a caixa aparece sobre o ícone ao passar o mouse (padrão Gmail) e, com
 * algo marcado, a barra de lote toma o lugar das abas.
 */
export function ListaDaFila({
  itens, erro, proximo, carregandoMais, onCarregarMais, onTentarDeNovo, selecionadoId, onAbrir,
  visao, onVisao, contadores, filtros, onFiltros, empresas, busca, onBusca, celular, agora, aberto = null,
  marcados, onMarcar, barraDeLote,
}: {
  itens: ItemDaFila[] | null
  /** Motivo da falha ao carregar (null: carregou). */
  erro: string | null
  proximo: string | null
  carregandoMais: boolean
  onCarregarMais: () => void
  onTentarDeNovo: () => void
  selecionadoId: string | null
  onAbrir: (id: string) => void
  visao: VisaoDaFila
  onVisao: (v: VisaoDaFila) => void
  contadores: ResumoDaFila['contadores'] | null
  filtros: FiltrosDaLista
  onFiltros: (f: Partial<FiltrosDaLista>) => void
  empresas: ResumoDaFila['empresas']
  busca: string
  onBusca: (b: string) => void
  celular: boolean
  agora: number
  /** O chamado aberto agora (por link, busca ou atalho), para quando ele não está nesta página da lista. */
  aberto?: { id: string; numero: string; titulo: string } | null
  marcados: ReadonlySet<string>
  onMarcar: (id: string) => void
  barraDeLote?: ReactNode
}) {
  const abertoFora = aberto && itens && !itens.some((i) => i.id === aberto.id) ? aberto : null
  const [verFiltros, setVerFiltros] = useState(false)
  // O chamado aberto (por link, J/K, busca ou avanço) entra na área visível da lista.
  useEffect(() => {
    if (!selecionadoId) return
    const id = requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-item-da-fila="${selecionadoId}"]`)?.scrollIntoView?.({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(id)
  }, [selecionadoId, itens])
  const ativos = [filtros.situacao !== 'abertos', !!filtros.empresa, !!filtros.origem, filtros.soSinais, !!filtros.tipo].filter(Boolean).length
  const numeroDaAba = (v: VisaoDaFila) => (v === 'sem_dono' ? contadores?.semDono : v === 'urgentes' ? contadores?.urgentes : undefined)
  const algumMarcado = marcados.size > 0

  return (
    <aside className={cn('flex flex-col min-h-0 bg-surface-950', celular ? 'flex-1 min-w-0' : 'w-[360px] flex-shrink-0 border-r border-surface-800')} aria-label="Fila">
      <div className="px-3 pt-3 flex flex-col gap-2">
        <div className="flex items-center gap-2 h-8 px-2.5 rounded-[8px] bg-surface-900 focus-within:ring-1 focus-within:ring-surface-600">
          <Search className="w-3.5 h-3.5 text-surface-400 flex-shrink-0" aria-hidden />
          <input value={busca} onChange={(e) => onBusca(e.target.value)} placeholder="Buscar em todos os clientes" maxLength={80}
            aria-label="Buscar em todos os clientes" className="flex-1 min-w-0 bg-transparent text-[13px] text-surface-100 placeholder:text-surface-500 outline-none" />
          <Dropdown open={verFiltros} onClose={() => setVerFiltros(false)} align="right" className="w-[260px] max-h-[70vh] overflow-y-auto" anchor={(
            <button type="button" onClick={() => setVerFiltros((v) => !v)} aria-label={`Filtrar${ativos ? ` (${ativos} ativos)` : ''}`} title="Filtrar"
              aria-haspopup="menu" aria-expanded={verFiltros}
              className={cn('h-6 min-w-6 px-1 rounded-[5px] flex items-center justify-center gap-1 text-[11px] font-semibold',
                ativos ? 'bg-surface-700 text-surface-50' : 'text-surface-400 hover:text-surface-100')}>
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden />{ativos > 0 && <span className="tabular-nums">{ativos}</span>}
            </button>
          )}>
            <Cabecalho>Tipo</Cabecalho>
            <DropdownItem active={!filtros.tipo} onClick={() => onFiltros({ tipo: null })}>Todos os tipos</DropdownItem>
            {(Object.keys(TIPOS) as TipoDoChamado[]).map((t) => (
              <DropdownItem key={t} icon={TIPOS[t].icone} active={filtros.tipo === t} onClick={() => onFiltros({ tipo: filtros.tipo === t ? null : t })}>{TIPOS[t].nome}</DropdownItem>
            ))}
            <DropdownSeparator />
            <Cabecalho>Situação</Cabecalho>
            {SITUACOES.map(([s, nome]) => (
              <DropdownItem key={s} active={filtros.situacao === s} onClick={() => onFiltros({ situacao: s })}>{nome}</DropdownItem>
            ))}
            <DropdownItem icon={filtros.soSinais ? Check : undefined} active={filtros.soSinais} onClick={() => onFiltros({ soSinais: !filtros.soSinais })}>Só os automáticos</DropdownItem>
            {empresas.length > 0 && (
              <>
                <DropdownSeparator />
                <Cabecalho>Empresa</Cabecalho>
                <DropdownItem active={!filtros.empresa} onClick={() => onFiltros({ empresa: null })}>Todas</DropdownItem>
                {empresas.map((e) => (
                  <DropdownItem key={e.id} active={filtros.empresa === e.id} onClick={() => onFiltros({ empresa: filtros.empresa === e.id ? null : e.id })}>
                    {e.nome}{e.abertos ? ` · ${e.abertos}` : ''}
                  </DropdownItem>
                ))}
              </>
            )}
            <DropdownSeparator />
            <Cabecalho>Origem</Cabecalho>
            <DropdownItem active={!filtros.origem} onClick={() => onFiltros({ origem: null })}>Todas</DropdownItem>
            {(Object.keys(ORIGENS_DO_PROBLEMA) as OrigemDoProblema[]).map((o) => (
              <DropdownItem key={o} active={filtros.origem === o} onClick={() => onFiltros({ origem: filtros.origem === o ? null : o })}>{ORIGENS_DO_PROBLEMA[o]}</DropdownItem>
            ))}
          </Dropdown>
        </div>
        {barraDeLote ?? (
          <div role="tablist" aria-label="Visões da fila" className="flex items-center gap-3 border-b border-surface-800 -mx-3 px-3 h-[33px]">
            {VISOES.map(([v, nome]) => {
              const n = numeroDaAba(v)
              return (
                <button key={v} type="button" role="tab" aria-selected={visao === v} onClick={() => onVisao(v)}
                  className={cn('h-full text-[12.5px] whitespace-nowrap flex items-center gap-1',
                    visao === v ? 'text-surface-50 font-semibold shadow-[inset_0_-2px_0_currentColor]' : 'text-surface-400 hover:text-surface-100')}>
                  {nome}
                  {n !== undefined && n > 0 && <span className={cn('text-[11px] tabular-nums', v === 'urgentes' ? 'text-warning' : 'text-surface-500')}>{n}</span>}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {erro && !itens?.length ? (
          <ErrorState compact hint={erro} onRetry={onTentarDeNovo} />
        ) : itens === null ? (
          <p className="px-4 py-3 text-xs text-surface-400" role="status">Carregando a fila…</p>
        ) : itens.length === 0 ? (
          <div className="px-3">
            <EmptyState icon={LifeBuoy} title={busca ? 'Nada com esse termo' : 'Fila limpa'}
              hint={busca ? (filtros.situacao === 'todos' ? 'Nenhum chamado com esse termo.' : 'Nada com esse termo nesta situação.') : 'Nenhum chamado nesta visão.'} />
            {busca && filtros.situacao !== 'todos' && (
              <div className="px-1 pt-2">
                <Button size="sm" variant="neutral" onClick={() => onFiltros({ situacao: 'todos' })}>Procurar também nos encerrados</Button>
              </div>
            )}
          </div>
        ) : (
          <>
            {abertoFora && (
              <div className="px-4 py-2.5 border-b border-surface-800 bg-[var(--sel)] flex flex-col gap-0.5" aria-current="true">
                <span className="text-[11px] font-semibold text-surface-300">Aberto agora · fora desta página da fila</span>
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-xs font-semibold text-surface-300 tabular-nums flex-shrink-0">{abertoFora.numero}</span>
                  <span className="text-[13px] font-semibold text-surface-100 truncate">{abertoFora.titulo}</span>
                </span>
              </div>
            )}
            {gruposDaFila(itens, agora).map(([nome, lista]) => (
              <section key={nome} aria-label={nome}>
                <h3 className={cn('px-4 pt-3 pb-1 text-[11.5px] font-semibold', nome === 'Prazo vencido' ? 'text-danger' : 'text-surface-500')}>{nome} · {lista.length}</h3>
                <ul>
                  {lista.map((c) => (
                    <ItemDaLista key={c.id} c={c} agora={agora} ativo={c.id === selecionadoId} marcado={marcados.has(c.id)}
                      algumMarcado={algumMarcado} onAbrir={onAbrir} onMarcar={onMarcar} />
                  ))}
                </ul>
              </section>
            ))}
            {proximo && (
              <div className="p-3">
                <Button variant="neutral" size="sm" className="w-full" loading={carregandoMais} onClick={onCarregarMais}>Carregar mais</Button>
              </div>
            )}
          </>
        )}
      </div>

      {!celular && (
        <p className="px-3 py-1.5 border-t border-surface-800 text-[11px] text-surface-500 flex gap-3">
          <span><kbd className="font-mono text-surface-400">J</kbd>/<kbd className="font-mono text-surface-400">K</kbd> navegar</span>
          <span><kbd className="font-mono text-surface-400">A</kbd> assumir</span>
          <span><kbd className="font-mono text-surface-400">R</kbd> responder</span>
        </p>
      )}
    </aside>
  )
}

function Cabecalho({ children }: { children: ReactNode }) {
  return <p className="px-3 pt-2 pb-1 text-[11.5px] font-semibold text-surface-400">{children}</p>
}

function ItemDaLista({ c, agora, ativo, marcado, algumMarcado, onAbrir, onMarcar }: {
  c: ItemDaFila; agora: number; ativo: boolean; marcado: boolean; algumMarcado: boolean
  onAbrir: (id: string) => void; onMarcar: (id: string) => void
}) {
  const prazo = fechado(c) ? null : prazoEmTexto(c.proximoPrazo, agora)
  // "Não lido": chamado da empresa ainda sem a 1ª resposta da Oryon.
  const novo = c.kind === 'sup' && !c.primeiraRespostaEm && !fechado(c)
  const situacao = STATUS_NA_FILA[c.status].replace(' · falta a confirmação', '')
  return (
    <li>
      <div role="button" tabIndex={0} data-item-da-fila={c.id} aria-current={ativo ? 'true' : undefined}
        onClick={() => onAbrir(c.id)}
        // Só a própria linha abre pelo teclado: Espaço na caixa de seleção (dentro dela) marca, não abre.
        onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAbrir(c.id) } }}
        className={cn('group w-full text-left px-3 py-2.5 flex gap-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand-500',
          marcado ? 'bg-[var(--fila-marcado-bg)]' : ativo ? 'bg-[var(--sel)]' : 'hover:bg-[var(--rowhover)]')}>
        <span className="relative w-8 h-8 flex-shrink-0">
          <span className={cn('absolute inset-0 transition-opacity', algumMarcado || marcado ? 'opacity-0' : 'group-hover:opacity-0 group-focus-within:opacity-0')}>
            <IconeDoTipo tipo={tipoDe(c)} />
          </span>
          <label onClick={(e) => e.stopPropagation()}
            className={cn('absolute inset-0 flex items-center justify-center rounded-[8px] bg-surface-800 transition-opacity cursor-pointer',
              algumMarcado || marcado ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100')}>
            <input type="checkbox" checked={marcado} onChange={() => onMarcar(c.id)} aria-label={`Selecionar ${c.numero}`}
              className="w-4 h-4 accent-[var(--sup-conv-solid)]" />
          </label>
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-[12px] text-surface-400 min-w-0">
            <span className="truncate">{c.tenantNome}</span>
            <SeloP p={c.prioridade} />
            {prazo && (
              <span className={cn('ml-auto whitespace-nowrap text-[11.5px] flex-shrink-0',
                prazo.tom === 'perigo' ? 'text-danger' : prazo.tom === 'atencao' ? 'text-warning' : 'text-surface-500')}>{prazo.curto}</span>
            )}
          </span>
          <span className={cn('text-[13px] leading-snug line-clamp-2 break-words', novo ? 'text-surface-50 font-semibold' : 'text-surface-200')}>{c.descricao}</span>
          <span className="flex items-center gap-1.5 text-[11.5px] text-surface-500 min-w-0 whitespace-nowrap">
            <PontoDaSituacao status={c.status} />
            <span className="truncate">{situacao} · {c.responsavel?.split(' ')[0] ?? 'sem dono'}</span>
            <span className="ml-auto font-mono tabular-nums">{c.numero}</span>
          </span>
        </span>
      </div>
    </li>
  )
}
