// ─── A memória dentro da conversa (onda 3, §3.3 e §4.1) ──────────────────────
//
// O que o Copiloto fez na memória durante o pedido. O que é só da pessoa, numa conversa limpa, ele grava ou tira
// sozinho, e a linha oferece Desfazer (24 h). O resto vira cartão: a proposta (Para a equipe ou Pedir à gestão, Só
// para mim, Agora não, com edição antes) e o pedido de esquecer (Tirar ou Agora não). Nada fica guardado sem o clique.
// As conversas antigas que a busca leu aparecem só pelo título, e cada uma abre a conversa.

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { isAdminTier } from '@/lib/roleHelpers'
import { copilotoApi, ErroDoCopiloto } from './api'
import type { MemoriaNaConversa } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'

const MAX_TITULO = 120
const MAX_CONTEUDO = 500
const COMO_FUNCIONA = 'Eu leio a memória no começo de cada conversa nova. Nada entra nem sai dela sem o seu clique.'
const mensagemDe = (e: unknown) => (e instanceof ErroDoCopiloto ? e.message : 'Não deu agora. Tente de novo em instantes.')

/** Gravada ou tirada sozinha: a linha diz o quê e oferece Desfazer. */
function AvisoDaMemoria({ m }: { m: MemoriaNaConversa }) {
  const [estado, setEstado] = useState<'feito' | 'desfazendo' | 'desfeito'>('feito')
  const [erro, setErro] = useState<string | null>(null)
  const gravada = m.acao === 'gravada'
  const desfazer = () => {
    setEstado('desfazendo')
    setErro(null)
    copilotoApi.desfazerNaMemoria(m.id)
      .then(() => setEstado('desfeito'))
      .catch((e: unknown) => { setErro(mensagemDe(e)); setEstado('feito') })
  }
  const texto = estado === 'desfeito'
    ? (gravada ? 'Desfeito: não ficou na memória' : 'Desfeito: voltou para a memória')
    : (gravada ? 'Guardei na sua memória' : 'Tirei da memória')
  return (
    <div className="c5-fim-turno c5-mem-aviso" role="status">
      <IconeC5 nome="conferido" tamanho={14} />
      <span>{texto}: <bdi>{m.titulo}</bdi>.</span>
      {estado !== 'desfeito' && <button type="button" className="c5-lnk" disabled={estado === 'desfazendo'} onClick={desfazer}>Desfazer</button>}
      {erro && <span role="alert" className="c5-mem-erro">{erro}</span>}
    </div>
  )
}

type Decisao = 'equipe' | 'so_para_mim' | 'agora_nao'

