// ─── A decisão sobre uma ação do Copiloto (visual v5; duas etapas desde 27/12) ─
//
// Na caixa de pedido, um cartão curto: o que é, a consequência numa frase e dois botões. A mudança simples mostra tudo
// ali mesmo (o antes e o depois) e se aprova num toque (`cabeNoCartao`). O que publica, envia, custa ou não tem volta
// abre a folha de revisão, com a prévia que o servidor montou, inteira, e o botão que diz o que faz.
// Sem a prévia completa não há botão de aprovar; aprovar manda o hash do que está à vista (previas.ts), e o botão da
// folha só vale depois de ela estar aberta com aquela prévia. Decidida, vira uma linha.

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cn } from '@/lib/utils'
import type { DecisaoDaPessoa, PreviaDaAcao } from './api'
import { acoesRegistradas, camposLegiveis, oQueLiDeFora, RISCO_EM_PORTUGUES, tituloDaAprovacao, tituloDoRegistro, type AprovacaoNaTela, type ResultadoDoItem } from './estado'
import { cabeEmLinhas, ehMensagem } from './formaDaPrevia'
import { FolhaDeRevisao } from './FolhaDeRevisao'
import { IconeC5, type NomeDoIcone } from './IconesDoCopiloto'
import { lerKit, TITULO_DO_KIT } from './KitDaMarca'
import { MiniaturaDaPagina } from './PaginaPublicada'
import { usePaginaPronta } from './paginaPronta'
import { AutomacoesDaAcao, automacoesPedemCuidado, DetalhesDaPrevia, LinhasDaPrevia, ListaDePrevias, Valor } from './Previa'
import { AndamentoDoPlano, PlanoParaAprovar, PreviaDoDesfazerNaTela, type ListaVista } from './PlanoDeMudanca'
import { guardarRefDoPlano, lerPreviaDoDesfazer, lerRefDoPlano, motivoDoMesmoAssim, MOTIVO_DO_PLANO_MUDOU, refGuardadaDoPlano, type RefDoPlano } from './planos'
import { lerPagina, paginasApi, pedemWifi, wifiCompleto, type Wifi } from './paginas'
import { prazoDaPrevia, type EstadoDaPrevia } from './previas'
import { hora, textoDaEspera, useAgora } from './quando'

const FIM: Record<AprovacaoNaTela['estado'], string> = {
  aberta: '',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  expirada: 'Expirou',
  vencida: 'Venceu',
}
const CARREGANDO: EstadoDaPrevia = { fase: 'carregando' }
const PREPARAR_DE_NOVO = 'a prévia não vale mais. Prepare a mesma ação de novo e peça a aprovação.'

const SEM_PREVIA = {
  erro: 'Não consegui buscar os detalhes desta ação. Sem eles, não dá para aprovar.',
  semLista: 'Não consegui abrir a lista inteira do plano. Sem ela, não dá para aprovar. Posso preparar de novo.',
  vencida: 'O prazo desta ação venceu. Posso preparar de novo para você conferir e decidir.',
  incompleta: 'Os detalhes desta ação não vieram completos, então não dá para aprovar. Ela pode ter vencido: posso preparar de novo.',
}
/** O que impede a aprovação (nulo: carregando ou pronta). */
const impedimento = (p: EstadoDaPrevia) => (p.fase === 'erro' ? SEM_PREVIA.erro : p.fase === 'incompleta' ? (p.vencida ? SEM_PREVIA.vencida : SEM_PREVIA.incompleta) : null)

/** Onda 6, §3.5: o plano de mudança que a aprovação executa ou desfaz. A prévia (ou o evento) o traz; sem isso, nada. */
function refDoPlano(a: AprovacaoNaTela, previas: PreviaDaAcao[]): RefDoPlano | null {
  // O plano pode vir em qualquer prévia do lote, não só na primeira.
  return previas.map((p) => lerRefDoPlano(p.plano)).find((r) => r !== null) ?? a.plano ?? null
}
const PREPARA_EXECUCAO = 'preparar_execucao_do_plano'

const Alerta = ({ children }: { children: string }) => <div className="c5-alerta-d"><IconeC5 nome="espera" /><span>{children}</span></div>
/** 26/12: o aviso saiu do topo da conversa e fica aqui, dizendo o que foi lido; sem a lista (conversa antiga), a frase geral. */
const AlertaDeClientes = ({ leu }: { leu?: readonly string[] }) => <Alerta>{`Nesta conversa eu li ${leu?.length ? oQueLiDeFora(leu) : 'texto de fora da sua equipe (mensagens, páginas ou arquivos)'}. Confira se o pedido veio mesmo de você.`}</Alerta>
function AlertaDeOrigem({ a }: { a: AprovacaoNaTela }) {
  if (!a.semOrigem.length) return null
  return <Alerta>{`Não achei de onde veio ${a.semOrigem.map((f) => `“${f.bruto}”`).join(', ')}: fui eu que escolhi. Confira antes de aprovar.`}</Alerta>
}

