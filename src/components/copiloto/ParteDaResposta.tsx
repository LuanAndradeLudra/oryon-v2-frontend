// Uma mensagem da resposta: a que ainda chega e a gravada passam pelo mesmo lugar da árvore. Quando a gravada entra no lugar
// da que chegava, a interface continua o mesmo elemento: o controle fica onde a pessoa deixou e nada anima de novo.

import type { ReactNode } from 'react'
import { segmentosAoVivo, segmentosDaResposta, type SegmentoDaResposta } from './blocos/segmentos'
import { temInterface } from './interface/compilador'
import { InterfaceDaResposta } from './interface/InterfaceDaResposta'
import { lugarDaCerca } from './interface/palavras'
import type { Parte } from './partesDaResposta'
import { TextoRico } from './TextoRico'

/** A tag ou o bloco de código que mal começou a chegar: espera, em vez de piscar como texto. */
const COMECANDO = /(?:^|\n)[ \t]*(?:<[a-z]*|-{2,3}j?s?)$/

export function ParteDaResposta({ parte, nova, guarda, aoPedir, desenhar }: {
  parte: Parte
  /** A mensagem chegou com a tela aberta. */
  nova: boolean
  /** O começo da chave do que a pessoa mexeu: a pessoa, a conversa e o pedido. */
  guarda?: string
  aoPedir?: (pedido: string) => void
  /** O bloco, o artefato ou a planta deles. */
  desenhar: (sg: Exclude<SegmentoDaResposta, { tipo: 'texto' }>, chave: string) => ReactNode
}) {
  const { mensagem: m } = parte
  const vivo = parte.aoVivo ?? ''
  const segmentos = m ? segmentosDaResposta(m.texto, m.seq, m.blocos) : segmentosAoVivo(vivo)
  if (m ? m.ui : temInterface(vivo)) {
    const cercas: ReactNode[] = []
    const texto = segmentos.map((sg, i) => (sg.tipo === 'texto' ? sg.texto : lugarDaCerca(cercas.push(desenhar(sg, String(i))) - 1))).join('')
    return <InterfaceDaResposta texto={texto} cercas={cercas} ui={m?.ui} aoPedir={aoPedir} aoVivo={!m} guarda={guarda && `${guarda}${parte.chave}`} />
  }
  return segmentos.map((sg, i) => (sg.tipo === 'texto'
    ? <TextoRico key={i} texto={m ? sg.texto : sg.texto.replace(COMECANDO, '')} className={m && nova ? 'c5-texto-novo' : undefined} />
    : desenhar(sg, String(i))))
}
