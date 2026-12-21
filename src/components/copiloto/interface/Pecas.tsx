// Os componentes da resposta em interface (docs/ui-generativa/ARQUITETURA-OPENAI.md). Cada um fica bom sem nenhuma
// propriedade opcional e aguenta dado faltando: quem escreve é o modelo, de uma vez só, e a pessoa vê enquanto ele escreve.
//
// A cor segue a regra da casa: teal na série principal, a segunda cor só no destaque, e verde, âmbar e vermelho só para estado.

import { createContext, Fragment, useContext, useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PreviaDoWhatsApp } from '../Artefatos'
import { Contem } from '../desenhoSeguro'
import { emLinha } from '../markdown'
import { semMovimento } from '../saida'
import { SeloDeFonte } from '../SeloDeFonte'
import { TextoRico } from '../TextoRico'
import { emFundoCheio, estiloDaCaixa, estiloDoTexto, lugarDe, temAparencia, tinta } from './aparencia'
import { MONTANDO } from './compilador'
import { DaInterface, F1, fmt, num, SEM_DADO } from './contexto'
import { Desenho } from './Desenho'
import { Icone } from './Icones'
import { SEM_CONTA, type Peca } from './motor'

type Props = Record<string, unknown>
const css = (o: Record<string, string>) => o as CSSProperties
const objetos = (v: unknown): Props[] => (Array.isArray(v) ? v.filter((x): x is Props => Boolean(x) && typeof x === 'object' && !Array.isArray(x)) : [])
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
/** O texto de uma propriedade. A citação `[F1]` sai: a peça já tem o selo da fonte. */
const str = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s*\[F\d{1,3}\]/g, '') : typeof v === 'number' ? fmt(v) : '')
const funcao = (v: unknown): ((x?: unknown) => void) | undefined => (typeof v === 'function' ? (v as (x?: unknown) => void) : undefined)

const TOM: Record<string, string> = { bom: 'c5-ui-bom', atencao: 'c5-ui-atencao', ruim: 'c5-ui-ruim', fraco: 'c5-ui-fraco' }
const tom = (t: unknown) => (typeof t === 'string' && Object.hasOwn(TOM, t) ? TOM[t] : undefined)
const cor = (i: number) => `var(--ui-d${(i % 5) + 1})`

/** O número conta até o valor na chegada; depois disso muda na hora (o simulador). */
function Numero({ v, formato, className }: { v: unknown; formato?: unknown; className?: string }) {
  const alvo = num(v)
  const [parte, setParte] = useState(() => (semMovimento() ? 1 : 0))
  useEffect(() => {
    if (semMovimento()) return
    const inicio = performance.now()
    let quadro = requestAnimationFrame(function passo(t) {
      const k = Math.min(1, Math.max(0, (t - inicio) / 700))
      setParte(k === 1 ? 1 : 1 - (1 - k) ** 4)
      if (k < 1) quadro = requestAnimationFrame(passo)
    })
    return () => cancelAnimationFrame(quadro)
  }, [])
  const visto = alvo === null || parte === 1 ? alvo : Number.isInteger(alvo) ? Math.round(alvo * parte) : alvo * parte
  // O leitor de tela lê o valor certo, e não a contagem.
  return <strong className={cn('c5-num', className)}><span aria-hidden="true">{alvo === null ? fmt(v) : fmt(visto, formato)}</span><span className="sr-only">{fmt(v, formato)}</span></strong>
}

function Dado({ p }: { p: Props }) {
  const rotulo = str(p.rotulo)
  const detalhe = str(p.detalhe)
  if (!p.grande) {
    return (
      <div className="c5-ui-dado">
        {rotulo && <span className="c5-ui-rot">{rotulo}</span>}
        <Numero v={p.valor} formato={p.formato} className={detalhe ? undefined : tom(p.tom)} />
        {detalhe && <span className={cn('c5-ui-sub', tom(p.tom))}>{detalhe}</span>}
      </div>
    )
  }
  return (
    <div className="c5-ui-heroi">
      <Numero v={p.valor} formato={p.formato} />
      <div>{rotulo && <p>{rotulo}</p>}{detalhe && <p className={cn('c5-ui-sub', tom(p.tom))}>{detalhe}</p>}</div>
    </div>
  )
}

