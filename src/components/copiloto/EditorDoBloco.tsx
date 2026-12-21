// ─── Editar um trecho do documento (onda 6, §4) ──────────────────────────────
//
// O formulário do bloco. O texto que a pessoa digita vive AQUI, não na versão do documento: se o documento mudar no
// meio (outra aba, outra pessoa, o Copiloto), a folha traz a versão nova e este formulário continua com o que foi
// digitado (`mudou` só acende o aviso). Salvar manda a versão que a pessoa viu; a folha decide o que fazer no 409.

import { useId, useState } from 'react'
import { IconeC5 } from './IconesDoCopiloto'
import { NOME_DO_BLOCO, type BlocoEditavel, type ConteudoDoBloco } from './documentos'
import { conteudoDoRascunho, rascunhoDoBloco, type Rascunho } from './edicaoDeBloco'

export interface AvisoDoEditor {
  /** O documento mudou enquanto a pessoa editava: a versão de agora. */
  versao: number
  /** O trecho já não está na versão de agora. */
  sumiu: boolean
}

export function EditorDoBloco({ bloco, aviso, aoSalvar, aoCancelar }: {
  /** O trecho como era quando a pessoa começou (o formato dos campos). */
  bloco: BlocoEditavel
  aviso: AvisoDoEditor | null
  /** Devolve o motivo em palavras simples quando não salvou (e `null` quando salvou). */
  aoSalvar: (conteudo: ConteudoDoBloco) => Promise<string | null>
  aoCancelar: () => void
}) {
  const id = useId()
  const [r, setR] = useState<Rascunho>(() => rascunhoDoBloco(bloco))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const campo = (k: string, rotulo: string, opcoes: { area?: boolean; numero?: boolean } = {}) => {
    const props = { id: `${id}-${k}`, className: opcoes.area ? undefined : 'c5-campo-livre', value: r.campos[k] ?? '', onChange: (e: { target: { value: string } }) => setR({ ...r, campos: { ...r.campos, [k]: e.target.value } }), inputMode: opcoes.numero ? ('decimal' as const) : undefined }
    return (
      <div className="c5-doc-ed-campo">
        <label htmlFor={props.id}>{rotulo}</label>
        {opcoes.area ? <textarea {...props} rows={5} maxLength={4000} /> : <input {...props} maxLength={opcoes.numero ? 30 : 400} />}
      </div>
    )
  }
  const mudarItem = (i: number, k: string, v: string) => setR({ ...r, itens: r.itens.map((x, n) => (n === i ? { ...x, [k]: v } : x)) })
  const colunasDoItem = bloco.tipo === 'comparativo' ? [['atual', 'Agora'], ['anterior', 'Antes']] : bloco.tipo === 'metas' ? [['valor', 'Valor'], ['meta', 'Meta']] : [['valor', 'Valor']]

  const salvar = async () => {
    const pronto = conteudoDoRascunho(bloco, r)
    if (!pronto.ok) { setErro(pronto.erro); return }
    setErro(null)
    setSalvando(true)
    try { setErro(await aoSalvar(pronto.conteudo)) } finally { setSalvando(false) }
  }

  return (
    <form className="c5-doc-editor" aria-label={`Editar: ${NOME_DO_BLOCO[bloco.tipo]}`} onSubmit={(e) => { e.preventDefault(); void salvar() }}>
      {aviso && (
        <div className="c5-faixa" role="alert">
          <IconeC5 nome="espera" tamanho={16} />
          <span>
            {aviso.sumiu
              ? `O documento mudou e este trecho não está mais na versão ${aviso.versao}. O que você digitou continua aqui; copie se quiser guardar.`
              : `O documento mudou enquanto você editava e já está na versão ${aviso.versao}. O que você digitou continua aqui: confira e salve de novo.`}
          </span>
        </div>
      )}
      {bloco.tipo === 'paragrafo' && campo('texto', 'Texto', { area: true })}
      {bloco.tipo === 'titulo' && campo('texto', 'Título')}
      {bloco.tipo === 'recomendacao' && <>{campo('acao', 'O que fazer', { area: true })}{campo('responsavel', 'Responsável')}{campo('prazo', 'Prazo')}</>}
      {bloco.tipo === 'numero' && <>{campo('titulo', 'Título')}{campo('valor', 'Valor (vazio é “sem dado”)', { numero: true })}{campo('anterior', 'Valor de antes (vazio é “sem dado”)', { numero: true })}{campo('detalhe', 'Observação')}</>}
      {!['paragrafo', 'titulo', 'recomendacao', 'numero'].includes(bloco.tipo) && campo('titulo', 'Título')}
      {bloco.tipo === 'imagem' && <>{campo('legenda', 'Legenda (também é o texto para quem não vê a imagem)')}<p className="c5-doc-detalhe">A captura em si não se troca. Para outra imagem, use “Pedir mudança neste trecho”.</p></>}
      {bloco.tipo === 'paleta' && (
        <div className="c5-doc-ed-itens" role="group" aria-label="Cores">
          {r.itens.map((it, i) => (
            <div key={i} className="c5-doc-ed-item">
              <input className="c5-campo-livre" aria-label={`Código da cor ${i + 1}`} placeholder="#rrggbb" maxLength={7} spellCheck={false} value={it.hex ?? ''} onChange={(e) => mudarItem(i, 'hex', e.target.value)} />
              <input className="c5-campo-livre" aria-label={`Nome da cor ${i + 1}`} placeholder="Nome" maxLength={80} value={it.nome ?? ''} onChange={(e) => mudarItem(i, 'nome', e.target.value)} />
              <input className="c5-campo-livre" aria-label={`Uso da cor ${i + 1}`} placeholder="Onde é usada" maxLength={200} value={it.uso ?? ''} onChange={(e) => mudarItem(i, 'uso', e.target.value)} />
            </div>
          ))}
        </div>
      )}
      {r.itens.length > 0 && bloco.tipo !== 'paleta' && (
        <div className="c5-doc-ed-itens" role="group" aria-label="Itens">
          {r.itens.map((it, i) => (
            <div key={i} className="c5-doc-ed-item">
              <input className="c5-campo-livre" aria-label={`Nome do item ${i + 1}`} maxLength={120} value={it.rotulo} onChange={(e) => mudarItem(i, 'rotulo', e.target.value)} />
              {colunasDoItem.map(([k, nome]) => <input key={k} className="c5-campo-livre" inputMode="decimal" maxLength={30} aria-label={`${nome} do item ${i + 1}`} placeholder={nome} value={it[k] ?? ''} onChange={(e) => mudarItem(i, k, e.target.value)} />)}
            </div>
          ))}
        </div>
      )}
      {bloco.tipo === 'tabela' && (
        <div className="c5-tabela-wrap">
          <table>
            <thead><tr>{r.colunas.map((c, k) => <th key={k}><input className="c5-campo-livre" aria-label={`Nome da coluna ${k + 1}`} maxLength={120} value={c} onChange={(e) => setR({ ...r, colunas: r.colunas.map((x, n) => (n === k ? e.target.value : x)) })} /></th>)}</tr></thead>
            <tbody>
              {r.linhas.map((l, i) => (
                <tr key={i}>{l.map((c, k) => <td key={k}><input className="c5-campo-livre" aria-label={`${r.colunas[k] || `Coluna ${k + 1}`}, linha ${i + 1}`} maxLength={300} value={c} onChange={(e) => setR({ ...r, linhas: r.linhas.map((x, n) => (n === i ? x.map((y, m) => (m === k ? e.target.value : y)) : x)) })} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {bloco.tipo === 'mapa' && <p className="c5-doc-detalhe">Os valores do mapa vêm dos dados. Para mudá-los, use “Pedir mudança neste trecho”.</p>}
      {erro && <p className="c5-doc-erro" role="alert">{erro}</p>}
      <div className="c5-doc-ed-botoes">
        <button type="submit" className="c5-bt-pri" disabled={salvando || aviso?.sumiu}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        <button type="button" className="c5-bt-sec" onClick={aoCancelar}>Cancelar</button>
      </div>
    </form>
  )
}
