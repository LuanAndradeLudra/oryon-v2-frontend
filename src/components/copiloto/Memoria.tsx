// ─── Memória (Configurações → Memória; contrato da onda 2, §4.2) ─────────────
//
// O que o Copiloto lê no começo de cada conversa nova, em itens: os da empresa (valem para a equipe; só a gestão
// muda) e os da pessoa (só ela vê). Cada item se corrige, arquiva ou apaga aqui; a proposta que veio de uma
// conversa espera a decisão da gestão em "Esperando você". Nada some calado: o que não coube no começo da conversa
// e as instruções cortadas ou não lidas aparecem para a pessoa revisar. Depois de cada mudança a tela relê a
// memória, porque o espaço usado e o que não coube mudam junto.

import { useCallback, useEffect, useId, useState } from 'react'
import { cn } from '@/lib/utils'
import { copilotoApi, ErroDoCopiloto, type EscopoDaMemoria, type ItemDeMemoria, type MemoriaDoCopiloto, type TipoDeMemoria, type VersaoDoItemDeMemoria } from './api'
import { ConfirmacaoC5 } from './Camada'
import { Seg } from './Controles'
import { IconeC5 } from './IconesDoCopiloto'
import { avisar } from './avisos'
import { TravasDaEmpresa } from './TravasDaEmpresa'

const TIPOS: Record<EscopoDaMemoria, Array<{ valor: TipoDeMemoria; nome: string }>> = {
  empresa: [{ valor: 'regra', nome: 'Regra' }, { valor: 'decisao', nome: 'Decisão' }, { valor: 'termo', nome: 'Termo' }, { valor: 'recusa', nome: 'O que não fazer' }],
  pessoa: [{ valor: 'preferencia', nome: 'Preferência' }, { valor: 'correcao', nome: 'Correção' }, { valor: 'trabalho', nome: 'Trabalho em andamento' }],
}
const NOME_DO_TIPO: Record<string, string> = Object.fromEntries([...TIPOS.empresa, ...TIPOS.pessoa].map((t) => [t.valor, t.nome]))
const ESCOPOS: Array<{ valor: EscopoDaMemoria; nome: string }> = [{ valor: 'empresa', nome: 'Da empresa' }, { valor: 'pessoa', nome: 'Só para mim' }]
const MAX_TITULO = 120
const MAX_CONTEUDO = 500
const TEXTO_DE_APAGAR = 'Sai na hora daqui. Conversas abertas que já leram o item deixam de vê-lo quando abrirem sessão nova.'

/** "2026-12-31" → "31/12/2026", sem passar por Date: o dia não muda com o fuso. */
const dataPorExtenso = (dia: string) => dia.split('-').reverse().join('/')
const diaEMes = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
const mensagemDe = (e: unknown, padrao: string) => (e instanceof ErroDoCopiloto ? e.message : padrao)

const Alerta = ({ children }: { children: string }) => <div className="c5-alerta-d"><IconeC5 nome="espera" /><span>{children}</span></div>

interface Rascunho {
  escopo: EscopoDaMemoria
  tipo: TipoDeMemoria
  titulo: string
  conteudo: string
  /** "AAAA-MM-DD" ou vazio. */
  validaAte: string
}