/**
 * Depois de uma decisão ou de uma prévia nova, o botão de aprovar espera este tempo para valer. A ação
 * seguinte aparece no mesmo lugar da anterior: um segundo clique logo em seguida aprovaria o que a pessoa
 * ainda não viu.
 */
export const ESPERA_PARA_APROVAR_MS = 800

/**
 * Arma o botão de aprovar a cada prévia nova (`chave`): leva o que rola (a caixa da decisão ou o corpo da folha) ao
 * topo, põe o foco nele quando o foco já estava ali (ou perdido na página) e só libera o botão depois da espera.
 */
function useBotaoArmado(chave: string | null, onde: RefObject<HTMLElement | null>): boolean {
  const [armado, setArmado] = useState<string | null>(null)
  useEffect(() => {
    if (chave === null) return
    const el = onde.current
    const area = el?.closest('.c5-doca, .c5-rev') ?? null
    const rola = area?.classList.contains('c5-rev') ? el : area
    if (rola) rola.scrollTop = 0
    const foco = document.activeElement
    if (el && (!foco || foco === document.body || area?.contains(foco))) el.focus({ preventScroll: true })
    const espera = window.setTimeout(() => setArmado(chave), ESPERA_PARA_APROVAR_MS)
    return () => window.clearTimeout(espera)
  }, [chave, onde])
  return chave !== null && armado === chave
}

/** Como a tela chama a ação: o título da folha, os botões e o ícone do cartão. */
function jeitoDaAcao(a: AprovacaoNaTela, previas: PreviaDaAcao[]): { folha: string; revisar: string; botao: string; icone: NomeDoIcone } {
  const base = tituloDaAprovacao(a).botao
  const p = previas[0]
  if (previas.length > 1) return { folha: `Revisar ${previas.length} ações`, revisar: `Revisar as ${previas.length}`, botao: `${base} as ${previas.length}`, icone: 'plano' }
  if (lerPagina(p?.pagina)) return { folha: 'Revisar a página', revisar: 'Revisar e publicar', botao: 'Publicar', icone: 'relatorio' }
  if (p && ehMensagem(p)) {
    if (/agend/i.test(p.titulo)) return { folha: 'Revisar o agendamento', revisar: 'Revisar e agendar', botao: 'Agendar', icone: 'campanha' }
    return { folha: 'Revisar o envio', revisar: 'Revisar e enviar', botao: p.itens && p.itens.total > 1 ? `Enviar para ${p.itens.total.toLocaleString('pt-BR')}` : 'Enviar', icone: 'campanha' }
  }
  return { folha: 'Revisar a ação', revisar: `Revisar e ${base.toLowerCase()}`, botao: base, icone: 'config' }
}

/**
 * A mudança simples se aprova no próprio cartão: uma ação só, de risco baixo ou médio, com volta, sem nada que peça
 * atenção e com tudo o que a aprovação cobre visível em poucas linhas. Na dúvida, abre a folha.
 */
function cabeNoCartao(a: AprovacaoNaTela, previa: EstadoDaPrevia, plano: RefDoPlano | null): boolean {
  if (previa.fase !== 'pronta' || previa.previas.length !== 1) return false
  const p = previa.previas[0]
  const calmas = (x: PreviaDaAcao['automacoes']) => !x || (x.conferidas && !x.disparadas.length)
  return !a.critica && (a.risco === 'low' || a.risco === 'medium') && a.classe === 'comum'
    && !a.contaminada && !a.semOrigem.length && !a.motivo && !a.devolvida && !plano && p.desfazer === undefined
    && !ehMensagem(p) && !p.semVolta && !p.texto && !p.itens && !p.kit && !p.pagina && !p.regras?.length && calmas(p.automacoes) && calmas(p.automacoes === undefined ? a.automacoes : null)
    && cabeEmLinhas(p)
}

/**
 * O que mudou na prévia relida. A renovada pelo gateway (onda 3, §2.8) diz se mudou desde a primeira; as outras, se
 * os detalhes foram atualizados ou só conferidos de novo.
 */
function AvisoDaReleitura({ p, verbo }: { p: Extract<EstadoDaPrevia, { fase: 'pronta' }>; verbo: 'confirmar' | 'aprovar' }) {
  if (p.renovada) return <Alerta>{p.renovada.mudou ? `Mudou desde a primeira prévia: confira antes de ${verbo}.` : 'Atualizei os detalhes: nada mudou.'}</Alerta>
  if (p.atualizada) return <Alerta>{`Os detalhes foram atualizados agora. Confira de novo antes de ${verbo}.`}</Alerta>
  if (p.conferida) return <Alerta>{`Os detalhes foram conferidos de novo. Confira e ${verbo === 'confirmar' ? 'confirme' : 'aprove'}.`}</Alerta>
  return null
}

