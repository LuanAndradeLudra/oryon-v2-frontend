import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCheck, LifeBuoy, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { useAuth } from '@/contexts/AuthContext'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useEstadoNaUrl, lerBool, escreverBool } from '@/hooks/useEstadoNaUrl'
import { useRelogioDoMinuto } from '@/hooks/useRelogioDoMinuto'
import { showToast } from '@/hooks/useToast'
import { haSobreposicaoAberta } from '@/lib/sobreposicaoAberta'
import { getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { AtalhoDaFila, ChamadoDaEquipe, FilaDaEquipe, ItemDaFila, ResumoDaFila, SituacaoDaFila } from '@/types/support'
import { ORIGENS_DO_PROBLEMA, tituloDoChamado, type OrigemDoProblema } from '@/components/support/supportModel'
import { useAtualizacaoPeriodica } from '@/components/support/useAtualizacaoPeriodica'
import { ListaDaFila, type FiltrosDaLista } from '@/components/support/fila/ListaDaFila'
import { ordemDaFila, type VisaoDaFila } from '@/components/support/fila/ordemDaFila'
import { ResolverDaFila } from '@/components/support/fila/ResolverDaFila'
import { useFechamentoComDesfazer } from '@/components/support/fila/useFechamentoComDesfazer'
import { TIPOS, fechado, tipoDe, type TipoDoChamado } from '@/components/support/fila/tipoDoChamado'
import type { Desfecho } from '@/components/support/fila/textosPadrao'
import { DetalheDaFila } from '@/components/support/fila/DetalheDaFila'
import type { CampoDaFilaRef } from '@/components/support/fila/CompositorDoChamado'
import { ehConflito, motivoDaFalha } from '@/components/support/fila/modeloDaFila'
import { PaginaDaCalibracao } from '@/components/support/fila/CalibracaoDaRegra'
import { PaginaDaQualidade } from '@/components/support/fila/QualidadeDasEmpresas'
import '@/components/support/suporte.css'

/**
 * FILA DE SUPORTE da equipe Oryon (SCRUM-1384) — todos os clientes num lugar:
 *  • topo de uma linha: busca + contadores que filtram (P0/P1 · sem 1ª
 *    resposta · com o cliente);
 *  • lista (340 px): Minha fila · Sem dono · Todos, o resto em "Filtros";
 *  • o chamado: Atividade (fio único com as notas internas), Evidência,
 *    Contexto técnico; campo único no pé (responder — o único caminho para
 *    Resolvido —, perguntar, nota interna); propriedades na coluna da direita;
 *  • atalhos: J/K navegam, A assume, R responde.
 * Filtros na URL; a busca fica fora dela (nome e telefone de contato).
 * Atualiza a cada 30 s com a aba visível, sem trocar de chamado sozinha.
 */

const LIMITE = 30
/** O 1º chamado ABERTO na ordem da tela (sem nenhum aberto, o 1º da lista). */
const primeiroAberto = (itens: ItemDaFila[]) => { const o = ordemDaFila(itens, Date.now()); return (o.find((x) => !fechado(x)) ?? o[0])?.id ?? null }
const texto = (v: string | null) => v
const lerFila = (v: string | null): FilaDaEquipe => (v === 'minha' || v === 'sem_dono' ? v : 'todos')
/** Só os atalhos que têm aba (Urgentes, Aguardando). `sem_resposta` (links antigos) não tem: é ignorado e sai da URL. */
const lerAtalho = (v: string | null): AtalhoDaFila | null => (v === 'urgentes' || v === 'com_cliente' ? v : null)
const lerSituacao = (v: string | null): SituacaoDaFila => (v === 'encerrados' || v === 'todos' ? v : 'abertos')
const lerUuid = (v: string | null) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null)
const lerOrigem = (v: string | null): OrigemDoProblema | null => (v && v in ORIGENS_DO_PROBLEMA ? v as OrigemDoProblema : null)
type TelaDoSuporte = 'fila' | 'qualidade' | 'calibracao'
const lerTela = (v: string | null): TelaDoSuporte => (v === 'qualidade' || v === 'calibracao' ? v : 'fila')
const TELAS: Array<[TelaDoSuporte, string]> = [['fila', 'Fila'], ['qualidade', 'Qualidade'], ['calibracao', 'Calibração']]
const lerTipo = (v: string | null): TipoDoChamado | null => (v && v in TIPOS ? v as TipoDoChamado : null)

