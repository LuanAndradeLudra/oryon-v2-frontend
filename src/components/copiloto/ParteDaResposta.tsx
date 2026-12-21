// Uma mensagem da resposta: a que ainda chega e a gravada passam pelo mesmo lugar da árvore. Quando a gravada entra no lugar
// da que chegava, a interface continua o mesmo elemento: o controle fica onde a pessoa deixou e nada anima de novo.

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { segmentosAoVivo, segmentosDaResposta, type SegmentoDaResposta } from './blocos/segmentos'
import { arrumarTexto } from './interface/arrumar'
import { temInterface } from './interface/compilador'
import { InterfaceDaResposta } from './interface/InterfaceDaResposta'
import { lugarDaCerca } from './interface/palavras'
import type { Parte } from './partesDaResposta'
import { TextoRico } from './TextoRico'
import { fecharMarcas, foraDeComponente, useTextoFluido, useTinta } from './textoFluido'

/** A tag ou o bloco de código que mal começou a chegar: espera, em vez de piscar como texto. */
const COMECANDO = /(?:^|\n)[ \t]*(?:<[a-z]*|-{2,3}j?s?)$/
/** A interface é montada de novo a cada desenho: poucas vezes por segundo bastam. */
const PASSO_DA_INTERFACE_MS = 90

/** As palavras novas da interface também aparecem aos poucos. Não ocupa lugar na página. */
function ComTinta({ escrevendo, texto, children }: { escrevendo: boolean; texto: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useTinta(ref, escrevendo, texto)
  return <div ref={ref} className="c5-parte-ui">{children}</div>
}

export function ParteDaResposta({ parte, desenhada = false, nova, guarda, aoPedir, desenhar }: {
  parte: Parte
  /** O pedido aceita peças: a tabela, a lista e os números que vieram em texto são montados com elas. */
  desenhada?: boolean
  /** A mensagem chegou com a tela aberta. */
  nova: boolean
  /** O começo da chave do que a pessoa mexeu: a pessoa, a conversa e o pedido. */
  guarda?: string
  aoPedir?: (pedido: string) => void
  /** O bloco, o artefato ou a planta deles. */
  desenhar: (sg: Exclude<SegmentoDaResposta, { tipo: 'texto' }>, chave: string) => ReactNode
}) {
  const { mensagem: m } = parte
  const alvo = m ? m.texto : parte.aoVivo ?? ''
  const interativa = m ? Boolean(m.ui) : temInterface(alvo)
  const arruma = useMemo(() => desenhada && !interativa && arrumarTexto(alvo) !== alvo, [desenhada, interativa, alvo])
  // A que chegou aos poucos termina no mesmo ritmo, e o texto gravado entra no lugar sem piscar.
  const [nasceuViva] = useState(!m)
  const { texto: mostrado, terminou } = useTextoFluido(alvo, Boolean(m), interativa || arruma ? PASSO_DA_INTERFACE_MS : 0)
  const pronta = m && terminou ? m : null
  let segmentos = pronta ? segmentosDaResposta(pronta.texto, pronta.seq, pronta.blocos) : segmentosAoVivo(mostrado)
  let arrumou = false
  if (arruma) {
    segmentos = segmentos.map((sg) => {
      if (sg.tipo !== 'texto') return sg
      const cru = pronta ? sg.texto : fecharMarcas(sg.texto.replace(COMECANDO, ''))
      const montado = arrumarTexto(cru)
      if (montado === cru) return sg
      arrumou = true
      return { ...sg, texto: montado }
    })
  }
  if (interativa || arrumou) {
    const cercas: ReactNode[] = []
    const texto = segmentos.map((sg, i) => (sg.tipo === 'texto' ? sg.texto : lugarDaCerca(cercas.push(desenhar(sg, String(i))) - 1))).join('')
    return <ComTinta escrevendo={!pronta} texto={texto}><InterfaceDaResposta texto={pronta || arrumou || !foraDeComponente(texto) ? texto : fecharMarcas(texto)} cercas={cercas} ui={pronta?.ui} aoPedir={aoPedir} aoVivo={!pronta} guarda={guarda && `${guarda}${parte.chave}`} /></ComTinta>
  }
  return segmentos.map((sg, i) => (sg.tipo === 'texto'
    ? <TextoRico key={i} texto={pronta ? sg.texto : fecharMarcas(sg.texto.replace(COMECANDO, ''))} escrevendo={!pronta && i === segmentos.length - 1} className={pronta && nova && !nasceuViva ? 'c5-texto-novo' : undefined} />
    : desenhar(sg, String(i))))
}