function IconeDaDecisao({ a, resultado }: { a: AprovacaoNaTela; resultado: ResultadoDoItem[] | null }) {
  if (resultado) {
    if (resultado.every((r) => r.desfecho === 'feita')) return <IconeC5 nome="check" tamanho={16} className="c5-ok" />
    return <IconeC5 nome={resultado.some((r) => r.desfecho === 'nao_feita') ? 'fechar' : 'espera'} tamanho={16} className="c5-no" />
  }
  if (a.estado === 'aprovada') return <IconeC5 nome="check" tamanho={16} className="c5-ok" />
  return <IconeC5 nome={a.estado === 'expirada' || a.estado === 'vencida' ? 'espera' : 'fechar'} tamanho={16} className="c5-no" />
}

const Esqueleto = () => <div className="c5-esqueleto" aria-hidden="true"><div className="c5-esq-l" style={{ width: '80%' }} /><div className="c5-esq-l" style={{ width: '55%' }} /></div>

/** O que ficou registrado na conversa: a prévia não é gravada, só o que foi pedido. */
function Registro({ a }: { a: AprovacaoNaTela }) {
  const acoes = acoesRegistradas(a)
  if (acoes.length) return <ol className="c5-previas">{acoes.map((x, i) => <li key={i}><bdi>{x}</bdi></li>)}</ol>
  return <dl className="c5-detalhes">{camposLegiveis(a.entrada).map((c, i) => <div key={i} className="c5-det"><dt>{c.rotulo}</dt><dd>{c.codigo ? <code>{c.valor}</code> : <Valor valor={c.valor} />}</dd></div>)}</dl>
}

/** Onda 3, §9.4: o desfecho de um item, no lugar de "Aprovada". */
const desfechoDoItem = (r: ResultadoDoItem) =>
  r.desfecho === 'feita' ? 'Feita' : r.desfecho === 'nao_feita' ? `Não feita${r.motivo ? `: ${r.motivo}` : ''}` : 'Confira no app'

/** "49 feitas, 1 para conferir" (só as partes que existem). */
function resumoDoResultado(itens: ResultadoDoItem[]): string {
  const conta = (d: ResultadoDoItem['desfecho']) => itens.filter((r) => r.desfecho === d).length
  const feitas = conta('feita')
  const naoFeitas = conta('nao_feita')
  const confira = conta('confira')
  return [
    feitas && `${feitas} ${feitas === 1 ? 'feita' : 'feitas'}`,
    naoFeitas && `${naoFeitas} não ${naoFeitas === 1 ? 'feita' : 'feitas'}`,
    confira && `${confira} para conferir`,
  ].filter(Boolean).join(', ')
}

const RESULTADOS_A_VISTA = 5

/** Cada item com o desfecho; os primeiros à vista e "Ver os N" para a lista inteira. */
function ResultadoDosItens({ itens }: { itens: ResultadoDoItem[] }) {
  const [todos, setTodos] = useState(false)
  const vistos = todos ? itens : itens.slice(0, RESULTADOS_A_VISTA)
  return (
    <>
      <ul className="c5-resultado" aria-label="Resultado de cada item">
        {vistos.map((r, i) => <li key={i} className={r.desfecho === 'feita' ? undefined : 'c5-resultado-' + r.desfecho}><b>{desfechoDoItem(r)}</b> · <bdi>{r.acao}</bdi></li>)}
      </ul>
      {itens.length > RESULTADOS_A_VISTA && <button type="button" className="c5-lnk" aria-expanded={todos} onClick={() => setTodos((x) => !x)}>{todos ? 'Mostrar menos' : `Ver os ${itens.length}`}</button>}
    </>
  )
}

