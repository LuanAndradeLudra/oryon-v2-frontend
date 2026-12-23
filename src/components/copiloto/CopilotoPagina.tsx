// ─── O Copiloto no app: a página, o painel lateral e a gaveta (visual v5) ────
//
// Quem vê: o papel de gestão e o módulo `copilot` do contrato. A conversa aberta fica na URL
// (?conversa=); ao abrir sem conversa, volta para a mais recente se for de menos de 4 horas.
//
// Visual v5: barra lateral mais apagada que o conteúdo, só texto nas conversas (a atual com fundo, a
// que trabalha com a marca girando, a que espera com o ponto âmbar), "Esperando você" com contador,
// Buscar (Ctrl /), menu "⋯" por conversa, franquia e Configurações no rodapé. Com o artefato aberto ao
// lado, a barra recolhe. No celular, a barra vira gaveta. Painel e gaveta mostram a mesma conversa.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useCopilotContext } from '@/contexts/CopilotContext'
import { useIsMobile } from '@/hooks/useIsMobile'
import { isAdminTier } from '@/lib/roleHelpers'
import { cn } from '@/lib/utils'
import { areaDaRota } from '@/components/support/supportModel'
import { acompanharLista, copilotoApi, type ResumoDaConversa } from './api'
import { Conversa } from './Conversa'
import { agruparPorData, conversaParaRetomar, usePodeVerCopiloto } from './acesso'
import { tomarConversaAoLado } from './Navegacao'
import { IconeTresPontos, Marca } from './Marca'
import { NOME_DO_COPILOTO } from './nome'
import { EsperandoVoce } from './Pendencias'
import { usePropostasDeMemoria } from './usePropostasDeMemoria'
import { useChaveDaConversa } from './useChaveDaConversa'
import { useAcoesDaConversa, type AcoesDaConversa } from './useAcoesDaConversa'
import { ApagarConversa } from './ApagarConversa'
import { ConfiguracoesDoCopiloto, type SecaoDasConfiguracoes } from './ConfiguracoesDoCopiloto'
import { AvisosC5, MenuC5 } from './Camada'
import { IconeC5 } from './IconesDoCopiloto'
import { BotaoDoTema } from './BotaoDoTema'
import { Busca } from './Busca'
import { AlcaDeLargura } from './AlcaDeLargura'
import { avisar } from './avisos'
import { aquecerCopiloto } from './aquecer'
import './v5.css'
import './v5-app.css'
import './blocos/blocos.css'
import './interface/interface.css'

interface ListaDaBarra {
  /** A primeira página (nula até chegar). */
  primeira: ResumoDaConversa[] | null
  /** As que a pessoa pediu com "Mostrar mais". */
  depois: ResumoDaConversa[]
  proximo: string | null
}

/**
 * A lista da barra, por páginas (onda 2, §5). Recarregar troca a primeira página: as de "Mostrar mais" ficam, menos as que subiram para a primeira,
 * e as que a primeira empurrou para fora passam a elas (a que foi apagada sai das duas).
 */
/** Mudanças da lista que chegam juntas (em até meio segundo) viram uma leitura só. */
const ESPERA_DA_RECARGA_MS = 500

