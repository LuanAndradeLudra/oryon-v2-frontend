// ─── O menu "Baixar" de artefatos e documentos ───────────────────────────────
//
// Os mesmos formatos para todo conteúdo em texto: PDF com a marca, Word, página da web, Markdown e texto simples; as
// tabelas, também em planilha. Cada item diz para que serve (o gestor não precisa saber o que é Markdown).

import { useState } from 'react'
import { avisar } from './avisos'
import { baixar } from './Artefatos'
import { nomeDeArquivo } from './documentos'
import { NOME_DO_FORMATO, documentoWord, paginaHtml, textoSimples, type Formato } from './formatosDeDownload'
import { IconeC5, type NomeDoIcone } from './IconesDoCopiloto'

const ICONE: Record<Formato, NomeDoIcone> = { pdf: 'relatorio', word: 'relatorio', html: 'externo', markdown: 'relatorio', texto: 'copiar' }
const ORDEM: Formato[] = ['pdf', 'word', 'html', 'markdown', 'texto']

export function OpcoesDeDownload({ titulo, sub, markdown, aoFechar, aoPdf, planilhas = [], semPdf }: {
  titulo: string
  sub?: string
  /** O conteúdo em Markdown (calculado só quando a pessoa escolhe). */
  markdown: () => string
  aoFechar: () => void
  /** O PDF com a marca: o documento em blocos tem o dele; o artefato em texto usa o do papel. */
  aoPdf?: () => Promise<void>
  planilhas?: Array<{ rotulo: string; aoBaixar: () => void }>
  /** A campanha é uma mensagem: PDF e Word não ajudam. */
  semPdf?: boolean
}) {
  const [gerando, setGerando] = useState<Formato | null>(null)
  const base = nomeDeArquivo(titulo)
  const escolher = async (f: Formato) => {
    if (gerando) return
    setGerando(f)
    try {
      if (f === 'pdf') {
        if (aoPdf) await aoPdf()
        else {
          const { exportarPdfDoTexto } = await import('./documentoPdf')
          const r = await exportarPdfDoTexto(titulo, sub ? `${sub}\n\n${markdown()}` : markdown())
          avisar(r.semMarca ? 'PDF baixado, sem a marca da empresa (não consegui ler o kit)' : 'PDF baixado', 'baixar')
        }
      } else if (f === 'word') {
        baixar(`${base}.doc`, await documentoWord(titulo, markdown(), sub), 'application/msword')
        avisar('Documento do Word baixado', 'baixar')
      } else if (f === 'html') {
        baixar(`${base}.html`, await paginaHtml(titulo, markdown(), sub), 'text/html;charset=utf-8')
        avisar('Página baixada', 'baixar')
      } else if (f === 'markdown') {
        baixar(`${base}.md`, `# ${titulo}\n\n${sub ? `${sub}\n\n` : ''}${markdown()}`, 'text/markdown;charset=utf-8')
        avisar('Markdown baixado', 'baixar')
      } else {
        baixar(`${base}.txt`, textoSimples(`# ${titulo}\n\n${sub ? `${sub}\n\n` : ''}${markdown()}`), 'text/plain;charset=utf-8')
        avisar('Texto baixado', 'baixar')
      }
      aoFechar()
    } catch {
      avisar(`Não consegui gerar o ${NOME_DO_FORMATO[f].nome} agora`, 'fechar', true)
    } finally {
      setGerando(null)
    }
  }
  return (
    <>
      {ORDEM.filter((f) => !(semPdf && (f === 'pdf' || f === 'word'))).map((f) => (
        <button key={f} type="button" role="menuitem" className="c5-opcao" disabled={gerando !== null} aria-busy={gerando === f || undefined} onClick={() => void escolher(f)}>
          <span className="c5-ico"><IconeC5 nome={ICONE[f]} tamanho={16} /></span>
          <span className="c5-txt">
            <span className="c5-nm">{NOME_DO_FORMATO[f].nome} <span className="c5-ext">{NOME_DO_FORMATO[f].extensao}</span>{gerando === f && <span className="c5-ext">· gerando…</span>}</span>
            <span className="c5-ds">{NOME_DO_FORMATO[f].dica}</span>
          </span>
        </button>
      ))}
      {planilhas.length > 0 && <div className="c5-sep" role="separator" />}
      {planilhas.map((p, i) => (
        <button key={i} type="button" role="menuitem" className="c5-opcao c5-uma" onClick={() => { p.aoBaixar(); aoFechar() }}>
          <span className="c5-ico"><IconeC5 nome="planilha" tamanho={16} /></span>
          <span className="c5-txt"><span className="c5-nm">Planilha <span className="c5-ext">(.csv)</span>{(planilhas.length > 1 || !/^Tabela \d+$/.test(p.rotulo)) && <>: <bdi>{p.rotulo}</bdi></>}</span></span>
        </button>
      ))}
    </>
  )
}
