import type { ArquivoDoCopiloto } from './arquivosGerados'
import { destinoDoPublicar, type PublicacaoManual } from './publicacaoManual'
import type { Publicacao, SituacaoDoArquivo } from './publicar'
import { PublicarNaWeb } from './PublicarNaWeb'

/** Publicar, publicar a versão nova ou ir ao cartão com o link: um botão só, no cartão do arquivo e no topo da folha. */
export function BotaoPublicar({ a, situacao, publicacao, depois, manual }: {
  a: ArquivoDoCopiloto
  /** O que a conversa conta da página que já tem o formulário; nula: sem o botão de sempre. */
  situacao: SituacaoDoArquivo | null
  publicacao: Publicacao
  /** Na tela estreita a folha cobre a conversa: ela fecha para a pessoa ver o que acontece. */
  depois?: () => void
  /** 28/12: a publicação manual (`usePublicacaoManual`). Sem ela, ou com o servidor antigo, o botão faz o que sempre fez. */
  manual?: PublicacaoManual
}) {
  // Com o servidor novo, o clique abre o painel de publicar; quem não pode publicar (403) fica sem botão.
  const destino = manual ? destinoDoPublicar(manual, publicacao.de(a), situacao) : situacao ? 'pedido' : null
  if (destino === 'painel' && manual) return <PublicarNaWeb a={a} manual={manual} publicacao={publicacao} depois={depois} />
  if (destino === null || !situacao) return null
  if (situacao.fase === 'no_ar') {
    return <button type="button" className="c5-bt-sec c5-publicar" onClick={() => { depois?.(); publicacao.verLink(situacao.endereco) }}>Ver link</button>
  }
  const nova = situacao.fase === 'nova'
  // Enquanto o servidor não diz se tem a publicação manual, o botão espera: o clique não pode cair no caminho errado.
  const esperando = manual?.modo === 'esperando'
  return (
    <button type="button" className="c5-bt-pri c5-publicar" disabled={publicacao.ocupada || esperando} aria-busy={esperando || undefined} title={publicacao.ocupada ? 'Espere o Copiloto terminar' : 'Você revisa e aprova antes de ir ao ar'}
      aria-label={nova ? `Publicar a versão nova de ${a.nome}` : `Publicar ${a.nome}`} onClick={() => { depois?.(); publicacao.pedir(a, nova) }}>
      {nova ? 'Publicar nova' : 'Publicar'}
    </button>
  )
}
