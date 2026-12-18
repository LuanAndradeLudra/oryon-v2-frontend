// ─── Os blocos visuais do chat (docs/ui-generativa/DESENHO-BLOCOS-NO-CHAT.md) ─
//
// O bloco chega validado e conferido pelo gateway; aqui só se desenha, como na prévia aprovada em 17/12. A cor é só de
// estado (variação, alerta) e o teal marca o destaque e a série de agora. Número sem conferência não vira gráfico: vira
// texto, com "Confira antes de usar". Todo texto vai num <bdi> (pode trazer nome de fora).

import { lazy, Suspense, useContext, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { avisar } from '../avisos'
import { MenuC5 } from '../Camada'
import { Contem, useChegou } from '../desenhoSeguro'
import { destinoDaFonte } from '../fontes'
import { FontesDoTurno, SeloDeFonte } from '../SeloDeFonte'
import { PreviaDoWhatsApp } from '../Artefatos'
import { codigoDoBloco } from './codigoDoBloco'
import { Desenho as DesenhoEscrito } from './Desenho'
import { FixarNoDashboard } from './FixarNoDashboard'
import { Fluxo } from './Fluxo'
import { useLeituras, type EstadoDaLeitura, type PedidoDaLeitura, type ResultadoDaLeitura } from './ponte'
import { baseEscrita, estimativaEscrita, origemDaLeitura, textoDoBloco, valorDe, valorDoBloco, valorEscrito, variacaoDe } from './texto'
import { TELA_DO_ALERTA, type BlocoDoChat, type BlocoDoTipo, type ItemDeNumeros, type Sentido, type TipoDoChat } from './tipos'

// ── Peças comuns ─────────────────────────────────────────────────────────────

const lidos = (estados: ReadonlyArray<EstadoDaLeitura | null>): Array<ResultadoDaLeitura | undefined> =>
  estados.map((e) => (e?.fase === 'pronto' ? e.dados : undefined))

const copiar = (texto: string) => void navigator.clipboard?.writeText(texto).then(() => avisar('Copiado'), () => {})

/** "⋯": ver de onde veio (a tela da fonte; a métrica lida na hora mora no Dashboard), fixar a métrica e copiar em texto. */
type FormaDoBloco = { tabela: boolean; aoTrocar: (tabela: boolean) => void }
function MenuDoBloco({ b, titulo, fontes, daPonte, texto, forma }: { b: BlocoDoChat; titulo: string; fontes: string[]; daPonte: boolean; texto: string; forma?: FormaDoBloco }) {
  const [aberto, setAberto] = useState(false)
  const [painel, setPainel] = useState<string | null>(null)
  const ancora = useRef<HTMLButtonElement>(null)
  const { porCodigo } = useContext(FontesDoTurno)
  const fonte = fontes.map((f) => porCodigo[f]).find(Boolean)
  const codigo = codigoDoBloco(b)
  const destino = fonte ? destinoDaFonte(fonte).href : daPonte ? '/dashboard' : null
  return (
    <>
      <button ref={ancora} type="button" className="c5-bl-mais" aria-haspopup="menu" aria-expanded={aberto} aria-label={`Mais ações: ${titulo}`} onClick={() => setAberto((v) => !v)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
      </button>
      <MenuC5 aberto={aberto} aoFechar={() => setAberto(false)} ancora={ancora} lado="baixo" alinhar="direita" largura={200} rotulo={`Ações de ${titulo}`}>
        {destino && <Link role="menuitem" className="c5-opcao c5-uma" to={destino} onClick={() => setAberto(false)}><span className="c5-txt"><span className="c5-nm">Ver os dados</span></span></Link>}
        {codigo && <FixarNoDashboard titulo={titulo} codigo={codigo} doMenu={{ painel, aoFixar: (p) => { setPainel(p); setAberto(false) } }} />}
        {forma && <button type="button" role="menuitem" className="c5-opcao c5-uma" onClick={() => { forma.aoTrocar(!forma.tabela); setAberto(false) }}><span className="c5-txt"><span className="c5-nm">{forma.tabela ? 'Ver como gráfico' : 'Ver como tabela'}</span></span></button>}
        <button type="button" role="menuitem" className="c5-opcao c5-uma" onClick={() => { copiar(texto); setAberto(false) }}><span className="c5-txt"><span className="c5-nm">Copiar</span></span></button>
      </MenuC5>
    </>
  )
}

/** O cartão de um bloco: título, período, selo da fonte e menu. O nome acessível traz os números. */
function Moldura({ b, titulo, sub, fontes = [], fontesNoMenu = fontes, daPonte = false, texto, referencia, forma, children }: {
  b: BlocoDoChat
  titulo: string
  sub?: string
  /** Os selos do cabeçalho. Nos números, cada cartão tem o seu. */
  fontes?: string[]
  fontesNoMenu?: string[]
  daPonte?: boolean
  texto: string
  referencia?: (el: HTMLElement | null) => void
  /** O gráfico que também se vê como tabela (o item no menu ⋯). */
  forma?: FormaDoBloco
  children: ReactNode
}) {
  return (
    <figure ref={referencia} className={cn('c5-bl', `c5-bl-t-${b.tipo}`)} aria-label={texto}>
      <div className="c5-bl-cab">
        <div className="c5-bl-tit">
          <h4><bdi>{titulo}</bdi></h4>
          {sub && <p><bdi>{sub}</bdi></p>}
        </div>
        {fontes.map((f) => <SeloDeFonte key={f} codigo={f} />)}
        <MenuDoBloco b={b} titulo={titulo} fontes={fontesNoMenu} daPonte={daPonte} texto={texto} forma={forma} />
      </div>
      {children}
    </figure>
  )
}

function FalhaDaLeitura({ e, aoTentar }: { e: Extract<EstadoDaLeitura, { fase: 'erro' }>; aoTentar: () => void }) {
  return <p className="c5-bl-falha" role="status">{e.texto} {e.tentarDeNovo && <button type="button" className="c5-lnk" onClick={aoTentar}>Tentar de novo</button>}</p>
}

/** Verde quando melhora, vermelho quando piora; sem saber para que lado é bom, neutra. */
function Variacao({ antes, depois, emPontos, melhor }: { antes: number; depois: number; emPontos: boolean; melhor?: Sentido }) {
  const v = variacaoDe(antes, depois, emPontos)
  if (!v) return null
  const tom = !melhor || v.valor === 0 ? 'neutro' : (v.valor > 0) === (melhor === 'sobe') ? 'ok' : 'grave'
  return <span className={cn('c5-bl-var', `c5-bl-var-${tom}`)}>{v.texto}</span>
}

// ── Números ──────────────────────────────────────────────────────────────────

const SEM_DADO = <span className="c5-bl-sem"><span aria-hidden="true">—</span><span className="sr-only">sem dado</span></span>

function CartaoDeNumero({ i, e, aoTentar }: { i: ItemDeNumeros; e: EstadoDaLeitura | null; aoTentar: () => void }) {
  let valor: ReactNode = SEM_DADO
  let variacao: ReactNode = null
  const detalhes: string[] = []
  if (i.leitura) {
    const lido = e?.fase === 'pronto' ? e.dados.valores?.[i.leitura.metrica] : undefined
    if (e?.fase === 'lendo') valor = <span className="c5-bl-espera" role="status"><span className="sr-only">Buscando</span></span>
    else if (lido?.valor != null) valor = valorDoBloco(lido.valor, lido.formato)
    if (lido?.valor != null && lido.anterior !== null) variacao = <Variacao antes={lido.anterior} depois={lido.valor} emPontos={lido.formato === 'percentual'} melhor={i.melhor} />
    detalhes.push(origemDaLeitura(i.rotulo, i.leitura.periodo, e?.fase === 'pronto' ? e.dados : undefined, lido?.nome))
    if (e?.fase === 'pronto' && lido?.valor == null) detalhes.push('sem dado')
  } else if (i.medida) {
    valor = valorEscrito(i.medida, i.formato)
    if (i.anterior) variacao = <Variacao antes={valorDe(i.anterior)} depois={valorDe(i.medida)} emPontos={i.formato === 'percentual'} melhor={i.melhor} />
    if ('den' in i.medida) detalhes.push(baseEscrita(i.medida))
  }
  if (i.detalhe) detalhes.push(i.detalhe)
  return (
    <div className="c5-bl-n">
      <div className="c5-bl-rot"><bdi>{i.rotulo}</bdi>{i.fonte && <SeloDeFonte codigo={i.fonte} />}</div>
      <div className="c5-bl-val c5-num">{valor}</div>
      {detalhes.length > 0 && <div className="c5-bl-det"><bdi>{detalhes.join(' · ')}</bdi></div>}
      {e?.fase === 'erro' && <FalhaDaLeitura e={e} aoTentar={aoTentar} />}
      {variacao}
    </div>
  )
}

function Numeros({ b }: { b: BlocoDoTipo<'numeros'> }) {
  const [ref, chegou] = useChegou(false)
  const { estados, tentarDeNovo } = useLeituras(b.itens.map((i) => (i.leitura ? { chamada: 'valores', ...i.leitura } : null)), chegou)
  const daPonte = b.itens.some((i) => i.leitura)
  return (
    <Moldura b={b} titulo={b.titulo ?? 'Números'} sub={b.sub} fontesNoMenu={b.itens.flatMap((i) => i.fonte ?? [])} daPonte={daPonte} texto={textoDoBloco(b, lidos(estados))} referencia={ref}>
      <div className="c5-bl-numeros">{b.itens.map((i, k) => <CartaoDeNumero key={k} i={i} e={estados[k]} aoTentar={tentarDeNovo} />)}</div>
    </Moldura>
  )
}

// ── Os gráficos: o que o gateway conferiu ou o que a ponte trouxe ────────────

function useGrafico(pedido: PedidoDaLeitura | null) {
  const [ref, chegou] = useChegou(false)
  const { estados, tentarDeNovo } = useLeituras([pedido], chegou)
  return { ref, chegou, e: estados[0], dados: lidos(estados)[0], tentarDeNovo }
}

function EsperaOuFalha({ e, vazio, aoTentar }: { e: EstadoDaLeitura | null; vazio: boolean; aoTentar: () => void }) {
  if (e?.fase === 'lendo') return <div className="c5-bl-espera c5-bl-espera-g" role="status"><span className="sr-only">Buscando os números</span></div>
  if (e?.fase === 'erro') return <FalhaDaLeitura e={e} aoTentar={aoTentar} />
  return vazio ? <p className="c5-bl-falha" role="status">Sem dados para mostrar neste período.</p> : null
}

function Barras({ b }: { b: BlocoDoTipo<'barras'> }) {
  const g = useGrafico(b.leitura ? { chamada: 'distribuicao', ...b.leitura } : null)
  const formato = g.dados?.formato ?? b.formato
  const itens: Array<{ rotulo: string; valor: number | null; escrito: string; base: string }> = b.itens
    ? b.itens.map((i) => ({ rotulo: i.rotulo, valor: valorDe(i.medida), escrito: valorEscrito(i.medida, b.formato), base: baseEscrita(i.medida) }))
    : (g.dados?.pontos ?? []).map((p) => ({ rotulo: p.rotulo, valor: p.valor, escrito: valorDoBloco(p.valor, formato), base: '' }))
  const maior = Math.max(0, ...itens.map((i) => i.valor ?? 0))
  const vazio = itens.every((i) => i.valor === null)
  const [tabela, setTabela] = useFormaDoBloco('barras')
  return (
    <Moldura b={b} titulo={b.titulo} sub={b.leitura ? origemDaLeitura(b.titulo, b.leitura.periodo, g.dados) : b.sub} fontes={b.fonte ? [b.fonte] : []} daPonte={!!b.leitura} texto={textoDoBloco(b, [g.dados])} referencia={g.ref} forma={{ tabela, aoTrocar: setTabela }}>
      <EsperaOuFalha e={g.e} vazio={vazio} aoTentar={g.tentarDeNovo} />
      {!vazio && tabela && <TabelaDoBloco linhas={itens.map((i) => [i.rotulo, i.base ? `${i.escrito} (${i.base})` : i.escrito])} />}
      {!vazio && !tabela && (
        <ul className="c5-bl-barras">
          {itens.map((i, k) => (
            <li key={k} className={cn(k === b.destaque && 'c5-bl-dest')}>
              <span className="c5-bl-r" title={i.rotulo}><bdi>{i.rotulo}</bdi></span>
              <span className="c5-bl-trilho" aria-hidden="true">{i.valor !== null && maior > 0 && <span style={{ width: `${(i.valor / maior) * 100}%`, animationDelay: `${k * 40}ms` }} />}</span>
              <span className="c5-bl-v c5-num">{i.escrito}{i.base && <small>{i.base}</small>}</span>
            </li>
          ))}
        </ul>
      )}
    </Moldura>
  )
}

/** O gráfico de linha traz o recharts: só carrega quando um bloco de linha chega à tela. */
const GraficoDeLinha = lazy(() => import('./GraficoDeLinha'))
const ESPERA_DO_GRAFICO = <div className="c5-bl-espera c5-bl-espera-g" aria-hidden="true" />

function Linha({ b }: { b: BlocoDoTipo<'linha'> }) {
  const g = useGrafico(b.leitura ? { chamada: 'serie', ...b.leitura } : null)
  const pontos: NonNullable<ResultadoDaLeitura['pontos']> = b.pontos ?? g.dados?.pontos ?? []
  const comAntes = pontos.some((p) => p.anterior != null)
  const faltam = pontos.filter((p) => p.valor === null).length
  const vazio = faltam === pontos.length
  const texto = textoDoBloco(b, [g.dados])
  return (
    <Moldura b={b} titulo={b.titulo} sub={b.leitura ? origemDaLeitura(b.titulo, b.leitura.periodo, g.dados) : b.sub} fontes={b.fonte ? [b.fonte] : []} daPonte={!!b.leitura} texto={texto} referencia={g.ref}>
      <EsperaOuFalha e={g.e} vazio={vazio} aoTentar={g.tentarDeNovo} />
      {!vazio && !g.chegou && ESPERA_DO_GRAFICO}
      {!vazio && g.chegou && (
        <Contem reserva={<p className="c5-bl-linhas">{texto}</p>}>
          <Suspense fallback={ESPERA_DO_GRAFICO}><GraficoDeLinha pontos={pontos} formato={g.dados?.formato ?? b.formato} comAntes={comAntes} /></Suspense>
          {comAntes && <p className="c5-bl-legenda"><span><i />No período</span><span><i className="c5-bl-antes" />Período anterior</span></p>}
          {faltam > 0 && <p className="c5-bl-det">{faltam === 1 ? '1 ponto' : `${faltam} pontos`} sem dado.</p>}
        </Contem>
      )}
    </Moldura>
  )
}

function Comparativo({ b }: { b: BlocoDoTipo<'comparativo'> }) {
  return (
    <Moldura b={b} titulo={b.titulo} sub={b.sub} fontes={[...new Set([b.fonte, b.fonte2].flatMap((f) => f ?? []))]} texto={textoDoBloco(b)}>
      <table className="c5-bl-comp">
        <thead><tr><td />{b.colunas.map((c, i) => <th key={i} scope="col"><bdi>{c}</bdi></th>)}<th scope="col">Variação</th></tr></thead>
        <tbody>
          {b.pares.map((p, k) => (
            <tr key={k}>
              <th scope="row"><bdi>{p.rotulo}</bdi></th>
              <td className="c5-num" data-coluna={b.colunas[0]} title={baseEscrita(p.antes) || undefined}>{valorEscrito(p.antes, p.formato)}</td>
              <td className="c5-num c5-bl-depois" data-coluna={b.colunas[1]} title={baseEscrita(p.depois) || undefined}>{valorEscrito(p.depois, p.formato)}</td>
              <td><Variacao antes={valorDe(p.antes)} depois={valorDe(p.depois)} emPontos={p.formato === 'percentual'} melhor={p.melhor} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Moldura>
  )
}

// ── Estrutura: alerta, plano, ações ──────────────────────────────────────────

const SINAL = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" />
  </svg>
)

/** O alerta, o plano e o fluxo continuam desenhados: são texto, e só o número neles é que não veio de uma leitura. */
const RESSALVA_DO_TEXTO = 'Um número daqui não está nos dados que li: confira antes de usar.'
const Ressalva = ({ b }: { b: { semFonte?: true } }) => (b.semFonte ? <p className="c5-bl-ressalva">{RESSALVA_DO_TEXTO}</p> : null)

function Alerta({ b }: { b: BlocoDoTipo<'alerta'> }) {
  const titulo = useId()
  const tela = b.abrir && Object.hasOwn(TELA_DO_ALERTA, b.abrir) ? b.abrir : null
  return (
    <section className={cn('c5-bl-alerta', b.nivel === 'grave' && 'c5-bl-grave')} aria-labelledby={titulo}>
      {SINAL}
      <div>
        <h4 id={titulo}><span className="sr-only">{b.nivel === 'grave' ? 'Alerta grave: ' : 'Atenção: '}</span><bdi>{b.titulo}</bdi></h4>
        <p><bdi>{b.frase}</bdi></p>
        <Ressalva b={b} />
        {tela && <Link to={tela} className="c5-bt-sec">{TELA_DO_ALERTA[tela]}</Link>}
      </div>
    </section>
  )
}

/** Até quatro etapas cabem lado a lado; com mais, a linha do tempo fica em pé. */
const ETAPAS_DEITADAS = 4

function Plano({ b }: { b: BlocoDoTipo<'plano'> }) {
  // Sem data nenhuma, a ordem é o que conta: os pontos viram números.
  const emOrdem = b.etapas.every((e) => !e.quando)
  return (
    <Moldura b={b} titulo={b.titulo} sub={b.sub} fontesNoMenu={b.etapas.flatMap((e) => e.estimativa?.fonte ?? [])} texto={textoDoBloco(b)}>
      <ol className={cn('c5-bl-plano', emOrdem && 'c5-bl-ordem', b.etapas.length > ETAPAS_DEITADAS && 'c5-bl-em-pe')}>
        {b.etapas.map((e, k) => (
          <li key={k} className={cn(e.agora && 'c5-bl-agora')} aria-current={e.agora ? 'step' : undefined}>
            {e.quando && <div className="c5-bl-quando"><bdi>{e.quando}</bdi>{e.agora && ' · agora'}</div>}
            <div className="c5-bl-etapa"><bdi>{e.titulo}</bdi></div>
            {e.linha && <div className="c5-bl-det"><bdi>{e.linha}</bdi></div>}
            {e.estimativa && (
              <div className={cn('c5-bl-estim', !e.estimativa.conferida && 'c5-bl-confira')}>
                <span>estimativa</span> <bdi>{estimativaEscrita(e.estimativa)}</bdi>
                {e.estimativa.conferida ? e.estimativa.fonte && <SeloDeFonte codigo={e.estimativa.fonte} /> : ' · confira antes de usar'}
              </div>
            )}
          </li>
        ))}
      </ol>
      <Ressalva b={b} />
    </Moldura>
  )
}

function Acoes({ b, aoPedir }: { b: BlocoDoTipo<'acoes'>; aoPedir?: (pedido: string) => void }) {
  const rotulo = useId()
  return (
    <div className="c5-bl-acoes" role="group" aria-labelledby={rotulo}>
      <span id={rotulo} className="c5-bl-det">Posso fazer agora · você aprova antes de sair</span>
      <div>
        {b.itens.map((i, k) => (
          // O pedido inteiro fica na dica: o botão manda isso como fala da pessoa.
          <button key={k} type="button" className="c5-bt-sec" title={`Vai pedir: “${i.pedido}”`} disabled={!aoPedir} onClick={() => aoPedir?.(i.pedido)}>
            <bdi>{i.rotulo}</bdi>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Formas novas (auditoria de UX de 17/12, L5): rosca, metas, mensagem e lista ──

/** As fatias: o teal na maior (o destaque), as outras em tons neutros, como as barras. */
const TONS_DA_ROSCA = ['var(--brand)', 'var(--c5-dado-1)', 'var(--c5-dado-2)', 'var(--c5-dado-3)', 'var(--c5-dado-4)', 'var(--c5-dado-5)']

function Rosca({ b }: { b: BlocoDoTipo<'rosca'> }) {
  const [tabela, setTabela] = useFormaDoBloco('rosca')
  const total = b.itens.reduce((a, i) => a + Math.max(0, valorDe(i.medida)), 0)
  const ordem = [...b.itens.keys()].sort((x, y) => valorDe(b.itens[y].medida) - valorDe(b.itens[x].medida))
  const tom = new Map(ordem.map((k, j) => [k, TONS_DA_ROSCA[j % TONS_DA_ROSCA.length]]))
  let inicio = 0
  const fatias = b.itens.map((i, k) => {
    const parte = total > 0 ? Math.max(0, valorDe(i.medida)) / total : 0
    const f = { k, de: inicio, ate: inicio + parte }
    inicio += parte
    return f
  })
  const arco = (de: number, ate: number) => {
    const r = 42, c = 50, a0 = 2 * Math.PI * de - Math.PI / 2, a1 = 2 * Math.PI * Math.min(ate, 0.9999) - Math.PI / 2
    return `M ${c + r * Math.cos(a0)} ${c + r * Math.sin(a0)} A ${r} ${r} 0 ${ate - de > 0.5 ? 1 : 0} 1 ${c + r * Math.cos(a1)} ${c + r * Math.sin(a1)}`
  }
  return (
    <Moldura b={b} titulo={b.titulo} sub={b.sub} fontes={b.fonte ? [b.fonte] : []} texto={textoDoBloco(b)} forma={{ tabela, aoTrocar: setTabela }}>
      {tabela ? <TabelaDoBloco linhas={b.itens.map((i) => [i.rotulo, valorEscrito(i.medida, b.formato)])} /> : (
        <div className="c5-bl-rosca">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="42" className="c5-bl-rosca-fundo" />
            {fatias.filter((f) => f.ate > f.de).map((f) => <path key={f.k} d={arco(f.de, f.ate)} stroke={tom.get(f.k)} />)}
          </svg>
          <ul>
            {b.itens.map((i, k) => (
              <li key={k}><i style={{ background: tom.get(k) }} /><bdi>{i.rotulo}</bdi><span className="c5-num">{valorEscrito(i.medida, b.formato)}</span><small className="c5-num">{total > 0 ? `${Math.round((Math.max(0, valorDe(i.medida)) / total) * 100)}%` : ''}</small></li>
            ))}
          </ul>
        </div>
      )}
    </Moldura>
  )
}

function Metas({ b }: { b: BlocoDoTipo<'metas'> }) {
  return (
    <Moldura b={b} titulo={b.titulo} sub={b.sub} fontes={b.fonte ? [b.fonte] : []} texto={textoDoBloco(b)}>
      <ul className="c5-bl-metas">
        {b.itens.map((i, k) => {
          const atual = valorDe(i.atual)
          const noAlvo = i.menor ? atual <= i.meta : atual >= i.meta
          const parte = i.meta > 0 ? Math.min(1, i.menor ? i.meta / Math.max(atual, 1e-9) : atual / i.meta) : 0
          return (
            <li key={k} className={cn(noAlvo ? 'c5-bl-meta-ok' : 'c5-bl-meta-abaixo')}>
              <div><bdi>{i.rotulo}</bdi><b className="c5-num">{valorEscrito(i.atual, i.formato)}</b></div>
              <span className="c5-bl-meta-trilho" aria-hidden="true"><span style={{ width: `${parte * 100}%` }} /></span>
              <small>{noAlvo ? 'No alvo' : i.menor ? 'Acima do limite' : 'Abaixo da meta'} · meta {i.menor ? 'até' : 'de'} <span className="c5-num">{valorDoBloco(i.meta, i.formato)}</span></small>
            </li>
          )
        })}
      </ul>
    </Moldura>
  )
}

function Mensagem({ b }: { b: BlocoDoTipo<'mensagem'> }) {
  return (
    <Moldura b={b} titulo={b.titulo} sub={b.nota} texto={textoDoBloco(b)}>
      <PreviaDoWhatsApp texto={b.texto} />
      <Ressalva b={b} />
    </Moldura>
  )
}

function Lista({ b, aoPedir }: { b: BlocoDoTipo<'lista'>; aoPedir?: (pedido: string) => void }) {
  return (
    <Moldura b={b} titulo={b.titulo} sub={b.sub} texto={textoDoBloco(b)}>
      <ol className="c5-bl-lista">
        {b.itens.map((i, k) => (
          <li key={k}>
            <span className="c5-bl-lista-n c5-num" aria-hidden="true">{k + 1}</span>
            <span><bdi>{i.rotulo}</bdi>{i.detalhe && <small><bdi>{i.detalhe}</bdi></small>}</span>
            {i.pedido && <button type="button" className="c5-bt-sec" title={`Vai pedir: “${i.pedido}”`} disabled={!aoPedir} onClick={() => aoPedir?.(i.pedido!)}>Pedir</button>}
          </li>
        ))}
      </ol>
      <Ressalva b={b} />
    </Moldura>
  )
}

/** "Ver como tabela": a escolha vale para o tipo de gráfico, e fica guardada no navegador. */
function useFormaDoBloco(tipo: 'barras' | 'rosca'): [boolean, (tabela: boolean) => void] {
  const chave = `copiloto:forma:${tipo}`
  const [tabela, setTabela] = useState(() => { try { return localStorage.getItem(chave) === 'tabela' } catch { return false } })
  const trocar = (t: boolean) => {
    setTabela(t)
    try { if (t) localStorage.setItem(chave, 'tabela'); else localStorage.removeItem(chave) } catch { /* sem armazenamento: vale só agora */ }
  }
  return [tabela, trocar]
}

function TabelaDoBloco({ linhas }: { linhas: string[][] }) {
  return (
    <table className="c5-bl-tabela">
      <tbody>{linhas.map((l, k) => <tr key={k}><th scope="row"><bdi>{l[0]}</bdi></th>{l.slice(1).map((c, j) => <td key={j} className="c5-num">{c}</td>)}</tr>)}</tbody>
    </table>
  )
}

// ── O bloco, a planta e o que não passou ─────────────────────────────────────

const POR_QUE_CONFERIR = { nao_bateu: 'Um número daqui não bateu com os dados que li.', sem_comparar: 'Não consegui conferir os números daqui com os dados que li.' } as const

/** Os números não passaram na conferência: nada de gráfico, só o texto e o aviso. */
function EmTexto({ b, motivo }: { b: BlocoDoChat; motivo: keyof typeof POR_QUE_CONFERIR }) {
  const [primeira, ...resto] = textoDoBloco(b).split('\n')
  return (
    <div className="c5-bl-em-texto" role="note">
      <div className="c5-bl-cab"><span className="c5-bl-selo-confira">{SINAL}Confira antes de usar</span><span className="c5-bl-det">{POR_QUE_CONFERIR[motivo]}</span></div>
      <p><bdi>{primeira.replace(/^- /, '')}</bdi></p>
      {resto.length > 0 && <ul>{resto.map((l, i) => <li key={i}><bdi>{l.replace(/^- /, '')}</bdi></li>)}</ul>}
    </div>
  )
}

/** Quantas peças a planta de cada bloco mostra. */
const PECAS_DA_PLANTA: Partial<Record<TipoDoChat, number>> = { numeros: 4, alerta: 1, acoes: 1 }

/** O lugar do bloco enquanto ele chega. */
export function PlantaDoBloco({ visual }: { visual: TipoDoChat | null }) {
  return (
    <div className={cn('c5-bl-planta', visual === 'numeros' && 'c5-bl-planta-n')} role="status">
      <span className="sr-only">Montando o bloco</span>
      <i className="c5-bl-planta-t" />
      <div>{Array.from({ length: (visual && PECAS_DA_PLANTA[visual]) ?? 3 }, (_, i) => <i key={i} />)}</div>
    </div>
  )
}

function Desenho({ b, aoPedir }: { b: BlocoDoChat; aoPedir?: (pedido: string) => void }) {
  switch (b.tipo) {
    case 'numeros': return <Numeros b={b} />
    case 'barras': return <Barras b={b} />
    case 'linha': return <Linha b={b} />
    case 'comparativo': return <Comparativo b={b} />
    case 'alerta': return <Alerta b={b} />
    case 'plano': return <Plano b={b} />
    case 'fluxo': return <Moldura b={b} titulo={b.titulo} texto={textoDoBloco(b)}><Fluxo b={b} /><Ressalva b={b} /></Moldura>
    case 'acoes': return <Acoes b={b} aoPedir={aoPedir} />
    case 'rosca': return <Rosca b={b} />
    case 'metas': return <Metas b={b} />
    case 'mensagem': return <Mensagem b={b} />
    case 'lista': return <Lista b={b} aoPedir={aoPedir} />
    case 'desenho': return <DesenhoEscrito id={b.id} />
  }
}

/** Um bloco da resposta. O que quebrar ao desenhar não leva a resposta junto: some, e o texto em volta fica. */
export function BlocoNaResposta({ b, conferir, aoPedir }: { b: BlocoDoChat; conferir: false | keyof typeof POR_QUE_CONFERIR; aoPedir?: (pedido: string) => void }) {
  return <Contem reserva={null}>{conferir ? <EmTexto b={b} motivo={conferir} /> : <Desenho b={b} aoPedir={aoPedir} />}</Contem>
}
