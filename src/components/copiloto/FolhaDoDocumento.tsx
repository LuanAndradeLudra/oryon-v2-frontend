// ─── A folha do documento em blocos (onda 6, §4) ─────────────────────────────
//
// Abre ao lado da conversa, como a do artefato. Cada trecho tem os botões "Editar" e "Pedir mudança neste trecho".
// Editar salva um trecho de cada vez com a versão que a pessoa viu: se o documento mudou nesse meio tempo (409), a folha
// abre a versão nova e o formulário continua com o que foi digitado. O histórico lista as versões pelo número. Exporta
// PDF (feito aqui, com o kit da marca) e uma planilha (.csv) por tabela. Carregada só quando a pessoa abre o documento.

import { useEffect, useId, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { baixar, MolduraDaFolha } from './Artefatos'
import { AbasC5, propsDoPainel } from './Abas'
import { OpcoesDeDownload } from './OpcoesDeDownload'
import { documentoEmMarkdown } from './formatosDeDownload'
import { avisar } from './avisos'
import { copilotoApi, ErroDoCopiloto } from './api'
import { BlocoDoDocumentoView } from './BlocosDoDocumento'
import { MenuC5 } from './Camada'
import { EditorDoBloco, type AvisoDoEditor } from './EditorDoBloco'
import { IconeC5 } from './IconesDoCopiloto'
import {
  ehEditavel, lerDocumento, lerRespostaDoDocumento, maisNova, NOME_DO_BLOCO, nomeDeArquivo, nomeDoAutor, planilhasDoDocumento,
  type BlocoEditavel, type ConteudoDoBloco, type DocumentoNaTela, type VersaoDoHistorico,
} from './documentos'
import { diaEHora } from './quando'

export interface TrechoDoPedido {
  documentoId: string
  blocoId: string
}

interface Props {
  /** A versão mais nova que a trilha trouxe. */
  doc: DocumentoNaTela
  conversaId: string
  /** O Copiloto está trabalhando num pedido: o de mudança entra na fila (o aviso diz isso). */
  ocupado: boolean
  /** Manda o pedido normal com o trecho. Devolve o motivo em palavras simples quando não saiu. */
  aoPedirMudanca: (texto: string, trecho: TrechoDoPedido) => Promise<string | null>
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
}

interface Edicao {
  blocoId: string
  /** O trecho como era quando a pessoa começou: o formato dos campos. */
  inicial: BlocoEditavel
  /** A versão que a pessoa viu; é a que o salvar manda. */
  base: number
  aviso: AvisoDoEditor | null
}

function PedidoDeMudanca({ nome, ocupado, aoEnviar, aoCancelar }: { nome: string; ocupado: boolean; aoEnviar: (texto: string) => Promise<string | null>; aoCancelar: () => void }) {
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const enviar = async () => {
    if (!texto.trim() || enviando) return
    setEnviando(true)
    setErro(null)
    try { setErro(await aoEnviar(texto.trim())) } finally { setEnviando(false) }
  }
  return (
    <form className="c5-doc-editor" aria-label={`Pedir mudança: ${nome}`} onSubmit={(e) => { e.preventDefault(); void enviar() }}>
      <div className="c5-doc-ed-campo">
        <label htmlFor="c5-doc-pedido">O que você quer mudar neste trecho?</label>
        <textarea id="c5-doc-pedido" rows={3} maxLength={2000} autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: troque por barras e mostre só os 5 maiores" />
      </div>
      {ocupado && <p className="c5-doc-detalhe" role="status">O Copiloto está trabalhando num pedido. Este entra na fila e sai quando ele terminar.</p>}
      {erro && <p className="c5-doc-erro" role="alert">{erro}</p>}
      <div className="c5-doc-ed-botoes">
        <button type="submit" className="c5-bt-pri" disabled={!texto.trim() || enviando}>{enviando ? 'Enviando…' : 'Enviar pedido'}</button>
        <button type="button" className="c5-bt-sec" onClick={aoCancelar}>Cancelar</button>
      </div>
    </form>
  )
}

export default function FolhaDoDocumento({ doc, conversaId, ocupado, aoPedirMudanca, aoFechar, flutuante, cheia, aoLarguraTotal }: Props) {
  // Depois de salvar, a rota já devolve a versão nova; a trilha a traz logo depois. Vale a mais nova das duas.
  const [local, setLocal] = useState<DocumentoNaTela | null>(null)
  const atual = maisNova(doc, local?.documentoId === doc.documentoId ? local : null)
  const [antiga, setAntiga] = useState<DocumentoNaTela | null>(null)
  const mostrado = antiga ?? atual
  const [aba, setAba] = useState<'documento' | 'versoes'>('documento')
  const idAbas = useId()
  const [historico, setHistorico] = useState<{ itens: VersaoDoHistorico[] } | 'erro' | null>(null)
  const [edicao, setEdicao] = useState<Edicao | null>(null)
  const [pedindo, setPedindo] = useState<string | null>(null)
  const [menuBaixar, setMenuBaixar] = useState(false)
  const [gerando, setGerando] = useState<{ feitos: number; total: number } | null>(null)
  const refBaixar = useRef<HTMLButtonElement>(null)
  const refAtual = useRef(atual)
  refAtual.current = atual

  // O histórico: lido quando a aba abre e quando chega uma versão nova com ela aberta.
  useEffect(() => {
    if (aba !== 'versoes') return
    let vivo = true
    setHistorico(null)
    copilotoApi.documento(conversaId, doc.documentoId).then((corpo) => {
      const r = lerRespostaDoDocumento(corpo, doc.turnoSeq)
      if (!vivo) return
      if (!r) { setHistorico('erro'); return }
      setHistorico({ itens: r.versoes })
      setLocal((l) => (!l || r.documento.versao > l.versao ? r.documento : l))
    }).catch(() => { if (vivo) setHistorico('erro') })
    return () => { vivo = false }
  }, [aba, conversaId, doc.documentoId, doc.turnoSeq, atual.versao])

  const abrirVersao = async (n: number) => {
    // Trocar de versão fecharia o formulário aberto e perderia o que foi digitado.
    if (edicao || pedindo) { avisar('Salve ou cancele o trecho que está aberto antes de abrir outra versão', 'fechar', true); return }
    if (n >= atual.versao) { setAntiga(null); return }
    try {
      const r = lerRespostaDoDocumento(await copilotoApi.documento(conversaId, doc.documentoId, n), doc.turnoSeq)
      if (!r || r.documento.versao !== n) throw new Error('versao_torta')
      setAntiga(r.documento)
    } catch {
      avisar('Não consegui abrir essa versão agora', 'fechar', true)
    }
  }

  /** Abre a versão nova e põe o formulário em cima dela (o texto digitado fica). Falso: não deu para saber a versão de agora. */
  const trazerAVersaoNova = async (blocoId: string, versaoDoErro: number | undefined): Promise<boolean> => {
    let nova: DocumentoNaTela | null = null
    try {
      nova = lerRespostaDoDocumento(await copilotoApi.documento(conversaId, doc.documentoId), doc.turnoSeq)?.documento ?? null
    } catch { nova = null }
    if (nova) setLocal(nova)
    const versao = nova?.versao ?? versaoDoErro
    if (!versao) return false
    const agora = nova ? maisNova(refAtual.current, nova) : refAtual.current
    setEdicao((e) => (e && e.blocoId === blocoId ? { ...e, base: versao, aviso: { versao, sumiu: !agora.blocos.some((b) => b.id === blocoId) } } : e))
    return true
  }

  const salvar = async (blocoId: string, conteudo: ConteudoDoBloco): Promise<string | null> => {
    if (!edicao) return null
    try {
      const corpo = await copilotoApi.editarBlocoDoDocumento(conversaId, doc.documentoId, blocoId, conteudo, edicao.base)
      const novo = lerDocumento((corpo as { documento?: unknown } | null)?.documento, doc.turnoSeq)
      if (!novo) return 'Não entendi a resposta do Copiloto. Confira o documento e tente de novo.'
      setLocal(novo)
      setEdicao(null)
      avisar('Trecho salvo')
      return null
    } catch (e) {
      if (!(e instanceof ErroDoCopiloto)) return 'Não consegui salvar. Confira a conexão e tente de novo.'
      // O documento mudou: abre a versão nova e deixa o que foi digitado onde está.
      if (e.codigo === 'versao_mudou') return (await trazerAVersaoNova(blocoId, e.versao)) ? null : 'O documento mudou e não consegui abrir a versão nova agora. O que você digitou continua aqui: tente salvar de novo.'
      return e.status === 404 ? 'Esse trecho não existe mais no documento.' : e.message
    }
  }

  const pedir = async (blocoId: string, texto: string): Promise<string | null> => {
    const erro = await aoPedirMudanca(texto, { documentoId: doc.documentoId, blocoId })
    if (!erro) { setPedindo(null); avisar('Pedido enviado') }
    return erro
  }

  const planilhas = planilhasDoDocumento(mostrado)
  const baixarPdf = async () => {
    setMenuBaixar(false)
    setGerando({ feitos: 0, total: mostrado.blocos.length + 1 })
    try {
      const { exportarPdf } = await import('./documentoPdf')
      const r = await exportarPdf(mostrado, (feitos, total) => setGerando({ feitos, total }), conversaId)
      avisar(r.semMarca ? 'PDF baixado, sem a marca da empresa (não consegui ler o kit)' : 'PDF baixado', 'baixar')
    } catch {
      avisar('Não consegui gerar o PDF agora', 'fechar', true)
    } finally {
      setGerando(null)
    }
  }
  const baixarPlanilha = (titulo: string, csv: string, i: number) => {
    setMenuBaixar(false)
    baixar(`${nomeDeArquivo(mostrado.titulo)}-${nomeDeArquivo(titulo, `tabela-${i + 1}`)}.csv`, csv, 'text/csv;charset=utf-8')
    avisar('Planilha baixada', 'baixar')
  }

  const naAtual = antiga === null
  const abas: Array<['documento' | 'versoes', string]> = [['documento', 'Documento'], ['versoes', 'Versões']]
  const anterior = mostrado.versao - 1
  return (
    <MolduraDaFolha
      rotulo={`Documento: ${mostrado.titulo}`}
      glifo="relatorio"
      titulo={mostrado.titulo || 'Documento'}
      subtitulo={`Documento · versão ${mostrado.versao}${naAtual ? '' : ' (antiga)'}`}
      rotuloFechar="Fechar o documento"
      aoFechar={aoFechar}
      flutuante={flutuante}
      cheia={cheia}
      aoLarguraTotal={aoLarguraTotal}
      meio={atual.versao > 1 && (
        <span className="c5-versoes">
          <button type="button" className="c5-icbt" aria-label="Versão anterior" disabled={anterior < 1} style={anterior < 1 ? { opacity: 0.35 } : undefined} onClick={() => void abrirVersao(anterior)}><span style={{ display: 'inline-grid', transform: 'rotate(90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
          <span className="c5-num">v{mostrado.versao}</span>
          <button type="button" className="c5-icbt" aria-label="Próxima versão" disabled={naAtual} style={naAtual ? { opacity: 0.35 } : undefined} onClick={() => void abrirVersao(mostrado.versao + 1)}><span style={{ display: 'inline-grid', transform: 'rotate(-90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
        </span>
      )}
      acoes={(
        <button ref={refBaixar} type="button" className="c5-icbt" aria-label="Baixar" title="Baixar" aria-haspopup="menu" aria-expanded={menuBaixar} disabled={gerando !== null} onClick={() => setMenuBaixar((m) => !m)}><IconeC5 nome="baixar" tamanho={16} /></button>
      )}
      topoExtra={(
        <MenuC5 aberto={menuBaixar} aoFechar={() => setMenuBaixar(false)} ancora={refBaixar} lado="baixo" alinhar="direita" largura={300} className="c5-estreito" rotulo="Baixar">
          {/* Pedido do João (18/12): os formatos do Claude; o PDF continua o do documento, com a marca. */}
          <OpcoesDeDownload
            titulo={mostrado.titulo || 'Documento'}
            markdown={() => documentoEmMarkdown({ ...mostrado, blocos: mostrado.blocos.filter((b, k) => !(k === 0 && b.tipo === 'titulo')) })}
            aoPdf={baixarPdf}
            aoFechar={() => setMenuBaixar(false)}
            planilhas={planilhas.map((p, i) => ({ rotulo: p.titulo, aoBaixar: () => baixarPlanilha(p.titulo, p.csv, i) }))}
          />
        </MenuC5>
      )}
    >
      <div className="c5-folha-rol">
        <div className="c5-doc c5-doc-blocos">
          <AbasC5 id={idAbas} abas={abas} atual={aba} aoTrocar={setAba} rotulo={`Partes de ${mostrado.titulo || 'Documento'}`} />
          {gerando && <div className="c5-faixa" role="status"><IconeC5 nome="baixar" tamanho={16} /><span>Gerando o PDF… {gerando.feitos} de {gerando.total}</span></div>}
          {aba === 'versoes' && (
            <div {...propsDoPainel(idAbas, 'versoes')}>
            <ul className="c5-doc-versoes" aria-label="Versões do documento">
              {historico === null && <li className="c5-menu-vazio" role="status" style={{ padding: 0 }}>Abrindo o histórico…</li>}
              {historico === 'erro' && <li className="c5-doc-erro" role="alert">Não consegui abrir o histórico agora. Feche e abra o documento para tentar de novo.</li>}
              {historico && historico !== 'erro' && historico.itens.map((v) => (
                <li key={v.versao}>
                  <button type="button" className={cn('c5-versao-it', v.versao === mostrado.versao && 'c5-atual')} aria-current={v.versao === mostrado.versao ? 'true' : undefined} onClick={() => { void abrirVersao(v.versao); setAba('documento') }}>
                    <span className="c5-glifo"><IconeC5 nome="relatorio" tamanho={16} /></span>
                    <span>
                      <b>Versão {v.versao}{v.versao === atual.versao ? ' · a mais nova' : ''}{v.versao === mostrado.versao ? ' · aberta' : ''}</b>
                      <small>{nomeDoAutor(v.autor)}{v.criadoEm ? ` · ${diaEHora(v.criadoEm)}` : ''}{v.baseVersao ? ` · a partir da versão ${v.baseVersao}` : ''}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            </div>
          )}
          {/* Escondido (não desmontado) na aba das versões: o formulário aberto mantém o que foi digitado. */}
          <div className="c5-doc-corpo" hidden={aba !== 'documento'} {...propsDoPainel(idAbas, 'documento')}>
            {!naAtual && (
              <div className="c5-faixa" role="status">
                <IconeC5 nome="espera" tamanho={16} />
                <span>Você está vendo a versão {mostrado.versao}. A mais nova é a {atual.versao}, e só ela pode ser editada.</span>
                <button type="button" className="c5-bt-sec c5-acao" onClick={() => setAntiga(null)}>Voltar para a versão {atual.versao}</button>
              </div>
            )}
            {mostrado.deFora && <div className="c5-faixa"><IconeC5 nome="espera" tamanho={16} /><span>Este documento pode trazer trechos de mensagens ou páginas de fora. Confira antes de usar.</span></div>}
            {mostrado.blocos.length === 0 && <p className="c5-doc-vazio" role="status">O documento está vazio.</p>}
            {mostrado.blocos.map((b) => {
              const editando = edicao?.blocoId === b.id
              // O trecho que a pessoa estava editando e sumiu na versão nova ainda mostra o formulário (com o texto dela).
              return (
                <div key={b.id} className="c5-doc-item">
                  {editando && edicao
                    ? <EditorDoBloco bloco={edicao.inicial} aviso={edicao.aviso} aoSalvar={(c) => salvar(b.id, c)} aoCancelar={() => setEdicao(null)} />
                    : <BlocoDoDocumentoView b={b} conversaId={conversaId} />}
                  {naAtual && ehEditavel(b) && !editando && (
                    <div className="c5-doc-acoes">
                      <button type="button" className="c5-lnk" disabled={edicao !== null} title={edicao ? 'Salve ou cancele o trecho que está aberto' : undefined} onClick={() => { setPedindo(null); setEdicao({ blocoId: b.id, inicial: b, base: atual.versao, aviso: null }) }}>Editar<span className="sr-only"> {NOME_DO_BLOCO[b.tipo].toLowerCase()}</span></button>
                      <button type="button" className="c5-lnk" aria-expanded={pedindo === b.id} onClick={() => setPedindo(pedindo === b.id ? null : b.id)}>Pedir mudança neste trecho<span className="sr-only"> ({NOME_DO_BLOCO[b.tipo].toLowerCase()})</span></button>
                    </div>
                  )}
                  {naAtual && pedindo === b.id && ehEditavel(b) && <PedidoDeMudanca nome={NOME_DO_BLOCO[b.tipo]} ocupado={ocupado} aoEnviar={(t) => pedir(b.id, t)} aoCancelar={() => setPedindo(null)} />}
                </div>
              )
            })}
            {/* O trecho que sumiu da versão nova, mas que a pessoa ainda estava editando. */}
            {edicao && !mostrado.blocos.some((b) => b.id === edicao.blocoId) && (
              <div className="c5-doc-item"><EditorDoBloco bloco={edicao.inicial} aviso={edicao.aviso} aoSalvar={(c) => salvar(edicao.blocoId, c)} aoCancelar={() => setEdicao(null)} /></div>
            )}
          </div>
        </div>
      </div>
    </MolduraDaFolha>
  )
}
