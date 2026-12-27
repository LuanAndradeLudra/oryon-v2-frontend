// O anexo como miniatura: o mesmo desenho na caixa de pedido (com o "tirar" e o envio em andamento) e no balão do pedido
// enviado. Com prévia (imagem, PDF, texto), ela ocupa a ficha inteira; sem prévia, o ícone do tipo e o nome.

import { cn } from '@/lib/utils'
import { iconeDoArquivo, tamanhoLegivel } from './anexosNaCaixa'
import { IconeC5 } from './IconesDoCopiloto'
import { useMiniatura } from './miniaturaDoAnexo'

/** Como a pessoa lê o tipo; fora da lista, a própria extensão. */
const TIPO: Record<string, string> = { jpeg: 'JPG', xls: 'XLS', xlsx: 'XLSX', docx: 'DOCX' }

export function AnexoEmMiniatura({ chave, nome, tamanho, subindo = false, aoTirar }: {
  /** A chave do anexo na caixa, ou o id dele no pedido enviado. */
  chave: string
  nome: string
  tamanho: number
  subindo?: boolean
  aoTirar?: () => void
}) {
  const m = useMiniatura(chave)
  const ext = nome.includes('.') ? nome.toLowerCase().split('.').pop() ?? '' : ''
  // O tipo já está no selo: o nome vai sem a extensão, para não quebrar no meio dela.
  const semExtensao = ext ? nome.slice(0, -(ext.length + 1)) || nome : nome
  const { Icone } = iconeDoArquivo(nome)
  return (
    <span role="listitem" className={cn('c5-anexo', m && 'c5-com-previa', subindo && 'c5-subindo')} title={`${nome} · ${tamanhoLegivel(tamanho)}`} aria-label={`${nome}, ${tamanhoLegivel(tamanho)}${subindo ? ', enviando' : ''}`}>
      {m?.tipo === 'imagem' ? <img src={m.url} alt={nome} />
        : m?.tipo === 'texto' ? <><span className="c5-anexo-texto" aria-hidden="true">{m.linhas.join('\n')}</span><span className="sr-only">{nome}</span></>
          : <><span className="c5-anexo-ico" aria-hidden="true"><Icone size={22} strokeWidth={1.6} /></span><span className="c5-anexo-nome">{semExtensao}</span></>}
      {ext && <span className="c5-anexo-tipo" aria-hidden="true">{TIPO[ext] ?? ext.toUpperCase()}</span>}
      {subindo && <span className="sr-only">Enviando…</span>}
      {aoTirar && <button type="button" className="c5-anexo-tirar" aria-label={`Tirar o anexo ${nome}`} onClick={aoTirar}><IconeC5 nome="fechar" tamanho={14} /></button>}
    </span>
  )
}