/** Novo item (sem `item`) ou correção de um que existe. O erro de quem salva aparece aqui. */
function Formulario({ item, mudou, renovar, podeEditarEmpresa, aoSalvar, aoCancelar }: {
  item: ItemDeMemoria | null
  /** Onda 3, §3.4: o item venceu; a validade abre em branco para a pessoa escolher outra (ou nenhuma). */
  renovar?: boolean
  /** Alguém mudou o item enquanto a pessoa editava: o que está salvo agora aparece acima do rascunho. */
  mudou?: boolean
  podeEditarEmpresa: boolean
  aoSalvar: (r: Rascunho, substitui?: string) => Promise<void>
  aoCancelar: () => void
}) {
  const id = useId()
  const escopoInicial: EscopoDaMemoria = item?.escopo ?? (podeEditarEmpresa ? 'empresa' : 'pessoa')
  const [r, setR] = useState<Rascunho>({
    escopo: escopoInicial, tipo: item?.tipo ?? TIPOS[escopoInicial][0].valor, titulo: item?.titulo ?? '', conteudo: item?.conteudo ?? '', validaAte: renovar ? '' : item?.validaAte ?? '',
  })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<ErroDoCopiloto | null>(null)
  const salvar = async (substitui?: string) => {
    setSalvando(true)
    setErro(null)
    try { await aoSalvar({ ...r, titulo: r.titulo.trim(), conteudo: r.conteudo.trim() }, substitui) } catch (e) {
      setErro(e instanceof ErroDoCopiloto ? e : new ErroDoCopiloto('Não deu para salvar agora. Tente de novo em instantes.', 0))
    } finally { setSalvando(false) }
  }
  // Só o item novo substitui: na correção, o assunto repetido é outro item, e a pessoa decide lá.
  const substituir = !item && erro?.codigo === 'ja_existe' && erro.id ? erro.id : null
  return (
    <form className="c5-mem-form" aria-label={item ? `Corrigir ${item.titulo}` : 'Novo item da memória'} onSubmit={(e) => { e.preventDefault(); void salvar() }}>
      {item && mudou && <p className="c5-mem-nota" role="status">Mudou enquanto você editava: confira o que está salvo agora. <bdi>{item.conteudo}</bdi></p>}
      {!item && podeEditarEmpresa && (
        <div className="c5-mem-linha"><span className="c5-mem-rot">Vale para</span><Seg rotulo="Vale para" valor={r.escopo} opcoes={ESCOPOS} aoEscolher={(escopo) => setR({ ...r, escopo, tipo: TIPOS[escopo][0].valor })} /></div>
      )}
      {!item && (
        <div className="c5-mem-linha">
          <label className="c5-mem-rot" htmlFor={`${id}-tipo`}>Tipo</label>
          <select id={`${id}-tipo`} className="c5-campo-livre" value={r.tipo} onChange={(e) => setR({ ...r, tipo: e.target.value as TipoDeMemoria })}>
            {TIPOS[r.escopo].map((t) => <option key={t.valor} value={t.valor}>{t.nome}</option>)}
          </select>
        </div>
      )}
      <label className="c5-mem-rot" htmlFor={`${id}-titulo`}>Título</label>
      <input id={`${id}-titulo`} className="c5-campo-livre" maxLength={MAX_TITULO} value={r.titulo} onChange={(e) => setR({ ...r, titulo: e.target.value })} placeholder="Ex.: Retorno sem custo" />
      <label className="c5-mem-rot" htmlFor={`${id}-conteudo`}>O que vale</label>
      <textarea id={`${id}-conteudo`} className="c5-campo-livre c5-mem-texto" maxLength={MAX_CONTEUDO} value={r.conteudo} onChange={(e) => setR({ ...r, conteudo: e.target.value })} placeholder="Ex.: Retorno em até 30 dias depois da consulta não é cobrado." />
      <label className="c5-mem-rot" htmlFor={`${id}-validade`}>Vale até (opcional)</label>
      <input id={`${id}-validade`} type="date" className="c5-campo-livre c5-mem-data" value={r.validaAte} onChange={(e) => setR({ ...r, validaAte: e.target.value })} />
      {erro && <p role="alert" className="c5-mem-erro">{erro.message}</p>}
      <div className="c5-mem-acoes">
        {substituir
          ? <button type="button" className={cn('c5-bt-pri', salvando && 'c5-carregando')} disabled={salvando} onClick={() => void salvar(substituir)}>Substituir o que existe</button>
          : <button type="submit" className={cn('c5-bt-pri', salvando && 'c5-carregando')} disabled={salvando || !r.titulo.trim() || !r.conteudo.trim()}>Salvar</button>}
        <button type="button" className="c5-bt-sec" disabled={salvando} onClick={aoCancelar}>Cancelar</button>
        <span className="c5-num c5-mem-conta">{r.conteudo.length}/{MAX_CONTEUDO}</span>
      </div>
    </form>
  )
}

function Historico({ id }: { id: string }) {
  const [versoes, setVersoes] = useState<VersaoDoItemDeMemoria[] | 'erro' | null>(null)
  useEffect(() => {
    let vivo = true
    copilotoApi.versoesNaMemoria(id).then((v) => { if (vivo) setVersoes(v) }).catch(() => { if (vivo) setVersoes('erro') })
    return () => { vivo = false }
  }, [id])
  if (versoes === null) return <p className="c5-mem-nota" role="status">Carregando o histórico…</p>
  if (versoes === 'erro') return <p className="c5-mem-erro" role="alert">Não deu para ler o histórico agora.</p>
  return (
    <ol className="c5-mem-versoes" aria-label="Histórico">
      {versoes.map((v) => (
        <li key={v.versao}>
          <small>Versão {v.versao} · {v.por.voce ? 'você' : 'outra pessoa da equipe'} · {diaEMes(v.em)}</small>
          <b><bdi>{v.titulo}</bdi></b>
          <p dir="auto">{v.conteudo}</p>
        </li>
      ))}
    </ol>
  )
}

