// Tela 1: o painel "Meu dia" montado pelo Copiloto. Grupos com título; faixas números → gráficos →
// listas pelo organizador; três estados distintos; bloco selecionado como contexto; coreografia
// "planta primeiro" (a forma final aparece em contorno e cada passo concluído preenche o seu bloco).

import { Ban, Circle, CircleSlash, History, Redo2, SplitSquareHorizontal, Undo2, WifiOff } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { EstadoDaCoreografia } from './coreografia'
import { situacaoDoPasso } from './coreografia'
import { GRUPOS, PERIODO, type BlocoDoPainel } from './dados'
import { BarrasPorHora, Comparativo, LinhaNoTempo, MapaDeCalor, Metas, Rosca, Tabela, ValorContado } from './graficos'
import { comporFaixas } from './layout'
import type { Direcao } from './DirecoesPage'

/** A ordem em que o Copiloto preenche: a ordem de leitura do painel (grupo, faixa, linha). */
export function ordemDeLeitura(blocos: BlocoDoPainel[], colunas: number): BlocoDoPainel[] {
  const porId = new Map(blocos.map((b) => [b.id, b]))
  return GRUPOS.flatMap((g) => comporFaixas(blocos.filter((b) => b.grupo === g.id), colunas).flatMap((l) => l.itens.map((i) => porId.get(i.id)!)))
}

const ICONE_DO_ESTADO = { sem_dado: CircleSlash, sem_permissao: Ban, erro: WifiOff } as const
const ROTULO_DO_ESTADO = { zero: 'Zero no período', sem_dado: 'Sem dado', sem_permissao: 'Sem permissão', erro: 'Falhou' } as const

function EstadoDoBloco({ bloco }: { bloco: BlocoDoPainel }) {
  if (bloco.estado === 'ok') return null
  const Icone = bloco.estado === 'zero' ? Circle : ICONE_DO_ESTADO[bloco.estado]
  return (
    <div className="dv-estado" data-estado={bloco.estado}>
      <span className="dv-estado-rotulo"><Icone size={14} aria-hidden="true" />{ROTULO_DO_ESTADO[bloco.estado]}</span>
      <p>{bloco.motivo}</p>
    </div>
  )
}