function useConversasRecentes() {
  const [l, setL] = useState<ListaDaBarra>({ primeira: null, depois: [], proximo: null })
  const [carregandoMais, setCarregandoMais] = useState(false)
  /** A recarga que o aviso de uma conversa desconhecida marcou para daqui a pouco. */
  const recargaMarcada = useRef<number | null>(null)
  const recarregar = useCallback(() => {
    if (recargaMarcada.current !== null) { window.clearTimeout(recargaMarcada.current); recargaMarcada.current = null }
    copilotoApi.conversas()
      .then((p) => setL((e) => {
        if (!e.depois.length) return { primeira: p.conversas, depois: [], proximo: p.proximo }
        const ids = new Set(p.conversas.map((c) => c.id))
        // A que saiu da primeira página (entrou uma nova) passa para o começo de "depois": o cursor guardado não a devolveria.
        const empurradas = (e.primeira ?? []).filter((c) => !ids.has(c.id))
        return { primeira: p.conversas, depois: [...empurradas, ...e.depois].filter((c, i, todas) => !ids.has(c.id) && todas.findIndex((x) => x.id === c.id) === i), proximo: e.proximo }
      }))
      .catch(() => setL((e) => ({ ...e, primeira: e.primeira ?? [] })))
  }, [])
  useEffect(recarregar, [recarregar])
  const carregarMais = useCallback(() => {
    if (!l.proximo || carregandoMais) return
    setCarregandoMais(true)
    copilotoApi.conversas({ cursor: l.proximo })
      .then((p) => setL((e) => {
        const ja = new Set([...(e.primeira ?? []), ...e.depois].map((c) => c.id))
        return { ...e, depois: [...e.depois, ...p.conversas.filter((c) => !ja.has(c.id))], proximo: p.proximo }
      }))
      .catch(() => avisar('Não deu para trazer mais conversas agora', 'fechar', true))
      .finally(() => setCarregandoMais(false))
  }, [l.proximo, carregandoMais])
  const remover = useCallback((id: string) => setL((e) => ({ ...e, primeira: e.primeira?.filter((c) => c.id !== id) ?? null, depois: e.depois.filter((c) => c.id !== id) })), [])
  // O ramo nasce sem título próprio e herda o da original (que o gateway ainda não copiou): sem isso, aparece "Conversa sem pedido".
  const lista = useMemo(() => {
    if (!l.primeira) return null
    const todas = [...l.primeira, ...l.depois]
    return todas.map((c) => {
      if (c.titulo || c.origem?.tipo !== 'ramo') return c
      const titulo = todas.find((o) => o.id === c.origem!.id)?.titulo ?? null
      return titulo ? { ...c, titulo } : c
    })
  }, [l])
  // Onda 5, §4: a lista anda sozinha. O gateway avisa cada mudança de estado das conversas da pessoa
  // (`conversa { id, estado, esperando, tarefa }`); uma conversa que a lista ainda não tem pede a lista de novo.
  const conhecidas = useRef(new Set<string>())
  conhecidas.current = new Set((lista ?? []).map((c) => c.id))
  useEffect(() => acompanharLista((ev) => {
    if (ev.tipo !== 'conversa' || typeof ev.id !== 'string') return
    const id = ev.id
    // A conversa que nasceu nesta tela chega aqui um instante antes de a própria tela pedir a lista: espera um pouco, e a
    // recarga dela vale pelas duas (eram dois pedidos iguais em 30 ms a cada conversa nova).
    if (!conhecidas.current.has(id)) {
      recargaMarcada.current ??= window.setTimeout(() => { recargaMarcada.current = null; recarregar() }, ESPERA_DA_RECARGA_MS)
      return
    }
    const muda = (c: ResumoDaConversa): ResumoDaConversa => (c.id !== id ? c : {
      ...c,
      ...(ev.estado === 'livre' || ev.estado === 'trabalhando' || ev.estado === 'encerrada' ? { estado: ev.estado } : {}),
      ...(typeof ev.esperando === 'boolean' ? { esperando: ev.esperando } : {}),
      ...(typeof ev.tarefa === 'boolean' ? { tarefa: ev.tarefa } : {}),
    })
    setL((e) => ({ ...e, primeira: e.primeira?.map(muda) ?? null, depois: e.depois.map(muda) }))
  }), [recarregar])
  // Conversas abertas em outra aba ou aparelho aparecem quando a pessoa volta para esta (04/12).
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === 'visible') recarregar() }
    window.addEventListener('focus', aoVoltar)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => { window.removeEventListener('focus', aoVoltar); document.removeEventListener('visibilitychange', aoVoltar) }
  }, [recarregar])
  return { lista, primeira: l.primeira, recarregar, temMais: l.proximo !== null, carregarMais, carregandoMais, remover }
}

/** Onda 2, §5: as que esperam a pessoa vêm inteiras do gateway (a lista tem corte); sem a rota, valem as da lista. */
function useConversasEsperando(primeira: ResumoDaConversa[] | null) {
  const [esperando, setEsperando] = useState<ResumoDaConversa[] | null>(null)
  const jaLeu = useRef(false)
  useEffect(() => {
    if (!primeira) return
    let vivo = true
    const ler = () => { copilotoApi.esperando().then((x) => { if (vivo) setEsperando(x) }).catch(() => { if (vivo) setEsperando(null) }) }
    // A lista muda várias vezes em seguida (o aviso do fim do trabalho e, logo depois, a lista nova): uma leitura só.
    if (!jaLeu.current) { jaLeu.current = true; ler(); return () => { vivo = false } }
    const t = window.setTimeout(ler, ESPERA_DA_RECARGA_MS)
    return () => { vivo = false; window.clearTimeout(t) }
  }, [primeira])
  return esperando ?? (primeira ?? []).filter((c) => c.esperando)
}