function ItemDaMemoria({ i, foraDoBloco, podeMudar, aoCorrigir, aoRenovar, aoArquivar, aoApagar }: {
  i: ItemDeMemoria
  foraDoBloco: boolean
  podeMudar: boolean
  aoCorrigir: () => void
  aoRenovar: () => void
  aoArquivar: () => void
  aoApagar: () => void
}) {
  const [historico, setHistorico] = useState(false)
  const proposta = i.estado === 'proposta'
  return (
    <article aria-label={i.titulo} className="c5-mem-item">
      <div className="c5-mem-selos">
        <span>{NOME_DO_TIPO[i.tipo] ?? i.tipo}</span>
        {proposta && <span>Proposta</span>}
        {i.estado === 'arquivada' && <span>Arquivado</span>}
        {foraDoBloco && <span className="c5-mem-fora">Não coube</span>}
        {i.validaAte && <span>Vale até {dataPorExtenso(i.validaAte)}</span>}
        {i.vencido && <span className="c5-mem-fora">Venceu: não entra nas conversas</span>}
      </div>
      <b className="c5-mem-titulo"><bdi>{i.titulo}</bdi></b>
      <p className="c5-mem-conteudo" dir="auto">{i.conteudo}</p>
      {i.leuDeFora && <Alerta>Veio de uma conversa em que li texto de fora da sua equipe (mensagens, páginas ou arquivos). Confira se vale mesmo.</Alerta>}
      {proposta && <small className="c5-mem-nota">{i.escopo === 'pessoa' ? 'Esperando o seu clique na conversa de onde veio' : 'Esperando a sua decisão em Esperando você'}</small>}
      <div className="c5-mem-acoes">
        {podeMudar && i.estado === 'ativa' && i.vencido && <button type="button" className="c5-lnk" onClick={aoRenovar}>Renovar</button>}
        {podeMudar && i.estado === 'ativa' && <button type="button" className="c5-lnk" onClick={aoCorrigir}>Corrigir</button>}
        {podeMudar && i.estado === 'ativa' && <button type="button" className="c5-lnk" onClick={aoArquivar}>Arquivar</button>}
        {podeMudar && !proposta && <button type="button" className="c5-lnk c5-perigo" onClick={aoApagar}>Apagar</button>}
        <button type="button" className="c5-lnk" aria-expanded={historico} onClick={() => setHistorico((h) => !h)}>Histórico</button>
      </div>
      {historico && <Historico id={i.id} />}
    </article>
  )
}

