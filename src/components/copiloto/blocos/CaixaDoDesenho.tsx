// A caixa isolada da tela escrita, dentro da conversa.

import { TelaEscrita } from '@/components/genui/escrita/TelaEscrita'
import { leitorDoBackend } from '@/components/genui/escrita/ponte'
import '@/components/genui/direcoes/direcoes.css'
import '@/components/genui/escrita/escrita.css'
import type { DadoConferido } from './desenhos'

export default function CaixaDoDesenho({ codigo, titulo, dados }: { codigo: string; titulo: string; dados: readonly DadoConferido[] }) {
  return <div className="dv c5-bl-caixa"><TelaEscrita codigo={codigo} leitor={leitorDoBackend} titulo={`Desenho: ${titulo}`} conferidos={dados} /></div>
}
