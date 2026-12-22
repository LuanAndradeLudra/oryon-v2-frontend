// O desenho livre da resposta (`<desenho titulo="…">…</desenho>`, F2 de docs/ui-generativa/PROPOSTA-DESENHO-NIVEL-CLAUDE.md):
// o código que a IA da conversa escreveu roda na caixa isolada da tela escrita (iframe sem same-origin, CSP sem rede, o kit
// com as cores, os ícones e os controles do app). O título fica fora, como o de uma peça; dentro, só o desenho.
// `oryon.pedir` manda o pedido pelo mesmo caminho dos botões das peças.
//
// Ao vivo (F3): a espera fica só até chegar o primeiro pedaço que já é desenho. Daí a caixa abre e mostra o código enquanto
// ele chega (sem script nenhum); quando a marca fecha, os scripts rodam ali mesmo, sem recarregar a caixa.

import { useContext } from 'react'
import { TelaEscrita } from '@/components/genui/escrita/TelaEscrita'
import { pedacoVisivel } from '@/components/genui/escrita/aoVivo'
import { leitorDoBackend } from '@/components/genui/escrita/ponte'
import '@/components/genui/direcoes/direcoes.css'
import '@/components/genui/escrita/escrita.css'
import { DaInterface } from './contexto'
import { Espera } from './movimento'

export default function DesenhoLivre({ titulo, codigo, vem }: { titulo: string; codigo: string; vem?: boolean }) {
  const { pedir } = useContext(DaInterface)
  // Só o estilo ainda não é desenho: a espera segura o lugar até chegar o que aparece.
  const vazio = !(vem ? pedacoVisivel(codigo).replace(/<style\b[\s\S]*?<\/style\s*>/gi, '') : codigo).trim()
  return (
    <figure className="c5-ui-desenho">
      {titulo && <figcaption className="c5-ui-desenho-titulo"><bdi>{titulo}</bdi></figcaption>}
      {vazio
        ? <div aria-hidden="true"><Espera planta="grafico" /></div>
        : <div className="dv c5-ui-desenho-caixa"><TelaEscrita codigo={codigo} leitor={leitorDoBackend} titulo={`Desenho: ${titulo || 'sem título'}`} aoPedir={pedir} aoVivo={vem === true} /></div>}
    </figure>
  )
}
