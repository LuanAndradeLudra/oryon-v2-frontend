import type { ArquivoDoCopiloto } from './arquivosGerados'
import type { Publicacao, SituacaoDoArquivo } from './publicar'

/** Publicar, publicar a versão nova ou ir ao cartão com o link: um botão só, no cartão do arquivo e no topo da folha. */
export function BotaoPublicar({ a, situacao, publicacao, depois }: {
  a: ArquivoDoCopiloto
  situacao: SituacaoDoArquivo
  publicacao: Publicacao
  /** Na tela estreita a folha cobre a conversa: ela fecha para a pessoa ver o que acontece. */
  depois?: () => void
}) {
  if (situacao.fase === 'no_ar') {
    return <button type="button" className="c5-bt-sec c5-publicar" onClick={() => { depois?.(); publicacao.verLink(situacao.endereco) }}>Ver link</button>
  }
  const nova = situacao.fase === 'nova'
  return (
    <button type="button" className="c5-bt-pri c5-publicar" disabled={publicacao.ocupada} title={publicacao.ocupada ? 'Espere o Copiloto terminar' : 'Você revisa e aprova antes de ir ao ar'}
      aria-label={nova ? `Publicar a versão nova de ${a.nome}` : `Publicar ${a.nome}`} onClick={() => { depois?.(); publicacao.pedir(a, nova) }}>
      {nova ? 'Publicar nova' : 'Publicar'}
    </button>
  )
}
