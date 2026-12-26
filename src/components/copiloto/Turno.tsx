// ─── Um pedido e o que o Copiloto fez (visual v5) ────────────────────────────
//
// O pedido (balão à direita, com Copiar e Editar ao passar o mouse), a atividade, os cartões de decisão
// (quando a decisão está encaixada na caixa de pedido, aqui fica só a linha "Esperando a sua decisão
// na caixa abaixo"), a resposta, o cartão do artefato, os arquivos (PDF, HTML e imagem abrem
// na folha ao lado; todos baixam), o aviso do fim e o rodapé em uma linha: as ações (copiar, útil, não
// útil, ramificar) e o resumo de fontes e consumo, que abre o detalhe. 26/12: o arquivo com prévia sobe
// para antes do texto (`Entregas.tsx`).

import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import type { DecisaoDaPessoa, DetalheDaAvaliacao, NotaDaResposta } from './api'
import { Atividade } from './Atividade'
import { BotaoDasFontes } from './PainelDeAtividade'
import { CartaoDeNavegacao } from './Navegacao'
import { BotoesDeAvaliacao, PerguntaDoMotivo } from './Avaliacao'
import { CartaoAprovacao, RevisaoEmLote } from './CartaoAprovacao'
import { CartaoPerguntas, type RespostaDoCartao } from './CartaoPerguntas'
import { SEQ_SAINDO } from './saindo'
import { separarResposta, textoAoVivo, textoDoRebaixamento, type TurnoNaTela } from './estado'
import { fontesNoResumo, OrigemDosNumeros } from './Origem'
import { CartaoDaEntrega, MoldeDaEntrega, saidasEmEscrita, separarEntregas } from './Entregas'
import { AnexoEmMiniatura } from './AnexoEmMiniatura'
import { ArquivosDaConversa, ArquivosDoTurno } from './NomeDeArquivo'
import { resumoDaInternet } from './atividadeWeb'
import { PaginasDaResposta } from './PaginaPublicada'
import { ParteDaResposta } from './ParteDaResposta'
import { partesDaResposta } from './partesDaResposta'
import { CartaoDoFormulario, type ChamarDoFormulario } from './Formulario'
import { codigosDasFontes, fontesPorCodigo } from './fontes'
import { FontesDoTurno } from './SeloDeFonte'
import type { EstadoDaPrevia } from './previas'
import { CartaoDeArtefato, MontandoArtefato } from './Artefatos'
import { CartaoDoDocumento } from './CartaoDoDocumento'
import type { DocumentoNaTela } from './documentos'
import type { Artefato } from './leitorDeArtefatos'
import { BlocoNaResposta, PlantaDoBloco } from './blocos/Blocos'
import { Desenho } from './blocos/Desenho'
import { useDesenhosDaConversa } from './blocos/desenhos'
import { mensagemEmTexto } from './blocos/texto'
import { tamanhoLegivel } from './anexosNaCaixa'
import { GLIFO_DO_ARQUIVO, NOME_DO_VISUALIZADOR, visualizadorDoArquivo, type ArquivoDoCopiloto } from './arquivosGerados'
import { IconeC5 } from './IconesDoCopiloto'
import { ImagemNaConversa, quadrosDoTurno } from './ImagensDoTurno'
import { IconeLapis, IconeRamo, Marca } from './Marca'
import { avisar } from './avisos'
import { useAvaliacao } from './useAvaliacao'
import { pctLegivel, textoDoConsumo } from './consumo'
import { ConversasAntigas, MemoriaDaConversa } from './MemoriaNaConversa'
import { EntregaRevisadaNaTela, FaixaNaoComecou, PontoDaConversa } from './Continuidade'
import { PendenciasDaRotina, SeloDaRotina } from './PendenciasDaRotina'