type Aba = 'conversa' | 'pendencias'
const ehMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

function LinhaDaConversa({ c, atual, aoEscolher, acoes }: { c: ResumoDaConversa; atual: boolean; aoEscolher: (id: string) => void; acoes: AcoesDaConversa }) {
  const [menu, setMenu] = useState(false)
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState('')
  const ref = useRef<HTMLButtonElement>(null)
  const salvar = () => {
    setEditando(false)
    if (rascunho.trim() && rascunho.trim() !== (c.titulo ?? '')) void acoes.renomear(c.id, rascunho)
  }
  if (editando) {
    return (
      <div className="c5-linha-conv c5-atual">
        <input
          autoFocus
          aria-label="Nome da conversa"
          value={rascunho}
          maxLength={120}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setRascunho(e.target.value)}
          onBlur={salvar}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); salvar() }
            if (e.key === 'Escape') { e.preventDefault(); setEditando(false) }
          }}
        />
      </div>
    )
  }
  return (
    <div className={cn('c5-linha-conv', atual && 'c5-atual', menu && 'c5-menu-aberto')}>
      <button type="button" className="c5-conv" onClick={() => aoEscolher(c.id)} aria-current={atual ? 'true' : undefined} title={c.titulo ?? undefined}>
        <span className="c5-t">{c.titulo ?? 'Conversa sem pedido'}</span>
        {c.tarefa && c.estado === 'trabalhando' && <span className="c5-selo-tarefa">Tarefa</span>}
        {c.estado === 'trabalhando' ? <Marca estado="vivo" tamanho={14} /> : c.esperando ? <span className="c5-esperando" aria-label="esperando você" /> : null}
      </button>
      <button ref={ref} type="button" className="c5-mais-conv" aria-label={`Opções da conversa ${c.titulo ?? ''}`.trim()} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}><IconeTresPontos /></button>
      <MenuC5 aberto={menu} aoFechar={() => setMenu(false)} ancora={ref} lado="baixo" largura={240} className="c5-estreito" rotulo="Opções da conversa">
        <button type="button" className="c5-opcao c5-uma" role="menuitem" onClick={() => { setMenu(false); setRascunho(c.titulo ?? ''); setEditando(true) }}><span className="c5-ico"><IconeC5 nome="config" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">Renomear</span></span></button>
        <button type="button" className="c5-opcao c5-uma" role="menuitem" onClick={() => { setMenu(false); void acoes.fixar(c.id, !c.fixada) }}><span className="c5-ico"><IconeC5 nome="fixar" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">{c.fixada ? 'Desafixar' : 'Fixar'}</span></span></button>
        <div className="c5-sep" />
        <button type="button" className="c5-opcao c5-uma c5-perigo" role="menuitem" onClick={() => { setMenu(false); acoes.pedirApagar(c.id, c.titulo, c.versoes, c.esperando) }}><span className="c5-ico"><IconeC5 nome="fechar" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">Apagar</span></span></button>
      </MenuC5>
    </div>
  )
}

/**
 * As versões de um pedido editado são conversas à parte no gateway, mas a lista já vem com uma linha por família
 * (onda 2, §5), como no ChatGPT. Ramos continuam como linhas próprias.
 */
