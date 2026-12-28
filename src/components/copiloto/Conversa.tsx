// ─── A conversa com o Copiloto (visual v5) ───────────────────────────────────
//
// Usada na página /copilot e no painel/gaveta. A conversa nasce no primeiro pedido; tudo o que aparece
// sai da trilha gravada no gateway. Visual v5: a decisão pendente (pergunta ou aprovação) fica encaixada
// no topo da caixa de pedido, num bloco só; escrever na caixa nessa hora responde a pergunta ou recusa a
// ação dizendo o que fazer de diferente. A folha do artefato fica ao lado (ou por cima, quando estreito);
// os arquivos gerados (PDF, HTML, imagem) abrem na mesma folha, um de cada vez.

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { esquecerMiniatura, fazerMiniatura, ligarAoId } from './miniaturaDoAnexo'
import { ArquivosDaConversa, mapaDeArquivos } from './NomeDeArquivo'
import { Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useCobrancaOculta } from '@/hooks/useCobrancaOculta'
import { homeApi } from '@/services/api'
import { cn } from '@/lib/utils'
import { copilotoApi, ErroDoCopiloto, type ExtrasDoPedido, type ItemDaFila, type ModoDaConversa, type NivelDaConversa, type PedidoAceito } from './api'
import { AVISO_DE_ERRO, CaixaDePedido, type ModosDoPedido, type PedidoNaFila } from './CaixaDePedido'
import { primeiroEspaco, type Mencao } from './comandos'
import { contarUso, dicaJaVista, marcarDicaVista, tarefasDoMomento } from './comecoPessoal'
import { lerPadroes } from './padroes'
import { ANEXOS_POR_PEDIDO, problemaDoArquivo, type AnexoNaCaixa } from './anexosNaCaixa'
import { Cabecalho, type CabecalhoDaConversa } from './Cabecalho'
import { MenuC5 } from './Camada'
import { IndicadorDaFranquia, PilulaDoModo, PilulaDoNivel } from './Controles'
import { aquecerCopiloto } from './aquecer'
import { DesenhosDaConversa, useDesenhos } from './blocos/desenhos'
import { AnunciosDaConversa } from './AnunciosDaConversa'
import { ComSaida } from './saida'
import { ESPERA_DO_TURNO_MS, turnoSaindo, useCaixaQueDesce, type PedidoSaindo } from './saindo'
import { acoesAbertas, arquivosDaConversa, conversaEmMarkdown, esperandoVoce, internetViva, separarResposta, turnoDaMensagem } from './estado'
import { MODOS, NIVEIS } from './opcoes'
import { FolhaDoArquivo, FolhaDoArtefato } from './Artefatos'
import { pedidoDePublicar, situacaoDoArquivo, type Publicacao } from './publicar'
import { isAdminTier } from '@/lib/roleHelpers'
import type { TrechoDoPedido } from './FolhaDoDocumento'
import type { DocumentoNaTela } from './documentos'
import { baixarBlob, cacheDeArquivos, NOME_DO_VISUALIZADOR, visualizadorDoArquivo, type ArquivoDoCopiloto } from './arquivosGerados'
import { artefatosDaConversa, NOME_DO_TIPO, type Artefato } from './leitorDeArtefatos'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { PEDIDO_DE_RETOMAR, Turno, type AcoesDoTurno } from './Turno'
import { ConfirmarTarefa } from './Tarefa'
import { PainelDeAmbiente } from './PainelDeAmbiente'
import { PainelDeAtividade } from './PainelDeAtividade'
import { adiantarDetalhe } from './detalhesDasEtapas'
import { NavegacaoDaConversa } from './Navegacao'
import { useSeguirResposta } from './seguirResposta'
import { agoraNaInternet, atividadeAbreSozinha, guardarAtividadeSozinha } from './atividadeWeb'
import { emCurso } from './emCurso'
import { LinhaDoNavegador, PainelDoNavegador, usouONavegadorAgora, useNavegadorAoVivo } from './PainelDoNavegador'
import { usePrevias } from './previas'
import { avisoAntesDeEnviar, useFranquia } from './consumo'
import { useConversa } from './useConversa'
import { CartaoAprovacao, RevisaoEmLote } from './CartaoAprovacao'
import { CartaoPerguntas } from './CartaoPerguntas'
import { IconeC5 } from './IconesDoCopiloto'
import { IconeRamo, Marca } from './Marca'
import { avisar } from './avisos'
import { apagarRascunhos, gravarRascunho, lerRascunho } from './rascunhos'
import { guardaDaConversa } from './interface/guardado'
import './v5.css'
import './v5-app.css'
import './blocos/blocos.css'
import './interface/interface.css'
import './atividade.css'

// Onda 6, §4: a folha do documento traz os gráficos (recharts); só carrega quando a pessoa abre um documento.
const FolhaDoDocumento = lazy(() => import('./FolhaDoDocumento'))

/**
 * Depois do aceite (ou de um "ainda trabalhando" num pedido da fila), a fila espera o turno aparecer na
 * trilha: o aceite e a trilha chegam por conexões diferentes. Se a trilha demorar, ela tenta de novo depois
 * deste tempo, e o gateway diz se ainda está ocupado (sem parar a fila nem mostrar erro).
 */
const ESPERA_DA_FILA_MS = 2_000
/**
 * Onda 5, §2.1: no fim do turno, a aba pede o próximo pedido da fila do servidor. O pequeno atraso deixa a
 * trilha chegar inteira (ao reabrir a conversa ela é relida do começo) e evita pedir no meio de uma sequência de eventos.
 */
const ATRASO_DO_PROXIMO_MS = 400
/** Recusa passageira do `fila/proximo` (muitos pedidos andando, tarefa em andamento): nova tentativa com espera que dobra, até o teto. */
const ESPERA_DA_NOVA_TENTATIVA_MS = 1000
const ESPERA_MAXIMA_MS = 30_000
const MAX_NOVAS_TENTATIVAS = 6
const recusaPassageira = (e: ErroDoCopiloto) => e.status === 429 || e.codigo === 'tarefa_em_andamento' || e.codigo === 'muitos_pedidos' || e.codigo === 'tente_de_novo'

/**
 * A novidade das formas de resposta, uma vez por navegador (L6). É um selo no canto da tela inicial, e o texto abre no
 * clique: a faixa inteira ficava no meio da composição, como mais um cartão (22/12).
 */
function DicaDasFormas() {
  const [vista, setVista] = useState(dicaJaVista)
  const [aberta, setAberta] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  if (vista) return null
  return (
    <>
      <button ref={ref} type="button" className="c5-novidade" aria-haspopup="dialog" aria-expanded={aberta} onClick={() => setAberta((a) => !a)}>Novidade</button>
      <MenuC5 aberto={aberta} aoFechar={() => setAberta(false)} ancora={ref} lado="baixo" alinhar="direita" largura={300} papel="dialog" rotulo="Novidade">
        <div className="c5-novidade-txt">
          <p><b>Respostas com gráficos, metas e listas.</b> Nos gráficos de barras e de rosca, o menu ⋯ mostra os números em tabela.</p>
          <button type="button" className="c5-bt-sec" onClick={() => { marcarDicaVista(); setVista(true); setAberta(false) }}>Entendi</button>
        </div>
      </MenuC5>
    </>
  )
}

