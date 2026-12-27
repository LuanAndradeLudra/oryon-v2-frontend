// ─── A folha de revisão (27/12) ──────────────────────────────────────────────
//
// Onde a pessoa confere o que o Copiloto quer fazer: o conteúdo grande primeiro, depois o que falta preencher e os
// detalhes. O rodapé não rola: a consequência fica logo acima do botão, que diz o que faz. No celular sobe de baixo;
// no computador é uma janela. O foco, o Esc e o toque fora são os das outras janelas do Copiloto (Camada.tsx).

import type { ReactNode, RefObject } from 'react'
import { ModalC5 } from './Camada'
import { IconeC5 } from './IconesDoCopiloto'

export function FolhaDeRevisao({ aberta, titulo, rotulo, aoFechar, corpo, pe, children }: {
  aberta: boolean
  titulo: string
  /** O nome inteiro da ação, para o leitor de tela. */
  rotulo: string
  aoFechar: () => void
  corpo: RefObject<HTMLDivElement | null>
  pe: ReactNode
  children: ReactNode
}) {
  return (
    <ModalC5 aberto={aberta} aoFechar={aoFechar} rotulo={rotulo} className="c5-rev">
      <header className="c5-rev-cab">
        <button type="button" className="c5-icbt" aria-label="Fechar" onClick={aoFechar}><IconeC5 nome="fechar" tamanho={18} /></button>
        <h3>{titulo}</h3>
      </header>
      <div ref={corpo} className="c5-rev-corpo" tabIndex={-1}>{children}</div>
      <footer className="c5-rev-pe">{pe}</footer>
    </ModalC5>
  )
}