function BarraDeConversas({ lista, temMais, carregandoMais, aoCarregarMais, conversaId, aba, nEsperando, aoEscolher, aoNova, aoBuscar, aoEsperando, aoRecolher, acoes, erro, aoAbrirConfiguracoes }: {
  lista: ResumoDaConversa[] | null
  temMais: boolean
  carregandoMais: boolean
  aoCarregarMais: () => void
  conversaId: string | null
  aba: Aba
  nEsperando: number
  aoEscolher: (id: string) => void
  aoNova: () => void
  aoBuscar: () => void
  aoEsperando: () => void
  aoRecolher: () => void
  acoes: AcoesDaConversa
  erro?: string | null
  aoAbrirConfiguracoes: (secao?: SecaoDasConfiguracoes) => void
}) {
  const grupos = useMemo(() => {
    const todas = lista ?? []
    const fixadas = todas.filter((c) => c.fixada)
    return [...(fixadas.length ? [{ nome: 'Fixadas', itens: fixadas }] : []), ...agruparPorData(todas.filter((c) => !c.fixada))]
  }, [lista])
  const trabalhando = (lista ?? []).some((c) => c.estado === 'trabalhando')
  return (
    <aside className="c5-barra" aria-label="Conversas do Copiloto">
      <div className="c5-barra-topo">
        <Marca estado={trabalhando ? 'vivo' : 'parado'} tamanho={22} degrade />
        <b>{NOME_DO_COPILOTO}</b>
        <button type="button" className="c5-icbt" onClick={aoRecolher} title="Recolher a barra" aria-label="Recolher a barra"><IconeC5 nome="painel" tamanho={16} /></button>
      </div>
      <button type="button" className="c5-item" onClick={aoNova}><IconeC5 nome="nova" /><span className="c5-t">Nova conversa</span><kbd>{ehMac() ? '⌘K' : 'Ctrl K'}</kbd></button>
      <button type="button" className="c5-item" onClick={aoBuscar}><IconeC5 nome="buscar" /><span className="c5-t">Buscar</span><kbd>{ehMac() ? '⌘/' : 'Ctrl /'}</kbd></button>
      <button type="button" className={cn('c5-item c5-espera')} onClick={aoEsperando} aria-current={aba === 'pendencias' ? 'page' : undefined} style={aba === 'pendencias' ? { background: 'var(--hover)', color: 'var(--tx)' } : undefined}>
        <IconeC5 nome="espera" /><span className="c5-t">Esperando você</span>{nEsperando > 0 && <span className="c5-cont c5-num">{nEsperando}</span>}
      </button>
      <nav className="c5-lista" aria-label="Conversas">
        {erro && <p className="c5-vazio-lista" role="alert" style={{ color: 'var(--warn)' }}>{erro}</p>}
        {lista && grupos.length === 0 && <p className="c5-vazio-lista">As suas conversas aparecem aqui.</p>}
        {grupos.map((g) => (
          <div key={g.nome}>
            <div className="c5-grupo">{g.nome}</div>
            {g.itens.map((c) => <LinhaDaConversa key={c.id} c={c} atual={c.id === conversaId && aba === 'conversa'} aoEscolher={aoEscolher} acoes={acoes} />)}
          </div>
        ))}
        {temMais && <button type="button" className="c5-mais-lista" disabled={carregandoMais} onClick={aoCarregarMais}>{carregandoMais ? 'Carregando…' : 'Mostrar mais'}</button>}
      </nav>
      <div className="c5-barra-pe">
        {/* A franquia fica no anel da caixa de pedido e nas Configurações (23/12): a barra lateral só navega. */}
        <div className="c5-pe-linha">
          <button type="button" className="c5-item" onClick={() => aoAbrirConfiguracoes()}><IconeC5 nome="config" />Configurações</button>
          <BotaoDoTema />
        </div>
      </div>
    </aside>
  )
}


/** Visual v5: de onde a conversa saiu, com o título da original (para a faixa do ramo). */
function origemNaLista(lista: ResumoDaConversa[] | null | undefined, id: string | null) {
  const o = id ? lista?.find((c) => c.id === id)?.origem : null
  return o ? { id: o.id, tipo: o.tipo, titulo: lista?.find((c) => c.id === o.id)?.titulo ?? null } : null
}