/** A memória (dentro das Configurações → Memória). */
export function Memoria() {
  const [m, setM] = useState<MemoriaDoCopiloto | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [mudouEnquantoEditava, setMudouEnquantoEditava] = useState(false)
  const [renovando, setRenovando] = useState(false)
  const [apagando, setApagando] = useState<ItemDeMemoria | null>(null)
  const reler = useCallback(() => copilotoApi.memoria()
    .then((x) => setM(x))
    .catch((e: unknown) => setErro(mensagemDe(e, 'Não deu para ler a memória.'))), [])
  useEffect(() => { void reler() }, [reler])

  const criar = async (r: Rascunho, substitui?: string) => {
    await copilotoApi.criarNaMemoria({ escopo: r.escopo, tipo: r.tipo, titulo: r.titulo, conteudo: r.conteudo, ...(r.validaAte ? { validaAte: r.validaAte } : {}), ...(substitui ? { substitui } : {}) })
    setEditando(null)
    avisar('Guardado na memória')
    await reler()
  }
  const corrigir = async (item: ItemDeMemoria, r: Rascunho) => {
    setErro(null)
    try {
      await copilotoApi.corrigirNaMemoria(item.id, { titulo: r.titulo, conteudo: r.conteudo, validaAte: r.validaAte || null, versao: item.versao })
      avisar('Item corrigido')
    } catch (e) {
      // Alguém mudou o item depois que a pessoa abriu: o formulário fica com o rascunho, ela vê a versão
      // atual e a próxima tentativa leva a versão nova.
      if (!(e instanceof ErroDoCopiloto && e.codigo === 'mudou')) throw e
      setErro(e.message)
      setMudouEnquantoEditava(true)
      await reler()
      return
    }
    setEditando(null)
    await reler()
  }
  const mudar = async (fazer: () => Promise<unknown>, feito: string) => {
    setErro(null)
    try {
      await fazer()
      avisar(feito)
    } catch (e) {
      setErro(mensagemDe(e, 'Não deu para mudar a memória agora. Tente de novo em instantes.'))
    }
    await reler()
  }

  const pct = m && m.uso.teto > 0 ? Math.min(100, Math.round((m.uso.tokens / m.uso.teto) * 100)) : null
  const fora = new Set(m?.foraDoBloco ?? [])
  const secao = (escopo: EscopoDaMemoria, itens: ItemDeMemoria[], podeMudar: boolean) => (
    <section className="c5-campo c5-coluna-c" aria-label={escopo === 'empresa' ? 'Da empresa' : 'Só sua'}>
      <span className="c5-rot">
        <b>{escopo === 'empresa' ? 'Da empresa' : 'Só sua'}</b>
        <small>{escopo === 'empresa' ? `Vale para a equipe toda.${podeMudar ? '' : ' Só a gestão muda.'}` : 'Só você vê.'}</small>
      </span>
      {itens.length === 0
        ? <p className="c5-mem-nota">{escopo === 'empresa' ? 'Nada guardado para a empresa ainda.' : 'Nada guardado só para você ainda.'}</p>
        : (
          <div className="c5-mem-lista">
            {itens.map((i) => (editando === i.id
              ? <Formulario key={i.id} item={i} mudou={mudouEnquantoEditava} renovar={renovando} podeEditarEmpresa={podeMudar} aoSalvar={(r) => corrigir(i, r)} aoCancelar={() => setEditando(null)} />
              : <ItemDaMemoria key={i.id} i={i} foraDoBloco={fora.has(i.id)} podeMudar={podeMudar} aoCorrigir={() => { setMudouEnquantoEditava(false); setRenovando(false); setEditando(i.id) }} aoRenovar={() => { setMudouEnquantoEditava(false); setRenovando(true); setEditando(i.id) }} aoArquivar={() => void mudar(() => copilotoApi.arquivarNaMemoria(i.id), 'Arquivado: deixo de ler a partir da próxima conversa nova')} aoApagar={() => setApagando(i)} />))}
          </div>
        )}
    </section>
  )

  return (
    <>
      <h3>Memória</h3>
      <p className="c5-apoio">O que eu leio no começo de cada conversa nova. Corrija, arquive ou apague o que não vale mais. O jeito de responder fica em Personalização.</p>
      {erro && <div className="c5-faixa c5-erro-f" role="alert"><IconeC5 nome="fechar" tamanho={16} /><span>{erro}</span></div>}
      {!m && !erro && <div className="c5-esqueleto"><div className="c5-esq-l" style={{ width: '80%' }} /><div className="c5-esq-l" style={{ width: '60%' }} /></div>}
      {m && (
        <>
          {fora.size > 0 && <Alerta>{`${fora.size} ${fora.size === 1 ? 'item não coube' : 'itens não couberam'} no começo das conversas. Encurte ou arquive o que não vale mais.`}</Alerta>}
          {m.instrucoesCortadas && <Alerta>As instruções da Base de conhecimento passam do limite: leio só o começo delas. Encurte-as na Base de conhecimento.</Alerta>}
          {!m.instrucoesLidas && <Alerta>Não deu para ler as instruções da Base de conhecimento agora. Abra esta tela de novo em instantes.</Alerta>}
          {pct !== null && (
            <div className="c5-campo">
              <span className="c5-rot"><b>Espaço usado</b><small>Quanto do começo de cada conversa nova a memória e as instruções da empresa ocupam.</small></span>
              <span className="c5-num">{pct}%</span>
            </div>
          )}
          {editando === 'novo'
            ? <Formulario item={null} podeEditarEmpresa={m.podeEditarEmpresa} aoSalvar={criar} aoCancelar={() => setEditando(null)} />
            : <div><button type="button" className="c5-bt-sec" onClick={() => setEditando('novo')}><IconeC5 nome="nova" tamanho={16} />Adicionar</button></div>}
          <TravasDaEmpresa podeMudar={m.podeEditarEmpresa} />
          {secao('empresa', m.empresa, m.podeEditarEmpresa)}
          {secao('pessoa', m.pessoa, true)}
        </>
      )}
      <ConfirmacaoC5
        aberta={Boolean(apagando)}
        titulo="Apagar da memória?"
        texto={TEXTO_DE_APAGAR}
        botao="Apagar de vez"
        perigo
        aoFechar={() => setApagando(null)}
        aoConfirmar={() => { const alvo = apagando; if (alvo) void mudar(() => copilotoApi.apagarDaMemoria(alvo.id), 'Apagado da memória') }}
      />
    </>
  )
}
