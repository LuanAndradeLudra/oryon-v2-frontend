// Os gráficos das direções: SVG e CSS próprios (sem dependência nova), cores só dos tokens da direção.
// A cor de dado é uma escala neutra sólida (cor só para estado; teal só em seleção, contador e link).

import { useEffect, useId, useRef, useState } from 'react'
import type { HeatmapCell } from '@/types/dashboard'
import { preferePoucoMovimento } from '../movimento'
import { formatarNumero, type FormatoDoNumero } from './variacao'
import { PERIODO } from './dados'

/** Conta de `de` até `para` só quando `contar` (o bloco acabou de ser preenchido na reprodução). */
export function useContagemDe(de: number, para: number, contar: boolean, duracaoMs = 900): number {
  const [mostrado, setMostrado] = useState(contar && !preferePoucoMovimento() ? de : para)
  const inicial = useRef({ contar, de })
  useEffect(() => {
    const { contar: c, de: origem } = inicial.current
    if (!c || preferePoucoMovimento() || typeof requestAnimationFrame === 'undefined') { setMostrado(para); return }
    const t0 = performance.now()
    let quadro = 0
    const passo = (t: number) => {
      const p = Math.min(1, (t - t0) / duracaoMs)
      setMostrado(origem + (para - origem) * (1 - Math.pow(1 - p, 3)))
      if (p < 1) quadro = requestAnimationFrame(passo)
    }
    quadro = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(quadro)
  }, [para, duracaoMs])
  return mostrado
}

export function ValorContado({ de, para, formato, contar }: { de: number | null; para: number; formato: FormatoDoNumero; contar: boolean }) {
  const v = useContagemDe(de ?? para, para, contar && de !== null)
  return <>{formatarNumero(formato === 'numero' ? Math.round(v) : v, formato)}</>
}

// ─── Mapa de calor ───────────────────────────────────────────────────────────

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const DIAS_LONGOS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

/** Nível 0–4 da célula (0 = nada). Quartis sobre os valores acima de zero. */
export function nivelDoMapa(valor: number, maximo: number): number {
  if (valor <= 0 || maximo <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((valor / maximo) * 4)))
}

export function MapaDeCalor({ celulas }: { celulas: HeatmapCell[] }) {
  const maximo = Math.max(0, ...celulas.map((c) => c.value))
  const valor = (d: number, h: number) => celulas.find((c) => c.day === d && c.hour === h)?.value ?? 0
  return (
    <div className="dv-mapa" role="img" aria-label="Mapa de calor: mensagens por dia da semana e hora">
      <div className="dv-mapa-grade">
        {DIAS.map((dia, d) => (
          <div className="dv-mapa-linha" key={dia}>
            <span className="dv-mapa-dia">{dia}</span>
            {Array.from({ length: 24 }, (_, h) => {
              const v = valor(d, h)
              return <span key={h} className="dv-mapa-cel" data-nivel={nivelDoMapa(v, maximo)} title={`${DIAS_LONGOS[d]}, ${h} h: ${v.toLocaleString('pt-BR')}`} />
            })}
          </div>
        ))}
        <div className="dv-mapa-linha dv-mapa-horas" aria-hidden="true">
          <span className="dv-mapa-dia" />
          {Array.from({ length: 24 }, (_, h) => <span key={h} className="dv-mapa-hora">{h % 6 === 0 ? `${h}h` : ''}</span>)}
        </div>
      </div>
      <div className="dv-legenda-escala" aria-hidden="true">
        <span>menos</span>{[0, 1, 2, 3, 4].map((n) => <span key={n} className="dv-mapa-cel" data-nivel={n} />)}<span>mais</span>
      </div>
    </div>
  )
}

// ─── Linha no tempo ──────────────────────────────────────────────────────────

