// Prévia das direções visuais da UI generativa (só nesta branch): o mesmo conteúdo real em três
// linguagens visuais (A · Stripe, B · Linear/Vercel, C · Notion), em duas telas: o painel montado pelo
// Copiloto e a campanha montada pelo Copiloto. Só leituras; nenhum botão grava na API.

import { Bot, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CampanhaMontada, passosDaCampanha, SECOES } from './CampanhaMontada'
import { CopilotoAoLado, type PassoVisivel } from './CopilotoAoLado'
import { useCoreografia } from './coreografia'
import { carregarCampanha, carregarPainel, GRUPOS, type BlocoDoPainel, type CampanhaCarregada } from './dados'
import { colunasPara } from './layout'
import { ordemDeLeitura, PainelMontado } from './PainelMontado'
import './direcoes.css'

export type Direcao = 'a' | 'b' | 'c'
type Tela = 'painel' | 'campanha'

const DIRECOES: Array<{ id: Direcao; nome: string; resumo: string }> = [
  { id: 'a', nome: 'A · Stripe', resumo: 'Cartões com números grandes, variação em verde e vermelho sóbrios, linhas finas e muito respiro.' },
  { id: 'b', nome: 'B · Linear/Vercel', resumo: 'Denso e monocromático: bordas finas, números em fonte técnica, cor só para estado.' },
  { id: 'c', nome: 'C · Notion', resumo: 'Documento vivo: grupos como seções com texto, blocos sem caixa e a frase de destaque em tom editorial.' },
]

const PEDIDO_DO_PAINEL = 'Monte o meu dia: atendimento, agenda e vendas, e o que a IA resolveu. Últimos 30 dias, comparando com os 30 anteriores.'

/** Ritmo legível (o João achou a prévia anterior rápida demais): 0,8 a 1,5 s por passo do painel. */
const DURACAO_DO_PASSO = { plano: 1500, numero: 900, grafico: 1400, lista: 1300, fim: 900 } as const

function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [largura, setLargura] = useState(1200)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setLargura(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setLargura(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, largura] as const
}

function useEstreita() {
  const consulta = '(max-width: 860px)'
  const [estreita, setEstreita] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(consulta).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(consulta)
    if (!mq) return
    const muda = () => setEstreita(mq.matches)
    mq.addEventListener('change', muda)
    return () => mq.removeEventListener('change', muda)
  }, [])
  return estreita
}

function Carregando({ texto }: { texto: string }) {
  return <div className="dv-carregando" role="status">{texto}</div>
}

