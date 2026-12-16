// ─── A conversa com o Copiloto (visual v5) ───────────────────────────────────
//
// Usada na página /copilot e no painel/gaveta. A conversa nasce no primeiro pedido; tudo o que aparece
// sai da trilha gravada no gateway. Visual v5: a decisão pendente (pergunta ou aprovação) fica encaixada
// no topo da caixa de pedido, num bloco só; escrever na caixa nessa hora responde a pergunta ou recusa a
// ação dizendo o que fazer de diferente. A folha do artefato fica ao lado (ou por cima, quando estreito);
// os arquivos gerados (PDF, HTML, imagem) abrem na mesma folha, um de cada vez.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useCobrancaOculta } from '@/hooks/useCobrancaOculta'
import { homeApi } from '@/services/api'
import { cn } from '@/lib/utils'
import { copilotoApi, ErroDoCopiloto, type ExtrasDoPedido, type ModoDaConversa, type NivelDaConversa } from './api'
import { CaixaDePedido, type ModosDoPedido, type PedidoNaFila } from './CaixaDePedido'
import { TAREFAS_PRONTAS, type Mencao } from './comandos'
import { lerPadroes } from './padroes'
import { ANEXOS_POR_PEDIDO, problemaDoArquivo, type AnexoNaCaixa } from './anexosNaCaixa'
import { Cabecalho, type CabecalhoDaConversa } from './Cabecalho'
import { IndicadorDaFranquia, PilulaDoModo, PilulaDoNivel } from './Controles'
import { aquecerCopiloto } from './aquecer'
import { acoesAbertas, arquivosDaConversa, conversaEmMarkdown, esperandoVoce, separarResposta, turnoDaMensagem } from './estado'
import { FolhaDoArquivo, FolhaDoArtefato } from './Artefatos'
import { baixarBlob, cacheDeArquivos, type ArquivoDoCopiloto } from './arquivosGerados'
import { artefatosDaConversa, NOME_DO_TIPO, type Artefato } from './leitorDeArtefatos'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { Turno, type AcoesDoTurno } from './Turno'
import { usePrevias } from './previas'
import { avisoAntesDeEnviar, useFranquia } from './consumo'
import { useConversa } from './useConversa'
import { CartaoAprovacao, RevisaoEmLote } from './CartaoAprovacao'
import { CartaoPerguntas } from './CartaoPerguntas'
import { IconeC5 } from './IconesDoCopiloto'
import { IconeRamo, Marca } from './Marca'
import { avisar } from './avisos'
import './v5.css'
import './v5-app.css'

/**
 * Depois do aceite (ou de um "ainda trabalhando" num pedido da fila), a fila espera o turno aparecer na
 * trilha: o aceite e a trilha chegam por conexões diferentes. Se a trilha demorar, ela tenta de novo depois
 * deste tempo, e o gateway diz se ainda está ocupado (sem parar a fila nem mostrar erro).
 */
const ESPERA_DA_FILA_MS = 2_000