export function LinhaNoTempo({ pontos }: { pontos: Array<{ rotulo: string; valor: number }> }) {
  const id = useId().replace(/:/g, '')
  const max = Math.max(1, ...pontos.map((p) => p.valor))
  const L = 600, A = 140
  const x = (i: number) => (pontos.length < 2 ? L / 2 : (i / (pontos.length - 1)) * L)
  const y = (v: number) => A - (v / max) * (A - 10) - 4
  const caminho = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ')
  return (
    <div className="dv-linha-graf" role="img" aria-label={`Linha: ${pontos.map((p) => `${p.rotulo} ${p.valor}`).join(', ')}`}>
      <div className="dv-linha-eixo"><span>{max.toLocaleString('pt-BR')}</span><span>0</span></div>
      <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`dv-area-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--dv-dado-forte)" stopOpacity=".22" />
            <stop offset="1" stopColor="var(--dv-dado-forte)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" x2={L} y1={A - 4} y2={A - 4} className="dv-graf-base" vectorEffect="non-scaling-stroke" />
        <path d={`${caminho} L${L},${A - 4} L0,${A - 4} Z`} fill={`url(#dv-area-${id})`} className="dv-linha-area" />
        <path d={caminho} className="dv-linha-traco" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="dv-linha-rotulos" aria-hidden="true">
        {pontos.map((p, i) => <span key={i}>{p.rotulo}</span>)}
      </div>
    </div>
  )
}

// ─── Rosca ───────────────────────────────────────────────────────────────────

export function Rosca({ fatias, centro = 'abertos', outras = 'Outras etapas' }: { fatias: Array<{ rotulo: string; valor: number; detalhe?: string }>; centro?: string; outras?: string }) {
  const total = fatias.reduce((t, f) => t + f.valor, 0)
  // As maiores 4 e o resto junto: mais que isso a rosca vira ruído.
  const ordenadas = [...fatias].sort((a, b) => b.valor - a.valor)
  const visiveis = ordenadas.length > 5 ? [...ordenadas.slice(0, 4), { rotulo: outras, valor: ordenadas.slice(4).reduce((t, f) => t + f.valor, 0) }] : ordenadas
  const R = 42, C = 2 * Math.PI * R
  let acumulado = 0
  return (
    <div className="dv-rosca">
      <svg viewBox="0 0 120 120" role="img" aria-label={`Rosca: ${visiveis.map((f) => `${f.rotulo} ${f.valor}`).join(', ')}`}>
        <circle cx="60" cy="60" r={R} className="dv-rosca-fundo" />
        {visiveis.map((f, i) => {
          const parte = (f.valor / total) * C
          const el = (
            <circle key={f.rotulo} cx="60" cy="60" r={R} className="dv-rosca-fatia" data-serie={i}
              strokeDasharray={`${Math.max(0, parte - 1.5)} ${C}`} strokeDashoffset={-acumulado} transform="rotate(-90 60 60)" />
          )
          acumulado += parte
          return el
        })}
        <text x="60" y="58" textAnchor="middle" className="dv-rosca-total">{total.toLocaleString('pt-BR')}</text>
        <text x="60" y="74" textAnchor="middle" className="dv-rosca-rotulo">{centro}</text>
      </svg>
      <ul className="dv-rosca-legenda">
        {visiveis.map((f, i) => (
          <li key={f.rotulo}>
            <span className="dv-ponto" data-serie={i} aria-hidden="true" />
            <span className="dv-rosca-nome">{f.rotulo}</span>
            <span className="dv-num-tab">{f.valor.toLocaleString('pt-BR')}</span>
            <span className="dv-rosca-pct">{Math.round((f.valor / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ─── Comparativo atual × anterior ────────────────────────────────────────────

export function Comparativo({ itens, rotulos = { atual: PERIODO.rotulo, anterior: PERIODO.comparadoCom.replace(/^aos /, '') } }: { itens: Array<{ rotulo: string; atual: number; anterior: number | null }>; rotulos?: { atual: string; anterior: string } }) {
  const max = Math.max(1, ...itens.flatMap((i) => [i.atual, i.anterior ?? 0]))
  const temAnterior = itens.some((i) => i.anterior !== null)
  return (
    <div className="dv-comp">
      {temAnterior && (
        <div className="dv-comp-legenda" aria-hidden="true">
          <span><i className="dv-comp-marca dv-comp-atual" />{rotulos.atual}</span>
          <span><i className="dv-comp-marca dv-comp-ant" />{rotulos.anterior}</span>
        </div>
      )}
      {itens.map((i) => (
        <div className="dv-comp-item" key={i.rotulo}>
          <div className="dv-comp-cab"><span>{i.rotulo}</span><span className="dv-num-tab">{i.atual.toLocaleString('pt-BR')}{i.anterior !== null && <em> · antes {i.anterior.toLocaleString('pt-BR')}</em>}</span></div>
          <div className="dv-comp-trilho" aria-hidden="true"><span className="dv-comp-barra dv-comp-atual" style={{ width: `${(i.atual / max) * 100}%` }} /></div>
          {i.anterior !== null && <div className="dv-comp-trilho" aria-hidden="true"><span className="dv-comp-barra dv-comp-ant" style={{ width: `${(i.anterior / max) * 100}%` }} /></div>}
        </div>
      ))}
    </div>
  )
}

// ─── Barras por hora ─────────────────────────────────────────────────────────

export function BarrasPorHora({ itens }: { itens: Array<{ rotulo: string; valor: number }> }) {
  const max = Math.max(1, ...itens.map((i) => i.valor))
  return (
    <div className="dv-barras" role="img" aria-label={`Por hora: ${itens.filter((i) => i.valor).map((i) => `${i.rotulo} ${i.valor}`).join(', ') || 'nenhum'}`}>
      <div className="dv-barras-area">
        {itens.map((i) => (
          <span key={i.rotulo} className="dv-barra" data-vazio={i.valor === 0 || undefined} style={{ height: `${Math.max(2, (i.valor / max) * 100)}%` }} title={`${i.rotulo}: ${i.valor}`} />
        ))}
      </div>
      <div className="dv-barras-rotulos" aria-hidden="true">
        {itens.map((i, k) => <span key={i.rotulo}>{k % 6 === 0 ? i.rotulo : ''}</span>)}
      </div>
    </div>
  )
}

// ─── Metas e progresso ───────────────────────────────────────────────────────

export function Metas({ itens }: { itens: Array<{ rotulo: string; valorTexto: string; metaTexto: string; progresso: number; atingida: boolean }> }) {
  return (
    <ul className="dv-metas">
      {itens.map((m) => (
        <li key={m.rotulo} data-atingida={m.atingida}>
          <div className="dv-metas-cab">
            <span>{m.rotulo}</span>
            <span className="dv-num-tab"><b>{m.valorTexto}</b> <em>· {m.metaTexto}</em></span>
          </div>
          <div className="dv-progresso" role="progressbar" aria-label={m.rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(m.progresso * 100)}>
            <span style={{ width: `${m.progresso * 100}%` }} />
          </div>
          <span className="dv-metas-estado">{m.atingida ? 'No alvo' : 'Abaixo do alvo'}</span>
        </li>
      ))}
    </ul>
  )
}

// ─── Tabela ──────────────────────────────────────────────────────────────────

export function Tabela({ colunas, linhas, total }: { colunas: string[]; linhas: Array<{ id: string; celulas: string[] }>; total: number }) {
  return (
    <div className="dv-tabela-rolo">
      <table className="dv-tabela">
        <thead><tr>{colunas.map((c, i) => <th key={c} scope="col" data-num={i >= 2 || undefined}>{c}</th>)}</tr></thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.id}>{l.celulas.map((c, i) => <td key={i} data-num={i >= 2 || undefined}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {total > linhas.length && <p className="dv-tabela-mais">Mais {(total - linhas.length).toLocaleString('pt-BR')} no funil</p>}
    </div>
  )
}