export interface AcoesDoTurno {
  decidir: (acaoId: string, d: DecisaoDaPessoa) => Promise<void>
  /** Busca de novo a prévia de uma ação aberta. */
  buscarPrevia?: (acaoId: string) => void
  responder: (perguntaId: string, r: RespostaDoCartao) => Promise<void>
  /** Rejeita quando não gravou (a tela só agradece depois de gravar). */
  avaliar: (seq: number, nota: NotaDaResposta, detalhe?: DetalheDaAvaliacao) => Promise<void>
  /** Refaz o mesmo pedido (o "Tentar de novo" do erro); `anexos`: os que foram com o pedido (o "não começou" os leva de volta). */
  repetir: (pedido: string, anexos?: string[], opcoes?: { avancado?: boolean }) => void
  /** Há decisão aberta na conversa (cartão ou pergunta): um pedido novo viraria resposta a ela. */
  cartaoAberto?: boolean
  /** O botão de um bloco de ações: manda o pedido, ou o deixa na caixa para a pessoa ler antes. */
  pedirDoBloco?: (pedido: string) => void
  abrirArtefato: (a: Artefato) => void
  versaoDoArtefato: (a: Artefato) => number
  baixarArquivo?: (id: string, nome: string) => Promise<void>
  /** O conteúdo do arquivo gerado (do cache da conversa): a miniatura da imagem na conversa (23/12). */
  obterArquivo?: (id: string) => Promise<Blob>
  /** Deixa um pedido na caixa para a pessoa completar ("Trocar o texto" da imagem). */
  porNaCaixa?: (pedido: string) => void
  /** Abre o arquivo gerado na folha ao lado (só os que têm visualizador: PDF, HTML, imagem). */
  abrirArquivo?: (a: ArquivoDoCopiloto) => void
  /** Abre ou fecha o painel de atividade deste pedido (21/12). */
  abrirAtividade?: (seq: number, etapa?: string) => void
  /** O detalhe da etapa começa a vir antes do clique (o mouse em cima). */
  adiantarEtapa?: (id: string, pronta: boolean) => void
  /** Onda 6, §4: abre o documento em blocos na folha ao lado. */
  abrirDocumento?: (d: DocumentoNaTela) => void
  /** Visual v5: editar o pedido e começar uma nova versão da conversa daqui. */
  editar?: (seq: number, texto: string) => void
  /** Visual v5: abrir uma conversa nova com tudo até este turno. */
  ramificar?: (seq: number) => void
  /** Onda 3, §4.1: abrir uma conversa antiga que a busca leu. */
  abrirConversa?: (id: string) => void
  /** Onda 5, §4: o pedido parou no limite de consultas ou de tempo; a tarefa continua de onde parou, depois de confirmar o custo. */
  continuarComoTarefa?: () => void
  /** Onda 5, §8.1: a chamada do cartão de um formulário aberto, pela rota do gateway. */
  chamarDoFormulario?: ChamarDoFormulario
}

/** Onda 3, §2.8: o pedido do Retomar, depois de uma espera vencida. */
export const PEDIDO_DE_RETOMAR = 'Continue de onde parou.'

/** Verdadeiro só depois de `ms` seguidos com `ativo` ligado (evita piscar um aviso que some logo). */
function useDepoisDe(ativo: boolean, ms: number) {
  const [passou, setPassou] = useState(false)
  useEffect(() => {
    if (!ativo) { setPassou(false); return }
    const t = window.setTimeout(() => setPassou(true), ms)
    return () => window.clearTimeout(t)
  }, [ativo, ms])
  return ativo && passou
}
/** Quanto o texto fica pronto antes de a tela dizer que está conferindo os valores. */
const ESPERA_DO_CONFERINDO_MS = 600

export function LinhaAguarda() {
  return <div className="c5-aguarda c5-entra"><Marca estado="espera" tamanho={14} /><span>Esperando a sua decisão na caixa abaixo</span><IconeC5 nome="chev" className="c5-seta-baixo" /></div>
}

/** Onda 4, §5: só para evento antigo, sem `guardado`; o gateway decide pelo teto configurado e pela cópia real. */
const MAIOR_ARQUIVO_GUARDADO = 10 * 1024 * 1024

/** A imagem gerada aparece na conversa (23/12): até este tamanho a miniatura carrega sozinha; acima, só o cartão. */
const MAIOR_MINIATURA = 8 * 1024 * 1024

