// ─── A prévia da ação, inteira (contrato da onda 1, §4) ──────────────────────
//
// O que o servidor diz que vai acontecer: alvo, campos, antes e depois, quem entra e o texto completo.
// Nada é cortado: a folha rola, e o botão fica à vista (FolhaDeRevisao.tsx). Todo texto que vem do servidor
// vai num <bdi>: um caractere de direção (ou um nome em hebraico) não inverte "antes → depois" nem a lista.

import { Fragment, useState, type ReactNode } from 'react'
import type { AutomacoesDaEscrita, PreviaDaAcao } from './api'
import { ehMensagem, emBloco } from './formaDaPrevia'
import { IconeC5 } from './IconesDoCopiloto'
import { KitDaMarca, lerKit } from './KitDaMarca'
import { PaginaNaPrevia, type WifiDoCartao } from './PaginaPublicada'

/** Um valor; a cor (#RRGGBB) ganha a amostra ao lado. */
export function Valor({ valor }: { valor: string }) {
  if (!/^#[0-9a-f]{6}$/i.test(valor)) return <bdi>{valor}</bdi>
  return <span className="c5-cor"><i aria-hidden="true" style={{ background: valor }} />{valor}</span>
}

function Mudanca({ m }: { m: PreviaDaAcao['mudancas'][number] }) {
  const antes = m.antes ?? 'vazio'
  const depois = m.depois ?? 'vazio'
  if (emBloco(m.rotulo, m.antes, m.depois)) {
    return (
      <div className="c5-det c5-det-longo">
        <dt><bdi>{m.rotulo}</bdi></dt>
        {/* Cada valor na sua moldura, com o rótulo fora: uma linha "Depois" dentro do texto não imita o rótulo. */}
        <dd><small>Antes</small><bdi className="c5-moldura c5-antes">{antes}</bdi></dd>
        <dd><small>Depois</small><bdi className="c5-moldura">{depois}</bdi></dd>
      </div>
    )
  }
  return (
    <div className="c5-det">
      <dt><bdi>{m.rotulo}</bdi></dt>
      <dd>
        <span className="sr-only">antes: </span><span className={m.antes === null ? 'c5-antes' : 'c5-de'}><Valor valor={antes} /></span>
        <span className="c5-seta" aria-hidden="true">→</span>
        <span className="sr-only">, depois: </span><Valor valor={depois} />
      </dd>
    </div>
  )
}

/** Onda 3, §9.1: a amostra à vista; "Ver os N" abre a lista inteira (até 200), com o detalhe de cada um. */
function Itens({ itens }: { itens: NonNullable<PreviaDaAcao['itens']> }) {
  const [aberta, setAberta] = useState(false)
  const fora = itens.total - itens.amostra.length
  const lista = itens.lista ?? []
  const temMais = lista.length > itens.amostra.length
  return (
    <div className={aberta ? 'c5-det c5-det-longo' : 'c5-det'}>
      <dt>Quantos</dt>
      <dd>
        {itens.total} ao todo
        {itens.amostra.length > 0 && !aberta && <small>{itens.amostra.map((nome, i) => <Fragment key={i}>{i > 0 && ', '}<bdi>{nome}</bdi></Fragment>)}{fora > 0 && ` e mais ${fora}`}</small>}
        {temMais && <button type="button" className="c5-lnk" aria-expanded={aberta} onClick={() => setAberta((x) => !x)}>{aberta ? 'Ocultar a lista' : `Ver os ${lista.length}`}</button>}
        {aberta && (
          <>
            <ol className="c5-itens-lista" aria-label="Todos os itens">
              {lista.map((x, i) => <li key={i}><bdi>{x.nome}</bdi>{x.detalhe && <small><bdi>{x.detalhe}</bdi></small>}</li>)}
            </ol>
            {itens.total > lista.length && <small>E mais {itens.total - lista.length} que não cabem nesta lista.</small>}
          </>
        )}
      </dd>
    </div>
  )
}

/** Onda 3, §8: as regras da empresa que a ação respeita (garantidas pelo sistema). */
function RegrasDaPrevia({ regras }: { regras: NonNullable<PreviaDaAcao['regras']> }) {
  if (!regras.length) return null
  return (
    <ul className="c5-regras-previa" aria-label="Regras da empresa">
      {regras.map((r, i) => <li key={i}><IconeC5 nome="check" tamanho={14} /><bdi>{r.texto}</bdi></li>)}
    </ul>
  )
}

const AUTOMACOES_A_VISTA = 3
const FALA_COM_O_PACIENTE = 'fala com o paciente ou chama um sistema de fora'
/** A prévia diz que alguma automação fala com o paciente, chama fora ou não pôde ser conferida. */
export const automacoesPedemCuidado = (a: AutomacoesDaEscrita | null | undefined) => Boolean(a && (!a.conferidas || a.disparadas.some((d) => d.fala)))

/**
 * Onda 2, §3: as automações da empresa que a mudança aciona, uma por linha, com os efeitos. A que fala com o
 * paciente (ou chama um sistema de fora) vem primeiro; acima de três, "e mais N".
 */
export function AutomacoesDaAcao({ automacoes }: { automacoes: AutomacoesDaEscrita | null | undefined }) {
  if (!automacoes) return null
  if (!automacoes.conferidas) return <div className="c5-alerta-d"><IconeC5 nome="espera" /><span>Não deu para conferir as automações da empresa agora. Por isso pedimos a sua aprovação.</span></div>
  if (!automacoes.disparadas.length) return null
  const ordem = [...automacoes.disparadas].sort((a, b) => Number(b.fala) - Number(a.fala))
  const fora = ordem.length - AUTOMACOES_A_VISTA
  return (
    <ul className="c5-dispara" aria-label="Automações que isto dispara">
      {ordem.slice(0, AUTOMACOES_A_VISTA).map((d, i) => (
        <li key={`${d.id}-${i}`}>
          <span>Isto dispara: <bdi>{d.nome}</bdi></span>
          {d.efeitos.length > 0 && <small>{d.efeitos.map((e, k) => <Fragment key={k}>{k > 0 && ' · '}<bdi>{e}</bdi></Fragment>)}</small>}
          {d.fala && <small>{FALA_COM_O_PACIENTE}</small>}
        </li>
      ))}
      {fora > 0 && <li className="c5-dispara-mais">e mais {fora}{ordem.slice(AUTOMACOES_A_VISTA).some((d) => d.fala) && ' (fala com o paciente)'}</li>}
    </ul>
  )
}

/** O que o cartão da marca já mostra em amostras: sai da lista comum para não repetir. */
const ROTULOS_DO_KIT = new Set(['Cores', 'Fonte', 'Logo'])
const ATENCAO = 'Atenção'

/** Alvo, itens, campos e mudanças, uma linha para cada. */
export function LinhasDaPrevia({ p, campos = p.campos, mudancas = p.mudancas, children }: { p: PreviaDaAcao; campos?: PreviaDaAcao['campos']; mudancas?: PreviaDaAcao['mudancas']; children?: ReactNode }) {
  if (!children && !p.alvo && !p.itens && !campos.length && !mudancas.length) return null
  return (
    <dl className="c5-detalhes">
      {p.alvo && <div className="c5-det"><dt>Em quem ou em quê</dt><dd><bdi>{p.alvo}</bdi></dd></div>}
      {p.itens && <Itens itens={p.itens} />}
      {campos.map((c, i) => <div key={i} className={emBloco(c.rotulo, c.valor) ? 'c5-det c5-det-longo' : 'c5-det'}><dt><bdi>{c.rotulo}</bdi></dt><dd><Valor valor={c.valor} /></dd></div>)}
      {mudancas.map((m, i) => <Mudanca key={i} m={m} />)}
      {children}
    </dl>
  )
}

/** `naFolha`: a única ação da folha de revisão. O que vai acontecer vem primeiro, e o "sem volta" fica no rodapé. */
export function DetalhesDaPrevia({ p, wifi, naFolha }: { p: PreviaDaAcao; wifi?: WifiDoCartao; naFolha?: { titulo: string; risco: string | null } }) {
  const kit = lerKit(p.kit)
  const atencao = p.campos.find((c) => c.rotulo === ATENCAO)?.valor ?? ''
  const campos = kit ? p.campos.filter((c) => c.rotulo !== ATENCAO) : p.campos
  const mudancas = kit ? p.mudancas.filter((m) => !ROTULOS_DO_KIT.has(m.rotulo)) : p.mudancas
  const linhas = (
    <LinhasDaPrevia p={p} campos={campos} mudancas={mudancas}>
      {naFolha && <div className={emBloco('Ação', naFolha.titulo) ? 'c5-det c5-det-longo' : 'c5-det'}><dt>Ação</dt><dd><bdi>{naFolha.titulo}</bdi></dd></div>}
      {naFolha?.risco && <div className="c5-det"><dt>Risco</dt><dd>{naFolha.risco}</dd></div>}
    </LinhasDaPrevia>
  )
  return (
    <>
      {kit && <KitDaMarca kit={kit} atencao={atencao} />}
      <PaginaNaPrevia pagina={p.pagina} wifi={wifi} />
      {p.texto && <div className={ehMensagem(p) ? 'c5-texto-previa c5-balao' : 'c5-texto-previa'}><small>{ehMensagem(p) ? 'A mensagem' : 'Texto completo'}</small><p dir="auto">{p.texto}</p></div>}
      {naFolha ? <section className="c5-rev-grupo"><h4>{p.pagina ? 'Como vai funcionar' : 'Detalhes'}</h4>{linhas}</section> : linhas}
      <AutomacoesDaAcao automacoes={p.automacoes} />
      {p.regras && <RegrasDaPrevia regras={p.regras} />}
      {p.semVolta && !naFolha && <div className="c5-alerta-d"><IconeC5 nome="espera" /><span>Não dá para desfazer depois.</span></div>}
    </>
  )
}

/** Várias ações numa aprovação só: todas, uma a uma. */
export function ListaDePrevias({ previas, wifi }: { previas: PreviaDaAcao[]; wifi?: WifiDoCartao }) {
  return (
    <ol className="c5-previas" aria-label="Ações">
      {previas.map((p, i) => (
        <li key={i}>
          <h5>{i + 1}. <bdi>{p.titulo}</bdi></h5>
          <p className="c5-efeito"><bdi>{p.efeito}</bdi></p>
          <DetalhesDaPrevia p={p} wifi={wifi} />
        </li>
      ))}
    </ol>
  )
}
