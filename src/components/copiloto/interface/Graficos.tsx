// Barras, linha, rosca e tabela. Cada um cuida do próprio arranjo: nome comprido, valor negativo, muitos itens e celular. E
// todos respondem ao toque, sem depender de quem escreveu a resposta.

import { useContext, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'
import { emLinha } from '../markdown'
import { Comando, Comandos, Detalhe } from './Comuns'
import { F1, fmt, num, SEM_DADO, Vindo } from './contexto'
import { larguraDoTexto, useDeslizar, useLargura } from './medir'
import { Dobra, NumeroQueVem } from './movimento'
import { seriesDaLinha } from './palavras'
import { cor, css, lista, objetos, str, tom, type Props } from './valores'

const MUITOS = 8

export function Barras({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const [aberta, setAberta] = useState<number | null>(null)
  const [maiores, setMaiores] = useState(false)
  const [todas, setTodas] = useState(false)
  const ref = useDeslizar<HTMLUListElement>()
  const vem = useContext(Vindo)
  if (!d.length) return null
  const v = d.map((x) => num(x.valor) ?? 0)
  const antes = d.map((x) => num(x.antes))
  const teto = Math.max(...v, ...antes.map((x) => x ?? 0), 0)
  const piso = Math.min(...v, ...antes.map((x) => x ?? 0), 0)
  const faixa = teto - piso || 1
  const zero = (-piso / faixa) * 100
  const soma = piso < 0 || p.formato === 'porcento' || p.formato === 'segundos' ? 0 : v.reduce((a, b) => a + b, 0)
  const ordem = d.map((_, i) => i)
  const jaOrdenada = v.every((x, i) => i === 0 || x <= v[i - 1])
  if (maiores) ordem.sort((a, b) => v[b] - v[a])
  const vistas = todas ? ordem : ordem.slice(0, d.length > MUITOS + 2 ? MUITOS : d.length)
  const x = aberta === null ? null : d[aberta]
  const comAntes = antes.some((a) => a !== null)
  const podeOrdenar = d.length > 4 && !jaOrdenada
  const comDestaque = d.some((q) => q.destaque === true)
  return (
    <div className="c5-ui-grafico">
      <ul ref={ref} className="c5-ui-barras">{vistas.map((i, k) => {
        const q = d[i]
        const larg = (Math.abs(v[i]) / faixa) * 100
        return (
          <li key={i}>
            <button type="button" aria-expanded={aberta === i} onClick={() => setAberta(aberta === i ? null : i)}>
              <span className="c5-ui-nome"><bdi>{str(q.rotulo)}</bdi>{q.detalhe !== undefined && <small>{str(q.detalhe)}</small>}</span>
              {vem && q.valor === undefined ? <NumeroQueVem h={14} /> : <b className={cn('c5-num', tom(q.tom))}>{fmt(q.valor, q.formato ?? p.formato)}</b>}
              <span className="c5-ui-trilho" aria-hidden="true">
                <i className={cn(comDestaque && q.destaque !== true && 'c5-ui-resto', v[i] < 0 && 'c5-ui-negativa')} style={css({ '--de': `${v[i] < 0 ? zero - larg : zero}%`, '--p': `${larg}%`, '--a': `${Math.min(k, 12) * 45}ms` })} />
                {antes[i] !== null && <u style={css({ '--p': `${zero + (antes[i]! / faixa) * 100}%` })} />}
                {piso < 0 && <s style={css({ '--p': `${zero}%` })} />}
              </span>
            </button>
          </li>
        )
      })}</ul>
      {comAntes && <p className="c5-ui-legenda"><u aria-hidden="true" /> antes</p>}
      {/* Embaixo: em cima, os comandos empurrariam as barras no meio da chegada. */}
      {(podeOrdenar || vistas.length < d.length || todas) && (
        <Comandos>
          {podeOrdenar && <><Comando ativo={!maiores} aoClicar={() => setMaiores(false)}>Ordem original</Comando><Comando ativo={maiores} aoClicar={() => setMaiores(true)}>Maior primeiro</Comando></>}
          {(vistas.length < d.length || todas) && <Comando aoClicar={() => setTodas(!todas)}>{todas ? 'Mostrar menos' : `Mostrar os outros ${d.length - vistas.length}`}</Comando>}
        </Comandos>
      )}
      <Dobra>{x && aberta !== null && (
        <Detalhe titulo={`${str(x.rotulo)}: ${fmt(x.valor, x.formato ?? p.formato)}`} texto={str(x.explica)} pedido={x.pedido}>
          <p>{[
            soma > 0 && `${F1.format((v[aberta] / soma) * 100)}% do total de ${fmt(soma, p.formato)}`,
            antes[aberta] !== null && `antes: ${fmt(antes[aberta], p.formato)}`,
            d.length > 1 && `${[...v].sort((a, b) => b - a).indexOf(v[aberta]) + 1}º de ${d.length}`,
          ].filter(Boolean).join(' · ')}</p>
        </Detalhe>
      )}</Dobra>
    </div>
  )
}

/** O funil de conversão: cada etapa cabe na anterior, e a maior perda aparece no lugar dela. */
export function Funil({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const [aberta, setAberta] = useState<number | null>(null)
  if (!d.length) return null
  const v = d.map((x) => num(x.valor) ?? 0)
  // Senão (o valor parado em cada etapa), são barras: larguras de verdade.
  if (v.some((n, i) => i > 0 && n > v[i - 1])) return <Barras p={p} />
  const maior = v[0] || 1
  const perda = (i: number) => (i ? v[i - 1] - v[i] : 0)
  const taxa = (i: number) => (i && v[i - 1] ? (v[i] / v[i - 1]) * 100 : 100)
  const pior = d.reduce((m, _, i) => (i > 0 && (m === 0 || taxa(i) < taxa(m)) ? i : m), 0)
  const x = aberta === null ? null : d[Math.min(aberta, d.length - 1)]
  return (
    <div className="c5-ui-grafico">
      <ol className="c5-ui-barras c5-ui-funil">{d.map((q, i) => (
        <li key={i}>
          <button type="button" aria-expanded={aberta === i} onClick={() => setAberta(aberta === i ? null : i)}>
            <span className="c5-ui-nome"><bdi>{str(q.rotulo)}</bdi>{i > 0 && <small className={i === pior && perda(i) > 0 ? 'c5-ui-ruim' : undefined}>{F1.format(taxa(i))}% seguiram{i === pior && perda(i) > 0 ? ', a maior perda' : ''}</small>}</span>
            <b className="c5-num">{fmt(q.valor, p.formato)}</b>
            <span className="c5-ui-trilho" aria-hidden="true"><i style={css({ '--de': '0%', '--p': `${Math.max(0.5, (v[i] / maior) * 100)}%`, '--a': `${i * 60}ms` })} /></span>
          </button>
        </li>
      ))}</ol>
      <Dobra>{x && aberta !== null && <Detalhe titulo={`${str(x.rotulo)}: ${fmt(x.valor, p.formato)}`} texto={str(x.detalhe)} pedido={x.pedido}><p>{[`${F1.format((v[aberta] / maior) * 100)}% do começo`, aberta > 0 && `${fmt(perda(aberta), p.formato)} ficaram na etapa anterior`].filter(Boolean).join(' · ')}</p></Detalhe>}</Dobra>
    </div>
  )
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
/** "Novembro de 2026" → "nov/26", só quando não cabe. */
const curto = (t: string): string => t.replace(new RegExp(`(${MESES.join('|')})(?:\\s+de\\s+(?:20)?(\\d{2}))?`, 'gi'), (_, m: string, a?: string) => `${m.slice(0, 3).toLowerCase()}${a ? `/${a}` : ''}`)

export function Linha({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const [ref, w] = useLargura<HTMLElement>()
  const [ponto, setPonto] = useState<number | null>(null)
  if (!d.length) return null
  const v = d.map((x) => num(x.valor))
  const antes = d.map((x) => num(x.antes))
  const temAntes = antes.some((x) => x !== null)
  // A pontilhada é o mesmo dado em outra data, ou outra série com nome ("Entradas" ao lado de "Saídas"): o nome vem de `series`.
  const series = seriesDaLinha(p)
  const outra = series?.[1] ?? 'antes'
  const todos = [...v, ...antes].filter((x): x is number => x !== null)
  if (!todos.length) return <p className="c5-ui-legenda">{SEM_DADO}</p>
  const maior = Math.max(...todos, 0)
  const menor = Math.min(...todos)
  // Do zero, sempre que dá para ver a diferença. Quando ela é pequena perto do total, o eixo se aproxima e diz onde começa.
  const perto = menor > 0 && maior - menor < maior * 0.25
  const base = perto ? menor - (maior - menor || maior * 0.1) * 0.6 : Math.min(menor, 0)
  const topo = maior + (maior - base) * 0.12 || 1
  const ALT = 200
  const ME = 14
  const x = (i: number) => (d.length < 2 ? w / 2 : ME + 12 + (i * (w - 2 * ME - 24)) / (d.length - 1))
  const y = (n: number) => 26 + (1 - (n - base) / (topo - base || 1)) * (ALT - 26 - 30)
  const caminho = (s: Array<number | null>) => {
    let c = ''
    let novo = true
    s.forEach((n, i) => { if (n === null) novo = true; else { c += `${novo ? 'M' : 'L'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`; novo = false } })
    return c
  }
  const vao = d.length < 2 ? w : (w - 2 * ME - 24) / (d.length - 1)
  const longos = d.map((q) => str(q.rotulo))
  const maisLargo = (t: string[]) => Math.max(...t.map((r) => larguraDoTexto(r, 12))) + 14
  // O nome da ponta encosta na borda e entra no espaço do vizinho: conta também esse pedaço.
  const ocupa = (t: string[]) => maisLargo(t) + Math.max(0, (maisLargo(t) - 14) / 2 - ME - 12)
  const rotulos = ocupa(longos) > vao ? longos.map(curto) : longos
  const cada = Math.max(1, Math.ceil(ocupa(rotulos) / vao))
  const ultimo = d.length - 1
  // De trás para a frente: o último ponto sempre tem nome.
  const temNome = (i: number) => (ultimo - i) % cada === 0
  const cabem = maisLargo(v.map((n) => fmt(n, p.formato))) + 6 < vao
  const ativo = ponto === null ? null : Math.min(ponto, ultimo)
  const dito = (i: number) => `${longos[i]}: ${series ? `${series[0]} ` : ''}${fmt(v[i], p.formato)}${antes[i] === null ? '' : series ? `, ${outra} ${fmt(antes[i], p.formato)}` : ` (antes: ${fmt(antes[i], p.formato)})`}`
  // O último valor da pontilhada também tem número; embaixo da linha cheia quando as duas pontas se encostam.
  const fimAntes = antes[ultimo]
  const encosta = fimAntes !== null && v[ultimo] !== null && Math.abs(y(fimAntes) - y(v[ultimo]!)) < 22
  const yFimAntes = fimAntes === null ? 0 : !encosta ? y(fimAntes) - 12 : y(fimAntes) >= y(v[ultimo]!) ? y(fimAntes) + 22 : y(v[ultimo]!) - 29
  const aoMover = (e: PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); setPonto(Math.max(0, Math.min(ultimo, Math.round((e.clientX - r.left - ME - 12) / (vao || 1))))) }
  const aoTeclar = (e: KeyboardEvent) => { const s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (s) { e.preventDefault(); setPonto(Math.max(0, Math.min(ultimo, (ativo ?? ultimo) + s))) } }
  const ancora = (i: number, larg: number) => (x(i) - larg / 2 < 0 ? 'start' : x(i) + larg / 2 > w ? 'end' : 'middle')
  const pos = (i: number, larg: number) => { const a = ancora(i, larg); return a === 'start' ? 0 : a === 'end' ? w : x(i) }
  return (
    <figure className="c5-ui-linha" ref={ref}>
      <svg width={w} height={ALT} viewBox={`0 0 ${w} ${ALT}`} role="img" aria-label={d.map((_, i) => dito(i)).join('; ')} tabIndex={0} onPointerMove={aoMover} onPointerDown={aoMover} onPointerLeave={() => setPonto(null)} onKeyDown={aoTeclar} onBlur={() => setPonto(null)}>
        <line x1="0" x2={w} y1={y(perto ? base : 0)} y2={y(perto ? base : 0)} />
        {temAntes && <path className="c5-ui-antes" d={caminho(antes)} />}
        <path className="c5-ui-agora" pathLength={1} d={caminho(v)} />
        {ativo !== null && <line className="c5-ui-guia" x1={x(ativo)} x2={x(ativo)} y1={18} y2={ALT - 26} />}
        {d.map((q, i) => v[i] !== null && <circle key={i} cx={x(i)} cy={y(v[i]!)} r={i === ativo ? 6 : d.length > 16 ? 0 : 4.5} className={q.destaque === true ? 'c5-ui-dest' : undefined} />)}
        {rotulos.map((r, i) => temNome(i) && <text key={i} x={pos(i, larguraDoTexto(r, 12))} y={ALT - 6} textAnchor={ancora(i, larguraDoTexto(r, 12))}>{r}</text>)}
        {ativo === null && fimAntes !== null && <text className="c5-num" x={pos(ultimo, larguraDoTexto(fmt(fimAntes, p.formato), 13))} y={Math.max(12, Math.min(ALT - 30, yFimAntes))} textAnchor={ancora(ultimo, larguraDoTexto(fmt(fimAntes, p.formato), 13))}>{fmt(fimAntes, p.formato)}</text>}
        {ativo === null && v.map((n, i) => n !== null && (i === ultimo || cabem) && <text key={i} className={cn('c5-num', i === ultimo && 'c5-ui-ultimo')} x={pos(i, larguraDoTexto(fmt(n, p.formato), 14, 600))} y={y(n) - 12} textAnchor={ancora(i, larguraDoTexto(fmt(n, p.formato), 14, 600))}>{fmt(n, p.formato)}</text>)}
      </svg>
      {ativo !== null && (
        <div className="c5-ui-balao" style={css({ '--x': `${Math.max(64, Math.min(w - 64, x(ativo)))}px` })} aria-hidden="true">
          <span>{longos[ativo]}</span><b className="c5-num">{series ? `${series[0]} ` : ''}{fmt(v[ativo], p.formato)}</b>{antes[ativo] !== null && <span className="c5-num">{outra} {fmt(antes[ativo], p.formato)}</span>}
        </div>
      )}
      {d.some((q) => str(q.detalhe)) && <ul className="c5-ui-notas">{d.map((q, i) => str(q.detalhe) && <li key={i}><b>{str(q.rotulo)}:</b> {emLinha(str(q.detalhe), 'n')}</li>)}</ul>}
      {(temAntes || perto) && <figcaption className="c5-ui-legenda">{[temAntes && (series ? `Linha cheia: ${series[0]}. Pontilhada: ${series[1]}.` : 'Linha cheia: agora. Pontilhada: antes.'), perto && `O gráfico começa perto de ${fmt(Math.round(base), p.formato)}, para a diferença aparecer.`].filter(Boolean).join(' ')}</figcaption>}
    </figure>
  )
}

const FATIAS = 5
export function Rosca({ p }: { p: Props }) {
  const [ativa, setAtiva] = useState<number | null>(null)
  const lidas = objetos(p.dados).map((x) => ({ rotulo: str(x.rotulo), valor: Math.max(0, num(x.valor) ?? 0), quem: '', detalhe: str(x.detalhe) })).sort((a, b) => b.valor - a.valor)
  // Nada some: o que passa de cinco fatias vira "Outros", com a soma e os nomes.
  const resto = lidas.length > FATIAS ? lidas.slice(FATIAS - 1) : []
  const d = resto.length ? [...lidas.slice(0, FATIAS - 1), { rotulo: `Outros ${resto.length}`, valor: resto.reduce((a, x) => a + x.valor, 0), quem: resto.map((x) => `${x.rotulo} (${fmt(x.valor, p.formato)})${x.detalhe ? `: ${x.detalhe}` : ''}`).join(', '), detalhe: '' }] : lidas
  const total = d.reduce((a, x) => a + x.valor, 0)
  if (!total) return null
  const partes = d.map((x) => (x.valor / total) * 100)
  const vista = ativa === null ? null : d[Math.min(ativa, d.length - 1)]
  return (
    <div className="c5-ui-grafico">
      <div className="c5-ui-rosca">
        <div className="c5-ui-disco">
          <svg viewBox="0 0 42 42" aria-hidden="true">{partes.map((q, k) => (
            <circle key={k} className={ativa !== null && ativa !== k ? 'c5-ui-apagada' : undefined} cx="21" cy="21" r="15.9" pathLength={100} strokeDasharray={`${Math.max(0.4, q - (d.length > 1 ? 1.2 : 0))} 100`} strokeDashoffset={-partes.slice(0, k).reduce((a, b) => a + b, 0)} style={{ stroke: cor(k) }} />
          ))}</svg>
          <span className="c5-num" aria-hidden="true"><b>{vista ? `${F1.format((vista.valor / total) * 100)}%` : fmt(total, p.formato === 'porcento' ? undefined : p.formato)}</b><small>{vista ? vista.rotulo : 'total'}</small></span>
        </div>
        <ul>{d.map((x, k) => (
          <li key={k}><button type="button" aria-pressed={ativa === k} onClick={() => setAtiva(ativa === k ? null : k)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setAtiva(k) }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAtiva(null) }}>
            <i style={{ background: cor(k) }} /><span><bdi>{x.rotulo}</bdi>{x.detalhe && <small>{x.detalhe}</small>}</span><b className="c5-num">{fmt(x.valor, p.formato)}</b>{p.formato !== 'porcento' && <span className="c5-num c5-ui-rot">{F1.format(partes[k])}%</span>}
          </button></li>
        ))}</ul>
      </div>
      {vista?.quem && <p className="c5-ui-legenda">{vista.rotulo}: {vista.quem}</p>}
    </div>
  )
}

const NUMERICA = /^[-+−]?(?:R\$\s?)?\d[\d.,]*\s?(?:%|min|s|h|d|dias?|pontos?)?$/
/** O que a célula vale para ordenar: "16 min 54 s", "R$ 1.240,50" e "46%" viram número. */
function peso(v: unknown): number | string {
  if (typeof v === 'number') return v
  const t = str(v).trim()
  const tempo = /^(\d+)\s*(h|min)\s*(\d+)?/.exec(t)
  if (tempo) return Number(tempo[1]) * (tempo[2] === 'h' ? 3600 : 60) + Number(tempo[3] ?? 0) * (tempo[2] === 'h' ? 60 : 1)
  const n = NUMERICA.test(t) ? Number(t.replace(/−/g, '-').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) : NaN
  return Number.isFinite(n) ? n : t.toLocaleLowerCase('pt-BR')
}
const LINHAS = 10
export function Tabela({ p }: { p: Props }) {
  const colunas = lista(p.colunas)
  const [ordem, setOrdem] = useState<{ k: number; sobe: boolean } | null>(null)
  const [todas, setTodas] = useState(false)
  const corpo = useDeslizar<HTMLTableSectionElement>()
  const linhas = useMemo(() => lista(p.linhas).map((l) => (Array.isArray(l) ? l : Object.values(l && typeof l === 'object' ? l : {}))), [p.linhas])
  const direita = colunas.map((_, k) => linhas.length > 0 && linhas.every((l) => typeof l[k] === 'number' || !str(l[k]).trim() || /^[—–-]$/.test(str(l[k]).trim()) || NUMERICA.test(str(l[k]).trim())))
  const emOrdem = ordem === null ? linhas : [...linhas].sort((a, b) => {
    const [x, y] = [peso(a[ordem.k]), peso(b[ordem.k])]
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : typeof x === 'number' ? 1 : typeof y === 'number' ? -1 : x.localeCompare(y, 'pt-BR')
    return ordem.sobe ? c : -c
  })
  const vistas = todas || linhas.length <= LINHAS + 2 ? emOrdem : emOrdem.slice(0, LINHAS)
  const podeOrdenar = linhas.length > 2
  const ref = useRef<HTMLDivElement>(null)
  const [mais, setMais] = useState(false)
  const olhar = () => { const el = ref.current; if (el) setMais(el.scrollWidth - el.clientWidth - el.scrollLeft > 4) }
  useLayoutEffect(() => {
    olhar()
    if (typeof ResizeObserver === 'undefined' || !ref.current) return
    const o = new ResizeObserver(olhar)
    o.observe(ref.current)
    return () => o.disconnect()
  }, [colunas.length, vistas.length])
  return (
    <div className="c5-ui-grafico">
      <div ref={ref} onScroll={olhar} data-mais={mais || undefined} className="c5-ui-tabela" tabIndex={colunas.length > 3 ? 0 : undefined} role={colunas.length > 3 ? 'region' : undefined} aria-label={colunas.length > 3 ? 'Tabela' : undefined}><table>
        <thead><tr>{colunas.map((c, k) => (
          <th key={k} scope="col" className={direita[k] ? 'c5-ui-dir' : undefined} aria-sort={ordem?.k === k ? (ordem.sobe ? 'ascending' : 'descending') : undefined}>
            {podeOrdenar ? <button type="button" onClick={() => setOrdem(ordem?.k !== k ? { k, sobe: !direita[k] } : ordem.sobe === !direita[k] ? { k, sobe: Boolean(direita[k]) } : null)}>{str(c)}<i aria-hidden="true">{ordem?.k === k ? (ordem.sobe ? '↑' : '↓') : '↕'}</i></button> : str(c)}
          </th>
        ))}</tr></thead>
        <tbody ref={corpo}>{vistas.map((l) => <tr key={linhas.indexOf(l)}>{colunas.map((_, k) => <td key={k} className={direita[k] ? 'c5-ui-dir c5-num' : undefined}><bdi>{emLinha(l[k] === null || l[k] === undefined ? SEM_DADO : str(l[k]), `c${k}`)}</bdi></td>)}</tr>)}</tbody>
      </table></div>
      {linhas.length > LINHAS + 2 && <Comandos><Comando aoClicar={() => setTodas(!todas)}>{todas ? 'Mostrar menos' : `Mostrar as outras ${linhas.length - vistas.length} linhas`}</Comando></Comandos>}
    </div>
  )
}