const saudacao = (h: number) => (h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite')

/** "Agora na conta": três números vivos no estado vazio (o clique vira um pedido pronto). */
function AgoraNaConta({ aoPedir, paraVoce }: { aoPedir: (t: string) => void; paraVoce: number }) {
  const [n, setN] = useState<{ esperando: number; semDono: number | null; resolvidas: number } | null>(null)
  useEffect(() => {
    let vivo = true
    homeApi.getStats().then((r) => {
      if (!vivo) return
      const s = r.data
      setN({ esperando: s.waitingCount ?? s.queueCount ?? 0, semDono: s.unassignedCount ?? null, resolvidas: s.conversationsResolvedToday ?? 0 })
    }).catch(() => undefined)
    return () => { vivo = false }
  }, [])
  if (!n) return null
  return (
    <div className="c5-agora" role="list" aria-label="Agora na conta">
      <button type="button" role="listitem" onClick={() => aoPedir('Quem está esperando atendimento agora?')}>
        <span className="c5-k">Agora</span><b className="c5-num">{n.esperando}</b><small>conversas esperando{n.semDono ? `, ${n.semDono} sem responsável` : ''}</small>
      </button>
      <button type="button" role="listitem" onClick={() => aoPedir('Como está o atendimento de hoje?')}>
        <span className="c5-k">Hoje</span><b className="c5-num">{n.resolvidas}</b><small>conversas resolvidas</small>
      </button>
      <button type="button" role="listitem" onClick={() => aoPedir('O que está esperando uma decisão minha?')}>
        <span className="c5-k">Para você</span><b className="c5-num">{paraVoce}</b><small>esperando sua decisão</small>
      </button>
    </div>
  )
}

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
  // Relida a cada minuto e no fim de cada pedido (o consumo dele já conta).
  const franquia = useFranquia(c.estado.turnos.filter((t) => t.fim).length)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<ErroDoCopiloto | null>(null)
  const [nivelInicial, setNivelInicial] = useState<NivelDaConversa>(() => lerPadroes().nivel)
  const [modoInicial, setModoInicial] = useState<ModoDaConversa>(() => lerPadroes().modo)
  const fim = useRef<HTMLDivElement>(null)
  const rolagem = useRef<HTMLDivElement>(null)
  const colado = useRef(true)
  const [temNovas, setTemNovas] = useState(false)
  const [fila, setFila] = useState<PedidoNaFila[]>([])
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
      copilotoApi.anexar(arq)
        .then((r) => setAnexos((l) => l.map((a) => (a.chave === chave ? { ...a, estado: 'pronto', id: r.id } : a))))
        .catch((e: unknown) => setAnexos((l) => l.map((a) => (a.chave === chave ? { ...a, estado: 'erro', erro: e instanceof ErroDoCopiloto ? e.message : 'Não deu para anexar' } : a))))
    }
  }
  const tirarAnexo = (chave: string) => {
    const a = anexos.find((x) => x.chave === chave)
    if (a?.id) void copilotoApi.tirarAnexo(a.id).catch(() => undefined)
    setAnexos((l) => l.filter((x) => x.chave !== chave))
  }
  const proximoDaFila = useRef(1)

  const irParaOFim = useCallback((suave = false) => {
    fim.current?.scrollIntoView?.({ block: 'end', behavior: suave ? 'smooth' : 'auto' })
    colado.current = true
    setTemNovas(false)
  }, [])

  useEffect(() => {
    if (preparado) { setTexto(preparado); aoUsarPreparado?.() }
  }, [preparado, aoUsarPreparado])

  useEffect(() => {
    if (colado.current) irParaOFim()
    else setTemNovas(true)
  }, [c.estado.ultimoSeq, irParaOFim])

  const aoRolar = () => {
    const el = rolagem.current
    if (!el) return
    colado.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100
    if (colado.current) setTemNovas(false)
  }

  const trabalhavaAntes = useRef(false)
  useEffect(() => {
    if (trabalhavaAntes.current && !c.trabalhando) aoTerminarTurno?.()
    trabalhavaAntes.current = c.trabalhando
  }, [c.trabalhando, aoTerminarTurno])

  const erroVisivel = erro ?? c.erro
  const ocupado = enviando || c.trabalhando || filaEsperando !== null
  const enviandoAgora = useRef(false)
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
  const semAceite = useRef(new Map<string, { chave: string; destino: string; texto: string; turnosAntes: number; filaId?: number }>())
  const pedirComChave = async (destino: string, t: string, extra: ExtrasDoPedido, filaId?: number) => {
    const envio = JSON.stringify([destino, t, extra])
    const tentativa = { ...(semAceite.current.get(envio) ?? { chave: crypto.randomUUID(), destino, texto: t, turnosAntes: nTurnos }), filaId }
    semAceite.current.set(envio, tentativa)
    await copilotoApi.pedir(destino, t, tentativa.chave, extra)
    semAceite.current.delete(envio)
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
  const enviar = async (pedido = texto, daFila?: PedidoNaFila, anexosDoPedido?: string[]) => {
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
    if (ocupado || enviandoAgora.current) {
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
    setEnviando(true)
    setErro(null)
    setFilaParada(false)
    c.limparErro()
    const extrasDoEnvio = (x: string) => (anexosDoPedido ? { ...extras(x), anexos: anexosDoPedido } : extras(x))
    try {
      if (conversaId) {
        await pedirComChave(conversaId, t, extrasDoEnvio(t), daFila?.id)
      } else {
        // Se uma tentativa anterior parou no meio, a conversa já existe: segue dela. A pessoa pode ter mudado
        // o modo ou o nível depois da falha, e a conversa guardou o da tentativa: ajusta de novo os dois.
        const anterior = idRecemCriado.current
        idRecemCriado.current ??= (await copilotoApi.novaConversa({ nivel: nivelInicial })).id
        const nova = idRecemCriado.current
        if (anterior) await copilotoApi.ajustar(nova, { modo: modoInicial, nivel: nivelInicial })
        else if (modoInicial !== 'perguntar') await copilotoApi.ajustar(nova, { modo: modoInicial })
        await pedirComChave(nova, t, extrasDoEnvio(t), daFila?.id)
        irParaANova(nova)
      }
      setFilaEsperando({ texto: t, turnosAntes })
      // O que está na caixa agora é de outro rascunho: só sai quando o envio foi dele.
      if (!anexosDoPedido) esvaziarExtras()
      irParaOFim(true)
    } catch (e) {
      // Não enviou: o texto volta para onde estava (a fila ou a caixa), para a pessoa não perder o que escreveu.
      if (daFila) setFila((f) => [daFila, ...f])
      // O gateway ainda trabalha num pedido que a trilha não mostrou: a fila só espera, sem erro.
      if (daFila && e instanceof ErroDoCopiloto && e.codigo === 'ja_trabalhando') {
        setFilaEsperando({ texto: null, turnosAntes })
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

  useEffect(() => {
    if (ocupado || filaParada || !fila.length || c.estado.encerrada) return
    const [primeiro, ...resto] = fila
    setFila(resto)
    void enviar(primeiro.texto, primeiro)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ocupado, filaParada, fila.length])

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
  const versoesDosArquivos = useMemo(() => Object.fromEntries(arquivosDaConversa(c.estado).map((a) => [a.id, { versao: a.versao, de: a.de }])), [c.estado])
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
  const escolher = (alvo: { chave: string; seq: number } | null) => { setEscolha({ alvo, ate: novoAoVivo?.seq ?? -1 }); setArquivoAberto(null) }
  const grupoAberto = mostrado ? artefatos.find((g) => g.chave === mostrado.chave) ?? null : null
  const indiceAberto = grupoAberto ? Math.max(0, grupoAberto.versoes.findIndex((v) => v.seq === mostrado?.seq)) : 0
  const arquivoNaFolha = !grupoAberto && arquivoAberto?.conversa === conversaId ? arquivoAberto.arquivo : null
  // Um download por arquivo nesta conversa: abrir e baixar usam o mesmo blob.
  const arquivos = useMemo(() => cacheDeArquivos((id) => (conversaId ? copilotoApi.baixarArquivo(conversaId, id) : Promise.reject(new Error('Sem conversa')))), [conversaId])
  const largo = useMediaQuery('(min-width: 1024px)')
  const flutuante = Boolean(compacto) || !largo
  const algoNaFolha = Boolean(grupoAberto || arquivoNaFolha)
  const folhaAoLado = algoNaFolha && !flutuante
  useEffect(() => { aoMudarFolha?.(folhaAoLado) }, [folhaAoLado, aoMudarFolha])
  useEffect(() => { if (!algoNaFolha) setFolhaCheia(false) }, [algoNaFolha])
  useEffect(() => {
    if (!algoNaFolha) return
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.c5-camada [role="menu"], .c5-camada [role="dialog"]')) return
      if (folhaCheia) { setFolhaCheia(false); return }
      setEscolha({ alvo: null, ate: novoAoVivo?.seq ?? -1 })
      setArquivoAberto(null)
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [algoNaFolha, novoAoVivo, folhaCheia])

  const acoes: AcoesDoTurno = {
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
    responder: async (perguntaId, r) => {
      if (!conversaId) return
      try { await copilotoApi.responder(conversaId, perguntaId, r) } catch (e) { if (e instanceof ErroDoCopiloto) setErro(e) }
    },
    avaliar: async (seq, nota, detalhe) => {
      if (!conversaId) throw new Error('Sem conversa para avaliar')
      await copilotoApi.avaliar(conversaId, seq, nota, detalhe)
    },
    // Com `anexosDoPedido` (o "não começou"), um segundo clique enquanto o primeiro sai não vira outro pedido na fila.
    repetir: (pedido, anexosDoPedido) => { if (!anexosDoPedido || !(ocupado || enviandoAgora.current)) void enviar(pedido, undefined, anexosDoPedido) },
    // Clicar no cartão só abre (fechar é pelo X ou Esc).
    abrirArtefato: (a) => escolher({ chave: a.chave, seq: a.seq }),
    baixarArquivo: async (id, nome) => {
      if (!conversaId) return
      baixarBlob(await arquivos.obter(id), nome)
    },
    abrirArquivo: (a) => { escolher(null); setArquivoAberto({ conversa: conversaId, arquivo: a }) },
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

  // Cartão aberto antes da onda 3 (sem `venceEm` no evento): vale o prazo que o GET da conversa trouxe ao abrir.
  const comPrazo = <T extends { venceEm?: string | null }>(x: T, tipo: 'pergunta' | 'aprovacao'): T =>
    (x.venceEm || c.espera?.tipo !== tipo ? x : { ...x, venceEm: c.espera.venceEm })
  const doca = pendente && conversaId ? (
    pendente.tipo === 'pergunta' ? <CartaoPerguntas key={pendente.pergunta.id} p={comPrazo(pendente.pergunta, 'pergunta')} aoResponder={(r) => acoes.responder(pendente.pergunta.id, r)} />
      : pendente.tipo === 'lote' ? <RevisaoEmLote abertas={pendente.abertas} previas={previas} escolhas={escolhasDoLote} aoEscolher={(m) => setEscolhasDoLote((e) => ({ ...e, ...m }))} aoBuscarPrevia={(id) => void buscarPrevia(id)} aoDecidir={acoes.decidir} aoEnviar={(saindo) => { if (saindo) setErro(null); setLoteSaindo(saindo ? pendente.abertas.map((a) => a.acaoId) : null) }} />
        : <CartaoAprovacao key={pendente.aprovacao.acaoId} a={comPrazo(pendente.aprovacao, 'aprovacao')} previa={previas[pendente.aprovacao.acaoId]} aoBuscarPrevia={() => void buscarPrevia(pendente.aprovacao.acaoId)} aoDecidir={(d) => { setErro(null); return acoes.decidir(pendente.aprovacao.acaoId, d) }} />
  ) : null

  const caixa = (
    <CaixaDePedido
      texto={texto}
      aoMudar={setTexto}
      aoEnviar={() => void enviar()}
      aoFocar={() => aquecerCopiloto(pessoa)}
      aoParar={() => void c.parar()}
      aviso={!pendente ? avisoAntesDeEnviar(franquia, conversaId ? c.nivel : nivelInicial, modos.profunda) : null}
      aoCancelarEspera={suaVez && conversaId && !loteSaindo ? () => { setErro(null); void c.parar() } : undefined}
      ocupado={ocupado && !pendente}
      podeParar={!suaVez}
      desligado={c.estado.encerrada}
      placeholder={c.estado.encerrada
        ? 'Esta conversa foi encerrada. Abra uma nova.'
        : pendente?.tipo === 'pergunta' ? 'Ou escreva a sua resposta…'
          : pendente ? 'Ou diga o que fazer de diferente…'
            : ocupado ? 'Escreva o próximo pedido: ele entra na fila'
              : 'Pergunte sobre a operação ou peça uma mudança'}
      fila={fila}
      aoTirarDaFila={(id) => setFila((f) => f.filter((p) => p.id !== id))}
      mencoes={mencoes}
      aoMudarMencoes={setMencoes}
      modos={modos}
      aoMudarModos={setModos}
      paletaAbaixo={!conversaId && c.estado.turnos.length === 0}
      anexos={anexos}
      aoAnexar={anexar}
      aoTirarAnexo={tirarAnexo}
      doca={doca}
      contexto={tela ? { texto: tela, aoTirar: aoTirarTela } : null}
      esquerda={<PilulaDoModo modo={conversaId ? c.modo : modoInicial} aoAjustar={({ modo }) => (conversaId ? void c.ajustar({ modo }) : setModoInicial(modo))} />}
      direita={(
        <>
          <PilulaDoNivel nivel={conversaId ? c.nivel : nivelInicial} aoAjustar={({ nivel }) => (conversaId ? void c.ajustar({ nivel }) : setNivelInicial(nivel))} aoPadroes={aoAbrirConfiguracoes ? () => aoAbrirConfiguracoes('geral') : undefined} />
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
      compacto={compacto}
      artefatos={artefatos.map((g) => {
        const v = g.versoes[g.versoes.length - 1]
        return { chave: g.chave, titulo: v.titulo, tipo: NOME_DO_TIPO[v.tipo], tipoBruto: v.tipo, versoes: g.versoes.length }
      })}
      artefatoAberto={mostrado?.chave ?? null}
      aoAbrirArtefato={(chave) => {
        const g = artefatos.find((x) => x.chave === chave)
        if (g) escolher({ chave, seq: g.versoes[g.versoes.length - 1].seq })
      }}
    />
  )

  // Ainda sem conversa: a marca lenta, a saudação, a caixa no centro, "Agora na conta" e tarefas.
  if (!conversaId && c.estado.turnos.length === 0) {
    const nome = user?.firstName?.trim().split(/\s+/)[0]
    return (
      <div className="c5-conversa">
        <div className="c5-principal">
          {topo}
          <div className="c5-vazio">
            <Marca estado="lento" tamanho={36} />
            <h1>{saudacao(new Date().getHours())}{nome ? `, ${nome}` : ''}</h1>
            <div className="c5-vazio-caixa">{caixa}</div>
            {erroVisivel && <div className="c5-faixa c5-erro-f" style={{ width: 'min(620px, 100%)' }}><IconeC5 nome="fechar" tamanho={16} /><span>{erroVisivel.message}</span></div>}
            {!compacto && <AgoraNaConta aoPedir={(t) => void enviar(t)} paraVoce={paraVoce} />}
            <div className="c5-tarefas">
              {TAREFAS_PRONTAS.slice(0, 4).map((t) => <button key={t.comando} type="button" className="c5-tarefa" onClick={() => setTexto(t.texto)} title={t.descricao}>{t.descricao.split(':')[0].replace(/^O que /, 'O que ')}</button>)}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={cn('c5-conversa', folhaCheia && 'c5-com-folha-cheia')}>
      <div className="c5-principal">
        {topo}
        <div ref={rolagem} onScroll={aoRolar} className="c5-rolagem">
          <div className="c5-coluna">
            {origem?.tipo === 'ramo' && <div className="c5-faixa c5-faixa-ramo"><IconeRamo /><span>Ramificada de “{origem.titulo ?? 'outra conversa'}”. A original continua como estava.</span><button type="button" className="c5-lnk c5-acao" onClick={() => aoMudarConversa(origem.id)}>Ver a original</button></div>}
            {c.estado.contaminada && <div className="c5-faixa"><IconeC5 nome="espera" tamanho={16} /><span>Nesta conversa eu li mensagens de clientes. Mudanças de risco alto vão sempre esperar a sua aprovação.</span></div>}
            {c.estado.turnos.map((t, i) => {
              const ultimo = i === c.estado.turnos.length - 1
              const v = conversaId ? versoes.find((x) => x.seq === t.seq) : undefined
              const navegacao = v ? { atual: v.atual, total: v.ids.length, aoIr: (i: number) => { if (v.ids[i]) aoMudarConversa(v.ids[i]) } } : undefined
              return <Turno key={t.seq} t={t} ultimo={ultimo} aoVivoDesde={c.aoVivoDesde} avaliacoes={c.estado.avaliacoes} acoes={acoes} artefatoAberto={mostrado} arquivoAberto={arquivoNaFolha?.id ?? null} encaixado={ultimo && Boolean(pendente)} versoes={navegacao} previas={previas} versoesDosArquivos={versoesDosArquivos} />
            })}
            {conversaId && !c.conectado && c.estado.turnos.length === 0 && <EsqueletoDaConversa />}
            {conversaId && c.caiu && <div className="c5-faixa" role="status"><Marca estado="vivo" tamanho={16} /><span>Reconectando… o que eu já fiz continua salvo.</span></div>}
            <div ref={fim} />
          </div>
        </div>
        {temNovas && (
          <button type="button" className="c5-novas" onClick={() => irParaOFim(true)}>
            <span style={{ display: 'inline-grid' }}><IconeC5 nome="chev" tamanho={14} /></span> Novas mensagens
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
        <div className="c5-rodape">{caixa}</div>
      </div>
      {grupoAberto ? (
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
      ) : arquivoNaFolha && (
        <FolhaDoArquivo
          key={arquivoNaFolha.id}
          arquivo={arquivoNaFolha}
          obterBlob={arquivos.obter}
          aoBaixar={() => void acoes.baixarArquivo?.(arquivoNaFolha.id, arquivoNaFolha.nome).catch(() => avisar('Não consegui baixar o arquivo', 'fechar', true))}
          aoFechar={() => setArquivoAberto(null)}
          flutuante={flutuante}
          cheia={folhaCheia}
          aoLarguraTotal={() => setFolhaCheia((x) => !x)}
        />
      )}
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
