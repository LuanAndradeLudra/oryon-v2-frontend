// A zona livre do Dashboard (desenho v2 §2 e §8; decisões do §16, direção A): os painéis padrão
// (Agora e Relatórios, desenhados pelos componentes de sempre) e os painéis da pessoa, desenhados no
// visual A a partir da TelaSpec salva, com o Copiloto no painel LATERAL que empurra o conteúdo.
//
// Edição: clicar num bloco o seleciona (vira o contexto do próximo pedido); menu e arrastar geram as
// mesmas operações do Copiloto; desfazer e refazer; voltar para antes de um pedido; antes × depois.
// Celular: só consulta (sem edição e sem Copiloto; blocos na ordem de leitura).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { History, Redo2, RefreshCw, SplitSquareHorizontal, Undo2 } from 'lucide-react'
import { api } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { useIsMobile } from '@/hooks/useIsMobile'
import { showToast } from '@/hooks/useToast'
import { Button } from '@/components/ui/Button'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { CabecalhoDoPainel } from '@/components/dashboard/CabecalhoDoPainel'
import { Marca } from '@/components/copiloto/Marca'
import type { AbaDoPainel } from '@/lib/abaDoPainel'
import { usePaineis, type VersaoDoPainel } from '../armazenamento'
import { DIAS_DO_PERIODO, MAX_PAINEIS, PERIODOS, aplicarOperacao, blocosDe, montarBloco, novoPainel, type Operacao, type PeriodoDoPainel, type TelaSpec } from '../tela'
import { ContextoDosPaineis } from './contexto'
import { CopilotoLateral } from './CopilotoLateral'
import { fontesDoPainel, type MetricaDoCatalogo } from './fontesDoPainel'
import { CacheDeLeituras, useLeituras } from './leituras'
import { MenuDoPainel } from './MenuDoPainel'
import { colunasPara } from './organizador'
import { PainelA, type SituacaoDoBloco } from './PainelA'
import { usePedidoNoPainel } from './usePedidoNoPainel'
import { useEscritos, type PainelEscrito } from '../escrita/armazenamento'
import { ZonaDoEscrito } from '../escrita/ZonaDoEscrito'
import '../direcoes/direcoes.css'
import './painelA.css'

export const EXEMPLOS_DO_DASHBOARD = [
  'Monte o meu dia',
  'Ponha o tempo de resposta em destaque',
  'Troque isto para barras',
  'Ponha agendamentos e agendamentos por dia lado a lado',
  'Últimos 7 dias',
]

