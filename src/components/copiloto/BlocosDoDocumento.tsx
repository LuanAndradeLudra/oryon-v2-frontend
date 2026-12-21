// ─── Os blocos do documento, desenhados (onda 6, §4) ─────────────────────────
//
// O mesmo componente desenha o bloco na folha da conversa e no PDF (o PDF só troca a paleta por cores fixas e o gráfico
// por um de tamanho fixo). Sem dado é "Sem dado", nunca zero; dado parcial mostra o que há e conta o que falta; um
// gráfico que quebra mostra o aviso e os números em tabela. Todo texto do documento vai num <bdi> (pode ser de fora).
// Os gráficos são do recharts; cada um só é montado quando chega perto da tela (um documento tem até 200 blocos).

import { cloneElement, createContext, useContext, useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { cn } from '@/lib/utils'
import { copilotoApi } from './api'
import { Contem, useChegou } from './desenhoSeguro'
import { IconeC5 } from './IconesDoCopiloto'
import {
  colunaEmReais, DIAS_DA_SEMANA, EXPLICACAO_DO_SELO, NOME_DO_SELO, numeroEmPortugues, valorCurto, valorEmTexto, variacaoEmTexto,
  type BlocoDoDocumento, type ConteudoDoBloco, type Formato, type Selo,
} from './documentos'

/** As cores dos gráficos. Na tela vêm dos tokens do tema (claro e escuro); no PDF, de cores fixas sobre o branco. */
export interface Paleta {
  tx: string
  tx2: string
  grade: string
  marca: string
  serie: string[]
}
export const PALETA_DA_TELA: Paleta = {
  tx: 'var(--tx)', tx2: 'var(--tx2)', grade: 'var(--borda2)', marca: 'var(--brand)',
  serie: ['var(--c5-serie-1)', 'var(--c5-serie-2)', 'var(--c5-serie-3)', 'var(--c5-serie-4)', 'var(--c5-serie-5)', 'var(--c5-serie-6)'],
}

interface ModoDeDesenho {
  paleta: Paleta
  /** No PDF: sem animação, sem esperar o bloco chegar à tela e com a largura fixa. */
  papel: boolean
  largura?: number
  /** A conversa do documento (para buscar as capturas dos blocos de imagem). */
  conversaId?: string
  /** No PDF: as imagens já buscadas (id da captura → endereço da imagem); `null` é a que não veio. */
  imagens?: Record<string, string | null>
}
const Modo = createContext<ModoDeDesenho>({ paleta: PALETA_DA_TELA, papel: false })
export const ModoDoDocumento = Modo.Provider
/** Na tela, a folha diz de que conversa é o documento (o PDF leva isso no `Modo`). */
const ConversaDoDocumento = createContext<string | undefined>(undefined)

// ── Peças comuns ─────────────────────────────────────────────────────────────

export function SeloDoBloco({ selo, semFonte }: { selo: Selo; semFonte?: string[] }) {
  return (
    <span className={cn('c5-doc-selo', `c5-doc-selo-${selo}`)} title={EXPLICACAO_DO_SELO[selo]}>
      <IconeC5 nome={selo === 'conferido' ? 'conferido' : selo === 'editado' ? 'check' : 'espera'} tamanho={14} />
      {NOME_DO_SELO[selo]}
      {selo === 'com_ressalva' && semFonte && semFonte.length > 0 && <span className="c5-doc-selo-fonte"> · sem fonte: {semFonte.map((x, i) => <span key={i}>{i > 0 && ', '}<bdi>{x}</bdi></span>)}</span>}
    </span>
  )
}

const SEM_DADO = <span className="c5-doc-semdado">Sem dado</span>

function Vazio({ texto = 'Sem dados para mostrar neste período.' }: { texto?: string }) {
  return <p className="c5-doc-vazio" role="status">{texto}</p>
}

function Cabeca({ titulo }: { titulo: string }) {
  return <h3 className="c5-doc-bt"><bdi>{titulo}</bdi></h3>
}

const faltando = (n: number, de: number) => (n > 0 && n < de ? <p className="c5-doc-parcial" role="status">{n === 1 ? '1 item' : `${n} itens`} sem dado de {de}: {n === 1 ? 'ele fica de fora' : 'eles ficam de fora'} do gráfico.</p> : null)

/** Os números do gráfico em texto (para quem não enxerga o gráfico e para conferir um valor). */
function Numeros({ colunas, linhas }: { colunas: string[]; linhas: Array<Array<string>> }) {
  const { papel } = useContext(Modo)
  if (papel) return null
  return (
    <details className="c5-doc-nums">
      <summary>Ver os números</summary>
      <div className="c5-tabela-wrap">
        <table>
          <thead><tr>{colunas.map((c, i) => <th key={i} className={i > 0 ? 'c5-n' : undefined}>{c}</th>)}</tr></thead>
          <tbody>{linhas.map((l, i) => <tr key={i}>{l.map((c, k) => <td key={k} className={k > 0 ? 'c5-n' : undefined}><bdi>{c}</bdi></td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  )
}

/** O gráfico no tamanho certo: com largura fixa no PDF; na tela, do tamanho do lugar (e já com um tamanho para o primeiro desenho). */
export function Quadro({ altura, children }: { altura: number; children: ReactElement<{ width?: number; height?: number }> }) {
  const { largura, papel } = useContext(Modo)
  if (largura) return <div className="c5-doc-grafico" style={{ width: largura, height: altura }}>{cloneElement(children, { width: largura, height: altura })}</div>
  return (
    <div className="c5-doc-grafico" style={{ height: altura }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: papel ? 600 : 560, height: altura }}>{children}</ResponsiveContainer>
    </div>
  )
}

const ESTILO_DA_DICA = { background: 'var(--menu)', border: '1px solid var(--menu-borda)', borderRadius: 8, color: 'var(--tx)', fontSize: 13 }
const eixo = (p: Paleta) => ({ tick: { fill: p.tx2, fontSize: 12 }, stroke: p.grade, tickLine: false as const })
const textoDaDica = (f: Formato) => (v: unknown) => (typeof v === 'number' ? valorEmTexto(v, f) : 'Sem dado')

// ── Os visuais ───────────────────────────────────────────────────────────────

function Numero({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'numero' }> }) {
  const variacao = variacaoEmTexto(b.valor, b.anterior)
  return (
    <div className="c5-doc-numero">
      <Cabeca titulo={b.titulo} />
      <p className="c5-doc-grande">{b.valor === null ? SEM_DADO : <bdi>{valorEmTexto(b.valor, b.formato)}</bdi>}</p>
      {b.anterior !== null && (
        <p className="c5-doc-detalhe">
          Antes: <bdi>{valorEmTexto(b.anterior, b.formato)}</bdi>
          {variacao && <b className="c5-doc-variacao"> · {variacao}</b>}
        </p>
      )}
      {b.detalhe && <p className="c5-doc-detalhe"><bdi>{b.detalhe}</bdi></p>}
    </div>
  )
}

function Linha({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'linha' }> }) {
  const { paleta, papel } = useContext(Modo)
  const com = b.itens.filter((i) => i.valor !== null).length
  return (
    <div>
      <Cabeca titulo={b.titulo} />
      {com === 0 ? <Vazio /> : (
        <>
          {/* Sem dado é buraco na linha, nunca zero. */}
          <Quadro altura={220}>
            <LineChart data={b.itens} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
              <CartesianGrid stroke={paleta.grade} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="rotulo" interval="preserveStartEnd" {...eixo(paleta)} />
              <YAxis width={64} tickFormatter={(v: number) => valorCurto(v, b.formato)} {...eixo(paleta)} />
              {!papel && <Tooltip contentStyle={ESTILO_DA_DICA} formatter={textoDaDica(b.formato)} />}
              <Line dataKey="valor" stroke={paleta.serie[0]} strokeWidth={2} dot={{ r: 3, fill: paleta.serie[0] }} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </Quadro>
          {faltando(b.itens.length - com, b.itens.length)}
        </>
      )}
      <Numeros colunas={['Item', 'Valor']} linhas={b.itens.map((i) => [i.rotulo, valorEmTexto(i.valor, b.formato)])} />
    </div>
  )
}

function Barras({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'barras' }> }) {
  const { paleta, papel } = useContext(Modo)
  const com = b.itens.filter((i) => i.valor !== null).length
  // Muitas barras: deitadas, para o nome de cada uma caber.
  const deitado = b.itens.length > 6
  return (
    <div>
      <Cabeca titulo={b.titulo} />
      {com === 0 ? <Vazio /> : (
        <>
          <Quadro altura={deitado ? Math.max(220, b.itens.length * 28 + 40) : 220}>
            <BarChart data={b.itens} layout={deitado ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
              <CartesianGrid stroke={paleta.grade} strokeDasharray="3 3" vertical={deitado} horizontal={!deitado} />
              {deitado
                ? <><XAxis type="number" tickFormatter={(v: number) => valorCurto(v, b.formato)} {...eixo(paleta)} /><YAxis type="category" dataKey="rotulo" width={120} {...eixo(paleta)} /></>
                : <><XAxis dataKey="rotulo" interval={0} {...eixo(paleta)} /><YAxis width={64} tickFormatter={(v: number) => valorCurto(v, b.formato)} {...eixo(paleta)} /></>}
              {!papel && <Tooltip cursor={false} contentStyle={ESTILO_DA_DICA} formatter={textoDaDica(b.formato)} />}
              <Bar dataKey="valor" fill={paleta.serie[0]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </Quadro>
          {faltando(b.itens.length - com, b.itens.length)}
        </>
      )}
      <Numeros colunas={['Item', 'Valor']} linhas={b.itens.map((i) => [i.rotulo, valorEmTexto(i.valor, b.formato)])} />
    </div>
  )
}

/** Até 7 fatias; o resto vira "Demais" (uma pizza de 60 fatias não se lê). */
const FATIAS = 7
function Rosca({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'rosca' }> }) {
  const { paleta } = useContext(Modo)
  // Fatia só existe com valor positivo; o que não entra é contado.
  const validos = b.itens.filter((i): i is { rotulo: string; valor: number } => i.valor !== null && i.valor > 0)
  const ordenados = [...validos].sort((a, c) => c.valor - a.valor)
  const fatias = ordenados.length > FATIAS + 1
    ? [...ordenados.slice(0, FATIAS), { rotulo: `Demais (${ordenados.length - FATIAS})`, valor: ordenados.slice(FATIAS).reduce((s, x) => s + x.valor, 0) }]
    : ordenados
  const total = fatias.reduce((s, x) => s + x.valor, 0)
  return (
    <div>
      <Cabeca titulo={b.titulo} />
      {fatias.length === 0 ? <Vazio /> : (
        <div className="c5-doc-rosca">
          <Quadro altura={200}>
            <PieChart>
              <Pie data={fatias} dataKey="valor" nameKey="rotulo" innerRadius="55%" outerRadius="90%" stroke="none" isAnimationActive={false}>
                {fatias.map((_, i) => <Cell key={i} fill={paleta.serie[i % paleta.serie.length]} />)}
              </Pie>
            </PieChart>
          </Quadro>
          <ul className="c5-doc-legenda">
            {fatias.map((f, i) => (
              <li key={i}>
                <i style={{ background: paleta.serie[i % paleta.serie.length] }} aria-hidden="true" />
                <bdi>{f.rotulo}</bdi>
                <span>{valorEmTexto(f.valor, b.formato)} · {numeroEmPortugues((f.valor / total) * 100, 1).replace(',0', '')}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {faltando(b.itens.length - validos.length, b.itens.length)}
      <Numeros colunas={['Item', 'Valor']} linhas={b.itens.map((i) => [i.rotulo, valorEmTexto(i.valor, b.formato)])} />
    </div>
  )
}

function Comparativo({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'comparativo' }> }) {
  const { paleta, papel } = useContext(Modo)
  const com = b.itens.filter((i) => i.atual !== null || i.anterior !== null).length
  return (
    <div>
      <Cabeca titulo={b.titulo} />
      {com === 0 ? <Vazio /> : (
        <>
          <Quadro altura={240}>
            <BarChart data={b.itens} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
              <CartesianGrid stroke={paleta.grade} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="rotulo" interval={0} {...eixo(paleta)} />
              <YAxis width={64} tickFormatter={(v: number) => valorCurto(v, b.formato)} {...eixo(paleta)} />
              {!papel && <Tooltip cursor={false} contentStyle={ESTILO_DA_DICA} formatter={textoDaDica(b.formato)} />}
              <Bar dataKey="anterior" name="Antes" fill={paleta.serie[1]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="atual" name="Agora" fill={paleta.serie[0]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </Quadro>
          <p className="c5-doc-legenda-h"><span><i style={{ background: paleta.serie[1] }} aria-hidden="true" />Antes</span><span><i style={{ background: paleta.serie[0] }} aria-hidden="true" />Agora</span></p>
        </>
      )}
      <Numeros colunas={['Item', 'Agora', 'Antes']} linhas={b.itens.map((i) => [i.rotulo, valorEmTexto(i.atual, b.formato), valorEmTexto(i.anterior, b.formato)])} />
    </div>
  )
}

function Metas({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'metas' }> }) {
  return (
    <div>
      <Cabeca titulo={b.titulo} />
      {b.itens.length === 0 ? <Vazio /> : (
        <ul className="c5-doc-metas">
          {b.itens.map((i, k) => {
            const pct = i.valor !== null && i.meta !== null && i.meta > 0 ? (i.valor / i.meta) * 100 : null
            return (
              <li key={k}>
                <span className="c5-doc-meta-topo"><bdi>{i.rotulo}</bdi><span>{i.valor === null ? SEM_DADO : <>{valorEmTexto(i.valor, b.formato)} de {valorEmTexto(i.meta, b.formato)}{pct !== null && ` · ${numeroEmPortugues(pct, 0)}%`}</>}</span></span>
                {pct !== null && <span className="c5-doc-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(pct))} aria-label={i.rotulo}><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></span>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function Mapa({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'mapa' }> }) {
  const porCelula = new Map(b.celulas.map((c) => [`${c.dia}:${c.hora}`, c.valor]))
  const maior = Math.max(0, ...b.celulas.flatMap((c) => (c.valor === null ? [] : [c.valor])))
  const com = b.celulas.filter((c) => c.valor !== null).length
  return (
    <div>
      <Cabeca titulo={b.titulo} />
      {com === 0 ? <Vazio /> : (
        <>
          <div className="c5-doc-mapa" role="img" aria-label={`${b.titulo}: horários com mais e com menos movimento, por dia da semana`}>
            {DIAS_DA_SEMANA.map((dia, d) => (
              <div key={dia} className="c5-doc-mapa-linha">
                <span className="c5-doc-mapa-dia">{dia.slice(0, 3)}</span>
                {Array.from({ length: 24 }, (_, h) => {
                  const v = porCelula.get(`${d}:${h}`) ?? null
                  // A cor é a da marca, mais ou menos forte; sem dado é só o contorno.
                  return <i key={h} className={cn(v === null && 'c5-doc-sem')} title={`${dia}, ${h}h: ${v === null ? 'sem dado' : numeroEmPortugues(v)}`} style={v === null ? undefined : { opacity: 0.15 + 0.85 * (maior > 0 ? v / maior : 0) }} />
                })}
              </div>
            ))}
            <div className="c5-doc-mapa-horas" aria-hidden="true"><span /> {[0, 6, 12, 18, 23].map((h) => <span key={h} style={{ gridColumn: h + 2 }}>{h}h</span>)}</div>
          </div>
          <p className="c5-doc-detalhe">Quanto mais forte a cor, mais movimento. Maior valor: {numeroEmPortugues(maior)}.</p>
          {faltando(b.celulas.length - com, b.celulas.length)}
        </>
      )}
      <Numeros colunas={['Dia', 'Hora', 'Valor']} linhas={b.celulas.filter((c) => c.valor !== null).map((c) => [DIAS_DA_SEMANA[c.dia], `${c.hora}h`, numeroEmPortugues(c.valor ?? 0)])} />
    </div>
  )
}

function Tabela({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'tabela' }> }) {
  return (
    <div>
      <Cabeca titulo={b.titulo} />
      {b.linhas.length === 0 ? <Vazio texto="A tabela não tem linhas." /> : (
        <div className="c5-tabela-wrap">
          <table>
            <thead><tr>{b.colunas.map((c, i) => <th key={i} className={i > 0 ? 'c5-n' : undefined}><bdi>{c}</bdi></th>)}</tr></thead>
            <tbody>
              {b.linhas.map((l, i) => (
                <tr key={i}>
                  {l.map((c, k) => (
                    <td key={k} className={typeof c === 'string' ? undefined : 'c5-n'}>
                      {c === null ? <><span aria-hidden="true">—</span><span className="sr-only">sem dado</span></> : typeof c === 'number' ? valorEmTexto(c, colunaEmReais(b.colunas[k] ?? '') ? 'reais' : 'numero') : <bdi>{c}</bdi>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Paleta({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'paleta' }> }) {
  const { papel } = useContext(Modo)
  const [copiado, setCopiado] = useState<string | null>(null)
  const copiar = (hex: string) => {
    void Promise.resolve(navigator.clipboard?.writeText(hex)).then(() => { setCopiado(hex); setTimeout(() => setCopiado((c) => (c === hex ? null : c)), 1800) }).catch(() => undefined)
  }
  return (
    <div>
      <Cabeca titulo={b.titulo} />
      <ul className="c5-doc-paleta">
        {b.cores.map((c, i) => (
          <li key={i} className="c5-doc-cor">
            {/* O código e o nome ficam fora da amostra: o texto nunca depende da cor de fundo. */}
            <span className="c5-doc-amostra" role="img" aria-label={`Amostra da cor ${c.nome || c.hex}`} style={{ background: c.hex }} />
            <span className="c5-doc-cor-txt">
              {c.nome && <b className="c5-doc-cor-nome"><bdi>{c.nome}</bdi></b>}
              {papel
                ? <code className="c5-doc-cor-hex">{c.hex}</code>
                : <button type="button" className="c5-doc-cor-hex" aria-label={`Copiar o código ${c.hex}`} onClick={() => copiar(c.hex)}>{copiado === c.hex ? 'Copiado' : c.hex}</button>}
              {c.uso && <span className="c5-doc-detalhe"><bdi>{c.uso}</bdi></span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A captura da conversa: busca com o login (blob), solta o endereço local ao sair; espaço de proporção fixa enquanto carrega. */
function Imagem({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'imagem' }> }) {
  const modo = useContext(Modo)
  const daFolha = useContext(ConversaDoDocumento)
  const conversaId = modo.conversaId ?? daFolha
  const pronta = modo.imagens && b.captura in modo.imagens ? modo.imagens[b.captura] : undefined
  const [estado, setEstado] = useState<{ url: string | null; falhou: boolean }>({ url: null, falhou: false })
  useEffect(() => {
    // No PDF a imagem já veio buscada; sem conversa não há de onde buscar.
    if (pronta !== undefined || modo.papel) return
    if (!conversaId) { setEstado({ url: null, falhou: true }); return }
    let vivo = true
    let url: string | null = null
    setEstado({ url: null, falhou: false })
    copilotoApi.baixarCaptura(conversaId, b.captura).then((blob) => {
      url = URL.createObjectURL(blob)
      if (vivo) setEstado({ url, falhou: false })
      else URL.revokeObjectURL(url)
    }).catch(() => { if (vivo) setEstado({ url: null, falhou: true }) })
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [b.captura, conversaId, pronta, modo.papel])
  const url = pronta ?? estado.url
  const falhou = pronta === null || (pronta === undefined && (estado.falhou || (modo.papel && !estado.url)))
  return (
    <figure className="c5-doc-imagem">
      <Cabeca titulo={b.titulo} />
      {url ? <img src={url} alt={b.legenda || b.titulo} className="c5-doc-img" />
        : falhou ? <p className="c5-doc-erro" role="alert">Não consegui abrir esta imagem agora.</p>
          : <div className="c5-doc-img-espera" role="status" aria-label="Carregando a imagem" />}
      {b.legenda && <figcaption className="c5-doc-detalhe"><bdi>{b.legenda}</bdi></figcaption>}
    </figure>
  )
}

function Recomendacao({ b }: { b: Extract<ConteudoDoBloco, { tipo: 'recomendacao' }> }) {
  return (
    <div className="c5-doc-recomendacao">
      <span className="c5-doc-rotulo">Recomendação</span>
      <p className="c5-doc-acao"><bdi>{b.acao}</bdi></p>
      <p className="c5-doc-detalhe">Responsável: <bdi>{b.responsavel}</bdi> · Prazo: <bdi>{b.prazo}</bdi></p>
    </div>
  )
}

/** Os números do bloco em texto, para o aviso de quando o gráfico não desenha. */
function numerosDoBloco(b: ConteudoDoBloco): ReactNode {
  if (b.tipo === 'linha' || b.tipo === 'barras' || b.tipo === 'rosca') return <Numeros colunas={['Item', 'Valor']} linhas={b.itens.map((i) => [i.rotulo, valorEmTexto(i.valor, b.formato)])} />
  return null
}

function Desenho({ b }: { b: BlocoDoDocumento }) {
  switch (b.tipo) {
    case 'titulo': {
      const T = b.nivel === 1 ? 'h2' : 'h3'
      return <T className={cn('c5-doc-titulo', b.nivel === 1 && 'c5-doc-titulo-1')}><bdi>{b.texto}</bdi></T>
    }
    case 'paragrafo': return <p className="c5-doc-paragrafo"><bdi>{b.texto}</bdi></p>
    case 'recomendacao': return <Recomendacao b={b} />
    case 'numero': return <Numero b={b} />
    case 'linha': return <Linha b={b} />
    case 'barras': return <Barras b={b} />
    case 'rosca': return <Rosca b={b} />
    case 'comparativo': return <Comparativo b={b} />
    case 'metas': return <Metas b={b} />
    case 'mapa': return <Mapa b={b} />
    case 'tabela': return <Tabela b={b} />
    case 'paleta': return <Paleta b={b} />
    case 'imagem': return <Imagem b={b} />
    case 'ilegivel': return <p className="c5-doc-erro" role="alert">Não consegui mostrar este trecho do documento. Peça ao Copiloto para refazê-lo.</p>
  }
}

const GRAFICO = new Set<BlocoDoDocumento['tipo']>(['linha', 'barras', 'rosca', 'comparativo', 'imagem'])

/** Um bloco como a pessoa o lê: o desenho e o selo. As ações (editar, pedir mudança) ficam na folha. */
export function BlocoDoDocumentoView({ b, conversaId }: { b: BlocoDoDocumento; conversaId?: string }) {
  const { papel } = useContext(Modo)
  const [ref, chegou] = useChegou(papel || !GRAFICO.has(b.tipo))
  return (
    <div ref={ref} data-bloco={b.id} className={cn('c5-doc-bloco', `c5-doc-t-${b.tipo}`)}>
      {chegou ? (
        <Contem reserva={<><p className="c5-doc-erro" role="alert">{b.tipo === 'imagem' ? 'Não consegui mostrar esta imagem.' : 'Não consegui desenhar este gráfico. Os números estão logo abaixo.'}</p>{b.tipo !== 'ilegivel' && numerosDoBloco(b)}</>}>
          <ConversaDoDocumento.Provider value={conversaId}><Desenho b={b} /></ConversaDoDocumento.Provider>
        </Contem>
      ) : <div className="c5-doc-esqueleto" aria-hidden="true" />}
      {b.selo && <SeloDoBloco selo={b.selo} semFonte={b.semFonte} />}
    </div>
  )
}

