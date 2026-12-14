// O catálogo da prévia, com o visual do próprio app (tokens do tema, dark mode, celular).
// Componentes "burros": recebem props prontas das leituras e só desenham. Ação = cartão de aprovação.
//
// Cor: âmbar/vermelho/verde só para estado; teal sólido em contador e link; teal suave no selecionado;
// o gradiente fica só no botão da ação principal (Button primary).

import { Link } from 'react-router-dom'
import { AlertTriangle, CalendarOff, CheckCircle2, CircleDot, Info, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { usePedirAprovacao } from './aprovacao'
import { formatar } from './formato'
import { useContagem } from './movimento'
import { dataDeBrasilia } from './regras'
import type {
  AlertaProps, BarrasProps, FichaProps, Formato, HorariosProps, ListaProps, MensagemProps, MetricaProps,
  ProximoPassoProps, PublicoProps, ResumoProps, SugestoesProps, Tom, Link as LinkProps,
} from './props'
import type { TipoDeBloco } from './tipos'

// ─── Peças comuns ────────────────────────────────────────────────────────────

const COR_DO_TOM: Record<Tom, string> = {
  neutro: 'text-surface-100',
  atencao: 'text-status-pending',
  critico: 'text-danger',
  bom: 'text-status-active',
}

const FUNDO_DO_TOM: Record<Tom, string> = {
  neutro: 'bg-[var(--color-accent-dark)]',
  atencao: 'bg-status-pending',
  critico: 'bg-danger',
  bom: 'bg-status-active',
}


/** O número que conta até o valor. O valor final fica para o leitor de tela desde o começo. */
export function Numero({ valor, formato, className }: { valor: number; formato?: Formato; className?: string }) {
  const mostrado = useContagem(valor)
  const final = formatar(valor, formato)
  return (
    <span className={cn('tabular-nums', className)}>
      <span aria-hidden>{formatar(mostrado ?? valor, formato)}</span>
      <span className="sr-only">{final}</span>
    </span>
  )
}

/** Onde não há fonte: dito com elegância, sem número inventado. */
export function SemDado({ motivo, className }: { motivo?: string; className?: string }) {
  return (
    <span className={cn('inline-flex flex-col gap-0.5', className)}>
      <span className="inline-flex w-fit items-center rounded-[6px] border border-dashed border-[var(--bd2)] px-1.5 py-0.5 text-[11px] font-medium text-surface-400">
        [sem dado nesta prévia]
      </span>
      {motivo && <span className="text-[11px] text-surface-400">{motivo}</span>}
    </span>
  )
}

function LinkDoBloco({ link }: { link?: LinkProps }) {
  if (!link) return null
  return (
    <Link to={link.para} className="mt-3 inline-flex text-xs font-medium text-accent-dark hover:underline underline-offset-2">
      {link.rotulo}
    </Link>
  )
}

// ─── Métrica ─────────────────────────────────────────────────────────────────

export function Metrica({ itens, link }: MetricaProps) {
  return (
    <div>
      <div className={cn('grid gap-3', itens.length >= 4 ? 'grid-cols-2 sm:grid-cols-4' : itens.length === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2')}>
        {itens.map((it) => (
          <div key={it.rotulo} className="min-w-0">
            <div className="text-[11px] font-medium text-surface-400 truncate" title={it.rotulo}>{it.rotulo}</div>
            {it.valor === null ? (
              <SemDado motivo={it.detalhe} className="mt-1" />
            ) : (
              <>
                <Numero valor={it.valor} formato={it.formato} className={cn('block text-2xl font-semibold tracking-[-0.02em] leading-[1.15] mt-0.5', COR_DO_TOM[it.tom ?? 'neutro'])} />
                {typeof it.progresso === 'number' && (
                  <div className="mt-1.5 h-1 rounded-full bg-surface-700 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(it.progresso * 100)} aria-label={`${it.rotulo}: progresso da meta`}>
                    <div className={cn('h-full rounded-full', FUNDO_DO_TOM[it.tom ?? 'neutro'])} style={{ width: `${Math.round(it.progresso * 100)}%` }} />
                  </div>
                )}
                {it.detalhe && <div className="text-xs text-surface-400 mt-0.5 truncate" title={it.detalhe}>{it.detalhe}</div>}
              </>
            )}
          </div>
        ))}
      </div>
      <LinkDoBloco link={link} />
    </div>
  )
}

// ─── Lista de registros ──────────────────────────────────────────────────────

export function Lista({ itens, total, rotuloDoTotal, link }: ListaProps) {
  return (
    <div>
      {typeof total === 'number' && (
        <div className="mb-2 text-xs text-surface-400">
          <Numero valor={total} className="font-semibold text-accent-dark" /> {rotuloDoTotal}
        </div>
      )}
      <ul className="-mx-2 divide-y divide-surface-700/60">
        {itens.map((it) => {
          const corpo = (
            <>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] text-surface-100 truncate">{it.titulo}</span>
                {it.subtitulo && <span className="block text-xs text-surface-400 truncate">{it.subtitulo}</span>}
              </span>
              {it.lateral && <span className={cn('text-xs tabular-nums flex-shrink-0', it.tom && it.tom !== 'neutro' ? COR_DO_TOM[it.tom] : 'text-surface-400')}>{it.lateral}</span>}
            </>
          )
          return (
            <li key={it.id}>
              {it.para ? (
                <Link to={it.para} className="flex items-center gap-3 px-2 py-2 rounded-[6px] hover:bg-[var(--rowhover)]">{corpo}</Link>
              ) : (
                <div className="flex items-center gap-3 px-2 py-2">{corpo}</div>
              )}
            </li>
          )
        })}
      </ul>
      <LinkDoBloco link={link} />
    </div>
  )
}

// ─── Resumo de conversa ──────────────────────────────────────────────────────

export function Resumo({ frase, contagens, falas, resumoDaIA, esperandoResposta }: ResumoProps) {
  return (
    <div className="flex flex-col gap-2.5">
      {resumoDaIA && (
        <div>
          <div className="text-[11px] font-medium text-surface-400">Resumo gravado pela IA na ficha{resumoDaIA.em ? ` em ${dataDeBrasilia(resumoDaIA.em)}` : ''}</div>
          <p className="text-[13px] text-surface-100 mt-0.5">{resumoDaIA.texto}</p>
        </div>
      )}
      <p className="text-[13px] text-surface-100">{frase}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-surface-400">
        {contagens.map((c) => (
          <span key={c.rotulo}><Numero valor={c.valor} className="font-semibold text-surface-100" /> {c.rotulo}</span>
        ))}
        {esperandoResposta && <span className="inline-flex items-center gap-1 text-status-pending font-medium"><CircleDot className="w-3 h-3" aria-hidden />esperando resposta</span>}
      </div>
      {!!falas.length && (
        <div>
          <div className="text-[11px] font-medium text-surface-400 mb-1">Últimas falas do contato</div>
          {/* Texto do contato: dado externo. Mostrado como citação, nunca como rótulo ou ação. */}
          <ul className="flex flex-col gap-1">
            {falas.map((f, i) => (
              <li key={i} className="border-l-2 border-surface-600 pl-2 text-xs text-surface-300 line-clamp-2" lang="pt-BR">{f.texto}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// ─── Ficha relevante ─────────────────────────────────────────────────────────

export function Ficha({ nome, campos, etiquetas, link }: FichaProps) {
  return (
    <div>
      <div className="text-[13px] font-semibold text-surface-100 truncate">{nome}</div>
      {campos.length ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
          {campos.map((c) => (
            <div key={c.rotulo} className="contents">
              <dt className="text-surface-400">{c.rotulo}</dt>
              <dd className="text-surface-100 min-w-0 break-words">{c.valor}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-1 text-xs text-surface-400">A ficha ainda não tem dados além do nome.</p>
      )}
      {!!etiquetas.length && (
        <div className="mt-2 flex flex-wrap gap-1">
          {etiquetas.map((e) => <span key={e} className="rounded-[6px] border border-surface-700 px-1.5 py-0.5 text-[11px] text-surface-300">{e}</span>)}
        </div>
      )}
      <LinkDoBloco link={link} />
    </div>
  )
}

// ─── Próximo passo (com ação) ────────────────────────────────────────────────

export function ProximoPasso({ titulo, porque, acao, alternativas, disponiveis }: ProximoPassoProps) {
  const pedir = usePedirAprovacao()
  return (
    <div>
      <div className="text-[13px] font-semibold text-surface-100">{titulo}</div>
      <p className="text-xs text-surface-400 mt-0.5">{porque}</p>
      {!!disponiveis?.length && (
        <ul className="mt-2 flex flex-col gap-1 text-xs">
          {disponiveis.map((p) => (
            <li key={p.nome} className="flex items-center gap-2">
              <span className={cn('w-1.5 h-1.5 rounded-full', p.online ? 'bg-status-active' : 'bg-surface-600')} aria-hidden />
              <span className="text-surface-100 truncate">{p.nome}</span>
              <span className="text-surface-400 ml-auto tabular-nums">{p.online ? 'online' : 'offline'} · {p.carga} em andamento</span>
            </li>
          ))}
        </ul>
      )}
      {(acao || !!alternativas?.length) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {acao && <Button size="sm" variant={acao.principal ? 'primary' : 'neutral'} onClick={() => pedir(acao)}>{acao.rotulo}</Button>}
          {alternativas?.map((a) => <Button key={a.id} size="sm" variant="neutral" onClick={() => pedir(a)}>{a.rotulo}</Button>)}
        </div>
      )}
    </div>
  )
}

// ─── Horários livres ─────────────────────────────────────────────────────────

export function Horarios({ profissionais }: HorariosProps) {
  return (
    <div className="flex items-start gap-2.5">
      <CalendarOff className="w-4 h-4 mt-0.5 text-surface-400 flex-shrink-0" aria-hidden />
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-surface-100">Agenda não ligada nesta prévia</div>
        <p className="text-xs text-surface-400 mt-0.5">Os horários livres viriam da agenda da clínica. Nada aqui é sugerido sem essa fonte.</p>
        {!!profissionais.length && (
          <p className="text-xs text-surface-400 mt-1.5">Profissionais cadastrados: {profissionais.join(', ')}.</p>
        )}
      </div>
    </div>
  )
}

// ─── Prévia de mensagem ──────────────────────────────────────────────────────

/** Troca {{1}} pelo nome da variável, destacado (teal suave, como um campo selecionado). */
function CorpoComVariaveis({ corpo, variaveis }: { corpo: string; variaveis?: string[] }) {
  const partes = corpo.split(/(\{\{\d+\}\})/g)
  return (
    <>
      {partes.map((p, i) => {
        const m = /^\{\{(\d+)\}\}$/.exec(p)
        if (!m) return <span key={i}>{p}</span>
        const nome = variaveis?.[Number(m[1]) - 1]
        return <span key={i} className="rounded-[4px] bg-accent-soft text-accent-dark px-1 font-medium">{nome || `variável ${m[1]}`}</span>
      })}
    </>
  )
}

export function Mensagem({ nome, categoria, idioma, cabecalho, corpo, rodape, botoes, variaveis, acao }: MensagemProps) {
  const pedir = usePedirAprovacao()
  return (
    <div>
      <div className="text-xs text-surface-400 truncate">
        Modelo aprovado <span className="font-mono text-surface-100">{nome}</span>
        {[categoria, idioma].filter(Boolean).length ? ` · ${[categoria, idioma].filter(Boolean).join(' · ')}` : ''}
      </div>
      <div className="mt-2 max-w-[420px] rounded-[10px] rounded-tl-[4px] border border-surface-700 bg-surface-900 px-3 py-2">
        {cabecalho && <div className="text-[13px] font-semibold text-surface-100 mb-1">{cabecalho}</div>}
        <p className="whitespace-pre-wrap text-[13px] text-surface-100"><CorpoComVariaveis corpo={corpo} variaveis={variaveis} /></p>
        {rodape && <div className="text-[11px] text-surface-400 mt-1">{rodape}</div>}
        {!!botoes?.length && (
          <div className="mt-2 flex flex-col gap-1 border-t border-surface-700 pt-2">
            {botoes.map((b) => <span key={b} className="text-center text-xs font-medium text-accent-dark">{b}</span>)}
          </div>
        )}
      </div>
      {acao && <Button className="mt-3" size="sm" variant={acao.principal ? 'primary' : 'neutral'} onClick={() => pedir(acao)}>{acao.rotulo}</Button>}
    </div>
  )
}

// ─── Público ─────────────────────────────────────────────────────────────────

export function Publico({ total, descricao, amostra }: PublicoProps) {
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <Numero valor={total} className="text-2xl font-semibold tracking-[-0.02em] text-accent-dark" />
        <span className="text-xs text-surface-400">{total === 1 ? 'contato' : 'contatos'}</span>
      </div>
      <p className="text-xs text-surface-400 mt-0.5">{descricao}</p>
      {!!amostra.length && (
        <div className="mt-2">
          <div className="text-[11px] font-medium text-surface-400 mb-1">Amostra (mascarada)</div>
          <ul className="flex flex-col gap-1 text-xs">
            {amostra.map((c, i) => (
              <li key={i} className="flex items-center gap-2 min-w-0">
                <span className="text-surface-100 truncate">{c.nome}</span>
                <span className="text-surface-400 font-mono tabular-nums">{c.telefone}</span>
                {c.etapa && <span className="ml-auto text-surface-400 truncate">{c.etapa}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// ─── Alerta / insight ────────────────────────────────────────────────────────

const ICONE_DO_TOM = { neutro: Info, atencao: AlertTriangle, critico: XCircle, bom: CheckCircle2 } as const

export function Alerta({ tom, titulo, texto, itens, link }: AlertaProps) {
  const Icone = ICONE_DO_TOM[tom]
  return (
    <div className="flex items-start gap-2.5">
      <Icone className={cn('w-4 h-4 mt-0.5 flex-shrink-0', tom === 'neutro' ? 'text-surface-400' : COR_DO_TOM[tom])} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-surface-100">{titulo}</div>
        {texto && <p className="text-xs text-surface-400 mt-0.5">{texto}</p>}
        {!!itens?.length && (
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            {itens.map((it, i) => (
              <div key={`${it.rotulo}-${i}`} className="contents">
                <dt className="text-surface-400 truncate">{it.rotulo}</dt>
                <dd className={cn('min-w-0 break-words', it.tom && it.tom !== 'neutro' ? COR_DO_TOM[it.tom] : 'text-surface-100')}>{it.valor}</dd>
              </div>
            ))}
          </dl>
        )}
        <LinkDoBloco link={link} />
      </div>
    </div>
  )
}

// ─── Gráfico de barras simples ───────────────────────────────────────────────

export function Barras({ barras, formato, legenda, link }: BarrasProps) {
  const maior = Math.max(1, ...barras.map((b) => b.valor))
  return (
    <figure>
      {legenda && <figcaption className="text-xs text-surface-400 mb-2">{legenda}</figcaption>}
      <ul className="flex flex-col gap-2">
        {barras.map((b) => (
          <li key={b.rotulo} className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-2 text-xs">
            <span className="text-surface-300 truncate" title={b.rotulo}>{b.rotulo}</span>
            <span className="h-2 rounded-full bg-surface-700 overflow-hidden" aria-hidden>
              <span className="block h-full rounded-full bg-surface-400 transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${(b.valor / maior) * 100}%` }} />
            </span>
            <span className="text-surface-100 tabular-nums text-right">
              <Numero valor={b.valor} formato={formato} />
              {b.detalhe && <span className="text-surface-400"> · {b.detalhe}</span>}
            </span>
          </li>
        ))}
      </ul>
      <LinkDoBloco link={link} />
    </figure>
  )
}

// ─── Respostas sugeridas (chips) ─────────────────────────────────────────────

export function Sugestoes({ chips }: SugestoesProps) {
  const pedir = usePedirAprovacao()
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => pedir(c.acao)}
          className="rounded-full border border-[var(--bd2)] px-2.5 py-1 text-xs text-surface-100 hover:bg-[var(--sel)] hover:border-[var(--color-accent-dark)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-btn-primary-bg)]"
        >
          {c.rotulo}
        </button>
      ))}
    </div>
  )
}

/** O esqueleto no FORMATO FINAL de cada componente (nada de spinner genérico). */
export function Esqueleto({ tipo }: { tipo: TipoDeBloco }) {
  const barra = (w: string, h = 'h-3') => <div className={cn(h, w, 'rounded bg-surface-700 motion-safe:animate-pulse')} />
  switch (tipo) {
    case 'metrica':
      return <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{[0, 1, 2].map((i) => <div key={i} className="flex flex-col gap-1.5">{barra('w-20', 'h-2.5')}{barra('w-14', 'h-6')}</div>)}</div>
    case 'lista':
      return <div className="flex flex-col gap-3">{barra('w-24', 'h-2.5')}{[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-3"><div className="flex-1 flex flex-col gap-1">{barra('w-2/3')}{barra('w-1/3', 'h-2.5')}</div>{barra('w-10', 'h-2.5')}</div>)}</div>
    case 'barras':
      return <div className="flex flex-col gap-2.5">{[0.8, 0.55, 0.35, 0.2].map((w, i) => <div key={i} className="flex items-center gap-2">{barra('w-20', 'h-2.5')}<div className="h-2 rounded-full bg-surface-700 motion-safe:animate-pulse" style={{ width: `${w * 60}%` }} /></div>)}</div>
    case 'mensagem':
      return <div className="flex flex-col gap-2">{barra('w-40', 'h-2.5')}<div className="max-w-[420px] rounded-[10px] border border-surface-700 p-3 flex flex-col gap-1.5">{barra('w-full')}{barra('w-11/12')}{barra('w-2/3')}</div></div>
    case 'publico':
      return <div className="flex flex-col gap-1.5">{barra('w-16', 'h-6')}{barra('w-48', 'h-2.5')}{[0, 1, 2].map((i) => <div key={i}>{barra('w-40', 'h-2.5')}</div>)}</div>
    case 'sugestoes':
      return <div className="flex gap-1.5">{['w-24', 'w-28', 'w-20'].map((w) => <div key={w} className={cn('h-6 rounded-full bg-surface-700 motion-safe:animate-pulse', w)} />)}</div>
    case 'proximo_passo':
      return <div className="flex flex-col gap-1.5">{barra('w-1/2', 'h-3.5')}{barra('w-4/5', 'h-2.5')}<div className="flex gap-2 mt-2"><div className="h-7 w-32 rounded-[6px] bg-surface-700 motion-safe:animate-pulse" /><div className="h-7 w-24 rounded-[6px] bg-surface-700 motion-safe:animate-pulse" /></div></div>
    case 'ficha':
      return <div className="flex flex-col gap-2">{barra('w-1/3', 'h-3.5')}{[0, 1, 2, 3].map((i) => <div key={i} className="flex gap-3">{barra('w-20', 'h-2.5')}{barra('w-28', 'h-2.5')}</div>)}</div>
    default:
      return <div className="flex flex-col gap-1.5">{barra('w-1/2', 'h-3.5')}{barra('w-full', 'h-2.5')}{barra('w-4/5', 'h-2.5')}</div>
  }
}