/** A proposta que espera a pessoa: edita antes, se quiser, e decide. */
function PropostaDeMemoria({ m }: { m: MemoriaNaConversa }) {
  const { user } = useAuth()
  const gestao = isAdminTier(user?.role)
  const [editando, setEditando] = useState(false)
  const [titulo, setTitulo] = useState(m.titulo)
  const [conteudo, setConteudo] = useState(m.conteudo)
  const [enviando, setEnviando] = useState<Decisao | null>(null)
  const [decidida, setDecidida] = useState<Decisao | null>(null)
  const [jaDecidida, setJaDecidida] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const decidir = (decisao: Decisao) => {
    setEnviando(decisao)
    setErro(null)
    const texto = editando && decisao !== 'agora_nao' ? { titulo: titulo.trim(), conteudo: conteudo.trim() } : {}
    copilotoApi.decidirNaMemoria(m.id, { decisao, ...texto, versao: m.versao })
      .then(() => setDecidida(decisao))
      .catch((e: unknown) => {
        // 409 `mudou`: o item já foi decidido (ou mudou) em outro lugar; tentar de novo não adianta, então fecha o cartão.
        if (e instanceof ErroDoCopiloto && e.status === 409 && e.codigo === 'mudou') setJaDecidida(true)
        else setErro(mensagemDe(e))
      })
      .finally(() => setEnviando(null))
  }
  const rotulo = `Para a memória: ${m.titulo}`
  // A decisão já registrada na trilha (aqui ou em outra aba): o cartão abre fechado, com o que ficou valendo.
  if (m.decidida && !decidida) {
    const { decisao, resultado } = m.decidida
    const feito = resultado === 'com_a_gestao' ? 'Pedido enviado à gestão' : resultado === 'recusada' ? 'Ficou de fora da memória' : decisao === 'so_para_mim' ? 'Guardado só para você' : 'Guardado para a equipe'
    return (
      <section aria-label={rotulo} className="c5-decisao c5-feita">
        <IconeC5 nome={resultado === 'recusada' ? 'fechar' : 'check'} tamanho={16} className={resultado === 'recusada' ? 'c5-no' : 'c5-ok'} />
        <span className="c5-txt"><b>{feito}</b> · <bdi>{m.titulo}</bdi></span>
      </section>
    )
  }
  if (jaDecidida) {
    return (
      <section aria-label={rotulo} className="c5-decisao c5-feita">
        <IconeC5 nome="check" tamanho={16} className="c5-ok" />
        <span className="c5-txt"><b>Isto já foi decidido</b> · <bdi>{m.titulo}</bdi>. Veja em Memória.</span>
      </section>
    )
  }
  if (decidida) {
    const feito = decidida === 'agora_nao' ? 'Ficou de fora da memória' : decidida === 'so_para_mim' ? 'Guardado só para você' : gestao ? 'Guardado para a equipe' : 'Pedido enviado à gestão'
    return (
      <section aria-label={rotulo} className="c5-decisao c5-feita">
        <IconeC5 nome={decidida === 'agora_nao' ? 'fechar' : 'check'} tamanho={16} className={decidida === 'agora_nao' ? 'c5-no' : 'c5-ok'} />
        <span className="c5-txt"><b>{feito}</b> · <bdi>{editando ? titulo : m.titulo}</bdi></span>
      </section>
    )
  }
  const vazio = editando && (!titulo.trim() || !conteudo.trim())
  return (
    <section aria-label={rotulo} className="c5-decisao">
      <div>
        <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>Para a memória{m.podeParaEquipe ? ' da empresa' : ''}</span></div>
        {editando ? (
          <div className="c5-mem-form">
            <label className="c5-mem-rot" htmlFor={`${m.id}-titulo`}>Título</label>
            <input id={`${m.id}-titulo`} className="c5-campo-livre" maxLength={MAX_TITULO} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
            <label className="c5-mem-rot" htmlFor={`${m.id}-conteudo`}>O que vale</label>
            <textarea id={`${m.id}-conteudo`} className="c5-campo-livre c5-mem-texto" maxLength={MAX_CONTEUDO} value={conteudo} onChange={(e) => setConteudo(e.target.value)} />
          </div>
        ) : (
          <>
            <h4><bdi>{m.titulo}</bdi></h4>
            <p className="c5-efeito" dir="auto">{m.conteudo}</p>
          </>
        )}
        {m.parecidos.length > 0 && <p className="c5-nada-feito">Parecido com o que já existe: {m.parecidos.map((p, i) => <span key={p.id}>{i > 0 && ', '}<bdi>{p.titulo}</bdi></span>)}</p>}
        <p className="c5-nada-feito">{COMO_FUNCIONA}</p>
      </div>
      {erro && <p role="alert" className="c5-sem-previa">{erro}</p>}
      <div className="c5-acoes-d">
        {m.podeParaEquipe
          ? <button type="button" className={cn('c5-bt-pri', enviando === 'equipe' && 'c5-carregando')} disabled={Boolean(enviando) || vazio} onClick={() => decidir('equipe')}>{gestao ? 'Para a equipe' : 'Pedir à gestão'}</button>
          : null}
        <button type="button" className={cn(m.podeParaEquipe ? 'c5-bt-sec' : 'c5-bt-pri', enviando === 'so_para_mim' && 'c5-carregando')} disabled={Boolean(enviando) || vazio} onClick={() => decidir('so_para_mim')}>{m.podeParaEquipe ? 'Só para mim' : 'Guardar para mim'}</button>
        <button type="button" className="c5-bt-sec" disabled={Boolean(enviando)} onClick={() => decidir('agora_nao')}>Agora não</button>
        {!editando && <button type="button" className="c5-lnk c5-rodape-d" disabled={Boolean(enviando)} onClick={() => setEditando(true)}>Editar</button>}
      </div>
    </section>
  )
}