/** A linha que fica depois de decidida (abre os detalhes: a prévia que a pessoa viu ou, reaberta, o registro). */
function Decidida({ a, previa, aoPedir, desfazerBloqueado }: { a: AprovacaoNaTela; previa: EstadoDaPrevia; aoPedir?: (pedido: string) => void; desfazerBloqueado?: boolean }) {
  const [aberta, setAberta] = useState(false)
  // A que não saiu por causa do arquivo também mostra o resultado (Não feita: motivo), não "Recusada".
  const resultado = (a.estado === 'aprovada' || a.naoFeita) && a.resultado?.length ? a.resultado : null
  const vistas = previa.fase === 'pronta' ? previa.previas : []
  const titulo = vistas.length > 1 ? `${vistas.length} ações` : vistas[0]?.titulo ?? tituloDoRegistro(a)
  const temDetalhes = vistas.length > 0 || acoesRegistradas(a).length > 0 || camposLegiveis(a.entrada).length > 0
  // O plano aprovado: o andamento e o resultado de cada item (e o Desfazer), consultados no backend.
  const plano = a.estado === 'aprovada' ? refDoPlano(a, vistas) ?? refGuardadaDoPlano(a.acaoId) : null
  return (
    <section aria-label={`${a.critica ? 'Confirmação' : 'Aprovação'}: ${titulo}`}>
      <div className="c5-decisao c5-feita">
        <IconeDaDecisao a={a} resultado={resultado} />
        <span className="c5-txt"><b>{resultado ? (resultado.length === 1 ? desfechoDoItem(resultado[0]) : resumoDoResultado(resultado)) : FIM[a.estado]}</b> · <bdi>{titulo}</bdi>{a.estado === 'expirada' ? ' (o trabalho parou antes da decisão)' : a.estado === 'vencida' ? ' (ninguém decidiu no prazo)' : ''}</span>
        {temDetalhes && <button type="button" className="c5-lnk" aria-expanded={aberta} onClick={() => setAberta((x) => !x)}>{aberta ? 'Ocultar' : 'Ver'}</button>}
      </div>
      {resultado && resultado.length > 1 && !plano && <ResultadoDosItens itens={resultado} />}
      {plano && <AndamentoDoPlano id={plano.id} acao={plano.acao} aoPedir={aoPedir} bloqueado={desfazerBloqueado} />}
      {aberta && <div className="c5-registro">{vistas.length > 1 ? <ListaDePrevias previas={vistas} /> : vistas.length ? <DetalhesDaPrevia p={vistas[0]} /> : <Registro a={a} />}</div>}
    </section>
  )
}

