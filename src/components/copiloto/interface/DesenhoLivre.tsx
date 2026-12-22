// O desenho livre da resposta (`<desenho titulo="…">…</desenho>`, F2 de docs/ui-generativa/PROPOSTA-DESENHO-NIVEL-CLAUDE.md):
// o código que a IA da conversa escreveu roda na caixa isolada da tela escrita (iframe sem same-origin, CSP sem rede, o kit
// com as cores, os ícones e os controles do app). O título fica fora, como o de uma peça; dentro, só o desenho.
// `oryon.pedir` manda o pedido pelo mesmo caminho dos botões das peças.

import { useContext } from 'react'
import { TelaEscrita } from '@/components/genui/escrita/TelaEscrita'
import { leitorDoBackend } from '@/components/genui/escrita/ponte'
import '@/components/genui/direcoes/direcoes.css'
import '@/components/genui/escrita/escrita.css'
import { DaInterface } from './contexto'
import { Espera } from './movimento'

export default function DesenhoLivre({ titulo, codigo, vem }: { titulo: string; codigo: string; vem?: boolean }) {
  const { pedir } = useContext(DaInterface)
  return (
    <figure className="c5-ui-desenho">
      {titulo && <figcaption className="c5-ui-desenho-titulo"><bdi>{titulo}</bdi></figcaption>}
      {/* Enquanto o código chega, o lugar do desenho: rodar pela metade piscaria a cada pedaço (a chegada ao vivo é a F3). */}
      {vem || !codigo.trim()
        ? <div aria-hidden="true"><Espera planta="grafico" /></div>
        : <div className="dv c5-ui-desenho-caixa"><TelaEscrita codigo={codigo} leitor={leitorDoBackend} titulo={`Desenho: ${titulo || 'sem título'}`} aoPedir={pedir} /></div>}
    </figure>
  )
}