export function DirecoesPage() {
  const [params, setParams] = useSearchParams()
  const direcao: Direcao = (['a', 'b', 'c'] as const).find((d) => d === params.get('d')) ?? 'a'
  const tela: Tela = params.get('tela') === 'campanha' ? 'campanha' : 'painel'
  const trocar = (chave: 'd' | 'tela', valor: string) => setParams((p) => { const n = new URLSearchParams(p); n.set(chave, valor); return n }, { replace: true })

  const estreita = useEstreita()
  const [lateralAberta, setLateralAberta] = useState(!estreita)
  useEffect(() => { setLateralAberta(!estreita) }, [estreita])

  const [aviso, setAviso] = useState<string | null>(null)
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), 3200); return () => clearTimeout(t) }, [aviso])

  // ── Dados reais ──
  const [blocos, setBlocos] = useState<BlocoDoPainel[] | null>(null)
  const [erroPainel, setErroPainel] = useState(false)
  const lerPainel = useCallback(() => {
    setErroPainel(false)
    carregarPainel().then(setBlocos).catch(() => setErroPainel(true))
  }, [])
  useEffect(() => { lerPainel() }, [lerPainel])

  const [campanha, setCampanha] = useState<CampanhaCarregada | null>(null)
  const [erroCampanha, setErroCampanha] = useState(false)
  const pediuCampanha = useRef(false)
  useEffect(() => {
    if (tela !== 'campanha' || pediuCampanha.current) return
    pediuCampanha.current = true
    carregarCampanha().then(setCampanha).catch(() => setErroCampanha(true))
  }, [tela])

  // ── Painel: organizador e coreografia ──
  const [refConteudo, largura] = useLargura<HTMLDivElement>()
  const colunas = colunasPara(largura - 48)
  const ordem = useMemo(() => (blocos ? ordemDeLeitura(blocos, colunas) : []), [blocos, colunas])
  const passosDoPainel: PassoVisivel[] = useMemo(() => blocos ? [
    {
      id: 'plano',
      fazendo: 'Lendo o pedido e planejando o painel…',
      feito: `Planejei o painel: ${GRUPOS.length} grupos e ${blocos.length} blocos; números em cima, gráficos no meio, listas embaixo.`,
    },
    ...ordem.map((b) => ({ id: b.id, fazendo: `Lendo ${b.titulo.toLowerCase()}…`, feito: b.passo })),
    { id: 'fim', fazendo: 'Conferindo o painel…', feito: 'Pronto. Montei direto: dá para desfazer ou voltar para antes do pedido.' },
  ] : [], [blocos, ordem])
  const coreoPainel = useCoreografia(useMemo(() => passosDoPainel.map((p) => ({
    id: p.id,
    duracaoMs: p.id === 'plano' ? DURACAO_DO_PASSO.plano : p.id === 'fim' ? DURACAO_DO_PASSO.fim : DURACAO_DO_PASSO[blocos!.find((b) => b.id === p.id)!.faixa],
  })), [passosDoPainel, blocos]))
  const [selecionado, setSelecionado] = useState<string | null>(null)

  // ── Campanha: coreografia e "assumir" ──
  const passosDaCamp = useMemo(() => (campanha ? passosDaCampanha(campanha) : []), [campanha])
  const coreoCamp = useCoreografia(useMemo(() => SECOES.map((s) => ({ id: s.id, duracaoMs: s.duracaoMs })), []))
  const [assumiu, setAssumiu] = useState(false)
  const [campanhaPedida, setCampanhaPedida] = useState(false)

  // No celular o Copiloto é uma folha por cima: abre só a pedido, para não cobrir o painel se montando.
  const abrirAoLado = () => { if (!estreita) setLateralAberta(true) }
  const verPainel = () => { setSelecionado(null); abrirAoLado(); coreoPainel.tocar() }
  const verCampanha = () => { setAssumiu(false); setCampanhaPedida(true); abrirAoLado(); coreoCamp.tocar() }

  const naTelaDoPainel = tela === 'painel'
  const coreo = naTelaDoPainel ? coreoPainel : coreoCamp
  const tituloSelecionado = naTelaDoPainel && selecionado ? blocos?.find((b) => b.id === selecionado)?.titulo ?? null : null
  const sobre = DIRECOES.find((d) => d.id === direcao)!

  return (
    <div className={`dv dv-${direcao} flex-1 flex flex-col overflow-hidden min-w-0`}>
      <div className="dv-topo">
        <div className="dv-topo-linha">
          <div className="dv-seletor" role="radiogroup" aria-label="Direção visual">
            {DIRECOES.map((d) => (
              <button key={d.id} type="button" role="radio" aria-checked={direcao === d.id} className="dv-seletor-op" onClick={() => trocar('d', d.id)}>{d.nome}</button>
            ))}
          </div>
          <div className="dv-abas" role="tablist" aria-label="Tela">
            <button type="button" role="tab" aria-selected={naTelaDoPainel} className="dv-aba" onClick={() => trocar('tela', 'painel')}>Painel montado</button>
            <button type="button" role="tab" aria-selected={!naTelaDoPainel} className="dv-aba" onClick={() => trocar('tela', 'campanha')}>Campanha montada</button>
          </div>
          {!lateralAberta && (
            <button type="button" className="dv-bt dv-abrir-cop" onClick={() => setLateralAberta(true)}><Bot size={14} />Copiloto</button>
          )}
        </div>
        <p className="dv-topo-resumo"><b>{sobre.nome}.</b> {sobre.resumo} Dados reais desta conta; nada aqui grava.</p>
      </div>

      <div className="dv-corpo">
        <div className="dv-conteudo" ref={refConteudo}>
          {naTelaDoPainel ? (
            erroPainel ? (
              <div className="dv-carregando" role="alert">Não foi possível ler o painel. <button type="button" className="dv-bt" onClick={lerPainel}><RefreshCw size={14} />Tentar de novo</button></div>
            ) : !blocos ? <Carregando texto="Lendo os números reais da conta…" /> : (
              <PainelMontado
                direcao={direcao}
                blocos={blocos}
                colunas={colunas}
                estado={coreoPainel.estado}
                ordem={ordem.map((b) => b.id)}
                emPlanejamento={coreoPainel.estado.fase !== 'fim' && coreoPainel.estado.concluidos === 0}
                selecionado={selecionado}
                aoSelecionar={(id) => { setSelecionado((s) => (s === id ? null : id)); abrirAoLado() }}
                aoVerMontar={verPainel}
                avisoVisual={setAviso}
              />
            )
          ) : erroCampanha ? (
            <div className="dv-carregando" role="alert">Não foi possível ler os dados da campanha.</div>
          ) : !campanha ? <Carregando texto="Lendo contatos, modelos aprovados e regras de envio…" /> : !campanhaPedida ? (
            <div className="dv-camp-inicio">
              <span className="dv-sobretitulo">Campanhas · nova</span>
              <h1 className="dv-titulo">Nova campanha com o Copiloto</h1>
              <p className="dv-sub">“{campanha.pedido}”</p>
              <button type="button" className="dv-bt dv-bt-pri" onClick={verCampanha}>Ver o Copiloto montar</button>
            </div>
          ) : (
            <CampanhaMontada direcao={direcao} c={campanha} estado={coreoCamp.estado} assumiu={assumiu} avisoVisual={setAviso} aoVerDeNovo={verCampanha} />
          )}
        </div>

        {lateralAberta && (
          <div className="dv-lateral" data-estreita={estreita || undefined}>
            <CopilotoAoLado
              pedido={naTelaDoPainel ? (blocos ? PEDIDO_DO_PAINEL : null) : campanhaPedida && campanha ? campanha.pedido : null}
              passos={naTelaDoPainel ? passosDoPainel : passosDaCamp}
              estado={coreo.estado}
              aoPausar={coreo.pausar}
              aoContinuar={coreo.continuar}
              aoPular={coreo.pular}
              aoFechar={() => setLateralAberta(false)}
              contexto={tituloSelecionado}
              acaoExtra={!naTelaDoPainel ? <button type="button" className="dv-bt" onClick={() => { setAssumiu(true); coreoCamp.pular() }}>Assumir daqui</button> : undefined}
              rodape={!naTelaDoPainel && campanhaPedida && coreoCamp.estado.fase === 'fim' ? (
                <div className="dv-cop-controles">
                  <button type="button" className="dv-bt" onClick={verCampanha}>Ver de novo</button>
                  {assumiu && <span className="dv-nota">Você assumiu: nome e horário ficaram editáveis.</span>}
                </div>
              ) : undefined}
            />
          </div>
        )}
      </div>

      {aviso && <div className="dv-aviso" role="status">{aviso}</div>}
    </div>
  )
}