function Meta({ p }: { p: Props }) {
  const v = num(p.valor) ?? 0
  const meta = num(p.meta)
  const base = num(p.base)
  const teto = Math.max(v, meta ?? 0, base ?? 0) * 1.15 || 1
  const parte = (x: number) => css({ '--p': `${Math.max(0, Math.min(100, (x / teto) * 100))}%` })
  const rotulo = str(p.rotulo) || 'Meta'
  const escrita = fmt(meta, p.formato)
  return (
    <div className="c5-ui-meta" role="img" aria-label={`${fmt(v, p.formato)}${meta === null ? '' : `; ${rotulo}: ${escrita}`}`}>
      <i style={parte(v)} />
      {base !== null && <i className="c5-ui-base" style={parte(Math.min(base, v))} />}
      {meta !== null && <u style={parte(meta)}><span className="c5-num">{rotulo.includes(escrita) ? rotulo : `${rotulo} ${escrita}`}</span></u>}
    </div>
  )
}

function Barras({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const maior = Math.max(...d.map((x) => Math.abs(num(x.valor) ?? 0)), 0) || 1
  return (
    <ul className="c5-ui-barras">{d.map((x, k) => (
      <li key={k}>
        <span className="c5-ui-nome"><bdi>{str(x.rotulo)}</bdi>{x.detalhe !== undefined && <small className="c5-num">{str(x.detalhe)}</small>}</span>
        <span className="c5-ui-trilho" aria-hidden="true"><i className={x.destaque ? 'c5-ui-dest' : undefined} style={css({ '--p': `${(Math.abs(num(x.valor) ?? 0) / maior) * 100}%`, '--a': `${Math.min(k, 12) * 50}ms` })} /></span>
        <b className="c5-num">{fmt(x.valor, p.formato)}</b>
      </li>
    ))}</ul>
  )
}

const LARG = 560
const ALT = 190
function Linha({ p }: { p: Props }) {
  const d = objetos(p.dados)
  if (!d.length) return null
  const v = d.map((x) => num(x.valor))
  const antes = d.map((x) => num(x.antes))
  const temAntes = antes.some((x) => x !== null)
  const maior = (Math.max(...[...v, ...antes].map((x) => x ?? 0), 0) || 1) * 1.14
  const x = (i: number) => (d.length < 2 ? LARG / 2 : 30 + (i * (LARG - 60)) / (d.length - 1))
  const y = (n: number) => ALT - 28 - (Math.max(0, n) / maior) * (ALT - 52)
  const caminho = (s: Array<number | null>) => {
    let c = ''
    let novo = true
    s.forEach((n, i) => { if (n === null) novo = true; else { c += `${novo ? 'M' : 'L'}${x(i)} ${y(n)}`; novo = false } })
    return c
  }
  const cada = Math.ceil(d.length / 8)
  const ultimo = v.length - 1
  const dito = (i: number) => `${str(d[i].rotulo)}: ${fmt(v[i], p.formato)}${antes[i] === null ? '' : ` (antes: ${fmt(antes[i], p.formato)})`}`
  return (
    <figure className="c5-ui-linha">
      <svg viewBox={`0 0 ${LARG} ${ALT}`} role="img" aria-label={d.map((_, i) => dito(i)).join('; ')}>
        <line x1="0" x2={LARG} y1={ALT - 28} y2={ALT - 28} />
        {temAntes && <path className="c5-ui-antes" d={caminho(antes)} />}
        <path className="c5-ui-agora" pathLength={1} d={caminho(v)} />
        {d.map((q, i) => (
          <g key={i}>
            {v[i] !== null && <circle cx={x(i)} cy={y(v[i]!)} r={d.length > 16 ? 3 : 5}><title>{dito(i)}</title></circle>}
            {(i % cada === 0 || i === ultimo) && <text x={x(i)} y={ALT - 8} textAnchor="middle">{str(q.rotulo)}</text>}
          </g>
        ))}
        {/* Poucos pontos: todos com o valor. Muitos: só o último, e os outros ao passar o mouse. */}
        {d.map((_, i) => v[i] !== null && (i === ultimo || d.length <= 6) && <text key={i} className={i === ultimo ? 'c5-ui-ultimo' : undefined} x={x(i)} y={y(v[i]!) - 13} textAnchor="middle">{fmt(v[i], p.formato)}</text>)}
      </svg>
      {temAntes && <figcaption className="c5-ui-rot">Linha cheia: agora. Pontilhada: antes.</figcaption>}
    </figure>
  )
}

function Rosca({ p }: { p: Props }) {
  const d = objetos(p.dados).slice(0, 5)
  const soma = d.reduce((a, x) => a + (num(x.valor) ?? 0), 0) || 1
  const partes = d.map((x) => ((num(x.valor) ?? 0) / soma) * 100)
  return (
    <div className="c5-ui-rosca">
      <svg viewBox="0 0 42 42" aria-hidden="true">{partes.map((q, k) => (
        <circle key={k} cx="21" cy="21" r="15.9" pathLength={100} strokeDasharray={`${Math.max(0, q - 1.2)} 100`} strokeDashoffset={-partes.slice(0, k).reduce((a, b) => a + b, 0)} style={{ stroke: cor(k) }} />
      ))}</svg>
      <ul>{d.map((x, k) => <li key={k}><i style={{ background: cor(k) }} /><bdi>{str(x.rotulo)}</bdi><b className="c5-num">{fmt(x.valor, p.formato)}</b>{p.formato !== 'porcento' && <span className="c5-num c5-ui-rot">{F1.format(partes[k])}%</span>}</li>)}</ul>
    </div>
  )
}

function Funil({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const [aberta, setAberta] = useState<number | null>(null)
  if (!d.length) return null
  // O funil só vale quando cada etapa cabe na anterior. Senão (o valor parado em cada etapa), são barras: larguras de verdade.
  if (d.some((x, i) => i > 0 && (num(x.valor) ?? 0) > (num(d[i - 1].valor) ?? 0))) return <Barras p={p} />
  const maior = num(d[0].valor) || 1
  const perda = (i: number) => (i ? (num(d[i - 1].valor) ?? 0) - (num(d[i].valor) ?? 0) : 0)
  const pior = d.reduce((m, _, i) => (perda(i) > perda(m) ? i : m), 0)
  const a = Math.min(aberta ?? pior, d.length - 1)
  const temDetalhe = d.some((x) => str(x.detalhe))
  return (
    <div className="c5-ui-funil">
      {d.map((x, i) => {
        const dentro = (
          <>
            <span className="c5-ui-nome"><bdi>{str(x.rotulo)}</bdi> <small className="c5-num">{fmt(x.valor, p.formato)}</small></span>
            <span className="c5-ui-corpo" aria-hidden="true"><i style={css({ '--p': `${Math.max(1, Math.min(100, ((num(x.valor) ?? 0) / maior) * 100))}%`, '--q': `${Math.max(35, 95 - i * 10)}%`, '--a': `${i * 60}ms` })} /></span>
            <span className={cn('c5-num c5-ui-perda', i > 0 && i === pior && 'c5-ui-ruim')}>{perda(i) > 0 && <><span className="sr-only">Perda de </span><span aria-hidden="true">−</span>{fmt(perda(i), p.formato)}</>}</span>
          </>
        )
        return temDetalhe
          ? <button key={i} type="button" aria-pressed={a === i} onClick={() => setAberta(i)}>{dentro}</button>
          : <div key={i} className="c5-ui-etapa">{dentro}</div>
      })}
      {str(d[a].detalhe) && <p className="c5-ui-detalhe" aria-live="polite"><b>{str(d[a].rotulo)}.</b> {emLinha(str(d[a].detalhe), 'd')}</p>}
    </div>
  )
}

function Calor({ p }: { p: Props }) {
  const linhas = lista(p.linhas)
  // As horas sem nada nas pontas (a madrugada) só apertam as outras.
  const cheia = (j: number) => lista(p.valores).some((l) => (num(lista(l)[j]) ?? 0) !== 0)
  const todas = lista(p.colunas)
  const de = todas.length > 12 ? Math.max(0, todas.findIndex((_, j) => cheia(j))) : 0
  const ate = todas.length > 12 ? todas.length - Math.max(0, [...todas.keys()].reverse().findIndex(cheia)) : todas.length
  const colunas = todas.slice(de, ate)
  const valores = lista(p.valores).map((l) => lista(l).slice(de, ate))
  const em = (i: number, j: number) => lista(valores[i])[j]
  const maior = Math.max(...linhas.flatMap((_, i) => colunas.map((__, j) => num(em(i, j)) ?? 0)), 0) || 1
  return (
    <table className="c5-ui-calor">
      <thead><tr><td />{colunas.map((c, j) => <th key={j} scope="col">{str(c)}</th>)}</tr></thead>
      <tbody>{linhas.map((l, i) => (
        <tr key={i}><th scope="row">{str(l)}</th>{colunas.map((c, j) => {
          const v = fmt(em(i, j), p.formato)
          return <td key={j} title={`${str(l)}, ${str(c)}: ${v}`}><i style={css({ '--q': `${Math.round(((num(em(i, j)) ?? 0) / maior) * 100)}%`, '--a': `${(i + j) * 22}ms` })} /><span className="sr-only">{v}</span></td>
        })}</tr>
      ))}</tbody>
    </table>
  )
}

const NUMERICA = /^[-+−]?(?:R\$\s?)?\d[\d.,]*\s?(?:%|min|s|h)?$/
function Tabela({ p }: { p: Props }) {
  const colunas = lista(p.colunas)
  const linhas = lista(p.linhas).map((l) => (Array.isArray(l) ? l : Object.values(l && typeof l === 'object' ? l : {})))
  const direita = colunas.map((_, k) => linhas.length > 0 && linhas.every((l) => typeof l[k] === 'number' || !str(l[k]).trim() || NUMERICA.test(str(l[k]).trim())))
  return (
    <div className="c5-ui-tabela"><table>
      <thead><tr>{colunas.map((c, k) => <th key={k} scope="col" className={direita[k] ? 'c5-ui-dir' : undefined}>{str(c)}</th>)}</tr></thead>
      <tbody>{linhas.map((l, i) => <tr key={i}>{l.map((x, k) => <td key={k} className={direita[k] ? 'c5-ui-dir c5-num' : undefined}><bdi>{emLinha(x === null ? SEM_DADO : str(x), `${i}-${k}`)}</bdi></td>)}</tr>)}</tbody>
    </table></div>
  )
}

function Criterios({ p }: { p: Props }) {
  const opcoes = lista(p.opcoes).map(str)
  return (
    <div className="c5-ui-tabela"><table className="c5-ui-criterios">
      <thead><tr><td />{opcoes.map((o, k) => <th key={k} scope="col" className={k === p.recomendada ? 'c5-ui-rec' : undefined}>{o}{k === p.recomendada && <span className="c5-ui-recomendo">Recomendo</span>}</th>)}</tr></thead>
      <tbody>{objetos(p.linhas).map((l, i) => (
        <tr key={i}><th scope="row">{str(l.rotulo)}</th>{opcoes.map((_, k) => {
          const v = lista(l.valores)[k]
          const nota = num(Array.isArray(v) ? v[0] : v)
          const palavra = Array.isArray(v) ? str(v[1]) : nota === null ? str(v) : ''
          return (
            <td key={k} className={k === p.recomendada ? 'c5-ui-rec' : undefined}>
              {nota !== null && <span className="c5-ui-nota" role="img" aria-label={`${nota} de 3`}>{[1, 2, 3].map((q) => <i key={q} className={q <= nota ? 'c5-ui-cheia' : undefined} />)}</span>}
              {palavra}
            </td>
          )
        })}</tr>
      ))}</tbody>
    </table></div>
  )
}

function Passos({ p }: { p: Props }) {
  const { pedir } = useContext(DaInterface)
  return (
    <ol className="c5-ui-passos">{objetos(p.dados).map((x, i) => (
      <li key={i}>
        <span className="c5-num c5-ui-ordem" aria-hidden="true">{i + 1}</span>
        <div>
          {x.quando !== undefined && <span className="c5-ui-rot">{str(x.quando)}</span>}
          <b>{str(x.titulo)}</b>
          {str(x.detalhe) && <p className="c5-ui-sub">{emLinha(str(x.detalhe), 'd')}</p>}
          {str(x.ganho) && <p className="c5-ui-sub c5-ui-bom">{str(x.ganho)}</p>}
        </div>
        {typeof x.pedido === 'string' && x.pedido && pedir && <button type="button" className="c5-lnk" title={x.pedido} aria-label={`Pedir: ${x.pedido}`} onClick={() => pedir(x.pedido as string)}>Pedir</button>}
      </li>
    ))}</ol>
  )
}

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
function Calendario({ p }: { p: Props }) {
  const m = /^(\d{4})-(\d{2})/.exec(str(p.mes))
  const mes = m ? Number(m[2]) : 0
  if (!m || mes < 1 || mes > 12) return null
  const primeiro = new Date(Date.UTC(Number(m[1]), mes - 1, 1))
  const total = new Date(Date.UTC(Number(m[1]), mes, 0)).getUTCDate()
  const dias = new Map<number, string>()
  objetos(p.dados).forEach((x) => { const d = num(x.dia); if (d && d <= total) dias.set(d, dias.has(d) ? `${dias.get(d)}; ${str(x.rotulo)}` : str(x.rotulo)) })
  const nomes = [...new Set(dias.values())]
  return (
    <div className="c5-ui-calendario">
      <div className="c5-ui-mes" aria-hidden="true">
        <b>{primeiro.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b>
        {DIAS.map((d) => <span key={d}>{d}</span>)}
        {Array.from({ length: primeiro.getUTCDay() }, (_, i) => <div key={`v${i}`} />)}
        {Array.from({ length: total }, (_, i) => {
          const r = dias.get(i + 1)
          return <div key={i} className={cn('c5-num', r && 'c5-ui-marcado')} title={r} style={r ? css({ '--c': cor(nomes.indexOf(r)) }) : undefined}>{i + 1}</div>
        })}
      </div>
      <ul>{[...dias].sort((a, b) => a[0] - b[0]).map(([d, r]) => <li key={d}><i style={{ background: cor(nomes.indexOf(r)) }} /><b className="c5-num">{d}</b> <bdi>{r}</bdi></li>)}</ul>
    </div>
  )
}

function Pessoas({ p }: { p: Props }) {
  return (
    <ul className="c5-ui-pessoas">{objetos(p.dados).map((x, k) => {
      const serie = lista(x.serie).map((v) => num(v) ?? 0)
      const maior = Math.max(...serie, 0) || 1
      return (
        <li key={k} style={css({ '--c': cor(k) })}>
          <span className="c5-ui-avatar" aria-hidden="true">{str(x.nome).trim().slice(0, 2).toUpperCase()}</span>
          <b><bdi>{str(x.nome)}</bdi></b>
          {x.valor !== undefined && <Numero v={x.valor} formato={x.formato} />}
          {str(x.detalhe) && <span className={cn('c5-ui-sub', tom(x.tom))}>{str(x.detalhe)}</span>}
          {serie.length > 1 && <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d={serie.map((v, i) => `${i ? 'L' : 'M'}${(i * 100) / (serie.length - 1)} ${28 - (v / maior) * 24}`).join('')} /></svg>}
        </li>
      )
    })}</ul>
  )
}

function Deslizar({ p }: { p: Props }) {
  const mudar = funcao(p.aoMudar)
  const min = num(p.min) ?? 0
  const max = Math.max(num(p.max) ?? 100, min + 0.0001)
  const v = Math.min(max, Math.max(min, num(p.valor) ?? min))
  const escrito = `${fmt(v)}${str(p.sufixo)}`
  return (
    <label className="c5-ui-deslizar">
      <span><span>{str(p.rotulo)}</span><b className="c5-num">{escrito}</b></span>
      <input type="range" value={v} min={min} max={max} step={num(p.passo) || 1} disabled={!mudar} aria-valuetext={escrito} style={css({ '--p': `${((v - min) / (max - min)) * 100}%` })} onChange={(e) => mudar?.(Number(e.target.value))} />
    </label>
  )
}

function Escolha({ p }: { p: Props }) {
  const mudar = funcao(p.aoMudar)
  return (
    <div className="c5-ui-escolha">
      {str(p.rotulo) && <span className="c5-ui-rot">{str(p.rotulo)}</span>}
      <div role="group" aria-label={str(p.rotulo) || 'Opções'}>{lista(p.opcoes).map((o, k) => {
        const obj = o && typeof o === 'object' ? (o as Props) : null
        const v = obj ? obj.valor : o
        return <button key={k} type="button" aria-pressed={v === p.valor} disabled={!mudar} onClick={() => mudar?.(v)}>{str(obj ? obj.rotulo : o)}</button>
      })}</div>
    </div>
  )
}

function Marcar({ n }: { n: Exclude<Peca, { m: string }> }) {
  const p = n.p
  const { caixas, marcas, marcar } = useContext(DaInterface)
  const chave = caixas.get(n) ?? ''
  const mudar = funcao(p.aoMudar)
  return (
    <label className="c5-ui-marcar">
      <input type="checkbox" checked={(mudar ? undefined : marcas[chave]) ?? p.valor === true} onChange={(e) => (mudar ? mudar(e.target.checked) : marcar(chave, e.target.checked))} />
      <span>{str(p.rotulo)}{str(p.detalhe) && <small>{str(p.detalhe)}</small>}</span>
    </label>
  )
}

function Botao({ p, children }: { p: Props; children: ReactNode }) {
  const { pedir } = useContext(DaInterface)
  const pedido = typeof p.pedido === 'string' ? p.pedido.trim() : ''
  const clicar = funcao(p.aoClicar)
  if (!pedido && !clicar) return null
  return <button type="button" className={pedido ? 'c5-bt-pri' : 'c5-bt-sec'} title={pedido || undefined} disabled={Boolean(pedido) && !pedir} onClick={() => (pedido ? pedir?.(pedido) : clicar!())}>{children || pedido}</button>
}

const soTexto = (f: readonly Peca[]): string => f.map((x) => ('m' in x ? x.m : soTexto(x.f))).join('')
/** Texto e selo na mesma linha, dentro de um `<text>`, um `<title>` ou um botão. */
const naLinha = (f: readonly Peca[]): ReactNode[] => f.map((x, i) => ('m' in x ? <Fragment key={i}>{emLinha(x.m, String(i))}</Fragment> : x.t === 'text' ? <span key={i} className={tom(x.p.tom)} style={estiloDoTexto(x.p)}>{naLinha(x.f)}</span> : <Uma key={i} n={x} />))
/** Os que ocupam mais altura: o esqueleto já reserva o espaço deles. */
const ALTOS = new Set(['box', 'svg', 'bars', 'line', 'donut', 'funnel', 'heatmap', 'table', 'matrix', 'steps', 'calendar', 'people'])
/** O nome da versão, escrito em negrito na primeira linha, não é parte da mensagem: vai em cima do balão. O negrito do WhatsApp é com um asterisco só. */
function Mensagem({ texto }: { texto: string }) {
  const m = /^\*\*([^*\n]+)\*\*\s*\n/.exec(texto)
  return <>{m && <h5 className="c5-ui-titulo c5-ui-da-mensagem">{m[1]}</h5>}<PreviaDoWhatsApp texto={texto.slice(m?.[0].length ?? 0).replace(/\*\*([^*]+)\*\*/g, '*$1*').trim()} /></>
}
const DE_DADO = new Set(['box', 'svg', 'stat', 'goal', 'bars', 'line', 'donut', 'funnel', 'heatmap', 'table', 'people'])

function Desenhada({ n }: { n: Exclude<Peca, { m: string }> }) {
  const p = n.p
  const id = useId()
  const { cercas, aoVivo } = useContext(DaInterface)
  switch (n.t) {
    case 'box': return temAparencia(p) || funcao(p.aoClicar) ? <Caixa n={n} id={id} /> : (
      <section className="c5-ui-painel" aria-labelledby={str(p.titulo) ? id : undefined}>
        {str(p.titulo) && <header><h4 id={id}><bdi>{str(p.titulo)}</bdi></h4>{str(p.sub) && <p><bdi>{str(p.sub)}</bdi></p>}</header>}
        <ComUmSelo ns={n.f} />
      </section>
    )
    case 'row': return temAparencia(p) ? <Caixa n={n} id={id} naLinha /> : <ComUmSelo ns={n.f} className="c5-ui-lado" />
    case 'col': return temAparencia(p) ? <Caixa n={n} id={id} /> : <div className="c5-ui-pilha"><Varias ns={n.f} /></div>
    case 'icon': return <Icone nome={str(p.name)} tamanho={Math.min(96, Math.max(12, num(p.size) ?? 20))} cor={tinta(p.color)} />
    case 'svg': return <Desenho n={n} />
    case 'more': return <details className="c5-ui-mais"><summary>{str(p.titulo) || 'Ver mais'}</summary><div className="c5-ui-pilha"><Varias ns={n.f} /></div></details>
    case 'divider': return <hr className="c5-ui-divisor" />
    case 'title': return <h5 className="c5-ui-titulo">{naLinha(n.f)}</h5>
    case 'text': return <p className={cn('c5-ui-texto', tom(p.tom))} style={estiloDoTexto(p)}>{naLinha(n.f)}</p>
    case 'badge': return <span className={cn('c5-ui-etiqueta', tom(p.tom))}>{naLinha(n.f)}</span>
    case 'stat': return <Dado p={p} />
    case 'goal': return <Meta p={p} />
    case 'bars': return <Barras p={p} />
    case 'line': return Array.isArray(p.dados) ? <Linha p={p} /> : null
    case 'donut': return <Rosca p={p} />
    case 'funnel': return <Funil p={p} />
    case 'heatmap': return <Calor p={p} />
    case 'table': return <Tabela p={p} />
    case 'matrix': return <Criterios p={p} />
    case 'steps': return <Passos p={p} />
    case 'calendar': return <Calendario p={p} />
    case 'people': return <Pessoas p={p} />
    case 'message': return <Mensagem texto={soTexto(n.f).trim()} />
    case 'slider': return <Deslizar p={p} />
    case 'choice': return <Escolha p={p} />
    case 'checkbox': return <Marcar n={n} />
    case 'button': return <Botao p={p}>{n.f.length > 0 && naLinha(n.f)}</Botao>
    case MONTANDO: return aoVivo ? <div className={cn('c5-ui-montando', ALTOS.has(str(p.de)) && 'c5-ui-alto')} aria-hidden="true" /> : null
    case 'cerca': return <>{cercas[num(p.n) ?? -1] ?? null}</>
    default: return <Varias ns={n.f} />
  }
}

/** A caixa com a aparência que o modelo escolheu. Com `aoClicar`, ela é um botão. */
function Caixa({ n, id, naLinha: deitada = false }: { n: Exclude<Peca, { m: string }>; id: string; naLinha?: boolean }) {
  const p = n.p
  const clicar = funcao(p.aoClicar)
  const colunas = num(p.columns)
  return (
    <div
      className={cn('c5-ui-caixa', colunas && 'c5-ui-grade', colunas && colunas <= 4 && 'c5-ui-grade-solta', emFundoCheio(p) && 'c5-ui-cheio', clicar && 'c5-ui-clicavel')}
      style={{ ...estiloDaCaixa(p, deitada), ...(deitada && p.align === undefined && n.f.some((x) => 't' in x && (x.t === 'stat' || x.t === 'col')) ? { alignItems: 'flex-start' } : {}) }}
      {...(str(p.titulo) ? { 'aria-labelledby': id } : {})}
      {...(clicar ? { role: 'button', tabIndex: 0, onClick: () => clicar(), onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicar() } } } : {})}
    >
      {str(p.titulo) && <header className="c5-ui-cab"><h4 id={id}><bdi>{str(p.titulo)}</bdi></h4>{str(p.sub) && <p><bdi>{str(p.sub)}</bdi></p>}</header>}
      <ComUmSelo ns={n.f} />
    </div>
  )
}

/** A fonte que o painel ou a linha já mostra: as peças de dentro não repetem o selo. */
const FonteDeFora = createContext<string | null>(null)
const fonteDe = (n: Peca): string | null => ('t' in n && n.t && DE_DADO.has(n.t) && typeof n.p.fonte === 'string' && /^F\d{1,3}$/.test(n.p.fonte) ? n.p.fonte : null)
const fontesDe = (ns: readonly Peca[]): string[] => ns.flatMap((n) => ('t' in n ? [...(fonteDe(n) ? [fonteDe(n)!] : []), ...fontesDe(n.f)] : []))

/** Duas ou mais peças da mesma fonte levam um selo só, no fim do grupo. */
function ComUmSelo({ ns, className }: { ns: readonly Peca[]; className?: string }) {
  const deFora = useContext(FonteDeFora)
  const fontes = fontesDe(ns)
  const unica = fontes.length > 1 && new Set(fontes).size === 1 && fontes[0] !== deFora ? fontes[0] : null
  const dentro = className ? <div className={className}><Varias ns={ns} /></div> : <Varias ns={ns} />
  return unica ? <FonteDeFora.Provider value={unica}>{dentro}<span className="c5-ui-fonte"><SeloDeFonte codigo={unica} /></span></FonteDeFora.Provider> : dentro
}

function Uma({ n }: { n: Peca }) {
  const { semFonte } = useContext(DaInterface)
  const deFora = useContext(FonteDeFora)
  if ('m' in n) return <TextoRico texto={n.m.replaceAll(SEM_CONTA, '–')} />
  const faltam = n.i === undefined ? undefined : semFonte.get(n.i)
  const fonte = fonteDe(n)
  return (
    // Uma peça que quebra some sozinha; o resto da resposta fica.
    <Contem reserva={null}>
      {fonte ? <FonteDeFora.Provider value={fonte}><Desenhada n={n} /></FonteDeFora.Provider> : <Desenhada n={n} />}
      {fonte && fonte !== deFora && <span className="c5-ui-fonte"><SeloDeFonte codigo={fonte} /></span>}
      {faltam && <p className="c5-ui-ressalva">Confira antes de usar: não achei {faltam.join(', ')} nos dados que li.</p>}
    </Contem>
  )
}

const chegando = (n: Peca) => 't' in n && n.t === MONTANDO
const miudo = (n: Peca) => 't' in n && (n.t === 'button' || n.t === 'badge')
/** Botões e selos vizinhos ficam numa linha só. A chave é a posição: a peça continua a mesma a cada pedaço que chega. */
export function Varias({ ns }: { ns: readonly Peca[] }) {
  const out: ReactNode[] = []
  for (let i = 0; i < ns.length; i += 1) {
    const inicio = i
    if (miudo(ns[i])) {
      const grupo: ReactNode[] = []
      for (; i < ns.length && miudo(ns[i]); i += 1) grupo.push(<Uma key={i} n={ns[i]} />)
      i -= 1
      out.push(<div key={inicio} className="c5-ui-peca c5-ui-botoes">{grupo}</div>)
    } else {
      const n = ns[i]
      const el = 't' in n ? n : null
      out.push(<div key={chegando(n) ? 'montando' : i} className={cn('c5-ui-peca', !el && 'c5-ui-fala', el?.t === 'icon' && 'c5-ui-do-icone')} style={el ? lugarDe(el.p) : undefined}><Uma n={n} /></div>)
    }
  }
  return <>{out}</>
}
