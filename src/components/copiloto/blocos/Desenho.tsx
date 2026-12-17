// O desenho escrito na conversa: o espaço reservado enquanto ele é feito, a caixa isolada com o código e o que a pessoa
// faz com ele. O código roda num iframe sem same-origin e sem rede (`TelaEscrita`); os números chegam pela ponte.

import { lazy, Suspense, useState } from 'react'
import { IconeC5 } from '../IconesDoCopiloto'
import { ModalC5 } from '../Camada'
import { Contem } from '../desenhoSeguro'
import { useAgora } from '../quando'
import { SeloDeFonte } from '../SeloDeFonte'
import { useDesenhosDaConversa, type DesenhoNaTela, type Escrita } from './desenhos'
import { FixarNoDashboard } from './FixarNoDashboard'

/** A caixa traz o kit e a ponte: só carrega quando há desenho pronto. */
const CaixaDoDesenho = lazy(() => import('./CaixaDoDesenho'))

function Espera({ inicio }: { inicio: number }) {
  const agora = useAgora(1000)
  const s = Math.max(0, Math.floor((agora - inicio) / 1000))
  return (
    <div className="c5-bl-desenhando">
      <p role="status">Desenhando…<span aria-hidden="true"> {s} s</span></p>
      <div aria-hidden="true">{[3, 4, 3].map((n, k) => <span key={k}>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>)}</div>
    </div>
  )
}

function Corpo({ d, e, aoPedir }: { d: DesenhoNaTela; e?: Escrita; aoPedir?: () => void }) {
  if (d.codigo) {
    return (
      <Contem key={d.codigoSeq} reserva={<p className="c5-bl-falha" role="status">Não consegui abrir este desenho.</p>}>
        <Suspense fallback={<div className="c5-bl-espera c5-bl-espera-g" aria-hidden="true" />}>
          <CaixaDoDesenho codigo={d.codigo} titulo={d.titulo} dados={d.dados} />
        </Suspense>
      </Contem>
    )
  }
  if (e?.fase === 'desenhando') return <Espera inicio={e.inicio} />
  return (
    <p className="c5-bl-falha" role="status">
      {e?.fase === 'falhou' ? `Não deu para desenhar: ${e.mensagem}` : 'Este desenho ainda não foi feito.'}{' '}
      {aoPedir && <button type="button" className="c5-lnk" onClick={aoPedir}>{e?.fase === 'falhou' ? 'Tentar de novo' : 'Desenhar agora'}</button>}
    </p>
  )
}

export function Desenho({ id }: { id: string }) {
  const { lista, escritas, pedir } = useDesenhosDaConversa()
  const [verCodigo, setVerCodigo] = useState(false)
  const d = lista.find((x) => x.id === id)
  // O código que a conversa não tem (o modelo errou o número): nada a mostrar.
  if (!d) return null
  const e = escritas[id]
  const fontes = [...new Set(d.dados.flatMap((x) => (x.fonte ? [x.fonte] : [])))]
  const refazendo = e?.fase === 'desenhando'
  const aoPedir = pedir && !refazendo ? () => pedir(id, Boolean(d.codigo)) : undefined
  return (
    <section className="c5-bl c5-bl-desenho" aria-label={`Desenho: ${d.titulo}`}>
      <div className="c5-bl-cab">
        <div className="c5-bl-tit"><h4><bdi>{d.titulo}</bdi></h4></div>
        {fontes.map((f) => <SeloDeFonte key={f} codigo={f} />)}
        <span className="c5-bl-etiqueta">desenho</span>
      </div>
      <Corpo d={d} e={e} aoPedir={aoPedir} />
      {d.codigo && (
        <>
          {d.resumo && <p className="c5-bl-det"><bdi>{d.resumo}</bdi></p>}
          {d.comNumeroFixo && <p className="c5-bl-ressalva">Há número escrito à mão neste desenho: confira antes de usar.</p>}
          <div className="c5-bl-pe">
            {/* O dado avulso e o número escrito à mão são os do dia do pedido: num painel, ficariam velhos sem avisar. */}
            {d.dados.length === 0 && !d.comNumeroFixo && <FixarNoDashboard key={d.codigoSeq} titulo={d.titulo} codigo={d.codigo} />}
            <button type="button" className="c5-lnk" onClick={() => setVerCodigo(true)}>Ver código</button>
            {aoPedir && <button type="button" className="c5-lnk" onClick={aoPedir}>Refazer</button>}
            {refazendo && <span className="c5-bl-det" role="status">Refazendo…</span>}
            {e?.fase === 'falhou' && <span className="c5-bl-det" role="status">Não deu para refazer: {e.mensagem}</span>}
          </div>
        </>
      )}
      <ModalC5 aberto={verCodigo} aoFechar={() => setVerCodigo(false)} rotulo={`Código do desenho ${d.titulo}`} className="c5-bl-codigo">
        <header><b>Código do desenho</b><button type="button" className="c5-icbt" aria-label="Fechar" autoFocus onClick={() => setVerCodigo(false)}><IconeC5 nome="fechar" /></button></header>
        <pre tabIndex={0}>{d.codigo}</pre>
      </ModalC5>
    </section>
  )
}