export function CopilotoPagina() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const { lista, primeira, recarregar, temMais, carregarMais, carregandoMais, remover } = useConversasRecentes()
  const esperando = useConversasEsperando(primeira)
  const { preloadedMessage, clearPreload } = useCopilotContext()
  const conversaId = params.get('conversa')
  const aba = (params.get('aba') as Aba | null) === 'pendencias' ? 'pendencias' : 'conversa'
  const gestao = isAdminTier(user?.role)
  const pode = usePodeVerCopiloto()
  const { chave, aoNascer } = useChaveDaConversa(conversaId)
  const { itens: propostas } = usePropostasDeMemoria(gestao, primeira)
  const nEsperando = esperando.length + (propostas?.length ?? 0)
  const [folhaAoLado, setFolhaAoLado] = useState(false)
  const [config, setConfig] = useState<{ aberta: boolean; secao: SecaoDasConfiguracoes }>({ aberta: false, secao: 'geral' })
  const [recolhida, setRecolhida] = useState(false)
  const [gaveta, setGaveta] = useState(false)
  const [busca, setBusca] = useState(false)
  const abrirConfig = useCallback((secao?: SecaoDasConfiguracoes | string) => { setGaveta(false); setConfig({ aberta: true, secao: (secao as SecaoDasConfiguracoes) ?? 'geral' }) }, [])

  // Retomar a última conversa só vale enquanto a pessoa não escolheu nada (bateria de 04/12: Ctrl K logo ao
  // entrar e, ~2 s depois, a lista carregava e a tela pulava para a última conversa, apagando o que ela digitava).
  const retomou = useRef(false)
  const ir = useCallback((mudar: { conversa?: string | null; aba?: Aba }) => {
    retomou.current = true
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (mudar.conversa !== undefined) { if (mudar.conversa) n.set('conversa', mudar.conversa); else n.delete('conversa') }
      if (mudar.aba) { if (mudar.aba === 'conversa') n.delete('aba'); else n.set('aba', mudar.aba) }
      return n
    }, { replace: true })
    setGaveta(false)
  }, [setParams])

  // O texto que outra tela mandou também é escolha da pessoa: sem isto, ao limpá-lo a página voltava a
  // esperar a lista e trocava a caixa, já com o texto, pelo esqueleto.
  const usarPreparado = useCallback(() => { retomou.current = true; clearPreload() }, [clearPreload])

  useEffect(() => {
    if (retomou.current || !lista) return
    retomou.current = true
    if (!conversaId && !preloadedMessage && aba === 'conversa') {
      const id = conversaParaRetomar(lista)
      if (id) setParams((p) => { const n = new URLSearchParams(p); n.set('conversa', id); return n }, { replace: true })
    }
  }, [lista, conversaId, preloadedMessage, aba, setParams])

  // Onda 4, §4.2: ao abrir a página, o Copiloto já prepara o que o primeiro pedido vai usar.
  const pessoa = user?.id ? `${user.tenantId ?? ''}:${user.id}` : null
  useEffect(() => { if (pode) aquecerCopiloto(pessoa) }, [pode, pessoa])

  const { acoes, dialogo, erro: erroDasAcoes } = useAcoesDaConversa(recarregar, (id) => { remover(id); if (id === conversaId) ir({ conversa: null, aba: 'conversa' }) })

  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      if (e.key.toLowerCase() === 'k') { e.preventDefault(); ir({ conversa: null, aba: 'conversa' }) }
      if (e.key === '/') { e.preventDefault(); setBusca(true) }
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [ir])

  if (!pode) return <Navigate to="/home" replace />

  const hamb = <button type="button" className="c5-icbt c5-hamb" onClick={() => setGaveta(true)} aria-label="Abrir as conversas"><IconeC5 nome="menu" /></button>
  const abreBarra = <button type="button" className="c5-icbt c5-abre-barra" onClick={() => setRecolhida(false)} aria-label="Mostrar a barra" title="Mostrar a barra"><IconeC5 nome="painel" tamanho={16} /></button>

  return (
    <div className="c5 c5-raiz">
      <div className={cn('c5-app', folhaAoLado && 'c5-com-folha', recolhida && 'c5-barra-recolhida', gaveta && 'c5-gaveta-aberta')}>
        <BarraDeConversas
          lista={lista}
          temMais={temMais}
          carregandoMais={carregandoMais}
          aoCarregarMais={carregarMais}
          conversaId={conversaId}
          aba={aba}
          nEsperando={nEsperando}
          aoEscolher={(id) => ir({ conversa: id, aba: 'conversa' })}
          aoNova={() => ir({ conversa: null, aba: 'conversa' })}
          aoBuscar={() => { setGaveta(false); setBusca(true) }}
          aoEsperando={() => ir({ aba: 'pendencias' })}
          aoRecolher={() => { if (gaveta) setGaveta(false); else setRecolhida(true) }}
          acoes={acoes}
          erro={erroDasAcoes}
          aoAbrirConfiguracoes={abrirConfig}
        />
        <main className="c5-principal-pagina">
          {aba === 'pendencias' ? (
            <div className="c5-principal">
              <header className="c5-cab">{hamb}{recolhida && abreBarra}<span className="c5-titulo" style={{ cursor: 'default' }}><span className="c5-t">Esperando você</span></span></header>
              <EsperandoVoce esperando={esperando} gestao={gestao} aoAbrir={(id) => ir({ conversa: id, aba: 'conversa' })} />
            </div>
          ) : aba === 'conversa' && !conversaId && !preloadedMessage && lista === null && !retomou.current ? (
            // A lista ainda não chegou e vai decidir se retoma a última conversa: sem caixa de pedido
            // até lá, para nada digitado se perder no pulo (04/12).
            <div className="c5-principal"><div className="c5-esqueleto" role="status" aria-label="Carregando o Copiloto" style={{ padding: 24 }}><div className="c5-esq-l" style={{ width: '60%' }} /><div className="c5-esq-l" style={{ width: '40%' }} /></div></div>
          ) : (
            <Conversa
              key={chave}
              conversaId={conversaId}
              aoNascer={aoNascer}
              aoMudarConversa={(id) => { ir({ conversa: id }); recarregar() }}
              preparado={preloadedMessage}
              aoUsarPreparado={usarPreparado}
              aoTerminarTurno={recarregar}
              aoMudarFolha={setFolhaAoLado}
              titulo={lista?.find((c) => c.id === conversaId)?.titulo ?? null}
              origem={origemNaLista(lista, conversaId)}
              paraVoce={nEsperando}
              aoAbrirConfiguracoes={abrirConfig}
              aoRamificar={(id) => { ir({ conversa: id, aba: 'conversa' }); recarregar() }}
              cabecalho={{
                recentes: lista,
                aoEscolher: (id) => ir({ conversa: id, aba: 'conversa' }),
                aoNova: () => ir({ conversa: null, aba: 'conversa' }),
                aoAbrirRecentes: recarregar,
                inicio: <>{hamb}{recolhida && abreBarra}</>,
                acoes,
                aoAbrirConfiguracoes: () => abrirConfig(),
              }}
            />
          )}
        </main>
        <div className="c5-fundo-gaveta" onClick={() => setGaveta(false)} />
      </div>
      <ApagarConversa dialogo={dialogo} />
      <ConfiguracoesDoCopiloto aberta={config.aberta} inicial={config.secao} aoFechar={() => setConfig((c) => ({ ...c, aberta: false }))} />
      <Busca
        aberta={busca}
        aoFechar={() => setBusca(false)}
        conversas={lista}
        aoAbrir={(id) => ir({ conversa: id, aba: 'conversa' })}
        acoes={[
          { id: 'nova', nome: 'Nova conversa', icone: 'nova', fazer: () => ir({ conversa: null, aba: 'conversa' }) },
          { id: 'espera', nome: 'Ver o que espera você', icone: 'espera', fazer: () => ir({ aba: 'pendencias' }) },
          { id: 'config', nome: 'Configurações do Copiloto', icone: 'config', fazer: () => abrirConfig() },
        ]}
      />
      <AvisosC5 />
    </div>
  )
}