export function CartaoAprovacao({ a, previa = CARREGANDO, aoBuscarPrevia, aoDecidir, aoPedir, desfazerBloqueado, leuDeFora, erro }: {
  a: AprovacaoNaTela
  /** O que deu errado ao decidir: a folha cobre a conversa, onde o erro aparece. */
  erro?: string | null
  /** O que foi lido de fora nesta conversa (web, clientes, anexo, conversas). */
  leuDeFora?: readonly string[]
  /** Sem ela (ainda não chegou), o cartão espera. */
  previa?: EstadoDaPrevia
  aoBuscarPrevia: () => void
  aoDecidir: (d: DecisaoDaPessoa) => Promise<void>
  /** Manda um pedido ao Copiloto (o Desfazer do plano executado). */
  aoPedir?: (pedido: string) => void
  /** Há outro cartão aberto na conversa: o Desfazer do plano espera. */
  desfazerBloqueado?: boolean
}) {
  const [enviando, setEnviando] = useState<'principal' | 'recusar' | null>(null)
  const [lista, setLista] = useState<ListaVista>('carregando')
  // A senha do Wi-Fi que a página entrega: só neste cartão, e daqui direto ao servidor.
  const [wifi, setWifi] = useState<Record<string, Wifi>>({})
  const [wifiFalhou, setWifiFalhou] = useState(false)
  const [paginasVistas, setPaginasVistas] = useState<ReadonlySet<string>>(new Set())
  const [revisando, setRevisando] = useState(false)
  const cartao = useRef<HTMLElement>(null)
  const corpo = useRef<HTMLDivElement>(null)
  const agora = useAgora()
  const chave = previa.fase === 'pronta' ? `${a.acaoId} ${previa.hash}` : null
  const armadoNoCartao = useBotaoArmado(chave, cartao)
  const armadoNaFolha = useBotaoArmado(revisando ? chave : null, corpo)
  // A página começa a abrir com o cartão: a miniatura mostra qual é, e a folha já a encontra pronta.
  const pagina = usePaginaPronta(a.estado === 'aberta' && previa.fase === 'pronta' ? lerPagina(previa.previas[0]?.pagina)?.arquivoId ?? null : null)
  const plano = refDoPlano(a, previa.fase === 'pronta' || previa.fase === 'incompleta' ? previa.previas : [])
  const planoGuardar = plano?.id
  useEffect(() => { if (plano && a.estado === 'aberta') guardarRefDoPlano(a.acaoId, plano) }, [a.acaoId, a.estado, planoGuardar]) // eslint-disable-line react-hooks/exhaustive-deps
  if (a.estado !== 'aberta') return <Decidida a={a} previa={previa} aoPedir={aoPedir} desfazerBloqueado={desfazerBloqueado} />

  const decidir = async (botao: 'principal' | 'recusar', d: DecisaoDaPessoa) => {
    setEnviando(botao)
    try { await aoDecidir(d) } finally { setEnviando(null) }
  }
  const esperamWifi = pedemWifi(previa.fase === 'pronta' ? previa.previas : [])
  const faltaWifi = esperamWifi.some((id) => !wifiCompleto(wifi[id]))
  /** Ninguém publica o que não viu: a página ainda abre, ou não abriu. */
  const faltaVer = previa.fase === 'pronta' && previa.previas.some((p) => { const pg = lerPagina(p.pagina); return pg !== null && !paginasVistas.has(pg.arquivoId) })
  /** Sem o Wi-Fi guardado, a página iria ao ar sem a senha: a aprovação só sai depois dele. */
  const aprovar = async (hash: string) => {
    if (esperamWifi.length) {
      setEnviando('principal')
      setWifiFalhou(false)
      try { for (const id of esperamWifi) await paginasApi.guardarWifi(id, wifi[id]) } catch { setWifiFalhou(true); setEnviando(null); return }
    }
    await decidir('principal', { aprovar: true, previa: hash })
  }
  const doWifi = { valores: wifi, aoMudar: (id: string, w: Wifi) => { setWifiFalhou(false); setWifi((x) => ({ ...x, [id]: w })) }, travado: enviando !== null, pagina, aoVer: (id: string) => setPaginasVistas((x) => (x.has(id) ? x : new Set([...x, id]))) }
  // O botão some ao carregar de novo: o foco fica no cartão, e não perdido na página.
  const buscarDeNovo = () => { cartao.current?.focus(); aoBuscarPrevia() }
  const previas = previa.fase === 'pronta' || previa.fase === 'incompleta' ? previa.previas : []
  const varias = previas.length > 1
  const padrao = tituloDaAprovacao(a)
  const titulo = varias ? `${previas.length} ações para ${a.critica ? 'confirmar' : 'aprovar'}` : lerKit(previas[0]?.kit) ? TITULO_DO_KIT : previas[0]?.titulo ?? padrao.titulo
  const prazo = previa.fase === 'pronta' ? prazoDaPrevia(previas) : null
  // Onda 6, §3.5: executar o plano só com a lista inteira à vista (a prévia traz uma amostra); sem ela, "preparar de novo".
  const planosDoLote = previas.filter((p) => p.ferramenta === PREPARA_EXECUCAO).length
  const executaPlano = planosDoLote > 0
  // Dois planos no mesmo lote: só um tem lista à vista, então nenhum se aprova.
  const semListaDoPlano = executaPlano && (!plano || planosDoLote > 1)
  const listaNaoVale = executaPlano && Boolean(plano) && lista !== 'pronto'
  const desfazer = previas.find((p) => p.desfazer !== undefined)?.desfazer
  const desfazDoPlano = plano?.acao === 'desfazer' && desfazer !== undefined ? lerPreviaDoDesfazer(desfazer) : null
  const problema = impedimento(previa) ?? (semListaDoPlano && previa.fase === 'pronta' ? SEM_PREVIA.semLista : null)
  // Onda 3, §2.8: o prazo da espera manda; o da prévia (que o gateway renova) só vale no gateway de antes.
  const espera = a.venceEm ? textoDaEspera(a.venceEm, agora) : null
  // A prévia é mais nova que o evento: só sem ela (conversa antiga, ou ainda carregando) valem as do evento.
  const automacoesDoEvento = previas.some((p) => p.automacoes !== undefined) ? null : a.automacoes
  const jeito = jeitoDaAcao(a, previas)
  const direta = cabeNoCartao(a, previa, plano)
  const nomeDaDecisao = `${a.critica ? 'Confirmação' : 'Aprovação'}: ${titulo}`
  const verbo = a.critica ? 'confirmar' : 'aprovar'
  const semVolta = previas.filter((p) => p.semVolta).length
  const carregando = enviando === 'principal' && 'c5-carregando'
  const prepararDeNovo = (motivo: string) => <button type="button" className={cn('c5-bt-pri', carregando)} disabled={Boolean(enviando)} onClick={() => void decidir('principal', { aprovar: false, motivo })}>Preparar de novo</button>
  /** O que falta para o botão valer; sem falta, o que vai acontecer. */
  const falta = previa.fase !== 'pronta' ? 'Atualizando os detalhes…' : faltaVer ? 'Dá para publicar assim que a página aparecer aqui.' : faltaWifi ? 'Preencha a rede e a senha do Wi-Fi para publicar.' : null
  return (
    <>
      <section ref={cartao} tabIndex={-1} aria-label={nomeDaDecisao} aria-busy={previa.fase === 'carregando'} className="c5-decisao c5-com-previa c5-curta">
        <TopoDoCartao icone={jeito.icone} mini={pagina.html !== null && <MiniaturaDaPagina html={pagina.html} />} titulo={titulo}>
          {varias ? <span><bdi>{previas[0].titulo}</bdi>{` e mais ${previas.length - 1}`}</span> : previas[0] && <span><bdi>{previas[0].efeito}</bdi></span>}
          {espera ? <small>{espera}</small> : prazo !== null && <small>Vale até {hora(prazo)}</small>}
        </TopoDoCartao>
        <p role="status" className="sr-only">{previa.fase === 'carregando' ? 'Buscando os detalhes da ação' : previa.fase === 'pronta' ? 'Detalhes da ação prontos para conferir' : ''}</p>
        {previa.fase === 'carregando' && <Esqueleto />}
        {a.devolvida && <Alerta>{a.devolvida}</Alerta>}
        {direta && previa.fase === 'pronta' && <><AvisoDaReleitura p={previa} verbo={verbo} /><LinhasDaPrevia p={previas[0]} /></>}
        {problema && <p role="alert" className="c5-sem-previa">{problema}</p>}
        <div className="c5-par">
          <button type="button" className="c5-bt-sec" disabled={Boolean(enviando)} onClick={() => void decidir('recusar', { aprovar: false })}>Recusar</button>
          {previa.fase === 'erro' ? <button type="button" className="c5-bt-pri" disabled={Boolean(enviando)} onClick={buscarDeNovo}>Tentar de novo</button>
            : previa.fase === 'incompleta' || (previa.fase === 'pronta' && semListaDoPlano) ? prepararDeNovo(PREPARAR_DE_NOVO)
              : direta && previa.fase === 'pronta' ? <button type="button" className={cn('c5-bt-pri', carregando)} disabled={Boolean(enviando) || !armadoNoCartao} onClick={() => void aprovar(previa.hash)}>{jeito.botao}</button>
                : <button type="button" className="c5-bt-pri" aria-haspopup="dialog" disabled={Boolean(enviando) || previa.fase !== 'pronta'} onClick={() => { setLista('carregando'); setRevisando(true) }}>{previa.fase === 'pronta' ? jeito.revisar : 'Revisar'}</button>}
        </div>
      </section>
      <FolhaDeRevisao aberta={revisando && !direta && !problema} titulo={jeito.folha} rotulo={`${jeito.folha}: ${titulo}`} aoFechar={() => setRevisando(false)} corpo={corpo} pe={(
        <>
          {wifiFalhou ? <p role="alert" className="c5-falta">Não consegui guardar a senha do Wi-Fi. Nada foi publicado. Tente de novo.</p>
            : erro && !enviando ? <p role="alert" className="c5-falta">{erro}</p>
              : falta ? <p className="c5-falta">{falta}</p>
                : <p>{semVolta > 0 && <b>{semVolta === previas.length ? 'Não dá para desfazer depois.' : `${semVolta} ${semVolta === 1 ? 'não tem' : 'não têm'} como desfazer.`} </b>}{!varias && previas[0] && <bdi>{previas[0].efeito}</bdi>}{lerPagina(previas[0]?.pagina) && !varias && ' Você pode pausar quando quiser.'}</p>}
          {previa.fase === 'pronta' && executaPlano && lista === 'mudou' ? prepararDeNovo(MOTIVO_DO_PLANO_MUDOU)
            : <button type="button" className={cn('c5-bt-pri', carregando)} disabled={previa.fase !== 'pronta' || Boolean(enviando) || !armadoNaFolha || listaNaoVale || faltaWifi || faltaVer} onClick={() => { if (previa.fase === 'pronta') void aprovar(previa.hash) }}>{jeito.botao}</button>}
        </>
      )}>
        {previa.fase === 'carregando' && <Esqueleto />}
        {a.devolvida && <Alerta>{a.devolvida}</Alerta>}
        {previa.fase === 'pronta' && <AvisoDaReleitura p={previa} verbo={verbo} />}
        {a.motivo === 'automacao' && <Alerta>Pedimos você porque isto dispara uma automação que fala com o paciente.</Alerta>}
        {a.contaminada && <AlertaDeClientes leu={leuDeFora} />}
        <AlertaDeOrigem a={a} />
        {varias ? <ListaDePrevias previas={previas} wifi={doWifi} /> : previas[0] && <DetalhesDaPrevia p={previas[0]} wifi={doWifi} naFolha={{ risco: a.risco && a.risco !== 'low' ? RISCO_EM_PORTUGUES[a.risco] ?? a.risco : null, titulo }} />}
        {plano?.acao === 'executar' && executaPlano && <PlanoParaAprovar id={plano.id} versaoDaPrevia={plano.versao} aoVer={setLista} />}
        {desfazDoPlano && plano && <PreviaDoDesfazerNaTela d={desfazDoPlano} aoPreparar={(chaves) => void decidir('principal', { aprovar: false, motivo: motivoDoMesmoAssim(plano.id, chaves) })} />}
        <AutomacoesDaAcao automacoes={automacoesDoEvento} />
        <details className="c5-tecnico">
          <summary>Ver detalhes técnicos</summary>
          <pre>{JSON.stringify(a.entrada, null, 2)}</pre>
        </details>
      </FolhaDeRevisao>
    </>
  )
}