/** As abas da fila (ORY-137) sobre os recortes do backend: responsável (fila) + atalho. */
function visaoDe(fila: FilaDaEquipe, atalho: AtalhoDaFila | null): VisaoDaFila {
  if (atalho === 'urgentes') return 'urgentes'
  if (atalho === 'com_cliente') return 'aguardando'
  return fila === 'minha' ? 'minha' : fila === 'sem_dono' ? 'sem_dono' : 'todos'
}
const RECORTE_DA_VISAO: Record<VisaoDaFila, { fila: FilaDaEquipe; atalho: AtalhoDaFila | null }> = {
  minha: { fila: 'minha', atalho: null }, sem_dono: { fila: 'sem_dono', atalho: null }, urgentes: { fila: 'todos', atalho: 'urgentes' },
  aguardando: { fila: 'todos', atalho: 'com_cliente' }, todos: { fila: 'todos', atalho: null },
}

interface Lista { chave: string; itens: ItemDaFila[]; proximo: string | null; erro: string | null }

interface FiltrosDaBusca {
  fila: FilaDaEquipe; atalho: AtalhoDaFila | null; situacao: SituacaoDaFila
  empresa: string | null; origem: OrigemDoProblema | null; soSinais: boolean
}

/**
 * Auditoria de UX de 28/10: buscar pelo número (SUP-0005, OCO-12) acha o chamado em qualquer
 * situação, aba, contador ou filtro — antes, um encerrado dava "Fila vazia" com o filtro padrão
 * (em aberto), e com "com o cliente" ligado o SUP-0336 também sumia.
 */
const ehNumeroDeChamado = (termo: string) => /^(sup|oco)-?\d{1,6}$/i.test(termo.trim())
function filtrosDaBusca(termo: string, f: FiltrosDaBusca) {
  if (ehNumeroDeChamado(termo)) return { fila: 'todos' as const, situacao: 'todos' as const, soSinais: false, busca: termo }
  return {
    fila: f.fila, atalho: f.atalho ?? undefined, situacao: f.situacao, empresa: f.empresa ?? undefined,
    origemDoProblema: f.origem ?? undefined, soSinais: f.soSinais, busca: termo || undefined,
  }
}