/** O que a gaveta e o painel mostram: a mesma conversa, compacta, com o cabeçalho de ações. */
function ConteudoDoPainel({ aoFechar }: { aoFechar: () => void }) {
  const { isOpen, preloadedMessage, clearPreload } = useCopilotContext()
  const { pathname } = useLocation()
  const [conversaId, setConversaId] = useState<string | null>(null)
  const { chave, aoNascer } = useChaveDaConversa(conversaId)
  const { lista, recarregar, remover } = useConversasRecentes()
  const procurou = useRef(false)
  const area = areaDaRota(pathname)
  const [semTela, setSemTela] = useState<string | null>(null)
  const tela = area && semTela !== pathname ? area : null
  const { acoes, dialogo } = useAcoesDaConversa(recarregar, (id) => { remover(id); setConversaId((atual) => (atual === id ? null : atual)) })
  const [config, setConfig] = useState<{ aberta: boolean; secao: SecaoDasConfiguracoes }>({ aberta: false, secao: 'geral' })

  useEffect(() => {
    if (!isOpen || procurou.current) return
    procurou.current = true
    if (preloadedMessage) return
    // Navegação (22/12): a pessoa saiu da tela do Copiloto para a tela que ele abriu; a conversa segue aqui ao lado.
    const aoLado = tomarConversaAoLado()
    if (aoLado) { setConversaId(aoLado); return }
    copilotoApi.conversas().then((p) => setConversaId(conversaParaRetomar(p.conversas))).catch(() => undefined)
  }, [isOpen, preloadedMessage])

  const paginaHref = `/copilot${conversaId ? `?conversa=${conversaId}` : ''}`
  return (
    <div className="c5 c5-painel">
      <ApagarConversa dialogo={dialogo} />
      <ConfiguracoesDoCopiloto aberta={config.aberta} inicial={config.secao} aoFechar={() => setConfig((c) => ({ ...c, aberta: false }))} />
      <AvisosC5 />
      <Conversa
        key={chave}
        conversaId={conversaId}
        aoNascer={aoNascer}
        aoMudarConversa={(id) => { setConversaId(id); recarregar() }}
        preparado={preloadedMessage}
        aoUsarPreparado={clearPreload}
        aoTerminarTurno={recarregar}
        compacto
        titulo={lista?.find((c) => c.id === conversaId)?.titulo ?? null}
        origem={origemNaLista(lista, conversaId)}
        tela={tela}
        aoTirarTela={() => setSemTela(pathname)}
        aoAbrirConfiguracoes={(secao) => setConfig({ aberta: true, secao: (secao as SecaoDasConfiguracoes) ?? 'geral' })}
        aoRamificar={(id) => { setConversaId(id); recarregar() }}
        cabecalho={{
          recentes: lista,
          aoEscolher: setConversaId,
          aoNova: () => setConversaId(null),
          aoAbrirRecentes: recarregar,
          paginaHref,
          aoIrParaPagina: aoFechar,
          acoes,
          aoAbrirConfiguracoes: () => setConfig({ aberta: true, secao: 'geral' }),
          inicio: <span style={{ paddingLeft: 4, display: 'inline-grid' }}><Marca /></span>,
          fim: (
            <>
              <button type="button" className="c5-icbt" aria-label="Nova conversa" title="Nova conversa" onClick={() => setConversaId(null)}><IconeC5 nome="nova" tamanho={16} /></button>
              <Link to={paginaHref} onClick={aoFechar} className="c5-icbt" aria-label="Abrir em tela cheia" title="Abrir em tela cheia"><IconeC5 nome="expandir" tamanho={16} /></Link>
              <button type="button" className="c5-icbt" aria-label="Fechar" title="Fechar" onClick={aoFechar}><IconeC5 nome="fechar" tamanho={16} /></button>
            </>
          ),
        }}
      />
    </div>
  )
}