/** O alto do cartão curto: a miniatura (ou o ícone), o que é e a consequência. */
function TopoDoCartao({ icone, mini, titulo, children }: { icone: NomeDoIcone; mini?: ReactNode; titulo: string; children?: ReactNode }) {
  return (
    <div className="c5-curta-topo">
      {mini || <span className="c5-curta-ic" aria-hidden="true"><IconeC5 nome={icone} tamanho={20} /></span>}
      <div><h4><bdi>{titulo}</bdi></h4>{children}</div>
    </div>
  )
}

const CUIDADO_DA_CLASSE: Record<string, string> = {
  acesso: 'muda quem vê ou faz o quê na conta',
  paciente: 'muda o que a IA diz ou o que chega a pacientes',
}
/**
 * Por que a mudança entra desmarcada no lote (nulo: entra marcada). Risco alto, as classes `acesso` e
 * `paciente` e a escrita pedida pela automação a pessoa decide uma a uma; sem o risco ou a classe no evento, na
 * dúvida, também.
 */
function cuidadoNoLote(a: AprovacaoNaTela, previa: EstadoDaPrevia): string | null {
  // Onda 2, §3: a automação é o que trouxe a pessoa; marcada de saída, ela aprovaria sem olhar.
  if (a.motivo === 'automacao') return 'Dispara uma automação que fala com o paciente: confira antes de marcar'
  if (a.motivo === 'automacao_nao_conferida') return 'Dispara uma automação que não deu para conferir: confira antes de marcar'
  // Em "Perguntar sempre" não há `motivo`: só a prévia pronta diz que a automação fala com o paciente ou chama fora.
  if (previa.fase === 'pronta') {
    const automacoes = previa.previas.map((p) => p.automacoes).filter((x) => x !== undefined && x !== null)
    if (automacoes.some((x) => !x.conferidas)) return 'Dispara uma automação que não deu para conferir: confira antes de marcar'
    if (automacoes.some(automacoesPedemCuidado)) return 'Dispara uma automação que fala com o paciente ou chama um sistema de fora: confira antes de marcar'
  }
  const alto = a.risco !== 'low' && a.risco !== 'medium'
  if (!alto && a.classe === 'comum') return null
  const risco = `Risco ${alto ? RISCO_EM_PORTUGUES[a.risco] ?? 'alto' : RISCO_EM_PORTUGUES[a.risco]}`
  return `${risco}: ${CUIDADO_DA_CLASSE[a.classe] ?? 'confira antes de marcar'}`
}