function MiniaturaDaImagem({ a, obter, aoAbrir }: { a: ArquivoDoCopiloto; obter: (id: string) => Promise<Blob>; aoAbrir?: (a: ArquivoDoCopiloto) => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [falhou, setFalhou] = useState(false)
  useEffect(() => {
    let vivo = true
    let criada: string | null = null
    obter(a.id).then((blob) => {
      if (!vivo) return
      criada = URL.createObjectURL(blob)
      setUrl(criada)
    }, () => { if (vivo) setFalhou(true) })
    return () => { vivo = false; if (criada) URL.revokeObjectURL(criada) }
  }, [a.id, obter])
  if (falhou) return null
  const img = url ? <img src={url} alt={`Imagem gerada: ${a.nome}`} /> : <span className="c5-miniatura-carregando" aria-hidden />
  return aoAbrir
    ? <button type="button" className="c5-miniatura" onClick={() => aoAbrir(a)} aria-label={`Ampliar ${a.nome}`}>{img}</button>
    : <span className="c5-miniatura">{img}</span>
}

function ArquivoGerado({ a, aberto, versao, aoAbrir, aoBaixar, obter }: { a: ArquivoDoCopiloto; aberto: boolean; versao?: { versao: number; de: number }; aoAbrir?: (a: ArquivoDoCopiloto) => void; aoBaixar?: (id: string, nome: string) => Promise<void>; obter?: (id: string) => Promise<Blob> }) {
  const [estado, setEstado] = useState<'parado' | 'baixando' | 'erro'>('parado')
  const visor = visualizadorDoArquivo(a.tipo, a.nome)
  const comMiniatura = visor?.tipo === 'imagem' && obter && a.tamanho <= MAIOR_MINIATURA
  const baixar = () => {
    if (!aoBaixar || estado === 'baixando') return
    setEstado('baixando')
    aoBaixar(a.id, a.nome).then(() => setEstado('parado'), () => setEstado('erro'))
  }
  const info = (
    <>
      <span className="c5-glifo"><IconeC5 nome={GLIFO_DO_ARQUIVO[visor?.tipo ?? 'outro']} tamanho={20} /></span>
      <span className="c5-txt"><b title={a.nome}>{a.nome}</b><small style={estado === 'erro' ? { color: 'var(--danger)' } : undefined}>{estado === 'erro' ? 'Não consegui baixar' : estado === 'baixando' ? 'Baixando…' : `${visor ? NOME_DO_VISUALIZADOR[visor.tipo] : 'Arquivo gerado'} · ${tamanhoLegivel(a.tamanho)}${versao && versao.de > 1 ? ` · versão ${versao.versao} de ${versao.de}` : ''}`}</small>{(a.guardado === false || (a.guardado === undefined && a.tamanho > MAIOR_ARQUIVO_GUARDADO)) && <small className="c5-arq-nota">Este arquivo não fica guardado para a conversa continuar.</small>}</span>
    </>
  )
  return (
    <li className={cn('c5-arquivo', aberto && 'c5-aberto', comMiniatura && 'c5-arquivo-imagem')}>
      {comMiniatura && <MiniaturaDaImagem a={a} obter={obter} aoAbrir={aoAbrir} />}
      {visor && aoAbrir
        ? <button type="button" className="c5-arquivo-abrir" onClick={() => aoAbrir(a)} aria-pressed={aberto} aria-label={`Abrir ${a.nome} na folha ao lado`}>{info}</button>
        : info}
      {visor && aoAbrir ? (
        <>
          <button type="button" className="c5-bt-sec" onClick={() => aoAbrir(a)} aria-label={`Abrir ${a.nome}`}>Abrir</button>
          <button type="button" className="c5-icbt" onClick={baixar} disabled={!aoBaixar || estado === 'baixando'} aria-label={estado === 'erro' ? `Tentar baixar ${a.nome} de novo` : `Baixar ${a.nome}`} title="Baixar">
            {estado === 'baixando' ? <Marca estado="vivo" tamanho={16} /> : <IconeC5 nome="baixar" tamanho={16} />}
          </button>
        </>
      ) : (
        <button type="button" className="c5-bt-sec" onClick={baixar} disabled={!aoBaixar || estado === 'baixando'}>
          {estado === 'baixando' ? <Marca estado="vivo" tamanho={16} /> : <IconeC5 nome="baixar" tamanho={16} />}{estado === 'erro' ? 'Tentar de novo' : estado === 'baixando' ? 'Baixando' : 'Baixar'}
        </button>
      )}
    </li>
  )
}

/** Visual v5: as versões deste pedido (‹ 1/2 ›); cada versão é uma conversa. */
export interface VersoesDoPedido { atual: number; total: number; aoIr: (indice: number) => void }

function NavegacaoDeVersoes({ v }: { v: VersoesDoPedido }) {
  const primeira = v.atual === 0
  const ultima = v.atual === v.total - 1
  return (
    <span className="c5-versoes-ped" aria-label={`Versão ${v.atual + 1} de ${v.total}`}>
      <button type="button" className="c5-icbt" aria-label="Versão anterior" disabled={primeira} style={primeira ? { opacity: 0.35 } : undefined} onClick={() => v.aoIr(v.atual - 1)}><span style={{ display: 'inline-grid', transform: 'rotate(90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
      <span className="c5-num">{v.atual + 1}/{v.total}</span>
      <button type="button" className="c5-icbt" aria-label="Próxima versão" disabled={ultima} style={ultima ? { opacity: 0.35 } : undefined} onClick={() => v.aoIr(v.atual + 1)}><span style={{ display: 'inline-grid', transform: 'rotate(-90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
    </span>
  )
}

function Pedido({ t, aoEditar, versoes }: { t: TurnoNaTela; aoEditar?: (texto: string) => void; versoes?: VersoesDoPedido }) {
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState(t.pedido)
  const enviar = () => { const v = rascunho.trim(); if (!v) return; setEditando(false); if (v !== t.pedido) aoEditar?.(v) }
  const copiar = () => navigator.clipboard?.writeText(t.pedido).then(() => avisar('Copiado'), () => {})
  return (
    <div className="c5-pedido c5-entra">
      {t.anexos.length > 0 && (
        // Todo anexo é uma miniatura: com a prévia enquanto esta tela está aberta, e sempre com o tipo e o nome.
        <div className="c5-anexos" role="list" aria-label="Arquivos anexados ao pedido">
          {t.anexos.map((a) => <AnexoEmMiniatura key={a.id || a.nome} chave={a.id || a.nome} nome={a.nome} tamanho={a.tamanho} />)}
        </div>
      )}
      {editando ? (
        <div className="c5-edicao c5-entra">
          <textarea
            autoFocus
            rows={Math.min(8, Math.max(1, Math.ceil(rascunho.length / 60)))}
            aria-label="Editar o pedido"
            value={rascunho}
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            onChange={(e) => setRascunho(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() }
              if (e.key === 'Escape') { e.preventDefault(); setEditando(false); setRascunho(t.pedido) }
            }}
          />
          <div className="c5-pe"><small>Uma nova versão da conversa começa daqui.</small><button type="button" className="c5-bt-sec" onClick={() => { setEditando(false); setRascunho(t.pedido) }}>Cancelar</button><button type="button" className="c5-bt-pri" onClick={enviar}>Enviar</button></div>
        </div>
      ) : (
        <>
          <div className="c5-balao">{t.pedido}</div>
          <div className="c5-linha-ped">
            {versoes && versoes.total > 1 && <NavegacaoDeVersoes v={versoes} />}
            <span className="c5-acoes-ped">
              <button type="button" className="c5-icbt" onClick={copiar} aria-label="Copiar o pedido" title="Copiar"><IconeC5 nome="copiar" tamanho={16} /></button>
              {aoEditar && <button type="button" className="c5-icbt" onClick={() => { setRascunho(t.pedido); setEditando(true) }} aria-label="Editar e reenviar" title="Editar e reenviar"><IconeLapis /></button>}
            </span>
          </div>
        </>
      )}
    </div>
  )
}

export function Turno({ t, ultimo, aoVivoDesde, avaliacoes, acoes, artefatoAberto = null, arquivoAberto = null, documentos, documentoAberto = null, atividadeAberta = false, encaixado = false, versoes, previas = {}, versoesDosArquivos = {}, guarda, leuDeFora }: {
  t: TurnoNaTela
  /** 26/12: o que foi lido de fora nesta conversa; aparece no cartão de aprovação, e não mais no topo. */
  leuDeFora?: string[]
  /** Onde fica, neste navegador, o que a pessoa mexeu nas respostas (`guardaDaConversa`). */
  guarda?: string
  /** Onda 4, §5: a versão de cada arquivo da conversa, pelo id ("versão 2 de 3"). */
  versoesDosArquivos?: Record<string, { versao: number; de: number }>
  versoes?: VersoesDoPedido
  artefatoAberto?: { chave: string; seq: number } | null
  /** O id do arquivo gerado que está aberto na folha. */
  arquivoAberto?: string | null
  /** Onda 6, §4: os documentos em blocos da conversa (cada cartão fica no turno em que o documento nasceu) e o que está aberto na folha. */
  documentos?: DocumentoNaTela[]
  documentoAberto?: string | null
  /** O painel de atividade deste pedido está aberto. */
  atividadeAberta?: boolean
  compacto?: boolean
  ultimo: boolean
  aoVivoDesde: number
  avaliacoes: Record<number, NotaDaResposta>
  acoes: AcoesDoTurno
  /** A decisão aberta deste turno está encaixada na caixa de pedido. */
  encaixado?: boolean
  /** As prévias das ações, pelo id (a que foi vista fica para a linha decidida). */
  previas?: Record<string, EstadoDaPrevia>
}) {
  const { trilha, resposta, revisando } = separarResposta(t)
  const emAndamento = !t.fim
  const abertas = t.aprovacoes.filter((a) => a.estado === 'aberta')
  const perguntaAberta = t.perguntas.some((p) => !p.respondida)
  const suaVez = emAndamento && (perguntaAberta || abertas.length > 0)
  const emLote = abertas.filter((a) => !a.critica)
  const usarLote = emLote.length >= 3
  const [escolhasDoLote, setEscolhasDoLote] = useState<Record<string, boolean>>({})
  const ultimaResposta = resposta[resposta.length - 1]
  const seqAvaliado = ultimaResposta?.seq ?? 0
  const avaliacao = useAvaliacao(avaliacoes[seqAvaliado], (nota, detalhe) => acoes.avaliar(seqAvaliado, nota, detalhe))
  const copiar = () => {
    const texto = resposta.map(mensagemEmTexto).join('\n\n').trim()
    navigator.clipboard?.writeText(texto).then(() => avisar('Copiado'), () => {})
  }
  // Na reescrita da conferência, a resposta anterior segue na tela até a nova chegar inteira.
  const aoVivo = revisando ? [] : textoAoVivo(t)
  // O desenho que o texto não posicionou entra depois da resposta.
  const postos = new Set(resposta.flatMap((m) => m.blocos?.flatMap((b) => (b.bloco?.tipo === 'desenho' ? [b.bloco.id] : [])) ?? []))
  const soltos = useDesenhosDaConversa().lista.filter((d) => d.turnoSeq === t.seq && !postos.has(d.id))
  // O texto já está escrito e falta a conferência dos números (ela fecha com o evento `conferencia` ou o fim do turno).
  const conferindo = useDepoisDe(emAndamento && !suaVez && resposta.length > 0 && aoVivo.length === 0 && !t.conferencia, ESPERA_DO_CONFERINDO_MS)
  const mostrarAguarda = encaixado && (perguntaAberta || abertas.length > 0)
  // As imagens geradas (23/12): cada uma no seu quadro, antes do texto; a peça final sai da lista de arquivos.
  const { quadros, soltos: arquivosSoltos } = quadrosDoTurno(t.imagens ?? [], t.arquivos)
  // 26/12: o arquivo com prévia sobe para antes do texto; o resto fica na lista do fim.
  const { topo: entregas, resto: arquivosDoFim } = separarEntregas(arquivosSoltos, versoesDosArquivos)
  const entregaNova = ultimo && seqAvaliado >= aoVivoDesde
  // O arquivo que está sendo escrito já ocupa o lugar do cartão; quando chega, o cartão troca de lugar com o molde, sem entrar de novo.
  const daConversa = useContext(ArquivosDaConversa).porNome
  const escrevendo = emAndamento ? saidasEmEscrita(t.itens, t.arquivos, (nome) => daConversa.has(nome.toLowerCase()), 2 - entregas.length) : []
  const comLugar = new Set(t.itens.flatMap((x) => (x.tipo === 'etapa' && x.saida ? [x.saida] : [])))
  const doTurno = useMemo(() => ({ arquivos: t.arquivos, fechado: !emAndamento }), [t.arquivos, emAndamento])
  // 26/12: o rodapé em uma linha; o que não é alerta abre por ela.
  const [peAberto, setPeAberto] = useState(false)
  const nFontes = fontesNoResumo(t)
  // Conferido sem lista de fontes: o rodapé ainda precisa de um jeito de abrir o detalhe.
  const conferiu = t.conferencia?.estado === 'conferida' && t.conferencia.conferidos > 0
  const resumoDoPe = [nFontes ? (nFontes === 1 ? '1 fonte' : `${nFontes} fontes`) : conferiu ? 'números conferidos' : null, t.web ? resumoDaInternet(t.web) : null, t.consumo?.cobrado ? `${pctLegivel(t.consumo.pctDoTurno)} da franquia` : null].filter(Boolean).join(' · ')

  return (
    <FontesDoTurno.Provider value={{ porCodigo: fontesPorCodigo(t.conferencia?.fontes), conhecidos: codigosDasFontes(t.conferencia?.fontes) }}>
    <article className="c5-turno-wrap" aria-label={`Pedido: ${t.pedido}`}>
      <Pedido t={t} versoes={versoes} aoEditar={acoes.editar && t.seq !== SEQ_SAINDO ? (v) => acoes.editar!(t.seq, v) : undefined} />
      <div className="c5-turno c5-entra">
        {t.rotina && <SeloDaRotina />}
        {t.ponto && <PontoDaConversa p={t.ponto} />}
        {!t.naoComecou && <Atividade plano={t.plano} trilha={trilha} emAndamento={emAndamento} suaVez={suaVez} inicioEm={t.inicioEm} fimEm={t.fimEm} motivoDoFim={t.fim?.motivo ?? null} aoVivo={ultimo} recusadas={t.aprovacoes.filter((a) => a.estado === 'recusada' && !a.naoFeita).length} web={t.web} letras={resposta.reduce((a, m) => a + m.texto.length, 0) + aoVivo.reduce((a, v) => a + v.texto.length, 0)} conferindo={conferindo} aoAbrirInternet={() => acoes.abrirAtividade?.(t.seq)} aoAbrirEtapa={acoes.abrirAtividade ? (id) => acoes.abrirAtividade?.(t.seq, id) : undefined} aoAdiantarEtapa={acoes.adiantarEtapa} />}
        {t.naoComecou && <FaixaNaoComecou n={t.naoComecou} podeTentar={ultimo} aoTentar={() => acoes.repetir(t.pedido, t.anexos.map((x) => x.id).filter(Boolean))} />}
        {t.entrega && <EntregaRevisadaNaTela e={t.entrega} emAndamento={emAndamento} />}
        {t.formularios?.map((f) => <CartaoDoFormulario key={f.id} f={f} chamar={acoes.chamarDoFormulario} />)}
        {t.ajustes?.map((a) => <div key={a.seq} className="c5-fim-turno c5-ajuste"><IconeC5 nome="enviar" tamanho={14} /><span>Você ajustou no meio do trabalho: “<bdi>{a.texto}</bdi>”</span></div>)}

        {t.perguntas.filter((p) => p.respondida || !encaixado).map((p) => <CartaoPerguntas key={p.id} p={p} aoResponder={(r) => acoes.responder(p.id, r)} />)}
        {!encaixado && usarLote && <RevisaoEmLote leuDeFora={leuDeFora} abertas={emLote} previas={previas} escolhas={escolhasDoLote} aoEscolher={(m) => setEscolhasDoLote((e) => ({ ...e, ...m }))} aoBuscarPrevia={(id) => acoes.buscarPrevia?.(id)} aoDecidir={acoes.decidir} />}
        {t.aprovacoes
          .filter((a) => a.estado !== 'aberta' || (!encaixado && !(usarLote && !a.critica)))
          .map((a) => <CartaoAprovacao key={a.acaoId} a={a} leuDeFora={leuDeFora} previa={previas[a.acaoId]} aoBuscarPrevia={() => acoes.buscarPrevia?.(a.acaoId)} aoDecidir={(d) => acoes.decidir(a.acaoId, d)} aoPedir={(pedido) => acoes.repetir(pedido, undefined, { avancado: true })} desfazerBloqueado={acoes.cartaoAberto} />)}
        {mostrarAguarda && <LinhaAguarda />}

        {quadros.length > 0 && (
          <div className="c5-img-quadros">
            {quadros.map((q) => <ImagemNaConversa key={q.chave} q={q} emAndamento={emAndamento} acoes={{ obter: acoes.obterArquivo, baixar: acoes.baixarArquivo, pedir: acoes.pedirDoBloco, porNaCaixa: acoes.porNaCaixa }} />)}
          </div>
        )}

        {(entregas.length > 0 || escrevendo.length > 0) && (
          <div className="c5-entregas">
            {entregas.map((a) => <CartaoDaEntrega key={a.id} a={a} aberto={arquivoAberto === a.id} versao={versoesDosArquivos[a.id]} nova={entregaNova && !comLugar.has(a.nome)} aoAbrir={acoes.abrirArquivo} aoBaixar={acoes.baixarArquivo} obter={acoes.obterArquivo} />)}
            {escrevendo.map((nome) => <MoldeDaEntrega key={nome} nome={nome} />)}
          </div>
        )}

        <ArquivosDoTurno.Provider value={doTurno}>
        {partesDaResposta(resposta, aoVivo).map((p) => (
          <ParteDaResposta key={p.chave} parte={p} desenhada={t.desenhada} nova={(p.mensagem?.seq ?? 0) >= aoVivoDesde} guarda={guarda && `${guarda}${t.seq}|`} aoPedir={acoes.pedirDoBloco} desenhar={(sg, chave) => {
            if (sg.tipo === 'bloco') return <BlocoNaResposta key={chave} b={sg.bloco} conferir={sg.conferir} aoPedir={acoes.pedirDoBloco} />
            // O cartão do artefato e o bloco só aparecem com a mensagem gravada; até lá, a planta deles.
            if (sg.tipo === 'montando_bloco') return <PlantaDoBloco key={chave} visual={sg.visual} />
            if (sg.tipo !== 'artefato' || !p.mensagem) return <MontandoArtefato key={chave} />
            const a = sg.artefato
            return <CartaoDeArtefato key={chave} a={a} versao={acoes.versaoDoArtefato(a)} aberto={artefatoAberto?.chave === a.chave && artefatoAberto.seq === a.seq} aoAbrir={() => acoes.abrirArtefato(a)} />
          }} />
        ))}
        </ArquivosDoTurno.Provider>

        {t.fim && <PaginasDaResposta texto={resposta.map((m) => m.texto).join('\n')} />}

        {(t.navegacoes ?? []).map((n) => <CartaoDeNavegacao key={n.usoId} n={n} />)}
        {t.web && !emAndamento && !ultimaResposta && <BotaoDasFontes a={t.web} aberta={atividadeAberta} aoAbrir={() => acoes.abrirAtividade?.(t.seq)} />}

        {(resposta.length > 0 || t.fim) && soltos.map((d) => <Desenho key={d.id} id={d.id} />)}

        {documentos?.filter((d) => d.turnoSeq === t.seq).map((d) => <CartaoDoDocumento key={d.documentoId} d={d} aberto={documentoAberto === d.documentoId} aoAbrir={() => acoes.abrirDocumento?.(d)} />)}

        {emAndamento && t.tentando !== undefined && <div role="status" className="c5-fim-turno"><Marca estado="vivo" tamanho={14} />Tentando de novo…</div>}

        {arquivosDoFim.length > 0 && (
          <ul className="c5-arquivos" aria-label="Arquivos para baixar">
            {arquivosDoFim.map((a) => <ArquivoGerado key={a.id} a={a} aberto={arquivoAberto === a.id} versao={versoesDosArquivos[a.id]} aoAbrir={acoes.abrirArquivo} aoBaixar={acoes.baixarArquivo} obter={acoes.obterArquivo} />)}
          </ul>
        )}

        {t.pendencias && <PendenciasDaRotina ids={t.pendencias.map((x) => x.id)} />}

        {t.propostas.map((p) => (
          <div key={p.id} className="c5-fim-turno"><IconeC5 nome="conferido" tamanho={14} />Propus para a memória da conta: “{p.texto}”. A gestão decide em Esperando você.</div>
        ))}

        {t.memorias?.map((m) => <MemoriaDaConversa key={m.seq} m={m} />)}
        {t.conversasAntigas && t.conversasAntigas.length > 0 && <ConversasAntigas itens={t.conversasAntigas} aoAbrir={acoes.abrirConversa} />}

        {t.rebaixado && <div className="c5-fim-turno"><IconeC5 nome="n-rapido" tamanho={14} />{textoDoRebaixamento(t.rebaixado)}</div>}

        {t.esperaVencida && (
          <div role="status" className="c5-faixa">
            <IconeC5 nome="espera" tamanho={16} />
            <span>Esta espera venceu sem resposta. Nada foi feito.</span>
            {ultimo && <button type="button" className="c5-bt-sec c5-acao" onClick={() => acoes.repetir(PEDIDO_DE_RETOMAR)}>Retomar</button>}
          </div>
        )}

        {t.fim?.aviso && (
          <div role="status" className="c5-faixa c5-erro-f">
            <IconeC5 nome="fechar" tamanho={16} />
            <span>{t.fim.aviso}</span>
            {ultimo && (
              <span className="c5-acao" style={{ display: 'flex', gap: 6 }}>
                {t.fim.freio && acoes.continuarComoTarefa
                  ? <button type="button" className="c5-bt-sec" onClick={acoes.continuarComoTarefa}>Continuar como tarefa</button>
                  : <button type="button" className="c5-bt-sec" onClick={() => acoes.repetir(t.pedido)}>Tentar de novo</button>}
                {!t.fim.freio && <Link to="/support?novo=1" className="c5-lnk">Abrir chamado</Link>}
              </span>
            )}
          </div>
        )}

        {!emAndamento && ultimaResposta && (
          <OrigemDosNumeros t={t} parte="alertas" />
        )}
        {!emAndamento && ultimaResposta && (
          <div className={cn('c5-base c5-pe', !ultimo && 'c5-base-oculta')}>
            <span className="c5-acoes" role="group" aria-label="Ações da resposta">
              <button type="button" className="c5-icbt" onClick={copiar} aria-label="Copiar resposta" title="Copiar"><IconeC5 nome="copiar" tamanho={16} /></button>
              <BotoesDeAvaliacao av={avaliacao} />
              {acoes.ramificar && <button type="button" className="c5-icbt" onClick={() => acoes.ramificar!(t.seq)} aria-label="Ramificar daqui" title="Ramificar a conversa daqui"><IconeRamo /></button>}
            </span>
            {resumoDoPe && <button type="button" className="c5-pe-resumo" aria-expanded={peAberto} onClick={() => setPeAberto((x) => !x)} title="De onde veio e quanto usou"><bdi>{resumoDoPe}</bdi><IconeC5 nome="chev" tamanho={14} /></button>}
          </div>
        )}
        {!emAndamento && ultimaResposta && peAberto && (
          <div className="c5-pe-det c5-entra">
            <OrigemDosNumeros t={t} parte="detalhe" />
            {t.web && <BotaoDasFontes a={t.web} aberta={atividadeAberta} aoAbrir={() => acoes.abrirAtividade?.(t.seq)} />}
            {textoDoConsumo(t.consumo) && <p className="c5-consumo">{textoDoConsumo(t.consumo)}</p>}
          </div>
        )}
        {!emAndamento && !ultimaResposta && textoDoConsumo(t.consumo) && <p className="c5-consumo">{textoDoConsumo(t.consumo)}</p>}
        {avaliacao.perguntando && <PerguntaDoMotivo av={avaliacao} />}
      </div>
    </article>
    </FontesDoTurno.Provider>
  )
}