const saudacao = (h: number) => (h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite')

/**
 * "Agora na conta": até três números vivos, numa linha entre a saudação e a caixa (o clique vira um pedido pronto). Eram
 * cartões grandes, que ocupavam o centro da tela no lugar da caixa (22/12). A linha guarda a altura dela antes de os
 * números chegarem, para nada pular.
 */
function AgoraNaConta({ aoPedir, paraVoce }: { aoPedir: (t: string) => void; paraVoce: number }) {
  const [n, setN] = useState<{ esperando: number; semDono: number | null; resolvidas: number } | null>(null)
  const [semNumeros, setSemNumeros] = useState(false)
  useEffect(() => {
    let vivo = true
    homeApi.getStats().then((r) => {
      if (!vivo) return
      const s = r.data
      setN({ esperando: s.waitingCount ?? s.queueCount ?? 0, semDono: s.unassignedCount ?? null, resolvidas: s.conversationsResolvedToday ?? 0 })
    }).catch(() => { if (vivo) setSemNumeros(true) })
    return () => { vivo = false }
  }, [])
  // O que espera a pessoa vem primeiro e não depende dos números do atendimento. Número zerado não aparece (L6, 17/12).
  const itens = [
    paraVoce > 0 && <button key="voce" type="button" role="listitem" className="c5-agora-voce" onClick={() => aoPedir('O que está esperando uma decisão minha?')}><b className="c5-num">{paraVoce}</b> {paraVoce === 1 ? 'decisão espera você' : 'decisões esperam você'}</button>,
    n && n.esperando > 0 && <button key="agora" type="button" role="listitem" onClick={() => aoPedir('Quem está esperando atendimento agora?')}><b className="c5-num">{n.esperando}</b> {n.esperando === 1 ? 'conversa esperando resposta' : 'conversas esperando resposta'}{n.semDono ? `, ${n.semDono} sem responsável` : ''}</button>,
    n && n.resolvidas > 0 && <button key="hoje" type="button" role="listitem" onClick={() => aoPedir('Como está o atendimento de hoje?')}><b className="c5-num">{n.resolvidas}</b> {n.resolvidas === 1 ? 'resolvida hoje' : 'resolvidas hoje'}</button>,
  ].filter(Boolean)
  if (n && !itens.length) return <p className="c5-agora c5-agora-calmo">Nada esperando por você agora.</p>
  // Os números não vieram e não há decisão esperando: a linha não guarda lugar à toa.
  if (semNumeros && !itens.length) return null
  return <div className="c5-agora" role="list" aria-label="Agora na conta">{itens}</div>
}

const SEM_DESENHOS: never[] = []

/** O pedido que passa disto abre o painel de atividade sozinho (como o que usa a internet). */
const PEDIDO_LONGO_MS = 10_000
/** Quanto tempo o aviso "o ambiente mudou" fica ao lado do botão dos bastidores. */
const AVISO_DO_AMBIENTE_MS = 4_500

export function Conversa({ conversaId, aoMudarConversa, aoNascer, preparado, aoUsarPreparado, compacto, aoTerminarTurno, cabecalho, titulo, tela, aoTirarTela, aoMudarFolha, paraVoce = 0, aoAbrirConfiguracoes, aoRamificar, origem = null }: {
  conversaId: string | null
  aoMudarConversa: (id: string) => void
  aoNascer?: (id: string) => void
  preparado?: string | null
  aoUsarPreparado?: () => void
  compacto?: boolean
  aoTerminarTurno?: () => void
  cabecalho?: CabecalhoDaConversa
  titulo?: string | null
  /** "Vendo: tela" — a tela do app aberta ao lado vai como contexto do pedido. */
  tela?: string | null
  aoTirarTela?: () => void
  /** A folha do artefato abriu ao lado (a página recolhe a barra de conversas). */
  aoMudarFolha?: (aberta: boolean) => void
  /** Quantas decisões esperam a pessoa (o terceiro número do estado vazio). */
  paraVoce?: number
  aoAbrirConfiguracoes?: (secao?: string) => void
  /** Ramificar: abre uma conversa nova com tudo até um turno (a página troca para ela). */
  aoRamificar?: (novaId: string) => void
  /** Visual v5: de onde esta conversa saiu (a faixa "Ramificada de…" aparece só no ramo). */
  origem?: { id: string; tipo: 'versao' | 'ramo'; titulo: string | null } | null
}) {
  const c = useConversa(conversaId)
  const { user } = useAuth()
  // Quem aquece é a pessoa daquela empresa: trocar de empresa ou de login tem o próprio intervalo.
  const pessoa = user?.id ? `${user.tenantId ?? ''}:${user.id}` : null
  const cobrancaOculta = useCobrancaOculta()
  // Relida a cada minuto e no fim de cada pedido que termina ao vivo (o consumo dele já conta): os turnos da trilha
  // antiga, lidos ao abrir a conversa, não pedem uma leitura cada um.
  const franquia = useFranquia(c.estado.turnos.filter((t) => t.fim && t.seq >= c.aoVivoDesde).length)
  // Onda 5, §2.4: o rascunho desta conversa volta; ele fica só neste navegador e sai no logout e na troca de empresa.
  const [texto, setTexto] = useState(() => lerRascunho(pessoa, conversaId))
  const pessoaAntes = useRef(pessoa)
  useEffect(() => {
    if (pessoaAntes.current === pessoa) return
    pessoaAntes.current = pessoa
    apagarRascunhos()
    setTexto('')
  }, [pessoa])
  useEffect(() => { gravarRascunho(pessoa, conversaId, texto) }, [pessoa, conversaId, texto])
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<ErroDoCopiloto | null>(null)
  const [nivelInicial, setNivelInicial] = useState<NivelDaConversa>(() => lerPadroes().nivel)
  const [modoInicial, setModoInicial] = useState<ModoDaConversa>(() => lerPadroes().modo)
  const [temNovas, setTemNovas] = useState(false)
  // A fila da tela: o envio que está saindo, e o gateway antigo, que recusa um segundo trabalho (409 `ja_trabalhando`).
  // A fila de verdade fica no servidor (`c.estado.fila`).
  const [fila, setFila] = useState<PedidoNaFila[]>([])
  // Pedidos que o servidor aceitou na fila e o evento `fila` ainda não trouxe.
  const [naFilaAgora, setNaFilaAgora] = useState<ItemDaFila[]>([])
  // Os que a pessoa tirou e o evento `fila` ainda não confirmou.
  const [tiradasAgora, setTiradasAgora] = useState<string[]>([])
  // O último envio falhou: a fila espera a pessoa (tentar sozinha repetiria a mesma recusa sem parar).
  const [filaParada, setFilaParada] = useState(false)
  // `texto` nulo: só o tempo libera (o pedido foi recusado, e o turno dele nunca vai aparecer).
  const [filaEsperando, setFilaEsperando] = useState<{ texto: string | null; turnosAntes: number } | null>(null)
  const [mencoes, setMencoes] = useState<Mencao[]>([])
  const [modos, setModos] = useState<ModosDoPedido>({ entrevista: false, profunda: false })
  const [anexos, setAnexos] = useState<AnexoNaCaixa[]>([])
  const [folhaCheia, setFolhaCheia] = useState(false)
  // Visual v5: as versões dos pedidos editados (‹ 1/2 ›). Recarrega quando entra um turno novo.
  const [versoes, setVersoes] = useState<Array<{ seq: number; ids: string[]; atual: number }>>([])
  const nTurnos = c.estado.turnos.length
  useEffect(() => {
    let vivo = true
    if (conversaId) copilotoApi.versoes(conversaId).then((v) => { if (vivo) setVersoes(v) })
    return () => { vivo = false }
  }, [conversaId, nTurnos])
  const proximoAnexo = useRef(1)
  const anexar = (arquivos: File[]) => {
    const vagas = ANEXOS_POR_PEDIDO - anexos.length
    for (const [i, arq] of arquivos.entries()) {
      const chave = `a${proximoAnexo.current++}`
      const problema = i >= vagas ? `Até ${ANEXOS_POR_PEDIDO} arquivos por pedido` : problemaDoArquivo(arq.name, arq.size)
      setAnexos((l) => [...l, { chave, nome: arq.name, tamanho: arq.size, estado: problema ? 'erro' : 'subindo', erro: problema ?? undefined }])
      if (problema) continue
      // A miniatura aparece já na caixa, enquanto o arquivo sobe.
      fazerMiniatura(chave, arq)
      copilotoApi.anexar(arq)
        .then((r) => { ligarAoId(chave, r.id); setAnexos((l) => l.map((a) => (a.chave === chave ? { ...a, estado: 'pronto', id: r.id } : a))) })
        .catch((e: unknown) => setAnexos((l) => l.map((a) => (a.chave === chave ? { ...a, estado: 'erro', erro: e instanceof ErroDoCopiloto ? e.message : 'Não deu para anexar' } : a))))
    }
  }
  const tirarAnexo = (chave: string) => {
    const a = anexos.find((x) => x.chave === chave)
    if (a?.id) void copilotoApi.tirarAnexo(a.id).catch(() => undefined)
    esquecerMiniatura(chave)
    setAnexos((l) => l.filter((x) => x.chave !== chave))
  }
  const proximoDaFila = useRef(1)

  // Enquanto a pessoa escreve (e por dois minutos depois da última tecla), o acesso ao gateway fica pronto: o token dura
  // 25 s, menos que o tempo de escrever um pedido, e o Enter esperava a renovação dele antes de enviar (22/12).
  useEffect(() => {
    if (!texto.trim()) return
    copilotoApi.manterAcesso?.()
    const a = window.setInterval(() => copilotoApi.manterAcesso?.(), 8_000)
    const fim = window.setTimeout(() => window.clearInterval(a), 120_000)
    return () => { window.clearInterval(a); window.clearTimeout(fim) }
  }, [texto])

  const { rolagem, coluna, irParaOFim, aoRolar, recomecar, aoComecarPedido, estado: seguindo } = useSeguirResposta({ ativo: c.trabalhando, aoFicarParaTras: setTemNovas })

  useEffect(() => {
    if (preparado) { setTexto(preparado); aoUsarPreparado?.() }
  }, [preparado, aoUsarPreparado])

  // Abrindo a conversa, a tela vai ao fim. Com o trabalho andando, quem acompanha é o `useSeguirResposta`; quando ele termina,
  // nada pula: a pessoa continua onde estava lendo.
  const aoVivoNaTela = c.estado.ultimoSeq >= c.aoVivoDesde
  useEffect(() => { if (!aoVivoNaTela && seguindo.current.colado) irParaOFim() }, [c.estado.ultimoSeq, aoVivoNaTela, irParaOFim, seguindo])
  useEffect(() => { aoComecarPedido() }, [nTurnos, aoComecarPedido])

  const trabalhavaAntes = useRef(false)
  useEffect(() => {
    if (trabalhavaAntes.current && !c.trabalhando) aoTerminarTurno?.()
    trabalhavaAntes.current = c.trabalhando
  }, [c.trabalhando, aoTerminarTurno])

  // Onda 5, §5.2: a janela do navegador só aparece enquanto há página aberta.
  const turnoDoNavegador = c.estado.turnos[c.estado.turnos.length - 1]
  // O botão do navegador no topo abre o painel mesmo sem página: a pessoa digita o site (18/12).
  const [navegadorManual, setNavegadorManual] = useState(false)
  const navegador = useNavegadorAoVivo(conversaId, usouONavegadorAgora(c.estado) || navegadorManual, Boolean(turnoDoNavegador && !turnoDoNavegador.fim))
  const erroVisivel = erro ?? c.erro
  const ocupado = enviando || c.trabalhando || filaEsperando !== null
  const enviandoAgora = useRef(false)
  // O pedido aparece na conversa no ato do envio; o turno de verdade, quando chega pela trilha, toma o lugar dele.
  const [saindo, setSaindo] = useState<PedidoSaindo | null>(null)
  const provisorio = useMemo(() => (saindo && nTurnos <= saindo.turnosAntes ? turnoSaindo(saindo) : null), [saindo, nTurnos])
  // Enquanto trabalha, o tempo conta desde o envio: o turno de verdade chega depois e faria o contador voltar a zero.
  const [envio, setEnvio] = useState<{ posicao: number; em: string } | null>(null)
  const turnosNaTela = useMemo(() => {
    const reais = c.estado.turnos.map((t, i) => (envio && i === envio.posicao && !t.fim && t.inicioEm > envio.em ? { ...t, inicioEm: envio.em } : t))
    return provisorio ? [...reais, provisorio] : reais
  }, [c.estado.turnos, provisorio, envio])
  const noInicio = !conversaId && turnosNaTela.length === 0
  const refDaCaixa = useRef<HTMLDivElement>(null)
  const marcarPartida = useCaixaQueDesce(refDaCaixa, noInicio)
  useLayoutEffect(() => { if (saindo) { irParaOFim(nTurnos > 0); recomecar() } }, [saindo, irParaOFim, recomecar]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!saindo || enviando) return
    const espera = window.setTimeout(() => setSaindo(null), ESPERA_DO_TURNO_MS)
    return () => window.clearTimeout(espera)
  }, [saindo, enviando])
  // A conversa que este envio acabou de criar, até a página trocar o `conversaId` (a fila usa ela).
  const idRecemCriado = useRef<string | null>(null)
  const textoEmEnvio = useRef('')
  const suaVez = esperandoVoce(c.estado)

  // A decisão pendente do último turno vai para a caixa de pedido (um bloco só).
  const ultimoTurno = c.estado.turnos[c.estado.turnos.length - 1]
  const { previas, buscar: buscarPrevia } = usePrevias(conversaId, acoesAbertas(c.estado))
  // Enquanto as decisões de um lote saem, uma a uma, a revisão continua inteira na caixa.
  const [loteSaindo, setLoteSaindo] = useState<string[] | null>(null)
  // Marcada ou não, por ação do lote: dura quando uma crítica toma a vez e o lote volta.
  const [escolhasDoLote, setEscolhasDoLote] = useState<Record<string, boolean>>({})
  const pendente = useMemo(() => {
    if (!ultimoTurno || ultimoTurno.fim) return null
    if (loteSaindo) return { tipo: 'lote' as const, abertas: ultimoTurno.aprovacoes.filter((a) => loteSaindo.includes(a.acaoId)) }
    const pergunta = ultimoTurno.perguntas.find((p) => !p.respondida)
    if (pergunta) return { tipo: 'pergunta' as const, pergunta }
    const abertas = ultimoTurno.aprovacoes.filter((a) => a.estado === 'aberta')
    if (!abertas.length) return null
    const criticas = abertas.filter((a) => a.critica)
    const emLote = abertas.filter((a) => !a.critica)
    if (criticas.length) return { tipo: 'aprovacao' as const, aprovacao: criticas[0], abertas }
    if (emLote.length >= 3) return { tipo: 'lote' as const, abertas: emLote }
    return { tipo: 'aprovacao' as const, aprovacao: abertas[0], abertas }
  }, [ultimoTurno, loteSaindo])

  const extras = (t: string) => ({ tela, mencoes: mencoes.filter((m) => t.includes(`@${m.nome}`)), ...modos, anexos: anexos.filter((a) => a.estado === 'pronto' && a.id).map((a) => a.id!) })

  // Os envios sem aceite. A resposta pode ter se perdido depois de o gateway começar: tentar de novo o
  // MESMO pedido repete a chave; qualquer diferença é outro envio.
  // `filaId`: o item da fila que saiu neste envio (só ele volta à fila e só ele sai dela).
  const semAceite = useRef(new Map<string, { chave: string; destino: string; texto: string; turnosAntes: number; filaId?: number | string }>())
  const pedirComChave = async (destino: string, t: string, extra: ExtrasDoPedido, filaId?: number | string, nova?: { nivel: NivelDaConversa; modo: ModoDaConversa }): Promise<PedidoAceito> => {
    const envio = JSON.stringify([destino, t, extra])
    const tentativa = { ...(semAceite.current.get(envio) ?? { chave: crypto.randomUUID(), destino, texto: t, turnosAntes: nTurnos }), filaId }
    semAceite.current.set(envio, tentativa)
    const aceito = await copilotoApi.pedir(destino, t, tentativa.chave, extra, nova)
    semAceite.current.delete(envio)
    return aceito
  }
  const esvaziarExtras = () => {
    setMencoes([])
    setModos({ entrevista: false, profunda: false })
    setAnexos([])
  }
  // O aceite se perdeu, mas o pedido apareceu na trilha: ele chegou, e não sobra nada para tentar de novo.
  useEffect(() => {
    if (enviando) return
    for (const [envio, s] of semAceite.current) {
      if (s.destino !== conversaId || !c.estado.turnos.slice(s.turnosAntes).some((t) => t.pedido === s.texto)) continue
      semAceite.current.delete(envio)
      // Anexos, menções e modos são do texto que está na caixa: só saem junto com ele.
      if (texto.trim() === s.texto) {
        setTexto('')
        esvaziarExtras()
      }
      if (s.filaId !== undefined) setFila((f) => f.filter((p) => p.id !== s.filaId))
      setErro(null)
      setFilaParada(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nTurnos, enviando])
  // A versão aberta por uma edição cujo pedido não saiu (a nova tentativa usa a mesma).
  const versaoSemPedido = useRef<{ edicao: string; id: string } | null>(null)

  const irParaANova = (id: string) => { aoNascer?.(id); aoMudarConversa(id) }

  // `anexosDoPedido`: o pedido que volta a ser enviado (o "não começou") leva de novo os arquivos que foram com ele.
  // `tarefa`: o pedido vira uma tarefa, com o teto (%) que a pessoa viu e aceitou (onda 5, §4).
  const enviar = async (pedido = texto, daFila?: PedidoNaFila, anexosDoPedido?: string[], tarefa?: { aceitouPct: number }, avancado?: boolean) => {
    const t = pedido.trim()
    if (!t) return
    // As decisões do lote já estão saindo: o texto espera na caixa.
    if (loteSaindo) return
    // Com uma decisão encaixada, o texto é a resposta (pergunta) ou o "faça diferente" (aprovação).
    if (pendente && conversaId) {
      if (pedido === texto) setTexto('')
      if (pendente.tipo === 'pergunta') {
        const p = pendente.pergunta
        await acoes.responder(p.id, p.entendi.length ? { acao: 'corrigir', texto: t } : { acao: 'responder', respostas: p.perguntas.map((_, i) => (i === 0 ? { escolhas: [], livre: t } : { escolhas: [] })) })
      } else {
        for (const a of pendente.abertas) await acoes.decidir(a.acaoId, { aprovar: false, motivo: t })
      }
      return
    }
    // O mesmo texto que está saindo agora (o segundo Enter leu a caixa antes de ela limpar): ignora.
    if (enviandoAgora.current && t === textoEmEnvio.current) return
    // Um envio já está saindo (a conversa nova ainda nem existe, ou o aceite não voltou): este espera a vez na tela.
    // Com o trabalho em andamento, o pedido vai ao servidor, que o põe na fila (onda 5, §2.1).
    if (enviandoAgora.current) {
      setFila((f) => [...f, { id: proximoDaFila.current++, texto: t }])
      if (pedido === texto) setTexto('')
      return
    }
    // Trava imediata e caixa limpa no ato (bateria de 04/12): com dois Enter numa conversa nova, o texto
    // ficava na caixa até a criação terminar, o segundo Enter ia para a fila e a fila criava outra conversa.
    enviandoAgora.current = true
    textoEmEnvio.current = t
    const turnosAntes = conversaId ? nTurnos : 0
    const limpou = pedido === texto
    if (limpou) setTexto('')
    // Com um trabalho em andamento o pedido vai para a fila do servidor: aí ele aparece na fila, não na conversa.
    if (!c.trabalhando) {
      if (noInicio) marcarPartida()
      const em = new Date().toISOString()
      setEnvio({ posicao: turnosAntes, em })
      setSaindo({ texto: t, em, turnosAntes, anexos: anexosDoPedido ? [] : anexos.filter((a) => a.estado === 'pronto' && a.id).map((a) => ({ id: a.id!, nome: a.nome, tamanho: a.tamanho })) })
    }
    setEnviando(true)
    setErro(null)
    setFilaParada(false)
    c.limparErro()
    const extrasDoEnvio = (x: string): ExtrasDoPedido => ({ ...(anexosDoPedido ? { ...extras(x), anexos: anexosDoPedido } : extras(x)), ...(tarefa ? { tarefa } : {}), ...(avancado ? { profunda: true } : {}) })
    try {
      let aceito: PedidoAceito
      if (conversaId) {
        aceito = await pedirComChave(conversaId, t, extrasDoEnvio(t), daFila?.id)
      } else {
        // A conversa nasce com o primeiro pedido (22/12): a tela escolhe o id, e o gateway a cria com o nível e o modo, numa
        // ida só. Eram três em fila (criar, ajustar o modo, pedir), e a pessoa esperava as três antes de o trabalho começar.
        // Se uma tentativa anterior parou no meio, a conversa pode já existir com o modo e o nível daquela hora: ajusta de
        // novo os dois (404: ela não chegou a nascer, e o pedido a cria agora).
        const anterior = idRecemCriado.current
        idRecemCriado.current ??= crypto.randomUUID()
        if (anterior) await copilotoApi.ajustar(anterior, { modo: modoInicial, nivel: nivelInicial }).catch((e: unknown) => { if (!(e instanceof ErroDoCopiloto && e.status === 404)) throw e })
        try {
          aceito = await pedirComChave(idRecemCriado.current, t, extrasDoEnvio(t), daFila?.id, { nivel: nivelInicial, modo: modoInicial })
        } catch (e) {
          // O gateway de antes desta versão não cria a conversa pelo pedido: vai pelo caminho antigo, de três idas.
          if (!(e instanceof ErroDoCopiloto && e.status === 404)) throw e
          idRecemCriado.current = (await copilotoApi.novaConversa({ nivel: nivelInicial })).id
          if (modoInicial !== 'perguntar') await copilotoApi.ajustar(idRecemCriado.current, { modo: modoInicial })
          aceito = await pedirComChave(idRecemCriado.current, t, extrasDoEnvio(t), daFila?.id)
        }
        irParaANova(idRecemCriado.current)
      }
      // Entrou na fila, atrás de outro trabalho: nenhum turno vai aparecer agora.
      if (aceito.fila) { setSaindo(null); setNaFilaAgora((l) => [...l, { id: aceito.fila!.id, texto: t, criadoEm: '' }]) }
      else setFilaEsperando({ texto: t, turnosAntes })
      // O que está na caixa agora é de outro rascunho: só sai quando o envio foi dele.
      if (!anexosDoPedido) esvaziarExtras()
      irParaOFim(true)
    } catch (e) {
      setSaindo(null)
      // Não enviou: o texto volta para onde estava (a fila ou a caixa), para a pessoa não perder o que escreveu.
      if (daFila) setFila((f) => [daFila, ...f])
      // O custo da tarefa mudou desde que a pessoa o viu: mostra o valor novo e pede a confirmação de novo (sem erro solto).
      if (tarefa && e instanceof ErroDoCopiloto && e.codigo === 'custo_mudou' && e.tarefaPct !== undefined) {
        if (limpou) setTexto((atual) => atual || t)
        setTarefaPedida({ pedido: t, daCaixa: limpou, tetoNovoPct: e.tarefaPct })
        return
      }
      // O gateway ainda trabalha num pedido que a trilha não mostrou: a fila só espera, sem erro.
      if (daFila && e instanceof ErroDoCopiloto && e.codigo === 'ja_trabalhando') {
        setFilaEsperando({ texto: null, turnosAntes })
        return
      }
      // Gateway antigo, que não tem fila: o pedido espera o trabalho acabar na fila da tela, sem erro.
      if (conversaId && c.trabalhando && e instanceof ErroDoCopiloto && e.codigo === 'ja_trabalhando') {
        setFila((f) => [...f, { id: proximoDaFila.current++, texto: t, depoisDoTurno: true }])
        return
      }
      else if (limpou) setTexto((atual) => atual || t)
      setFilaParada(true)
      // Uma tentativa anterior chegou sem a tela saber: mostra a conversa que já está trabalhando.
      if (!conversaId && idRecemCriado.current && e instanceof ErroDoCopiloto && e.codigo === 'ja_trabalhando') irParaANova(idRecemCriado.current)
      setErro(e instanceof ErroDoCopiloto ? e : new ErroDoCopiloto('Não deu para enviar o pedido.', 0))
    } finally {
      enviandoAgora.current = false
      setEnviando(false)
    }
  }

  // O turno do envio aceito chegou pela trilha (dali em diante vale `c.trabalhando`) ou o tempo passou.
  useEffect(() => {
    if (!filaEsperando) return
    const { texto: esperado, turnosAntes } = filaEsperando
    if (esperado !== null && c.estado.turnos.slice(turnosAntes).some((t) => t.pedido === esperado)) {
      setFilaEsperando(null)
      return
    }
    const espera = window.setTimeout(() => setFilaEsperando(null), ESPERA_DA_FILA_MS)
    return () => window.clearTimeout(espera)
  }, [filaEsperando, c.estado.turnos])

  const servidorOcupado = c.trabalhando || filaEsperando !== null
  useEffect(() => {
    if (enviando || filaParada || !fila.length || c.estado.encerrada) return
    const [primeiro, ...resto] = fila
    // O que o gateway antigo recusou só sai quando o trabalho acabar; o resto, assim que o envio em curso terminar.
    if (primeiro.depoisDoTurno && servidorOcupado) return
    setFila(resto)
    void enviar(primeiro.texto, primeiro)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enviando, servidorOcupado, filaParada, fila.length])

  // O evento `fila` traz a lista inteira: o que o aceite adiantou já não vale.
  useEffect(() => { setNaFilaAgora([]); setTiradasAgora([]) }, [c.estado.fila])
  const filaDoServidor = useMemo<PedidoNaFila[]>(() => {
    const vistos = new Set(c.estado.fila.map((f) => f.id))
    return [...c.estado.fila, ...naFilaAgora.filter((f) => !vistos.has(f.id))].filter((f) => !tiradasAgora.includes(f.id)).map((f) => ({ id: f.id, texto: f.texto }))
  }, [c.estado.fila, naFilaAgora, tiradasAgora])

  // Onda 5, §2.1: no fim do turno, qualquer aba da pessoa pede o próximo da fila; o gateway garante que só uma ganha.
  const pediuProximo = useRef('')
  // Uma chamada de cada vez; `novasTentativas` conta as esperas seguidas e `rodada` reabre o efeito depois de cada espera.
  const proximoEmCurso = useRef(false)
  const novasTentativas = useRef(0)
  const esperaDaNovaTentativa = useRef<number | undefined>(undefined)
  const [rodada, setRodada] = useState(0)
  useEffect(() => () => window.clearTimeout(esperaDaNovaTentativa.current), [])
  useEffect(() => {
    const primeiro = c.estado.fila[0]
    if (!conversaId || !primeiro || !c.conectado || servidorOcupado || enviando || c.estado.encerrada || proximoEmCurso.current) return
    const marca = `${conversaId}:${primeiro.id}:${c.estado.ultimoSeq}:${rodada}`
    if (pediuProximo.current === marca) return
    const espera = window.setTimeout(() => {
      pediuProximo.current = marca
      proximoEmCurso.current = true
      copilotoApi.proximoDaFila(conversaId).then(() => { novasTentativas.current = 0 }).catch((e: unknown) => {
        if (e instanceof ErroDoCopiloto && recusaPassageira(e) && novasTentativas.current < MAX_NOVAS_TENTATIVAS) {
          // A fila não anda sozinha depois da recusa: volta a pedir, com espera maior a cada vez.
          const ms = Math.min(ESPERA_DA_NOVA_TENTATIVA_MS * 2 ** novasTentativas.current, ESPERA_MAXIMA_MS)
          novasTentativas.current += 1
          esperaDaNovaTentativa.current = window.setTimeout(() => setRodada((r) => r + 1), ms)
          return
        }
        // Outra aba levou o pedido, ou ele já saiu: normal. O resto a pessoa precisa saber (a fila não anda sozinha).
        if (e instanceof ErroDoCopiloto && e.status !== 404 && e.codigo !== 'ja_trabalhando') setErro(e)
      }).finally(() => { proximoEmCurso.current = false })
    }, ATRASO_DO_PROXIMO_MS)
    return () => window.clearTimeout(espera)
  }, [conversaId, c.estado.fila, c.estado.ultimoSeq, c.estado.encerrada, c.conectado, servidorOcupado, enviando, rodada])

  // "Fazer como tarefa" (a caixa) e "Continuar como tarefa" (o limite do pedido): a pessoa confirma o custo antes.
  const [tarefaPedida, setTarefaPedida] = useState<{ pedido: string; daCaixa: boolean; tetoNovoPct?: number } | null>(null)
  const comecarTarefa = (aceitouPct: number) => {
    const alvo = tarefaPedida
    setTarefaPedida(null)
    // O pedido da caixa sai com os anexos e as chaves dela; o "continue de onde parou" não leva nada.
    if (alvo) void enviar(alvo.pedido, undefined, undefined, { aceitouPct })
  }

  const tirarDaFila = (id: number | string) => {
    if (typeof id === 'number') { setFila((f) => f.filter((p) => p.id !== id)); return }
    setTiradasAgora((l) => [...l, id])
    if (conversaId) copilotoApi.tirarDaFila(conversaId, id).catch((e: unknown) => { if (e instanceof ErroDoCopiloto && e.status === 409) avisar('Esse pedido já saiu da fila', 'fechar', true) })
  }

  // Onda 5, §2.2: com o trabalho em andamento, o texto vai ao mesmo turno. Só o texto: o ajuste não leva arquivo nem muda o modo.
  const ajustarAgora = async () => {
    const t = texto.trim()
    if (!t || !conversaId || !c.trabalhando || pendente || loteSaindo) return
    setTexto('')
    setErro(null)
    c.limparErro()
    try {
      await pedirComChave(conversaId, t, { quando: 'agora' })
    } catch (e) {
      setTexto((atual) => atual || t)
      setErro(e instanceof ErroDoCopiloto ? e : new ErroDoCopiloto('Não deu para enviar o ajuste.', 0))
    }
  }

  const continuarEmNova = async () => {
    if (!conversaId) return
    try {
      const nova = await copilotoApi.novaConversa({ continuarDe: conversaId, nivel: c.nivel })
      setErro(null)
      aoMudarConversa(nova.id)
    } catch (e) {
      if (e instanceof ErroDoCopiloto) setErro(e)
    }
  }

  // Onda 4, §5: o mesmo nome em outro pedido é versão nova do arquivo ("versão 2 de 3").
  // A ordem das tarefas prontas é a da abertura: o clique conta o uso, mas não faz os botões pularem.
  const [tarefasDoComeco] = useState(tarefasDoMomento)
  const versoesDosArquivos = useMemo(() => Object.fromEntries(arquivosDaConversa(c.estado).map((a) => [a.id, { versao: a.versao, de: a.de }])), [c.estado])
  // Os arquivos chegam em eventos separados dos blocos de texto. Uma entrada por id, mesmo em reenvios.
  const arquivosDoMenu = useMemo(() => new Map(c.estado.turnos.flatMap((t) => t.arquivos.map((a) => [a.id, a] as const))), [c.estado.turnos])
  // 26/12: as versões de um arquivo são um artefato só (pelo nome); a mais nova representa o grupo.
  const versoesPorNome = useMemo(() => {
    const m = new Map<string, ArquivoDoCopiloto[]>()
    for (const a of arquivosDoMenu.values()) m.set(a.nome, [...(m.get(a.nome) ?? []), a])
    return m
  }, [arquivosDoMenu])
  const desenhos = useDesenhos(conversaId, c.estado.desenhos ?? SEM_DESENHOS, c.aoVivoDesde, user?.id ?? null, c.estado.encerrada)
  const artefatos = useMemo(() => artefatosDaConversa(c.estado, (t) => separarResposta(t).resposta), [c.estado])
  const [escolha, setEscolha] = useState<{ alvo: { chave: string; seq: number } | null; ate: number }>({ alvo: null, ate: -1 })
  const novoAoVivo = useMemo(() => {
    let ultimo: Artefato | null = null
    for (const g of artefatos) for (const v of g.versoes) if (v.seq >= c.aoVivoDesde && (!ultimo || v.seq > ultimo.seq)) ultimo = v
    return ultimo
  }, [artefatos, c.aoVivoDesde])
  const mostrado = novoAoVivo && novoAoVivo.seq > escolha.ate ? { chave: novoAoVivo.chave, seq: novoAoVivo.seq } : escolha.alvo
  // O arquivo gerado aberto na folha (vale só para a conversa em que foi aberto). Abrir ou fechar um
  // artefato pela mão tira o arquivo; um artefato novo ao vivo passa por cima dele.
  const [arquivoAberto, setArquivoAberto] = useState<{ conversa: string | null; arquivo: ArquivoDoCopiloto } | null>(null)
  // O documento em blocos aberto na folha (onda 6, §4): um de cada vez, como o artefato e o arquivo.
  const [documentoAberto, setDocumentoAberto] = useState<{ conversa: string | null; documentoId: string } | null>(null)
  const escolher = (alvo: { chave: string; seq: number } | null) => { setEscolha({ alvo, ate: novoAoVivo?.seq ?? -1 }); setArquivoAberto(null); setDocumentoAberto(null) }
  const grupoAberto = mostrado ? artefatos.find((g) => g.chave === mostrado.chave) ?? null : null
  const indiceAberto = grupoAberto ? Math.max(0, grupoAberto.versoes.findIndex((v) => v.seq === mostrado?.seq)) : 0
  const arquivoNaFolha = !grupoAberto && arquivoAberto?.conversa === conversaId ? arquivoAberto.arquivo : null
  const documentoNaFolha = !grupoAberto && documentoAberto?.conversa === conversaId ? c.estado.documentos?.find((d) => d.documentoId === documentoAberto.documentoId) ?? null : null
  // Um download por arquivo nesta conversa: abrir e baixar usam o mesmo blob.
  const arquivos = useMemo(() => cacheDeArquivos((id) => (conversaId ? copilotoApi.baixarArquivo(conversaId, id) : Promise.reject(new Error('Sem conversa')))), [conversaId])
  const largo = useMediaQuery('(min-width: 1024px)')
  const flutuante = Boolean(compacto) || !largo
  // O navegador ao vivo passa na frente enquanto a página está aberta; fechado, volta o que estava no painel.
  const navegadorNaFolha = navegador.aberto || navegadorManual
  const fecharNavegador = () => { navegador.fechar(); setNavegadorManual(false) }
  // O texto vai para a caixa sem enviar, e o teclado vai junto: o Enter seguinte envia. Sem o foco, ele ficava no botão clicado e
  // o Enter clicava nele de novo: nada saía, e o texto era colado outra vez na linha de baixo (22/12).
  const focarACaixa = (selecao?: [number, number] | null) => {
    const campo = document.getElementById('copiloto-pedido') as HTMLTextAreaElement | null
    campo?.focus()
    // O texto novo só está no campo depois do desenho.
    window.setTimeout(() => {
      const el = document.getElementById('copiloto-pedido') as HTMLTextAreaElement | null
      el?.setSelectionRange(selecao?.[0] ?? el.value.length, selecao?.[1] ?? el.value.length)
    }, 0)
  }
  const porNaCaixa = (pedido: string) => {
    // O mesmo pedido já está lá (outro clique no mesmo botão): não entra duas vezes.
    setTexto((atual) => (!atual.trim() ? pedido : atual.split('\n').some((l) => l.trim() === pedido.trim()) ? atual : `${atual.trimEnd()}\n${pedido}`))
    focarACaixa()
  }
  // "Usar esta página no pedido": o rascunho vai para a caixa (o mesmo texto da caixa, sem enviar) e ela ganha o foco.
  const usarPaginaNoPedido = porNaCaixa
  // 28/12: outra peça da tela (o painel de publicar, por exemplo) pede para deixar um texto na caixa, sem enviar.
  const preencher = useRef(porNaCaixa)
  preencher.current = porNaCaixa
  useEffect(() => {
    const ouvir = (e: Event) => { const t = (e as CustomEvent<{ texto?: unknown }>).detail?.texto; if (typeof t === 'string' && t.trim()) preencher.current(t) }
    window.addEventListener('copiloto:preencher', ouvir)
    return () => window.removeEventListener('copiloto:preencher', ouvir)
  }, [])
  const mostrarRecurso = () => {
    if (!navegadorNaFolha) return
    navegador.ocultar()
    setNavegadorManual(false)
  }
  // O painel de atividade (21/12): abre sozinho no pedido ao vivo que usa a internet, com espaço ao lado. Quem o fecha não o vê
  // abrir de novo sozinho; o botão na conversa sempre abre. A escolha (um pedido, ou nenhum) vale até começar outro que use a internet.
  const [atividadeEscolhida, setAtividadeEscolhida] = useState<{ conversa: string | null; seq: number | null; ate: number; etapa?: string | null } | null>(null)
  const [atividadeSozinha, setAtividadeSozinha] = useState(atividadeAbreSozinha)
  const outroNaFolha = Boolean(navegadorNaFolha || grupoAberto || arquivoNaFolha || documentoNaFolha)
  const turnoVivo = c.estado.turnos[c.estado.turnos.length - 1]
  const daEscolha = atividadeEscolhida?.conversa === conversaId && !(turnoVivo?.web && turnoVivo.seq > atividadeEscolhida.ate) ? atividadeEscolhida : null
  // 23/12: abre sozinho também no pedido que passa de ~10 s, ao vivo e com espaço ao lado (quem o fechou não o vê abrir).
  const [longo, setLongo] = useState<number | null>(null)
  const seqTrabalhando = turnoVivo && !turnoVivo.fim && turnoVivo.seq >= c.aoVivoDesde ? turnoVivo.seq : null
  useEffect(() => {
    if (seqTrabalhando === null) return
    const t = window.setTimeout(() => setLongo(seqTrabalhando), PEDIDO_LONGO_MS)
    return () => window.clearTimeout(t)
  }, [seqTrabalhando])
  const sozinhoAgora = Boolean(turnoVivo && turnoVivo.seq >= c.aoVivoDesde && (turnoVivo.web || longo === turnoVivo.seq))
  const seqDaAtividade = daEscolha ? daEscolha.seq : atividadeSozinha && !flutuante && sozinhoAgora ? turnoVivo!.seq : null
  // Aberto pela pessoa, vale para qualquer pedido (22/12: o painel mostra todas as etapas); sozinho, só no que usa a internet.
  const turnoDaAtividade = outroNaFolha || seqDaAtividade === null ? null : c.estado.turnos.find((t) => t.seq === seqDaAtividade) ?? null
  const lembrarAtividade = (abre: boolean) => { setAtividadeSozinha(abre); guardarAtividadeSozinha(abre) }
  const fecharAtividade = () => { setAtividadeEscolhida(null); lembrarAtividade(false) }
  const mostrarAtividade = (seq: number, etapa: string | null = null) => {
    mostrarRecurso()
    escolher(null)
    setAtividadeEscolhida({ conversa: conversaId, seq, ate: turnoVivo?.seq ?? seq, etapa })
    lembrarAtividade(true)
  }
  // Abriu um documento, um arquivo ou uma lista: fechar volta à conversa, e não à atividade.
  const recursoNaFolha = Boolean(grupoAberto || arquivoNaFolha || documentoNaFolha)
  const seqVivo = turnoVivo?.seq ?? -1
  useEffect(() => { if (recursoNaFolha) setAtividadeEscolhida({ conversa: conversaId, seq: null, ate: seqVivo }) }, [recursoNaFolha, conversaId, seqVivo])
  const atividadeNaFolha = turnoDaAtividade !== null
  // O painel de ambiente (v1, 23/12): só quando nada mais ocupa a folha; abrir outra coisa o fecha.
  const [ambienteAberto, setAmbienteAberto] = useState(false)
  const ambienteNaFolha = ambienteAberto && Boolean(conversaId) && !outroNaFolha && !atividadeNaFolha
  useEffect(() => { if (outroNaFolha || atividadeNaFolha) setAmbienteAberto(false) }, [outroNaFolha, atividadeNaFolha])
  useEffect(() => { setAmbienteAberto(false) }, [conversaId])
  const abrirAmbiente = () => {
    escolher(null)
    setAtividadeEscolhida({ conversa: conversaId, seq: null, ate: seqVivo })
    if (navegadorNaFolha) fecharNavegador()
    setAmbienteAberto(true)
  }
  const algoNaFolha = outroNaFolha || atividadeNaFolha || ambienteNaFolha

  // ── Os bastidores avisam (23/12) ──
  // Ao vivo: o botão vira uma pílula com o que ele está fazendo agora, e o clique abre o painel daquilo (o navegador, se
  // há página aberta nele; senão, a atividade). Some quando o pedido termina ou quando esse painel já está aberto.
  const trabalhandoAgora = Boolean(turnoVivo && !turnoVivo.fim && turnoVivo.seq >= c.aoVivoDesde)
  const pilulaAoVivo = (() => {
    if (!trabalhandoAgora || !turnoVivo) return null
    const naWeb = turnoVivo.web && internetViva(turnoVivo) ? turnoVivo.web.etapas[turnoVivo.web.etapas.length - 1] : undefined
    const etapa = [...turnoVivo.itens].reverse().find((x) => x.tipo === 'etapa')
    const dominio = naWeb ? (naWeb.tipo === 'pesquisa' ? [...naWeb.paginas].reverse().find((p) => p.lida)?.dominio : naWeb.dominio) : undefined
    const texto = naWeb ? agoraNaInternet(naWeb) : etapa && etapa.tipo === 'etapa' && !etapa.pronta ? emCurso(etapa.texto) : null
    if (!texto) return null
    if (navegador.quadro && naWeb) return navegadorNaFolha ? null : { texto, dominio, aoAbrir: () => { setNavegadorManual(true); navegador.abrir() } }
    return atividadeNaFolha ? null : { texto, dominio, aoAbrir: () => mostrarAtividade(turnoVivo.seq) }
  })()
  // O ambiente mudou nesta conversa (memória guardada ou proposta, raciocínio, autonomia): um aviso curto ao lado do botão
  // e um ponto até a pessoa abrir o ambiente.
  const [mudancas, setMudancas] = useState<Array<{ chave: string; texto: string }>>([])
  useEffect(() => { setMudancas([]) }, [conversaId])
  /** Muda o raciocínio ou a autonomia da conversa (caixa de pedido ou ambiente) e conta a mudança nos bastidores. */
  const ajustarConversa = (campos: { modo?: ModoDaConversa; nivel?: NivelDaConversa }) => {
    void c.ajustar(campos)
    const texto = campos.nivel ? `Raciocínio: ${NIVEIS.find((n) => n.valor === campos.nivel)?.nome ?? campos.nivel}` : campos.modo ? `Autonomia: ${MODOS.find((m) => m.valor === campos.modo)?.nome ?? campos.modo}` : null
    if (texto) setMudancas((m) => [...m, { chave: `${texto}:${Date.now()}`, texto }])
  }
  const daMemoria = c.estado.turnos.filter((t) => t.seq >= c.aoVivoDesde).flatMap((t) => (t.memorias ?? []).map((m) => ({ chave: `m:${t.seq}:${m.id}:${m.acao}`, texto: `${m.acao === 'proposta' ? 'Propôs para a memória' : m.acao === 'gravada' ? 'Guardou na memória' : 'Mexeu na memória'}: ${m.titulo}` })))
  const marcas = [...daMemoria, ...mudancas]
  const [vistas, setVistas] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => { if (ambienteNaFolha) setVistas(new Set(marcas.map((m) => m.chave))) }, [ambienteNaFolha, marcas.length])
  const naoVistas = ambienteNaFolha ? [] : marcas.filter((m) => !vistas.has(m.chave))
  const [aviso, setAviso] = useState<{ chave: string; texto: string } | null>(null)
  const ultimaNaoVista = naoVistas[naoVistas.length - 1]
  useEffect(() => {
    if (!ultimaNaoVista) return
    setAviso(ultimaNaoVista)
    const t = window.setTimeout(() => setAviso((a) => (a?.chave === ultimaNaoVista.chave ? null : a)), AVISO_DO_AMBIENTE_MS)
    return () => window.clearTimeout(t)
  }, [ultimaNaoVista?.chave])
  const folhaAoLado = algoNaFolha && !flutuante
  useEffect(() => { aoMudarFolha?.(folhaAoLado) }, [folhaAoLado, aoMudarFolha])
  useEffect(() => { if (!algoNaFolha) setFolhaCheia(false) }, [algoNaFolha])
  useEffect(() => {
    if (!algoNaFolha) return
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.c5-camada [role="menu"], .c5-camada [role="dialog"]')) return
      if (folhaCheia) { setFolhaCheia(false); return }
      if (navegadorNaFolha) { fecharNavegador(); return }
      if (turnoDaAtividade) { fecharAtividade(); return }
      if (ambienteNaFolha) { setAmbienteAberto(false); return }
      setEscolha({ alvo: null, ate: novoAoVivo?.seq ?? -1 })
      setArquivoAberto(null)
      setDocumentoAberto(null)
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [algoNaFolha, novoAoVivo, folhaCheia, navegador, atividadeNaFolha, ambienteNaFolha])

  // 27/12: publicar a página pelo botão. O texto do pedido é nosso (não do modelo), então sai direto, sem os anexos da caixa.
  const publicacao: Publicacao | undefined = !conversaId || c.estado.encerrada || !isAdminTier(user?.role) ? undefined : {
    de: (a) => situacaoDoArquivo(c.estado.turnos, a),
    pedir: (a, nova) => void enviar(pedidoDePublicar(a.nome, nova), undefined, []),
    verLink: (endereco) => {
      const cartao = [...document.querySelectorAll<HTMLElement>('.c5-pagina-no-ar')].filter((x) => x.dataset.endereco === endereco).pop()
      if (!cartao) { avisar('O link está na resposta em que a página foi publicada.'); return }
      cartao.scrollIntoView({ block: 'center', behavior: 'smooth' })
      cartao.focus({ preventScroll: true })
    },
    ocupada: ocupado || Boolean(pendente) || Boolean(loteSaindo),
    conversaId,
  }

  const acoes: AcoesDoTurno = {
    adiantarEtapa: (id, pronta) => { if (conversaId) adiantarDetalhe(conversaId, id, pronta) },
    abrirAtividade: (seq, etapa) => {
      // A etapa clicada abre o painel nela (ou muda de etapa com ele aberto); o botão do pedido abre e fecha.
      if (turnoDaAtividade?.seq === seq && !etapa) fecharAtividade()
      else mostrarAtividade(seq, etapa ?? null)
    },
    decidir: async (acaoId, d) => {
      if (!conversaId) return
      try {
        await copilotoApi.decidir(conversaId, acaoId, d)
      } catch (e) {
        // O que a pessoa viu não vale mais: traz a prévia de agora, e ela decide com outro clique.
        if (e instanceof ErroDoCopiloto && e.codigo === 'previa_necessaria') await buscarPrevia(acaoId, true)
        else setErro(e instanceof ErroDoCopiloto ? e : new ErroDoCopiloto('Não deu para registrar a decisão. Tente de novo.', 0))
      }
    },
    buscarPrevia: (acaoId) => void buscarPrevia(acaoId),
    abrirConversa: (id) => { if (id !== conversaId) aoMudarConversa(id) },
    continuarComoTarefa: () => setTarefaPedida({ pedido: PEDIDO_DE_RETOMAR, daCaixa: false }),
    responder: async (perguntaId, r) => {
      if (!conversaId) return
      try { await copilotoApi.responder(conversaId, perguntaId, r) } catch (e) { if (e instanceof ErroDoCopiloto) setErro(e) }
    },
    avaliar: async (seq, nota, detalhe) => {
      if (!conversaId) throw new Error('Sem conversa para avaliar')
      await copilotoApi.avaliar(conversaId, seq, nota, detalhe)
    },
    // Com `anexosDoPedido` (o "não começou"), um segundo clique enquanto o primeiro sai não vira outro pedido na fila.
    // `avancado`: o pedido sai com a chave da análise aprofundada, que usa o nível Avançado (o Desfazer do plano só existe nele).
    repetir: (pedido, anexosDoPedido, opcoes) => { if (!anexosDoPedido || !(ocupado || enviandoAgora.current)) void enviar(pedido, undefined, anexosDoPedido, undefined, opcoes?.avancado) },
    cartaoAberto: Boolean(pendente),
    // O texto do botão é do modelo e vai como fala da pessoa. Se ele leu conteúdo de fora (paciente, página), a pessoa lê antes
    // de enviar. Com uma decisão aberta, o envio viraria a resposta dela (`enviar`): os botões esperam.
    pedirDoBloco: pendente || loteSaindo || c.estado.encerrada ? undefined : (pedido) => {
      if (!c.estado.contaminada) { void enviar(pedido); return }
      porNaCaixa(pedido)
      avisar('O pedido está na caixa. Confira e aperte Enter.')
    },
    publicacao,
    // Clicar no cartão só abre (fechar é pelo X ou Esc).
    abrirArtefato: (a) => { mostrarRecurso(); escolher({ chave: a.chave, seq: a.seq }) },
    baixarArquivo: async (id, nome) => {
      if (!conversaId) return
      baixarBlob(await arquivos.obter(id), nome)
    },
    obterArquivo: conversaId ? arquivos.obter : undefined,
    porNaCaixa: c.estado.encerrada ? undefined : porNaCaixa,
    abrirArquivo: (a) => { mostrarRecurso(); escolher(null); setArquivoAberto({ conversa: conversaId, arquivo: a }) },
    abrirDocumento: (d: DocumentoNaTela) => { mostrarRecurso(); escolher(null); setDocumentoAberto({ conversa: conversaId, documentoId: d.documentoId }) },
    chamarDoFormulario: conversaId ? (formularioId, ferramenta, argumentos, chave) => copilotoApi.chamarDoFormulario(conversaId, formularioId, ferramenta, argumentos, chave) : undefined,
    versaoDoArtefato: (a) => (artefatos.find((g) => g.chave === a.chave)?.versoes.findIndex((v) => v.seq === a.seq) ?? 0) + 1,
    editar: conversaId && !ocupado && aoRamificar ? async (seq, novo) => {
      try {
        const edicao = JSON.stringify([seq, novo])
        if (versaoSemPedido.current?.edicao !== edicao) versaoSemPedido.current = { edicao, id: (await copilotoApi.novaVersao(conversaId, seq)).id }
        const { id } = versaoSemPedido.current
        await pedirComChave(id, novo, extras(novo))
        versaoSemPedido.current = null
        aoRamificar(id)
      } catch (e) { if (e instanceof ErroDoCopiloto) setErro(e); else avisar('Não deu para editar agora', 'fechar', true) }
    } : undefined,
    ramificar: conversaId && aoRamificar ? async (seq) => {
      try { const nova = await copilotoApi.ramificar(conversaId, seq); avisar('Conversa ramificada daqui'); aoRamificar(nova.id) } catch { avisar('Não deu para ramificar agora', 'fechar', true) }
    } : undefined,
  }

  // Onda 6, §4: "Pedir mudança neste trecho" é um pedido normal, com o trecho nas opções (o gateway parte da versão de agora).
  const pedirMudancaNoTrecho = async (texto: string, trecho: TrechoDoPedido): Promise<string | null> => {
    if (!conversaId) return 'Abra a conversa deste documento para pedir a mudança.'
    try {
      const aceito = await pedirComChave(conversaId, texto, { trecho })
      if (aceito.fila) setNaFilaAgora((l) => [...l, { id: aceito.fila!.id, texto, criadoEm: '' }])
      else setFilaEsperando({ texto, turnosAntes: nTurnos })
      return null
    } catch (e) {
      return e instanceof ErroDoCopiloto ? e.message : 'Não deu para enviar o pedido. Tente de novo.'
    }
  }

  // Cartão aberto antes da onda 3 (sem `venceEm` no evento): vale o prazo que o GET da conversa trouxe ao abrir.
  const comPrazo = <T extends { venceEm?: string | null }>(x: T, tipo: 'pergunta' | 'aprovacao'): T =>
    (x.venceEm || c.espera?.tipo !== tipo ? x : { ...x, venceEm: c.espera.venceEm })
  const doca = pendente && conversaId ? (
    pendente.tipo === 'pergunta' ? <CartaoPerguntas key={pendente.pergunta.id} p={comPrazo(pendente.pergunta, 'pergunta')} aoResponder={(r) => acoes.responder(pendente.pergunta.id, r)} />
      : pendente.tipo === 'lote' ? <RevisaoEmLote leuDeFora={c.estado.leuDeFora} abertas={pendente.abertas} previas={previas} escolhas={escolhasDoLote} aoEscolher={(m) => setEscolhasDoLote((e) => ({ ...e, ...m }))} aoBuscarPrevia={(id) => void buscarPrevia(id)} aoDecidir={acoes.decidir} aoEnviar={(saindo) => { if (saindo) setErro(null); setLoteSaindo(saindo ? pendente.abertas.map((a) => a.acaoId) : null) }} />
        : <CartaoAprovacao key={pendente.aprovacao.acaoId} erro={erro?.message} leuDeFora={c.estado.leuDeFora} a={comPrazo(pendente.aprovacao, 'aprovacao')} previa={previas[pendente.aprovacao.acaoId]} aoBuscarPrevia={() => void buscarPrevia(pendente.aprovacao.acaoId)} aoDecidir={(d) => { setErro(null); return acoes.decidir(pendente.aprovacao.acaoId, d) }} />
  ) : null

  const caixa = (
    <CaixaDePedido
      texto={texto}
      aoMudar={setTexto}
      aoEnviar={() => void enviar()}
      aoAjustarAgora={conversaId && c.trabalhando && !pendente && !loteSaindo ? () => void ajustarAgora() : undefined}
      motivoSemAjuste={anexos.length ? 'Um ajuste leva só o texto. Tire os arquivos ou ponha na fila.' : null}
      aoFazerComoTarefa={!pendente && !loteSaindo && !c.estado.encerrada && (conversaId ? c.nivel : nivelInicial) !== 'rapido' ? () => { if (texto.trim()) setTarefaPedida({ pedido: texto, daCaixa: true }) } : undefined}
      aoFocar={() => { aquecerCopiloto(pessoa); copilotoApi.manterAcesso?.() }}
      aoTranscrever={copilotoApi.voz}
      aoAbrirVozAoVivo={copilotoApi.vozAoVivo}
      aoParar={() => void c.parar()}
      aviso={!pendente ? avisoAntesDeEnviar(franquia, conversaId ? c.nivel : nivelInicial, modos.profunda) : null}
      aoCancelarEspera={suaVez && conversaId && !loteSaindo ? () => { setErro(null); void c.parar() } : undefined}
      ocupado={ocupado && !pendente}
      podeParar={!suaVez}
      desligado={c.estado.encerrada}
      placeholder={c.estado.encerrada
        ? 'Esta conversa foi encerrada. Abra uma nova.'
        : pendente?.tipo === 'pergunta' ? 'Ou escreva a sua resposta…'
          : pendente ? 'Peça uma mudança'
            : ocupado ? 'Escreva o próximo pedido: ele entra na fila'
              : 'Pergunte sobre a operação ou peça uma mudança'}
      fila={[...filaDoServidor, ...fila]}
      aoTirarDaFila={tirarDaFila}
      mencoes={mencoes}
      aoMudarMencoes={setMencoes}
      modos={modos}
      aoMudarModos={setModos}
      paletaAbaixo={noInicio}
      semAviso={noInicio}
      anexos={anexos}
      aoAnexar={anexar}
      aoTirarAnexo={tirarAnexo}
      doca={doca}
      contexto={tela ? { texto: tela, aoTirar: aoTirarTela } : null}
      esquerda={<PilulaDoModo modo={conversaId ? c.modo : modoInicial} aoAjustar={({ modo }) => (conversaId ? ajustarConversa({ modo }) : setModoInicial(modo))} aoDetalhes={aoAbrirConfiguracoes ? () => aoAbrirConfiguracoes('geral') : undefined} />}
      direita={(
        <>
          <PilulaDoNivel nivel={conversaId ? c.nivel : nivelInicial} aoAjustar={({ nivel }) => (conversaId ? ajustarConversa({ nivel }) : setNivelInicial(nivel))} aoPadroes={aoAbrirConfiguracoes ? () => aoAbrirConfiguracoes('geral') : undefined} />
          <IndicadorDaFranquia franquia={franquia} aoDetalhes={aoAbrirConfiguracoes ? () => aoAbrirConfiguracoes('uso') : undefined} />
        </>
      )}
    />
  )

  const tituloNaTela = titulo ?? c.estado.turnos[0]?.pedido ?? null
  // O "Tentar de novo" da fila depende só dela: decidir uma ação apaga o erro, e a fila continuaria parada.
  const filaPresa = filaParada && fila.length > 0
  const exportar = () => {
    const md = conversaEmMarkdown(c.estado, tituloNaTela)
    const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `copiloto-${nomeDeArquivo(tituloNaTela)}.md`
    a.click()
    URL.revokeObjectURL(url)
    avisar('Conversa exportada', 'baixar')
  }
  const topo = cabecalho && (
    <Cabecalho
      cab={cabecalho}
      conversaId={conversaId}
      titulo={conversaId ? tituloNaTela : null}
      agente={ultimoTurno?.agente || null}
      versoesDaFamilia={Math.max(1, ...versoes.map((v) => v.ids.length))}
      aoExportar={c.estado.turnos.length ? exportar : undefined}
      aoAbrirNavegador={conversaId ? () => { setNavegadorManual(true); navegador.abrir() } : undefined}
      aoAbrirAtividade={conversaId && turnoVivo ? () => (atividadeNaFolha ? fecharAtividade() : mostrarAtividade(turnoVivo.seq)) : undefined}
      atividadeAberta={atividadeNaFolha}
      aoAbrirAmbiente={conversaId ? () => (ambienteNaFolha ? setAmbienteAberto(false) : abrirAmbiente()) : undefined}
      ambienteAberto={ambienteNaFolha}
      navegadorAberto={Boolean(navegadorNaFolha)}
      atividadeViva={trabalhandoAgora}
      aoVivo={pilulaAoVivo}
      ambienteNovo={naoVistas.length > 0}
      avisoDoAmbiente={!ambienteNaFolha && !pilulaAoVivo ? aviso?.texto ?? null : null}
      dicaDosBastidores={c.estado.turnos.some((t) => t.fim)}
      compacto={compacto}
      artefatos={[
        ...artefatos.map((g) => {
          const v = g.versoes[g.versoes.length - 1]
          return { chave: g.chave, titulo: v.titulo, tipo: NOME_DO_TIPO[v.tipo], tipoBruto: v.tipo, versoes: g.versoes.length }
        }),
        ...(c.estado.documentos ?? []).map((d) => ({ chave: `d:${d.documentoId}`, titulo: d.titulo, tipo: 'Documento', versoes: d.versao })),
        ...Array.from(versoesPorNome.values(), (grupo) => {
          const a = grupo[grupo.length - 1]
          const visor = visualizadorDoArquivo(a.tipo, a.nome)
          return { chave: `f:${a.id}`, titulo: a.nome, tipo: visor ? NOME_DO_VISUALIZADOR[visor.tipo] : 'Baixar arquivo', versoes: grupo.length }
        }),
      ]}
      artefatoAberto={navegadorNaFolha ? null : arquivoNaFolha ? `f:${(versoesPorNome.get(arquivoNaFolha.nome) ?? [arquivoNaFolha]).slice(-1)[0].id}` : documentoNaFolha ? `d:${documentoNaFolha.documentoId}` : mostrado?.chave ?? null}
      aoAbrirArtefato={(chave) => {
        if (chave.startsWith('f:')) {
          const a = arquivosDoMenu.get(chave.slice(2))
          if (!a) return
          if (visualizadorDoArquivo(a.tipo, a.nome)) acoes.abrirArquivo?.(a)
          else void acoes.baixarArquivo?.(a.id, a.nome).catch(() => avisar('Não consegui baixar o arquivo', 'fechar', true))
          return
        }
        if (chave.startsWith('d:')) {
          const doc = c.estado.documentos?.find((d) => d.documentoId === chave.slice(2))
          if (doc) acoes.abrirDocumento?.(doc)
          return
        }
        const g = artefatos.find((x) => x.chave === chave)
        if (g) acoes.abrirArtefato(g.versoes[g.versoes.length - 1])
      }}
    />
  )

  const confirmarTarefa = <ConfirmarTarefa aberta={tarefaPedida !== null} pedido={tarefaPedida?.pedido ?? ''} franquia={franquia} tetoNovoPct={tarefaPedida?.tetoNovoPct ?? null} aoConfirmar={comecarTarefa} aoFechar={() => setTarefaPedida(null)} />

  // Ainda sem conversa: um conjunto compacto no meio da tela (22/12). A saudação com a marca ao lado, o que espera a pessoa
  // numa linha, a caixa (o único retângulo) e as tarefas prontas em pílulas. O aviso de erro vai para o rodapé e a novidade
  // para um selo no canto: os dois ficavam no meio, entre a caixa e as sugestões.
  if (noInicio) {
    const nome = user?.firstName?.trim().split(/\s+/)[0]
    return (
      <div className="c5-conversa">
        <div className="c5-principal">
          {topo}
          <div className="c5-vazio">
            {!compacto && <DicaDasFormas />}
            <div className="c5-vazio-folga c5-acima" aria-hidden="true" />
            <div className="c5-vazio-centro">
              <div className="c5-vazio-ola">
                <Marca estado="lento" tamanho={48} />
                <h1>{saudacao(new Date().getHours())}{nome ? `, ${nome}` : ''}</h1>
              </div>
              {!compacto && <AgoraNaConta aoPedir={(t) => void enviar(t)} paraVoce={paraVoce} />}
              <div ref={refDaCaixa} className="c5-vazio-caixa">{caixa}</div>
              {erroVisivel && <div className="c5-faixa c5-erro-f" style={{ width: 'min(740px, 100%)', marginTop: 12 }}><IconeC5 nome="fechar" tamanho={16} /><span>{erroVisivel.message}</span></div>}
              <div className="c5-tarefas" role="group" aria-label="Tarefas prontas para você">
                {tarefasDoComeco.map((t) => (
                  <button key={t.comando} type="button" className="c5-tarefa" title={t.descricao} onClick={() => { contarUso(t.comando); setTexto(t.texto); focarACaixa(primeiroEspaco(t.texto)) }}>
                    <t.Icone size={16} aria-hidden="true" />{t.titulo}
                  </button>
                ))}
              </div>
            </div>
            <div className="c5-vazio-folga" aria-hidden="true" />
            <p className="c5-aviso">{AVISO_DE_ERRO}</p>
          </div>
          {confirmarTarefa}
        </div>
      </div>
    )
  }

  return (
    <div className={cn('c5-conversa', folhaCheia && 'c5-com-folha-cheia')}>
      <NavegacaoDaConversa turnos={c.estado.turnos} aoVivoDesde={c.aoVivoDesde} />
      <div className="c5-principal">
        {topo}
        <div ref={rolagem} onScroll={aoRolar} className="c5-rolagem">
          <div ref={coluna} className="c5-coluna">
            {origem?.tipo === 'ramo' && <div className="c5-faixa c5-faixa-ramo"><IconeRamo /><span>Ramificada de “{origem.titulo ?? 'outra conversa'}”. A original continua como estava.</span><button type="button" className="c5-lnk c5-acao" onClick={() => aoMudarConversa(origem.id)}>Ver a original</button></div>}
            {/* A chave é a posição: os turnos só crescem, e o provisório vira o de verdade sem remontar. */}
            <ArquivosDaConversa.Provider value={{ porNome: mapaDeArquivos(c.estado.turnos.flatMap((t) => t.arquivos)), versoes: new Map(Array.from(versoesPorNome, ([nome, grupo]) => [nome.toLowerCase(), grupo])), obter: acoes.obterArquivo, abrir: acoes.abrirArquivo, baixar: acoes.baixarArquivo ? (a) => void acoes.baixarArquivo?.(a.id, a.nome) : undefined }}>
            {turnosNaTela.map((t, i) => {
              const ultimo = i === turnosNaTela.length - 1
              const v = conversaId ? versoes.find((x) => x.seq === t.seq) : undefined
              const navegacao = v ? { atual: v.atual, total: v.ids.length, aoIr: (i: number) => { if (v.ids[i]) aoMudarConversa(v.ids[i]) } } : undefined
              return <DesenhosDaConversa.Provider key={i} value={desenhos}><Turno t={t} documentos={c.estado.documentos} documentoAberto={documentoNaFolha?.documentoId ?? null} atividadeAberta={turnoDaAtividade?.seq === t.seq} ultimo={ultimo} aoVivoDesde={c.aoVivoDesde} avaliacoes={c.estado.avaliacoes} acoes={acoes} artefatoAberto={mostrado} arquivoAberto={arquivoNaFolha?.id ?? null} encaixado={ultimo && Boolean(pendente)} versoes={navegacao} previas={previas} versoesDosArquivos={versoesDosArquivos} leuDeFora={c.estado.leuDeFora} guarda={guardaDaConversa(pessoa, conversaId)} /></DesenhosDaConversa.Provider>
            })}
            </ArquivosDaConversa.Provider>
            {conversaId && !c.conectado && turnosNaTela.length === 0 && <EsqueletoDaConversa />}
            {conversaId && c.caiu && <div className="c5-faixa" role="status"><Marca estado="vivo" tamanho={16} /><span>Reconectando… o que eu já fiz continua salvo.</span></div>}
          </div>
        </div>
        {temNovas && (
          <button type="button" className="c5-novas" onClick={() => irParaOFim(true)}>
            <span style={{ display: 'inline-grid' }}><IconeC5 nome="chev" tamanho={14} /></span> Ir para o fim
          </button>
        )}
        {(erroVisivel || filaPresa) && (
          <div className="c5-erro-caixa">
            <div className="c5-faixa c5-erro-f">
              <IconeC5 nome="fechar" tamanho={16} />
              <span>{erroVisivel?.message ?? 'O próximo pedido da fila está esperando você.'}</span>
              {erroVisivel?.codigo === 'conversa_no_limite'
                ? <button type="button" className="c5-bt-sec c5-acao" onClick={continuarEmNova}>Abrir conversa nova</button>
                : erroVisivel?.status === 402 && !cobrancaOculta ? <Link to="/settings/billing" className="c5-lnk c5-acao">Ver plano</Link>
                  : filaPresa ? <button type="button" className="c5-bt-sec c5-acao" onClick={() => { setErro(null); setFilaParada(false) }}>Tentar de novo</button> : null}
            </div>
          </div>
        )}
        {navegador.quadro && <LinhaDoNavegador quadro={navegador.quadro} aberto={navegador.aberto} aoAbrir={navegador.abrir} />}
        <div ref={refDaCaixa} className="c5-rodape">{caixa}</div>
        {confirmarTarefa}
        <AnunciosDaConversa estado={c.estado} aoVivoDesde={c.aoVivoDesde} />
      </div>
      {/* Fechar o painel anima: ele continua na tela por um instante enquanto a conversa volta a ocupar o espaço. */}
      <ComSaida chave={navegadorNaFolha ? 'n:navegador' : grupoAberto ? `a:${grupoAberto.chave}` : documentoNaFolha && conversaId && !arquivoNaFolha ? `d:${documentoNaFolha.documentoId}` : arquivoNaFolha ? `f:${arquivoNaFolha.nome}` : turnoDaAtividade ? 'w:atividade' : ambienteNaFolha ? 'e:ambiente' : null}>{navegadorNaFolha ? (
        <PainelDoNavegador key={conversaId} ocupado={ocupado} quadro={navegador.quadro} conversaId={conversaId} ponteiro={navegador.ponteiro} legenda={navegador.legenda} aoFechar={fecharNavegador} acoes={turnoVivo?.web ? <button type="button" className="c5-bt-sec" onClick={() => mostrarAtividade(turnoVivo.seq)}>Ver atividade</button> : null} aoUsarNoPedido={c.estado.encerrada ? undefined : usarPaginaNoPedido} flutuante={flutuante} cheia={folhaCheia} aoLarguraTotal={() => setFolhaCheia((x) => !x)} />
      ) : grupoAberto ? (
        <FolhaDoArtefato
          key={grupoAberto.chave}
          versoes={grupoAberto.versoes}
          indice={indiceAberto}
          turno={turnoDaMensagem(c.estado, grupoAberto.versoes[indiceAberto].seq)}
          aoTrocarVersao={(i) => escolher({ chave: grupoAberto.chave, seq: grupoAberto.versoes[i].seq })}
          aoFechar={() => escolher(null)}
          flutuante={flutuante}
          cheia={folhaCheia}
          aoLarguraTotal={() => setFolhaCheia((x) => !x)}
        />
      ) : documentoNaFolha && conversaId && !arquivoNaFolha ? (
        <Suspense fallback={null}>
          <FolhaDoDocumento
            key={documentoNaFolha.documentoId}
            doc={documentoNaFolha}
            conversaId={conversaId}
            ocupado={c.trabalhando}
            aoPedirMudanca={pedirMudancaNoTrecho}
            aoFechar={() => setDocumentoAberto(null)}
            flutuante={flutuante}
            cheia={folhaCheia}
            aoLarguraTotal={() => setFolhaCheia((x) => !x)}
          />
        </Suspense>
      ) : turnoDaAtividade && conversaId ? (
        <PainelDeAtividade key={turnoDaAtividade.seq} t={turnoDaAtividade} etapa={daEscolha?.seq === turnoDaAtividade.seq ? daEscolha.etapa ?? null : null} trabalhando={!turnoDaAtividade.fim} conversaId={conversaId} aoVerNavegador={navegador.quadro ? navegador.abrir : undefined} aoFechar={fecharAtividade} flutuante={flutuante} cheia={folhaCheia} aoLarguraTotal={() => setFolhaCheia((x) => !x)} />
      ) : ambienteNaFolha ? (
        <PainelDeAmbiente estado={c.estado} nivel={c.nivel} modo={c.modo} franquia={franquia} paraVoce={paraVoce}
          aoAjustar={c.estado.encerrada ? undefined : ajustarConversa} aoAbrirConfiguracoes={aoAbrirConfiguracoes}
          aoAbrirAtividade={(seq) => { setAmbienteAberto(false); mostrarAtividade(seq) }}
          aoAbrirConversa={(id) => aoMudarConversa(id)}
          aoFechar={() => setAmbienteAberto(false)} flutuante={flutuante} cheia={folhaCheia} aoLarguraTotal={() => setFolhaCheia((x) => !x)} />
      ) : arquivoNaFolha && (
        <FolhaDoArquivo
          key={arquivoNaFolha.id}
          arquivo={arquivoNaFolha}
          versoes={versoesPorNome.get(arquivoNaFolha.nome)}
          aoTrocarVersao={(a) => setArquivoAberto({ conversa: conversaId, arquivo: a })}
          obterBlob={arquivos.obter}
          aoBaixar={() => void acoes.baixarArquivo?.(arquivoNaFolha.id, arquivoNaFolha.nome).catch(() => avisar('Não consegui baixar o arquivo', 'fechar', true))}
          aoFechar={() => setArquivoAberto(null)}
          publicacao={publicacao}
          flutuante={flutuante}
          cheia={folhaCheia}
          aoLarguraTotal={() => setFolhaCheia((x) => !x)}
        />
      )}</ComSaida>
    </div>
  )
}

const nomeDeArquivo = (t: string | null) =>
  (t ?? 'conversa').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'conversa'

function EsqueletoDaConversa() {
  return (
    <div className="c5-esqueleto" role="status" aria-label="Carregando a conversa">
      <div className="c5-esq-l c5-balao" />
      <div className="c5-esq-l" style={{ width: '90%' }} />
      <div className="c5-esq-l" style={{ width: '72%' }} />
      <div className="c5-esq-l" style={{ width: '80%' }} />
    </div>
  )
}
