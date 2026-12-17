// ─── O cartão do documento na conversa (onda 6, §4) ──────────────────────────
//
// Como o do artefato: glifo, título e "Documento · versão 2". Clicar só abre a folha. Este arquivo é leve de propósito
// (a conversa o carrega sempre); os gráficos ficam na folha, que só carrega quando a pessoa abre o documento.

import { cn } from '@/lib/utils'
import { IconeC5 } from './IconesDoCopiloto'
import type { DocumentoNaTela } from './documentos'

export function CartaoDoDocumento({ d, aberto, aoAbrir }: { d: DocumentoNaTela; aberto: boolean; aoAbrir: () => void }) {
  const trechos = d.blocos.length
  return (
    <button type="button" onClick={aoAbrir} aria-pressed={aberto} className={cn('c5-cartao-art', aberto && 'c5-aberto')}>
      <span className="c5-glifo"><IconeC5 nome="relatorio" tamanho={20} /></span>
      <span className="c5-txt">
        <span className="c5-tt"><bdi>{d.titulo || 'Documento'}</bdi></span>
        <span className="c5-k">Documento · versão {d.versao} · {trechos === 1 ? '1 trecho' : `${trechos} trechos`}{d.autor === 'pessoa' ? ' · editado por você' : ''}</span>
      </span>
    </button>
  )
}