function Conteudo({ bloco, contar }: { bloco: BlocoDoPainel; contar: boolean }) {
  const c = bloco.conteudo
  if (!c || bloco.estado === 'sem_dado' || bloco.estado === 'sem_permissao' || bloco.estado === 'erro') return <EstadoDoBloco bloco={bloco} />
  switch (c.tipo) {
    case 'numero': {
      const v = c.variacao
      return (
        <div className="dv-num">
          <div className="dv-num-linha">
            <span className="dv-num-valor dv-num-tab"><ValorContado de={c.anterior} para={c.valor} formato={c.formato} contar={contar} /></span>
            {v.tipo === 'comparada'
              ? <span className="dv-var" data-tom={v.tom} data-direcao={v.direcao}>{v.direcao === 'sobe' ? '↑ ' : v.direcao === 'desce' ? '↓ ' : ''}{v.texto}</span>
              : <span className="dv-var" data-tom="sem">sem comparação</span>}
          </div>
          {bloco.estado === 'zero' && <span className="dv-zero-selo">zero real</span>}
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
    case 'rosca': return <Rosca fatias={c.fatias} />
    case 'comparativo': return <Comparativo itens={c.itens} />
    case 'barras': return <BarrasPorHora itens={c.itens} />
    case 'metas': return <Metas itens={c.itens} />
    case 'tabela': return <Tabela colunas={c.colunas} linhas={c.linhas} total={c.total} />
  }
}

function Esqueleto({ faixa }: { faixa: BlocoDoPainel['faixa'] }) {
  const linhas = faixa === 'numero' ? [60, 35] : faixa === 'lista' ? [100, 100, 100, 70] : [100, 85, 92, 60]
  return <div className="dv-esq" aria-hidden="true">{linhas.map((w, i) => <span key={i} style={{ width: `${w}%` }} />)}</div>
}

function Bloco({ bloco, colunas, situacao, emReproducao, selecionado, aoSelecionar }: {
  bloco: BlocoDoPainel
  colunas: number
  situacao: 'feito' | 'atual' | 'futuro'
  emReproducao: boolean
  selecionado: boolean
  aoSelecionar: () => void
}) {
  // A contagem a partir do valor anterior só quando o bloco é preenchido durante a reprodução.
  const contar = useRef(emReproducao).current
  const pronto = situacao === 'feito'
  return (
    <section
      className="dv-bloco"
      data-faixa={bloco.faixa}
      data-estado={bloco.estado}
      data-situacao={situacao}
      data-selecionado={selecionado || undefined}
      style={{ gridColumn: `span ${colunas}` }}
      aria-busy={situacao === 'atual'}
      aria-labelledby={`dv-b-${bloco.id}`}
      onClick={pronto ? aoSelecionar : undefined}
    >
      <header className="dv-bloco-cab">
        <h3 id={`dv-b-${bloco.id}`} className="dv-bloco-titulo">{bloco.titulo}</h3>
        {pronto && (
          // O botão dá a seleção pelo teclado; o clique em qualquer ponto do bloco faz o mesmo.
          <button type="button" className="dv-bloco-sel" aria-pressed={selecionado} onClick={(e) => { e.stopPropagation(); aoSelecionar() }}>
            {selecionado ? 'Contexto do Copiloto' : 'Usar como contexto'}
          </button>
        )}
      </header>
      {pronto ? (
        <div className={`dv-bloco-corpo${contar ? ' dv-entra' : ''}`} key="cheio">
          <Conteudo bloco={bloco} contar={contar} />
          {/* Sem conteúdo, o motivo do estado já é a frase: não repete. */}
          {bloco.conteudo && (bloco.estado === 'ok' || bloco.estado === 'zero') && <p className="dv-frase">{bloco.frase}</p>}
          <footer className="dv-fonte">{bloco.fonte}</footer>
        </div>
      ) : situacao === 'atual' ? <Esqueleto faixa={bloco.faixa} /> : <div className="dv-planta-vazia" aria-hidden="true" />}
    </section>
  )
}

export function PainelMontado({ direcao, blocos, colunas, estado, ordem, emPlanejamento, selecionado, aoSelecionar, aoVerMontar, avisoVisual }: {
  direcao: Direcao
  blocos: BlocoDoPainel[]
  colunas: number
  estado: EstadoDaCoreografia
  /** Os ids na ordem dos passos (o 1º passo é o plano, por isso o índice do bloco é +1). */
  ordem: string[]
  emPlanejamento: boolean
  selecionado: string | null
  aoSelecionar: (id: string) => void
  aoVerMontar: () => void
  avisoVisual: (texto: string) => void
}) {
  const [antesDepois, setAntesDepois] = useState(false)
  const emReproducao = estado.fase !== 'fim'
  const indiceDoPasso = useMemo(() => new Map(ordem.map((id, i) => [id, i + 1])), [ordem])
  const so = (rotulo: string) => () => avisoVisual(`${rotulo}: nesta rodada o controle é só visual.`)
  const prontos = blocos.filter((b) => b.estado === 'ok' || b.estado === 'zero').length

  return (
    <div className="dv-painel" data-direcao={direcao}>
      <header className="dv-painel-cab">
        <div className="dv-painel-tit">
          <span className="dv-sobretitulo">Dashboard · painel pessoal</span>
          <h1 className="dv-titulo">Meu dia</h1>
          <p className="dv-sub">
            {PERIODO.rotulo}, comparado {PERIODO.comparadoCom} · {blocos.length} blocos em {GRUPOS.length} grupos
            {direcao === 'c' && <> · montado pelo Copiloto a partir do pedido “Monte o meu dia: atendimento, agenda e IA”.</>}
          </p>
        </div>
        <div className="dv-controles" role="toolbar" aria-label="Versões do painel">
          <button type="button" className="dv-icbt" onClick={so('Desfazer')} aria-label="Desfazer" title="Desfazer"><Undo2 size={16} /></button>
          <button type="button" className="dv-icbt" onClick={so('Refazer')} aria-label="Refazer" title="Refazer"><Redo2 size={16} /></button>
          <button type="button" className="dv-bt" onClick={so('Voltar para antes do pedido')}><History size={14} />Antes do pedido</button>
          <button type="button" className="dv-bt" aria-pressed={antesDepois} onClick={() => setAntesDepois((v) => !v)}><SplitSquareHorizontal size={14} />Antes × depois</button>
          <button type="button" className="dv-bt dv-bt-pri" onClick={aoVerMontar} disabled={emReproducao}>Ver o Copiloto montar</button>
        </div>
      </header>

      {antesDepois && (
        <div className="dv-antes-depois" role="status">
          <span><b>Antes do pedido</b> o painel pessoal estava vazio.</span>
          <span><b>Depois</b>: {blocos.length} blocos ({prontos} com número, {blocos.length - prontos} com aviso de estado).</span>
        </div>
      )}

      {emPlanejamento ? (
        <div className="dv-planejando" role="status">O Copiloto está lendo o pedido e planejando o painel…</div>
      ) : (
        GRUPOS.map((g) => {
          const doGrupo = blocos.filter((b) => b.grupo === g.id)
          if (!doGrupo.length) return null
          const porId = new Map(doGrupo.map((b) => [b.id, b]))
          return (
            <section key={g.id} className="dv-grupo" aria-labelledby={`dv-g-${g.id}`}>
              <header className="dv-grupo-cab">
                <h2 id={`dv-g-${g.id}`} className="dv-grupo-titulo">{g.titulo}</h2>
                <p className="dv-grupo-desc">{g.descricao}</p>
              </header>
              {comporFaixas(doGrupo, colunas).map((linha, k) => (
                <div key={k} className="dv-linha" data-faixa={linha.faixa} style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}>
                  {linha.itens.map((it) => {
                    const b = porId.get(it.id)!
                    return (
                      <Bloco
                        key={`${b.id}-${emReproducao ? 'r' : 'f'}`}
                        bloco={b}
                        colunas={it.colunas}
                        situacao={situacaoDoPasso(estado, indiceDoPasso.get(b.id) ?? 0)}
                        emReproducao={emReproducao}
                        selecionado={selecionado === b.id}
                        aoSelecionar={() => aoSelecionar(b.id)}
                      />
                    )
                  })}
                </div>
              ))}
            </section>
          )
        })
      )}

      <section className="dv-legenda-estados" aria-label="Como o painel mostra cada estado">
        <h2 className="dv-legenda-titulo">Como cada estado aparece</h2>
        <p className="dv-legenda-desc">Amostras do desenho dos três estados, sem número. Nos blocos acima eles aparecem quando a leitura real cai neles.</p>
        <div className="dv-legenda-linha">
          <div className="dv-bloco dv-amostra" data-estado="zero">
            <h3 className="dv-bloco-titulo">Zero</h3>
            <div className="dv-num"><div className="dv-num-linha"><span className="dv-num-valor dv-num-tab">0</span><span className="dv-var" data-tom="neutro">igual</span></div><span className="dv-zero-selo">zero real</span></div>
            <p className="dv-frase">A conta foi feita e deu zero: não é falta de dado.</p>
          </div>
          <div className="dv-bloco dv-amostra" data-estado="sem_dado">
            <h3 className="dv-bloco-titulo">Sem dado</h3>
            <div className="dv-estado" data-estado="sem_dado"><span className="dv-estado-rotulo"><CircleSlash size={14} aria-hidden="true" />Sem dado</span><p>Não há de onde ler este número, e o motivo vem escrito.</p></div>
          </div>
          <div className="dv-bloco dv-amostra" data-estado="sem_permissao">
            <h3 className="dv-bloco-titulo">Sem permissão</h3>
            <div className="dv-estado" data-estado="sem_permissao"><span className="dv-estado-rotulo"><Ban size={14} aria-hidden="true" />Sem permissão</span><p>O número existe, mas o seu papel não vê. Quem vê está dito.</p></div>
          </div>
        </div>
      </section>
    </div>
  )
}