/** Pediram para esquecer um item que a pessoa decide: Tirar (arquiva) ou Agora não. */
function PedidoDeEsquecer({ m }: { m: MemoriaNaConversa }) {
  const { user } = useAuth()
  // Item da empresa só sai pela gestão (o gateway recusa o resto com 403): fora dela, não oferece "Tirar".
  const semPermissao = m.podeParaEquipe && !isAdminTier(user?.role)
  const [estado, setEstado] = useState<'aberto' | 'tirando' | 'tirado' | 'mantido'>('aberto')
  const [erro, setErro] = useState<string | null>(null)
  const rotulo = `Tirar da memória: ${m.titulo}`
  const tirar = () => {
    setEstado('tirando')
    setErro(null)
    copilotoApi.arquivarNaMemoria(m.id).then(() => setEstado('tirado')).catch((e: unknown) => { setErro(mensagemDe(e)); setEstado('aberto') })
  }
  if (estado === 'tirado' || estado === 'mantido') {
    return (
      <section aria-label={rotulo} className="c5-decisao c5-feita">
        <IconeC5 nome="check" tamanho={16} className="c5-ok" />
        <span className="c5-txt"><b>{estado === 'tirado' ? 'Tirei da memória' : 'Ficou como estava'}</b> · <bdi>{m.titulo}</bdi></span>
      </section>
    )
  }
  return (
    <section aria-label={rotulo} className="c5-decisao">
      <div>
        <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>Tirar da memória{m.podeParaEquipe ? ' da empresa' : ''}?</span></div>
        <h4><bdi>{m.titulo}</bdi></h4>
        <p className="c5-efeito" dir="auto">{m.conteudo}</p>
        <p className="c5-nada-feito">{COMO_FUNCIONA}</p>
      </div>
      {semPermissao && <p className="c5-nada-feito">Só a gestão tira um item da memória da empresa. Peça a quem cuida da conta.</p>}
      {erro && <p role="alert" className="c5-sem-previa">{erro}</p>}
      <div className="c5-acoes-d">
        {!semPermissao && <button type="button" className={cn('c5-bt-pri', estado === 'tirando' && 'c5-carregando')} disabled={estado === 'tirando'} onClick={tirar}>Tirar</button>}
        <button type="button" className="c5-bt-sec" disabled={estado === 'tirando'} onClick={() => setEstado('mantido')}>Agora não</button>
      </div>
    </section>
  )
}

export function MemoriaDaConversa({ m }: { m: MemoriaNaConversa }) {
  if (m.acao === 'proposta') return <PropostaDeMemoria m={m} />
  if (m.acao === 'pedido_de_esquecer') return <PedidoDeEsquecer m={m} />
  return <AvisoDaMemoria m={m} />
}

/** As conversas antigas que li para responder (só o título; o clique abre a conversa). */
export function ConversasAntigas({ itens, aoAbrir }: { itens: Array<{ conversaId: string; titulo: string | null }>; aoAbrir?: (id: string) => void }) {
  return (
    <div className="c5-fim-turno c5-mem-aviso">
      <IconeC5 nome="conversas" tamanho={14} />
      <span>Li conversas antigas:</span>
      <ul className="c5-conversas-antigas" aria-label="Conversas antigas que li">
        {itens.map((c) => (
          <li key={c.conversaId}>
            <button type="button" className="c5-lnk" disabled={!aoAbrir} onClick={() => aoAbrir?.(c.conversaId)}><bdi>{c.titulo ?? 'Conversa sem título'}</bdi></button>
          </li>
        ))}
      </ul>
    </div>
  )
}