const LARGURA = { min: 380, max: 640, padrao: 440, chave: 'copiloto:largura-do-painel' }
const larguraGuardada = () => {
  try {
    const n = Number(localStorage.getItem(LARGURA.chave))
    return Number.isFinite(n) && n >= LARGURA.min && n <= LARGURA.max ? n : LARGURA.padrao
  } catch {
    return LARGURA.padrao
  }
}

/** Computador: o painel fixo à direita, dentro do layout do app (a borda esquerda arrasta; setas no teclado). */
export function CopilotoPainel() {
  const { isOpen, close } = useCopilotContext()
  const pode = usePodeVerCopiloto()
  const location = useLocation()
  const isMobile = useIsMobile()
  const [largura, setLargura] = useState(larguraGuardada)
  const ref = useRef<HTMLElement>(null)
  const guardar = (l: number) => { try { localStorage.setItem(LARGURA.chave, String(l)) } catch { /* sem armazenamento: só não guarda */ } }

  if (isMobile || !pode || !isOpen || location.pathname.startsWith('/copilot')) return null
  return (
    <aside ref={ref} aria-label={NOME_DO_COPILOTO} style={{ width: largura }} className="c5-painel-lateral">
      <AlcaDeLargura
        alvo={ref}
        min={LARGURA.min}
        max={() => LARGURA.max}
        aoMudar={(l) => { const n = l ?? LARGURA.padrao; setLargura(n); if (l === null) guardar(n) }}
        aoSoltar={guardar}
        rotulo={`Largura do ${NOME_DO_COPILOTO}`}
        className="c5-alca c5-alca-folha"
      />
      <ConteudoDoPainel aoFechar={close} />
    </aside>
  )
}

/** Celular: o Copiloto em tela cheia por cima do app. */
export function CopilotoGaveta() {
  const { isOpen, close } = useCopilotContext()
  const pode = usePodeVerCopiloto()
  const location = useLocation()
  const isMobile = useIsMobile()
  if (!isMobile || !pode || location.pathname.startsWith('/copilot') || !isOpen) return null
  return createPortal(
    <div role="dialog" aria-label={NOME_DO_COPILOTO} className="c5-gaveta-app">
      <ConteudoDoPainel aoFechar={close} />
    </div>,
    document.body,
  )
}