export function AdminSupportPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isMobile = useIsMobile()
  const colunaCabe = useMediaQuery('(min-width: 1280px)')
  const agora = useRelogioDoMinuto()
  const [chamadoId, setChamadoId] = useEstadoNaUrl<string | null>('chamado', { padrao: null, ler: lerUuid, escrever: texto, historico: 'push' })
  // O mesmo `chamado`, trocado SEM empilhar: o avanço depois de fechar e o desfazer (o Voltar leva à lista, não ao fechado).
  const [, trocarChamadoId] = useEstadoNaUrl<string | null>('chamado', { padrao: null, ler: lerUuid, escrever: texto })
  const [filaDaUrl, setFila] = useEstadoNaUrl<FilaDaEquipe>('fila', { padrao: 'todos', ler: lerFila, escrever: (v) => (v === 'todos' ? null : v), resetar: ['chamado'] })
  const [atalho, setAtalho] = useEstadoNaUrl<AtalhoDaFila | null>('atalho', { padrao: null, ler: lerAtalho, escrever: texto, resetar: ['chamado'] })
  // Aba com atalho (Urgentes, Aguardando) é sobre todos: um `fila=minha` junto (link antigo) seria um filtro invisível.
  const fila: FilaDaEquipe = atalho ? 'todos' : filaDaUrl
  // URL antiga: tira o atalho sem aba e a fila escondida pelo atalho (sem empilhar e sem perder o `chamado`).
  const [params, setParams] = useSearchParams()
  const atalhoBruto = params.get('atalho')
  const filaBruta = params.get('fila')
  useEffect(() => {
    const atalhoSemAba = atalhoBruto !== null && !lerAtalho(atalhoBruto)
    const filaEscondida = !!lerAtalho(atalhoBruto) && filaBruta !== null
    if (!atalhoSemAba && !filaEscondida) return
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (atalhoSemAba) n.delete('atalho')
      if (filaEscondida) n.delete('fila')
      return n
    }, { replace: true })
  }, [atalhoBruto, filaBruta, setParams])
  const [situacao, setSituacao] = useEstadoNaUrl<SituacaoDaFila>('situacao', { padrao: 'abertos', ler: lerSituacao, escrever: (v) => (v === 'abertos' ? null : v), resetar: ['chamado'] })
  const [empresa, setEmpresa] = useEstadoNaUrl<string | null>('empresa', { padrao: null, ler: lerUuid, escrever: texto, resetar: ['chamado'] })
  const [origem, setOrigem] = useEstadoNaUrl<OrigemDoProblema | null>('origem', { padrao: null, ler: lerOrigem, escrever: texto, resetar: ['chamado'] })
  const [soSinais, setSoSinais] = useEstadoNaUrl('sinais', { padrao: false, ler: lerBool, escrever: escreverBool, resetar: ['chamado'] })
  const [tipo, setTipo] = useEstadoNaUrl<TipoDoChamado | null>('tipo', { padrao: null, ler: lerTipo, escrever: texto })
  const [busca, setBusca] = useState('')
  // ORY-136: Qualidade e Calibração são PÁGINAS da área de suporte (Fila · Qualidade · Calibração), não janelas sobre a fila.
  const [tela, setTela] = useEstadoNaUrl<TelaDoSuporte>('tela', { padrao: 'fila', ler: lerTela, escrever: (v) => (v === 'fila' ? null : v), resetar: ['empresaDaQualidade'] })
  const [empresaDaQualidade, setEmpresaDaQualidade] = useEstadoNaUrl<string | null>('empresaDaQualidade', { padrao: null, ler: lerUuid, escrever: texto })
  const campoRef = useRef<CampoDaFilaRef | null>(null)

  const [resumo, setResumo] = useState<ResumoDaFila | null>(null)
  const carregarResumo = useCallback(() => { adminSupportApi.resumo().then(setResumo).catch(() => { /* os contadores ficam sem número */ }) }, [])
  useEffect(() => { carregarResumo() }, [carregarResumo])

  // Lista (cursor). A resposta guarda a CHAVE que a trouxe: mudar filtro ou busca esvazia na hora.
  const termo = busca.trim()
  const chave = JSON.stringify([fila, atalho, situacao, empresa, origem, soSinais, termo])
  const [lista, setLista] = useState<Lista | null>(null)
  const [pedido, setPedido] = useState(0)
  // O chamado aberto sozinho (computador): o primeiro da lista — e fica nele.
  const [automatico, setAutomatico] = useState<{ chave: string; id: string | null } | null>(null)
  useEffect(() => {
    let vivo = true
    const t = setTimeout(() => {
      adminSupportApi.listar({ ...filtrosDaBusca(termo, { fila, atalho, situacao, empresa, origem, soSinais }), limite: LIMITE })
        .then((p) => {
          if (!vivo) return
          setLista({ chave, itens: p.itens, proximo: p.proximoCursor, erro: null })
          setAutomatico((a) => (a?.chave === chave && a.id ? a : { chave, id: primeiroAberto(p.itens) }))
        })
        .catch((err) => { if (vivo) setLista((l) => ({ chave, itens: l?.chave === chave ? l.itens : [], proximo: null, erro: motivoDaFalha(err) })) })
    }, termo ? 250 : 0)
    return () => { vivo = false; clearTimeout(t) }
  }, [chave, pedido, fila, atalho, situacao, empresa, origem, soSinais, termo])
  const daChave = lista?.chave === chave ? lista : null

  // ORY-139: resolvidos/encerrados nos últimos 6 s saem da fila na hora; o envio só sai quando o "Desfazer" vence.
  const { pendentes, aplicar } = useFechamentoComDesfazer({
    onEnviado: (ids) => {
      // O chamado fechado que ainda está na URL (Voltar do navegador durante os 6 s) não vira o aberto sozinho:
      // a URL passa a apontar para o que está na tela (no celular, a lista).
      if (chamadoIdAtual.current && ids.has(chamadoIdAtual.current)) trocarChamadoId(selecionadoAtual.current)
      carregarResumo(); setPedido((v) => v + 1); setPedidoDoDetalhe((v) => v + 1)
    },
  })
  // O filtro por tipo é da tela (o backend não tem o tipo como filtro): vale sobre a página carregada.
  const itens = daChave ? daChave.itens.filter((c) => !pendentes.has(c.id) && (!tipo || tipoDe(c) === tipo)) : null
  const ordem = itens ? ordemDaFila(itens, agora) : []
  const visao = visaoDe(fila, atalho)
  const mudarVisao = (v: VisaoDaFila) => { setFila(RECORTE_DA_VISAO[v].fila); setAtalho(RECORTE_DA_VISAO[v].atalho) }

  // ORY-138: seleção em lote. Some da seleção o que saiu da lista (filtro, tipo, envio): a barra conta e age
  // sobre o MESMO conjunto — os marcados que estão na lista.
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set())
  const marcar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const doLote = (itens ?? []).filter((x) => marcados.has(x.id))
  useEffect(() => { setMarcados(new Set()) }, [chave, tipo])
  const idsNaLista = (itens ?? []).map((x) => x.id).join(',')
  useEffect(() => {
    const naLista = new Set(idsNaLista.split(','))
    setMarcados((m) => ([...m].every((id) => naLista.has(id)) ? m : new Set([...m].filter((id) => naLista.has(id)))))
  }, [idsNaLista])
  const [carregandoMais, setCarregandoMais] = useState(false)
  const carregarMais = async () => {
    if (!daChave?.proximo) return
    setCarregandoMais(true)
    try {
      const p = await adminSupportApi.listar({
        ...filtrosDaBusca(termo, { fila, atalho, situacao, empresa, origem, soSinais }), limite: LIMITE, cursor: daChave.proximo,
      })
      setLista((l) => (l && l.chave === chave ? { ...l, itens: [...l.itens, ...p.itens], proximo: p.proximoCursor } : l))
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Não foi possível carregar mais chamados.'), 'error')
    } finally {
      setCarregandoMais(false)
    }
  }

  const automaticoId = automatico?.chave === chave && automatico.id && !pendentes.has(automatico.id) ? automatico.id : null
  const selecionadoId = chamadoId && !pendentes.has(chamadoId) ? chamadoId : isMobile ? null : automaticoId
  const [detalhe, setDetalhe] = useState<{ id: string; c: ChamadoDaEquipe | null; erro: string | null } | null>(null)
  const [pedidoDoDetalhe, setPedidoDoDetalhe] = useState(0)
  useEffect(() => {
    if (!selecionadoId) return
    let vivo = true
    adminSupportApi.obter(selecionadoId)
      .then((c) => { if (vivo) setDetalhe({ id: selecionadoId, c, erro: null }) })
      .catch((err) => { if (vivo) setDetalhe((d) => ({ id: selecionadoId, c: d?.id === selecionadoId ? d.c : null, erro: motivoDaFalha(err) })) })
    return () => { vivo = false }
  }, [selecionadoId, pedidoDoDetalhe])
  const doSelecionado = detalhe?.id === selecionadoId ? detalhe : null
  const aberto = doSelecionado?.c ?? null

  useAtualizacaoPeriodica(() => {
    carregarResumo()
    if ((daChave?.itens.length ?? 0) <= LIMITE) setPedido((v) => v + 1)
    if (selecionadoId) setPedidoDoDetalhe((v) => v + 1)
  })

  // A resposta de uma ação chega depois: as refs dizem qual chamado está aberto AGORA.
  const selecionadoAtual = useRef(selecionadoId)
  const chamadoIdAtual = useRef(chamadoId)
  useEffect(() => {
    selecionadoAtual.current = selecionadoId
    chamadoIdAtual.current = chamadoId
  })
  const aoAtualizar = (c: ChamadoDaEquipe) => {
    if (c.id === selecionadoAtual.current) {
      setDetalhe({ id: c.id, c, erro: null })
      setPedidoDoDetalhe((v) => v + 1) // invalida uma atualização periódica que saiu antes da ação
      if (!chamadoIdAtual.current) setChamadoId(c.id)
    }
    carregarResumo()
    setPedido((v) => v + 1)
  }
  const recarregar = () => setPedidoDoDetalhe((v) => v + 1)

  // Celular: abrir pela lista empilha no histórico; o Voltar da tela volta por ele.
  const abriuPelaLista = useRef(false)
  const abrir = (id: string) => { abriuPelaLista.current = true; setChamadoId(id) }
  const voltar = () => {
    if (abriuPelaLista.current) { abriuPelaLista.current = false; navigate(-1) }
    else setChamadoId(null)
  }

  const assumir = async (c: ChamadoDaEquipe) => {
    try {
      aoAtualizar(await adminSupportApi.atualizar(c.id, c.version, { assumir: true }))
      showToast('Chamado atribuído a você.', 'success')
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Não foi possível assumir.'), 'error')
      if (ehConflito(err)) recarregar()
    }
  }

  // Atalhos da fila (fora de campos de texto, menus e diálogos): J/K navegam, A assume, R responde.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || tela !== 'fila') return
      const alvo = e.target instanceof HTMLElement ? e.target : null
      if (alvo?.closest('input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"]') || haSobreposicaoAberta()) return
      const lista = ordem
      if (e.key === 'j' || e.key === 'k') {
        const i = lista.findIndex((x) => x.id === selecionadoId)
        const prox = lista[Math.min(lista.length - 1, Math.max(0, i + (e.key === 'j' ? 1 : -1)))]
        if (prox && prox.id !== selecionadoId) { e.preventDefault(); setChamadoId(prox.id) }
      } else if (e.key === 'a' && aberto && aberto.responsavelId !== user?.id) {
        e.preventDefault()
        void assumir(aberto)
      } else if (e.key === 'r' && aberto) {
        e.preventDefault()
        campoRef.current?.focar('responder')
      }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  })

  const filtros: FiltrosDaLista = { situacao, empresa, origem, soSinais, tipo }
  const mudarFiltros = (f: Partial<FiltrosDaLista>) => {
    if (f.tipo !== undefined) setTipo(f.tipo)
    if (f.situacao !== undefined) setSituacao(f.situacao)
    if (f.empresa !== undefined) setEmpresa(f.empresa)
    if (f.origem !== undefined) setOrigem(f.origem)
    if (f.soSinais !== undefined) setSoSinais(f.soSinais)
  }

  /**
   * ORY-139 — fechar com o desfecho pronto (Resolver ▾ por causa; Encerrar ▾ com o motivo):
   * sai da fila na hora, o envio espera o "Desfazer", e a tela AVANÇA para o próximo
   * chamado aberto na ordem da fila (sem nenhum, "Fila limpa").
   */
  const fechar = (alvos: Array<Pick<ItemDaFila, 'id' | 'numero' | 'kind' | 'version'>>, d: Desfecho) => {
    const ids = new Set(alvos.map((a) => a.id))
    // A versão que a pessoa VIU vai junto: quem mudou o chamado nos 6 s do "Desfazer" não é sobrescrito.
    aplicar(alvos.map((a) => ({ id: a.id, numero: a.numero, kind: a.kind, version: a.version })), d, { onDesfazer: () => trocarChamadoId(alvos[0].id) })
    setMarcados(new Set())
    if (selecionadoId && ids.has(selecionadoId)) {
      const abertos = ordem.filter((x) => !fechado(x))
      const i = abertos.findIndex((x) => x.id === selecionadoId)
      const proximo = [...abertos.slice(i + 1), ...abertos.slice(0, Math.max(i, 0))].find((x) => !ids.has(x.id))?.id ?? null
      setAutomatico({ chave, id: proximo })
      // Sem empilhar: no celular, o Voltar leva à lista — nunca ao chamado que acabou de ser fechado.
      trocarChamadoId(proximo)
    }
  }

  /**
   * Assumir em lote: só os SEM dono (como no painel do chamado) — quem já tem responsável fica
   * como está e o aviso diz quantos foram pulados. O botão trava durante a rodada (clique duplo
   * mandava a 2ª rodada, toda em 409, e o aviso dizia "0 de N").
   */
  const [assumindo, setAssumindo] = useState(false)
  const assumindoAgora = useRef(false)
  const assumirLote = async () => {
    if (assumindoAgora.current) return
    const lote = doLote.filter((x) => !x.responsavelId)
    const pulados = doLote.length - lote.length
    const aviso = !pulados ? '' : pulados === 1
      ? ' 1 já tinha responsável e ficou como estava.'
      : ` ${pulados} já tinham responsável e ficaram como estavam.`
    if (!lote.length) {
      showToast(`Nenhum chamado assumido:${aviso}`, 'warning')
      return
    }
    assumindoAgora.current = true
    setAssumindo(true)
    let feitos = 0
    try {
      for (const x of lote) {
        // A versão do item da fila (a que a pessoa viu): quem mudou no meio-tempo fica de fora (409).
        try { await adminSupportApi.atualizar(x.id, x.version, { assumir: true }); feitos += 1 } catch { /* segue com os outros */ }
      }
    } finally {
      assumindoAgora.current = false
      setAssumindo(false)
    }
    setMarcados(new Set())
    const todos = feitos === lote.length
    showToast((todos ? `Você assumiu ${feitos} ${feitos === 1 ? 'chamado' : 'chamados'}.` : `Você assumiu ${feitos} de ${lote.length}; os outros mudaram agora há pouco.`) + aviso,
      todos && !pulados ? 'success' : 'warning')
    carregarResumo(); setPedido((v) => v + 1); setPedidoDoDetalhe((v) => v + 1)
  }
  const soOco = doLote.length > 0 && doLote.every((x) => x.kind === 'oco')
  const soSup = doLote.length > 0 && doLote.every((x) => x.kind === 'sup')
  // ORY-131 (B): "Duplicado de outro chamado…" no lote só quando todos são da mesma empresa (o principal é dela).
  const mesmaEmpresa = soSup && doLote.every((x) => x.tenantId === doLote[0].tenantId)
  const barraDeLote = doLote.length > 0 ? (
    <div className="flex items-center gap-1.5 h-[33px] border-b border-surface-800 -mx-3 px-3" role="toolbar" aria-label="Ações em lote">
      <button type="button" onClick={() => setMarcados(new Set())} title="Limpar a seleção"
        className="inline-flex items-center gap-1 text-[12.5px] text-surface-300 hover:text-surface-50 whitespace-nowrap">
        <X className="w-3.5 h-3.5" aria-hidden />{doLote.length} {doLote.length === 1 ? 'selecionado' : 'selecionados'}
      </button>
      <span className="ml-auto flex items-center gap-1.5">
        <Button size="sm" variant="ghost" leftIcon={<CheckCheck className="w-3.5 h-3.5" />} loading={assumindo} disabled={assumindo}
          title="Assume os sem dono; quem já tem responsável fica como está" onClick={() => void assumirLote()}>Assumir</Button>
        {soOco || soSup
          ? <ResolverDaFila interno={soOco} onEscolher={(d) => fechar(doLote, d)}
            duplicado={mesmaEmpresa ? { tenantId: doLote[0].tenantId, tenantNome: doLote[0].tenantNome, excluir: doLote.map((x) => x.id) } : undefined} />
          : <span className="text-[11.5px] text-surface-400" title="Chamados e ocorrências internas se fecham de formas diferentes">tipos misturados</span>}
      </span>
    </div>
  ) : undefined
  const nenhumAberto = itens !== null && !itens.some((x) => !fechado(x))

  const listaEl = (
    <ListaDaFila
      itens={itens} erro={daChave?.erro ?? null} proximo={daChave?.proximo ?? null} carregandoMais={carregandoMais}
      onCarregarMais={() => void carregarMais()} onTentarDeNovo={() => setPedido((v) => v + 1)}
      selecionadoId={selecionadoId} onAbrir={abrir} visao={visao} onVisao={mudarVisao} contadores={resumo?.contadores ?? null}
      filtros={filtros} onFiltros={mudarFiltros} empresas={resumo?.empresas ?? []} busca={busca} onBusca={setBusca} celular={isMobile} agora={agora}
      aberto={aberto ? { id: aberto.id, numero: aberto.numero, titulo: tituloDoChamado(aberto) } : null}
      marcados={marcados} onMarcar={marcar} barraDeLote={barraDeLote}
    />
  )
  const detalheEl = selecionadoId ? (
    aberto ? (
      <DetalheDaFila key={selecionadoId} c={aberto} agora={agora} colunaCabe={colunaCabe && !isMobile} onAtualizar={aoAtualizar}
        onRecarregar={recarregar} onAbrir={abrir} onVoltar={isMobile ? voltar : undefined} campoRef={campoRef}
        onDesfecho={(d) => fechar([aberto], d)} onQualidade={(tenantId) => { setTela('qualidade'); setEmpresaDaQualidade(tenantId) }} />
    ) : doSelecionado?.erro ? (
      <div className="flex-1 flex items-center justify-center p-6">
        <ErrorState title="Não foi possível abrir o chamado" hint={doSelecionado.erro} onRetry={recarregar} />
      </div>
    ) : (
      <p className="flex-1 p-6 text-xs text-surface-400" role="status">Abrindo o chamado…</p>
    )
  ) : !isMobile && itens !== null ? (
    <div className="flex-1 flex items-start justify-center p-6">
      {nenhumAberto
        ? <EmptyState icon={LifeBuoy} title="Fila limpa" hint="Nenhum chamado aberto nesta visão." />
        : <EmptyState icon={LifeBuoy} title="Escolha um chamado" hint="Os chamados de todos os clientes aparecem na lista." />}
    </div>
  ) : null

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-surface-950">
      <header className="h-10 px-4 md:px-6 flex items-center gap-6 border-b border-surface-800 flex-shrink-0 min-w-0">
        <h1 className="sr-only">Suporte da equipe Oryon</h1>
        <nav className="flex items-center gap-1 h-full" aria-label="Páginas do suporte">
          {TELAS.map(([t, nome]) => (
            <button key={t} type="button" onClick={() => setTela(t)} aria-current={tela === t ? 'page' : undefined}
              className={'h-full px-3 text-[13px] font-medium border-b-2 transition-colors ' + (tela === t ? 'text-surface-50 border-surface-100' : 'text-surface-400 border-transparent hover:text-surface-100')}>
              {nome}
            </button>
          ))}
        </nav>
      </header>
      {tela === 'qualidade' && <PaginaDaQualidade key={empresaDaQualidade ?? 'todas'} empresaInicial={empresaDaQualidade} />}
      {tela === 'calibracao' && <PaginaDaCalibracao />}
      <div className={tela === 'fila' ? 'flex-1 min-h-0 flex' : 'hidden'}>
        {isMobile ? (selecionadoId ? detalheEl : listaEl) : (<>{listaEl}{detalheEl}</>)}
      </div>
    </div>
  )
}
