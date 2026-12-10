// ─── A prévia da ação, inteira (contrato da onda 1, §4) ──────────────────────
//
// O que o servidor diz que vai acontecer: alvo, campos, antes e depois, quem entra e o texto completo.
// Nada é cortado: o cartão rola, e os botões ficam à vista (v5-app.css).

import type { PreviaDaAcao } from './api'
import { IconeC5 } from './IconesDoCopiloto'

/** Um valor; a cor (#RRGGBB) ganha a amostra ao lado. */
export function Valor({ valor }: { valor: string }) {
  if (!/^#[0-9a-f]{6}$/i.test(valor)) return <>{valor}</>
  return <span className="c5-cor"><i aria-hidden="true" style={{ background: valor }} />{valor}</span>
}

const ehLongo = (v: string | null) => v !== null && (v.length > 60 || v.includes('\n'))
/**
 * Rótulo comprido vai em cima do valor. O nome do campo pode vir do modelo: lado a lado, ele empurrava o
 * valor curto (um preço, uma chave Pix) para fora do cartão, e a pessoa aprovava sem vê-lo.
 */
const ROTULO_CURTO = 40
const emBloco = (rotulo: string, ...valores: Array<string | null>) => rotulo.length > ROTULO_CURTO || valores.some(ehLongo)

function Mudanca({ m }: { m: PreviaDaAcao['mudancas'][number] }) {
  const antes = m.antes ?? 'vazio'
  const depois = m.depois ?? 'vazio'
  if (emBloco(m.rotulo, m.antes, m.depois)) {
    return (
      <div className="c5-det c5-det-longo">
        <dt>{m.rotulo}</dt>
        <dd><small>Antes</small><span className="c5-antes">{antes}</span></dd>
        <dd><small>Depois</small><span>{depois}</span></dd>
      </div>
    )
  }
  return (
    <div className="c5-det">
      <dt>{m.rotulo}</dt>
      <dd>
        <span className="sr-only">antes: </span><span className={m.antes === null ? 'c5-antes' : 'c5-de'}><Valor valor={antes} /></span>
        <span className="c5-seta" aria-hidden="true">→</span>
        <span className="sr-only">, depois: </span><Valor valor={depois} />
      </dd>
    </div>
  )
}

function Itens({ itens }: { itens: NonNullable<PreviaDaAcao['itens']> }) {
  const fora = itens.total - itens.amostra.length
  return (
    <div className="c5-det">
      <dt>Quantos</dt>
      <dd>{itens.total} ao todo{itens.amostra.length > 0 && <small>{itens.amostra.join(', ')}{fora > 0 && ` e mais ${fora}`}</small>}</dd>
    </div>
  )
}

export function DetalhesDaPrevia({ p }: { p: PreviaDaAcao }) {
  const temLinhas = Boolean(p.alvo || p.itens || p.campos.length || p.mudancas.length)
  return (
    <>
      {temLinhas && (
        <dl className="c5-detalhes">
          {p.alvo && <div className="c5-det"><dt>Em quem ou em quê</dt><dd>{p.alvo}</dd></div>}
          {p.itens && <Itens itens={p.itens} />}
          {p.campos.map((c, i) => <div key={i} className={emBloco(c.rotulo, c.valor) ? 'c5-det c5-det-longo' : 'c5-det'}><dt>{c.rotulo}</dt><dd><Valor valor={c.valor} /></dd></div>)}
          {p.mudancas.map((m, i) => <Mudanca key={i} m={m} />)}
        </dl>
      )}
      {p.texto && <div className="c5-texto-previa"><small>Texto completo</small><p>{p.texto}</p></div>}
      {p.semVolta && <div className="c5-alerta-d"><IconeC5 nome="espera" /><span>Não dá para desfazer depois.</span></div>}
    </>
  )
}

/** Várias ações numa aprovação só: todas, uma a uma. */
export function ListaDePrevias({ previas }: { previas: PreviaDaAcao[] }) {
  return (
    <ol className="c5-previas" aria-label="Ações">
      {previas.map((p, i) => (
        <li key={i}>
          <h5>{i + 1}. {p.titulo}</h5>
          <p className="c5-efeito">{p.efeito}</p>
          <DetalhesDaPrevia p={p} />
        </li>
      ))}
    </ol>
  )
}