const idDoPainel = () => `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const NOME_DO_PERIODO: Record<PeriodoDoPainel, string> = { '7d': '7 dias', '30d': '30 dias', '90d': '90 dias' }

function proximoTitulo(existentes: string[]): string {
  if (!existentes.includes('Meu dia')) return 'Meu dia'
  for (let n = 2; ; n++) if (!existentes.includes(`Painel ${n}`)) return `Painel ${n}`
}

function proximoTituloEscrito(existentes: string[]): string {
  if (!existentes.includes('Tela escrita')) return 'Tela escrita'
  for (let n = 2; ; n++) if (!existentes.includes(`Tela escrita ${n}`)) return `Tela escrita ${n}`
}

function useLargura(ref: React.RefObject<HTMLElement | null>) {
  const [largura, setLargura] = useState(1200)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setLargura(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setLargura(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return largura
}

interface Props {
  aba: AbaDoPainel
  onAba: (a: AbaDoPainel) => void
  /** O painel padrão aberto (Agora ou Relatórios), desenhado como sempre. */
  padrao: ReactNode
  /** O que vem antes dos painéis (a dica do Dashboard). */
  topo?: ReactNode
}

export function ZonaLivre({ aba, onAba, padrao, topo }: Props) {
  const celular = useIsMobile()
  const { user } = useAuth()
  const dono = user?.id ?? null
  const store = usePaineis(dono)
  const [searchParams, setSearchParams] = useSearchParams()
  const painelId = searchParams.get('painel')
  const spec = store.paineis.find((p) => p.painel === painelId) ?? null
  // Os painéis escritos pelo Copiloto ficam numa chave própria (os montáveis não são tocados).
  const escritos = useEscritos(dono)
  const escrito = !spec && painelId ? escritos.paineis.find((p) => p.painel === painelId) ?? null : null

  // O estado vivo dos painéis (as operações do Copiloto chegam antes do próximo render).
  const vivos = useRef(store.paineis)
  vivos.current = store.paineis
  const vivo = useCallback((id: string | null) => (id ? vivos.current.find((p) => p.painel === id) ?? null : null), [])
  const guardar = useCallback((s: TelaSpec, opcoes?: { versao?: string; desfazer?: boolean }) => {
    vivos.current = vivos.current.some((p) => p.painel === s.painel) ? vivos.current.map((p) => (p.painel === s.painel ? s : p)) : [...vivos.current, s]
    store.salvar(s, opcoes)
  }, [store])

  const abrir = useCallback((id: string) => {
    setSearchParams((prev) => {
      const n = new URLSearchParams(prev)
      for (const k of ['aba', 'fila', 'filaPag', 'equipePag', 'verificarPag', 'periodo']) n.delete(k)
      n.set('painel', id)
      return n
    })
  }, [setSearchParams])
  const painelAberto = useRef(painelId)
  painelAberto.current = painelId

  // ─── Catálogo de métricas da empresa (uma vez; sem ele, só as fontes fixas) ───
  const catalogo = useRef<Promise<MetricaDoCatalogo[]> | null>(null)
  const [metricas, setMetricas] = useState<MetricaDoCatalogo[]>([])
  const lerCatalogo = useCallback(() => {
    catalogo.current ??= api.get<{ metricas?: MetricaDoCatalogo[] }>('/home/metrics/catalog')
      .then((r) => (Array.isArray(r.data?.metricas) ? r.data.metricas : []))
      .catch(() => [])
    return catalogo.current
  }, [])
  useEffect(() => { void lerCatalogo().then(setMetricas) }, [lerCatalogo])
  const fontes = useMemo(() => fontesDoPainel(metricas), [metricas])

  // ─── Leituras (um cache por pessoa) ───
  const cache = useMemo(() => new CacheDeLeituras(), [dono]) // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Seleção (o contexto do Copiloto) ───
  const [selecionado, setSelecionado] = useState<string | null>(null)
  const selecionadoRef = useRef(selecionado)
  selecionadoRef.current = selecionado
  useEffect(() => { setSelecionado(null) }, [painelId])
  useEffect(() => { if (selecionado && spec && !blocosDe(spec).some((b) => b.id === selecionado)) setSelecionado(null) }, [spec, selecionado])

  // ─── O Copiloto ───
  const pedido = usePedidoNoPainel({
    store, cache, dono, catalogo: lerCatalogo,
    painelAberto: () => vivo(painelAberto.current),
    vivo, guardar,
    selecionado: () => selecionadoRef.current,
    abrir,
    novoIdDePainel: idDoPainel,
  })
  const [lateral, setLateral] = useState(() => !!painelId)
  const campo = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (spec) setLateral(true) }, [spec?.painel]) // eslint-disable-line react-hooks/exhaustive-deps
  const focarCampo = () => { setLateral(true); requestAnimationFrame(() => campo.current?.focus()) }

  // ─── Largura → colunas (o Copiloto ao lado tira largura e o painel se recompõe) ───
  const refConteudo = useRef<HTMLDivElement>(null)
  const largura = useLargura(refConteudo)

  // ─── O que se vê: a planta (durante a montagem) ou a descrição salva ───
  const planta = pedido.planta && spec && pedido.planta.painel === spec.painel ? pedido.planta : null
  const exibido = planta ? planta.final : spec
  const dias = exibido ? DIAS_DO_PERIODO[exibido.parametros.periodo] : 30
  const leituras = useLeituras(cache, exibido ? blocosDe(exibido) : [], dias)
  const situacao = planta
    ? (id: string): SituacaoDoBloco => (planta.daVez === id ? 'atual' : planta.reveladas.includes(id) ? 'feito' : 'futuro')
    : undefined

  // ─── Antes × depois do último pedido ───
  const ultimo = pedido.ultimo && spec && pedido.ultimo.painel === spec.painel ? pedido.ultimo : null
  const [comparar, setComparar] = useState<null | 'antes' | 'lado'>(null)
  useEffect(() => { setComparar(null) }, [painelId, pedido.ultimo])
  const antes = comparar && ultimo?.antes ? ultimo.antes : null
  const leiturasDoAntes = useLeituras(cache, antes ? blocosDe(antes) : [], antes ? DIAS_DO_PERIODO[antes.parametros.periodo] : 30)

  const colunas = celular ? 2 : colunasPara((comparar === 'lado' ? largura / 2 - 24 : largura) - 48)

  // ─── A pessoa edita (mesmas operações; com o Copiloto montando, espera) ───
  const desfazerComAviso = useCallback(() => { store.desfazer() }, [store])
  const operar = useCallback((op: Operacao, descricao: string) => {
    if (pedido.ocupado) { showToast('O Copiloto está montando: pare ou espere ele terminar.', 'info'); return }
    const r = aplicarOperacao(vivo(painelAberto.current), op, { dono })
    if (!r.ok) { showToast(`Não deu: ${r.motivo}.`, 'error'); return }
    guardar(r.spec, { versao: descricao, desfazer: true })
    showToast(descricao.charAt(0).toUpperCase() + descricao.slice(1), 'success', { label: 'Desfazer', onClick: desfazerComAviso })
  }, [pedido.ocupado, vivo, dono, guardar, desfazerComAviso])

  // Atalhos: Ctrl+Z desfaz, Ctrl+Shift+Z (ou Ctrl+Y) refaz, Esc tira a seleção.
  useEffect(() => {
    if (!spec || celular) return
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null
      if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable)) return
      if (e.key === 'Escape') { setSelecionado(null); return }
      if (!(e.ctrlKey || e.metaKey) || pedido.ocupado) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); store.desfazer() }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); store.refazer() }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [spec, celular, pedido.ocupado, store])

  const novo = useCallback(() => {
    const s = novoPainel(idDoPainel(), proximoTitulo(vivos.current.map((p) => p.titulo)), dono)
    guardar(s, { versao: 'Painel criado', desfazer: true })
    abrir(s.painel)
    focarCampo()
  }, [dono, guardar, abrir])

  const novoEscrito = useCallback(() => {
    const p = escritos.criar(idDoPainel(), proximoTituloEscrito(escritos.paineis.map((x) => x.titulo)))
    abrir(p.painel)
  }, [escritos, abrir])

  const ctx = useMemo(() => ({
    paineis: [...store.paineis.map((p) => ({ id: p.painel, titulo: p.titulo })), ...escritos.paineis.map((p) => ({ id: p.painel, titulo: p.titulo }))],
    ativo: spec?.painel ?? escrito?.painel ?? null,
    abrir,
    novo,
    novoEscrito,
    cheio: store.paineis.length + escritos.paineis.length >= MAX_PAINEIS,
    podeCriar: !celular,
  }), [store.paineis, escritos.paineis, spec?.painel, escrito?.painel, abrir, novo, novoEscrito, celular])

  const escritoExcluido = (p: PainelEscrito) => {
    onAba('agora')
    showToast(`Painel “${p.titulo}” excluído`, 'success', { label: 'Desfazer', onClick: () => { escritos.restaurar(p); abrir(p.painel) } })
  }

  const sairDoPainel = (mensagem: string) => {
    onAba('agora')
    showToast(mensagem, 'success', { label: 'Desfazer', onClick: () => { store.desfazer() } })
  }

  const pontos = spec ? store.pontos(spec.painel) : []
  const voltarAntesDe = (id: string) => {
    const ponto = pontos.find((p) => p.id === id)
    if (!ponto || !store.voltarAoPonto(id)) return
    if (!ponto.antes) sairDoPainel(`Voltou para antes de “${ponto.pedido}”: o painel que ele criou saiu`)
    else showToast(`Voltou para antes de “${ponto.pedido}”`, 'success', { label: 'Desfazer', onClick: () => { store.desfazer() } })
  }

  // ─── O painel da pessoa ───
  const blocos = exibido ? blocosDe(exibido) : []
  const grupos = new Set(blocos.map((b) => b.grupo)).size
  const sugeridas = fontes.filter((f) => !blocos.some((b) => b.fonte === f.id)).slice(0, 8)
  const editavel = !celular

  const painelDaPessoa = spec && exibido && (
    <div className="dv dv-a dv-zona">
      <div className="dv-painel">
        <header className="dv-painel-cab">
          <div className="dv-painel-tit">
            <span className="dv-sobretitulo">Painel pessoal · só você vê</span>
            <h2 className="dv-titulo">{exibido.titulo}</h2>
            <p className="dv-sub">
              Últimos {dias} dias, comparados aos {dias} anteriores{blocos.length ? ` · ${blocos.length} ${blocos.length === 1 ? 'bloco' : 'blocos'} em ${grupos} ${grupos === 1 ? 'grupo' : 'grupos'}` : ''}
              {celular && ' · no celular o painel é só para consulta'}
            </p>
          </div>
        </header>

        {store.migracao && editavel && (
          <div className="dv-faixa-aviso" role="status">
            <span>Os painéis da prévia anterior foram trazidos para o visual novo. Sem versão nova: {store.migracao.descartados.join(', ')}.</span>
            <button type="button" className="dv-link" onClick={store.esquecerMigracao}>Entendi</button>
          </div>
        )}

        {comparar && ultimo && (
          <div className="dv-comparar" role="region" aria-label="Antes e depois do último pedido">
            <div className="dv-comparar-cab">
              <span><b>Antes × depois</b> de “{ultimo.pedido}”</span>
              <div className="dv-seletor" role="radiogroup" aria-label="Como comparar">
                <button type="button" role="radio" aria-checked={comparar === 'antes'} className="dv-seletor-op" onClick={() => setComparar('antes')}>Antes</button>
                <button type="button" role="radio" aria-checked={comparar === 'lado'} className="dv-seletor-op" onClick={() => setComparar('lado')}>Lado a lado</button>
              </div>
              <span className="dv-comparar-acoes">
                <button type="button" className="dv-bt" onClick={() => setComparar(null)}>Manter o novo</button>
                <button type="button" className="dv-bt" onClick={() => { const p = pontos[0]; if (p) voltarAntesDe(p.id); setComparar(null) }}>Voltar para antes</button>
              </span>
            </div>
          </div>
        )}

        {comparar && ultimo ? (
          <div className={comparar === 'lado' ? 'dv-lado-a-lado' : undefined}>
            <div className="dv-comparar-col">
              <span className="dv-comparar-rotulo">Antes do pedido</span>
              {antes ? <PainelA spec={antes} leituras={leiturasDoAntes} colunas={colunas} somenteLeitura idDaAnimacao="antes" />
                : <p className="dv-nota">Antes do pedido este painel não existia.</p>}
            </div>
            {comparar === 'lado' && (
              <div className="dv-comparar-col">
                <span className="dv-comparar-rotulo">Depois (agora)</span>
                <PainelA spec={exibido} leituras={leituras} colunas={colunas} somenteLeitura idDaAnimacao="depois" />
              </div>
            )}
          </div>
        ) : !blocos.length ? (
          <div className="dv-vazio">
            <p className="dv-vazio-titulo">Este painel está vazio</p>
            <p className="dv-sub">{editavel ? 'Peça ao Copiloto ao lado (“Monte o meu dia”) ou comece por um destes:' : 'Monte o painel no computador.'}</p>
            {editavel && (
              <div className="dv-chips dv-vazio-chips">
                {sugeridas.map((f) => (
                  <button key={f.id} type="button" className="dv-chip-bt" onClick={() => {
                    const b = montarBloco(f, { id: `b-${f.id.replace(/[^a-z0-9]+/gi, '-')}-${Date.now().toString(36)}` })
                    if (b) operar({ op: 'adicionar', bloco: b }, `“${b.titulo}” entrou no painel`)
                  }}>+ {f.rotulo}</button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <PainelA
            spec={exibido}
            leituras={leituras}
            colunas={colunas}
            somenteLeitura={!editavel || pedido.ocupado}
            situacao={situacao}
            daVez={planta?.daVez ?? null}
            selecionado={selecionado}
            aoSelecionar={editavel ? setSelecionado : undefined}
            operar={editavel ? operar : undefined}
            aoMudarComCopiloto={(id) => { setSelecionado(id); focarCampo() }}
          />
        )}
      </div>
    </div>
  )

  const controles = spec && editavel && (
    <>
      <SegmentedControl
        label="Período do painel"
        size="sm"
        value={spec.parametros.periodo}
        onChange={(v) => operar({ op: 'periodo', periodo: v as PeriodoDoPainel }, `período de ${NOME_DO_PERIODO[v as PeriodoDoPainel]}`)}
        options={PERIODOS.map((p) => ({ value: p, label: NOME_DO_PERIODO[p] }))}
      />
      <Button variant="neutral" size="sm" iconOnly aria-label="Desfazer (Ctrl+Z)" title="Desfazer (Ctrl+Z)" disabled={!store.podeDesfazer || pedido.ocupado} onClick={() => store.desfazer()}><Undo2 className="w-3.5 h-3.5" aria-hidden /></Button>
      <Button variant="neutral" size="sm" iconOnly aria-label="Refazer (Ctrl+Shift+Z)" title="Refazer (Ctrl+Shift+Z)" disabled={!store.podeRefazer || pedido.ocupado} onClick={() => store.refazer()}><Redo2 className="w-3.5 h-3.5" aria-hidden /></Button>
      {pontos.length > 0 && (
        <Button variant="neutral" size="sm" disabled={pedido.ocupado} title={`Volta para antes de “${pontos[0].pedido}”`} onClick={() => voltarAntesDe(pontos[0].id)} leftIcon={<History className="w-3.5 h-3.5" aria-hidden />}>
          Antes do pedido
        </Button>
      )}
      {ultimo && (
        <Button variant="neutral" size="sm" aria-pressed={!!comparar} disabled={pedido.ocupado} onClick={() => setComparar((c) => (c ? null : 'lado'))} leftIcon={<SplitSquareHorizontal className="w-3.5 h-3.5" aria-hidden />}>
          Antes × depois
        </Button>
      )}
      <Button variant="neutral" size="sm" iconOnly aria-label="Ler os números de novo" title="Ler os números de novo" onClick={() => cache.limpar()}><RefreshCw className="w-3.5 h-3.5" aria-hidden /></Button>
      <MenuDoPainel
        spec={spec}
        historico={store.historico(spec.painel)}
        aoRenomear={(titulo) => operar({ op: 'renomear', alvo: 'painel', titulo }, `o painel agora se chama “${titulo}”`)}
        aoRestaurar={(v: VersaoDoPainel) => {
          guardar(v.spec, { versao: `Voltou à versão das ${new Date(v.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}`, desfazer: true })
          showToast('Voltou à versão escolhida', 'success', { label: 'Desfazer', onClick: () => { store.desfazer() } })
        }}
        aoVoltarAoPadrao={() => { store.voltarAoPadrao(); sairDoPainel('Voltou ao padrão: Agora e Relatórios') }}
        aoExcluir={() => { store.excluir(spec.painel); sairDoPainel(`Painel “${spec.titulo}” excluído`) }}
      />
    </>
  )

  const contextoTitulo = selecionado && exibido ? blocosDe(exibido).find((b) => b.id === selecionado)?.titulo ?? null : null

  if (escrito) {
    return (
      <ContextoDosPaineis.Provider value={ctx}>
        <ZonaDoEscrito key={escrito.painel} painel={escrito} escritos={escritos} aba={aba} onAba={onAba} topo={topo} aoExcluir={escritoExcluido} />
      </ContextoDosPaineis.Provider>
    )
  }

  return (
    <ContextoDosPaineis.Provider value={ctx}>
      <div className="flex-1 flex min-h-0 min-w-0">
        <div className="flex-1 overflow-y-auto min-w-0" ref={refConteudo}>
          <div className="p-4 space-y-3.5">
            {topo}
            {spec ? (
              <>
                <CabecalhoDoPainel aba={aba} onAba={onAba} subtitulo={<span>{spec.titulo} · seu painel, só você vê</span>} direita={controles || undefined} />
                {painelDaPessoa}
              </>
            ) : padrao}
          </div>
        </div>

        {!celular && (lateral ? (
          <div className="dv dv-a dv-lateral dv-lateral-app">
            <CopilotoLateral
              fase={pedido.fase}
              pedido={pedido.texto}
              passos={pedido.passos}
              atual={pedido.atual}
              resposta={pedido.resposta}
              aoFecharResposta={pedido.fecharResposta}
              pedidosAnteriores={spec ? pontos.map((p) => ({ id: p.id, em: p.em, pedido: p.pedido })) : undefined}
              aoVoltarAntesDe={voltarAntesDe}
              contexto={contextoTitulo}
              aoLimparContexto={() => setSelecionado(null)}
              aoPedir={(t) => { void pedido.pedir(t) }}
              aoPausar={pedido.pausar}
              aoContinuar={pedido.continuar}
              aoPular={pedido.pular}
              aoEncerrar={pedido.encerrar}
              aoFechar={() => setLateral(false)}
              exemplos={spec ? EXEMPLOS_DO_DASHBOARD.slice(1) : EXEMPLOS_DO_DASHBOARD.slice(0, 1)}
              placeholder={spec ? `Peça uma mudança em “${spec.titulo}”…` : 'Peça um painel ao Copiloto…'}
              refCampo={campo}
            />
          </div>
        ) : (
          <button type="button" className="dv dv-a dv-trilho" onClick={focarCampo} aria-label="Abrir o Copiloto">
            <span className="c5 dv-cop-marca"><Marca estado={pedido.ocupado ? 'vivo' : 'parado'} tamanho={18} /></span>
            <span className="dv-trilho-texto">Copiloto</span>
          </button>
        ))}
      </div>
    </ContextoDosPaineis.Provider>
  )
}