/**
 * Várias mudanças esperando ao mesmo tempo: conferir cada uma, desmarcar as que não valem e decidir de uma vez.
 * As escolhas ficam fora (`escolhas`, por ação) para durar quando uma crítica toma a vez e o lote volta.
 */
export function RevisaoEmLote({ abertas, previas, escolhas, aoEscolher, aoBuscarPrevia, aoDecidir, aoEnviar, leuDeFora }: {
  abertas: AprovacaoNaTela[]
  leuDeFora?: readonly string[]
  previas: Record<string, EstadoDaPrevia>
  /** Marcada ou não, por ação; a que falta entra pelo padrão e é gravada logo. */
  escolhas: Readonly<Record<string, boolean>>
  aoEscolher: (mudancas: Record<string, boolean>) => void
  aoBuscarPrevia: (acaoId: string) => void
  aoDecidir: (acaoId: string, d: DecisaoDaPessoa) => Promise<void>
  /** As decisões começaram (true) ou acabaram de sair (false). */
  aoEnviar?: (enviando: boolean) => void
}) {
  const [enviando, setEnviando] = useState(false)
  const [revisando, setRevisando] = useState(false)
  const agora = useAgora()
  const secao = useRef<HTMLElement>(null)
  const corpo = useRef<HTMLDivElement>(null)
  // As que já esperavam na primeira renderização e não pedem cuidado entram marcadas; as que chegam depois, desmarcadas.
  const iniciais = useRef<Set<string> | null>(null)
  if (iniciais.current === null) iniciais.current = abertas.every((a) => !(a.acaoId in escolhas)) ? new Set(abertas.map((a) => a.acaoId)) : new Set()
  const padrao = (a: AprovacaoNaTela) => iniciais.current!.has(a.acaoId) && !cuidadoNoLote(a, previas[a.acaoId] ?? CARREGANDO)
  useEffect(() => {
    // O padrão só é gravado com a prévia à mão: é ela que diz se a automação fala com o paciente.
    const faltam = abertas.filter((a) => !(a.acaoId in escolhas) && (previas[a.acaoId] ?? CARREGANDO).fase !== 'carregando')
    if (faltam.length) aoEscolher(Object.fromEntries(faltam.map((a) => [a.acaoId, padrao(a)])))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abertas, escolhas, previas])
  const itens = abertas.map((a) => {
    const previa = previas[a.acaoId] ?? CARREGANDO
    return { a, previa, hash: previa.fase === 'pronta' && (escolhas[a.acaoId] ?? padrao(a)) ? previa.hash : null }
  })
  const marcadas = itens.filter((x) => x.hash).length
  const nomes = itens.map(({ a, previa }) => ((previa.fase === 'pronta' || previa.fase === 'incompleta') && previa.previas[0]?.titulo) || tituloDaAprovacao(a).titulo)
  // O lote vale até o primeiro prazo que vence.
  const menorPrazo = abertas.reduce<string | null>((m, a) => (a.venceEm && Number.isFinite(Date.parse(a.venceEm)) && (m === null || Date.parse(a.venceEm) < Date.parse(m)) ? a.venceEm : m), null)
  const espera = menorPrazo ? textoDaEspera(menorPrazo, agora) : null
  const buscando = itens.some((x) => x.previa.fase === 'carregando')
  const chave = buscando ? null : itens.map(({ a, previa }) => `${a.acaoId} ${previa.fase === 'pronta' ? previa.hash : '-'}`).join(' ')
  // O cartão curto pega o foco ao aparecer; quem aprova é o botão da folha, com a lista à vista.
  useBotaoArmado(chave, secao)
  const armado = useBotaoArmado(revisando ? chave : null, corpo)
  const enviar = async (recusarTodas = false) => {
    setEnviando(true)
    aoEnviar?.(true)
    // Cada uma vai com o hash que estava à vista no clique.
    try { for (const { a, hash } of itens) await aoDecidir(a.acaoId, hash && !recusarTodas ? { aprovar: true, previa: hash } : { aprovar: false }) } finally { setEnviando(false); setRevisando(false); aoEnviar?.(false) }
  }
  return (
    <>
      <section ref={secao} tabIndex={-1} aria-label="Revisão em lote" aria-busy={buscando} className="c5-decisao c5-com-previa c5-curta">
        <TopoDoCartao icone="plano" titulo={`${abertas.length} mudanças esperam a sua aprovação`}>
          <span><bdi>{nomes[0]}</bdi>{nomes.length > 1 && ` e mais ${nomes.length - 1}`}</span>
          {espera && <small>{espera}</small>}
        </TopoDoCartao>
        <div className="c5-par">
          <button type="button" className="c5-bt-sec" disabled={enviando} onClick={() => void enviar(true)}>Recusar todas</button>
          <button type="button" className={cn('c5-bt-pri', enviando && 'c5-carregando')} aria-haspopup="dialog" disabled={enviando} onClick={() => setRevisando(true)}>{`Revisar as ${abertas.length}`}</button>
        </div>
      </section>
      <FolhaDeRevisao aberta={revisando} titulo={`Revisar ${abertas.length} mudanças`} rotulo={`Revisar ${abertas.length} mudanças`} aoFechar={() => setRevisando(false)} corpo={corpo} pe={(
        <>
          <p>{buscando ? 'Buscando os detalhes…' : `${marcadas} de ${abertas.length} marcadas. Desmarque o que não deve acontecer.`}</p>
          <button type="button" className={cn('c5-bt-pri', enviando && 'c5-carregando')} disabled={enviando || buscando || !armado} onClick={() => void enviar()}>
            {buscando ? 'Aprovar' : !marcadas ? 'Recusar todas' : marcadas === abertas.length ? `Aprovar as ${marcadas}` : `Aprovar ${marcadas} e recusar ${abertas.length - marcadas}`}
          </button>
        </>
      )}>
      {abertas.some((a) => a.contaminada) && <AlertaDeClientes leu={leuDeFora} />}
      <div className="c5-escolhas" role="group" aria-label="Mudanças">
        {itens.map(({ a, previa, hash }, i) => {
          const vistas = previa.fase === 'pronta' || previa.fase === 'incompleta' ? previa.previas : []
          const titulo = vistas[0]?.titulo ?? tituloDaAprovacao(a).titulo
          const cuidado = cuidadoNoLote(a, previa)
          return (
            <div key={a.acaoId} className="c5-item-lote">
              <button type="button" className="c5-escolha" role="checkbox" aria-checked={hash !== null} disabled={enviando || previa.fase !== 'pronta'} onClick={() => aoEscolher({ [a.acaoId]: hash === null })}>
                <span className="c5-k">{hash ? <IconeC5 nome="check" tamanho={14} /> : i + 1}</span>
                <span className="c5-txt"><bdi>{titulo}</bdi>{vistas[0] && <small><bdi>{vistas[0].efeito}</bdi></small>}{cuidado && <small className="c5-cuidado">{cuidado}</small>}</span>
              </button>
              {previa.fase === 'carregando' && <Esqueleto />}
              {previa.fase === 'pronta' && <AvisoDaReleitura p={previa} verbo="aprovar" />}
              {vistas.map((p, k) => <DetalhesDaPrevia key={k} p={p} />)}
              {(previa.fase === 'erro' || previa.fase === 'incompleta') && (
                <div className="c5-sem-previa">
                  <span>Não consegui os detalhes completos desta mudança. Sem eles, ela não pode ser aprovada.</span>
                  <button type="button" className="c5-bt-sec" disabled={enviando} aria-label={`Tentar de novo: ${titulo}`} onClick={() => aoBuscarPrevia(a.acaoId)}>Tentar de novo</button>
                </div>
              )}
              <AlertaDeOrigem a={a} />
            </div>
          )
        })}
      </div>
      </FolhaDeRevisao>
    </>
  )
}
