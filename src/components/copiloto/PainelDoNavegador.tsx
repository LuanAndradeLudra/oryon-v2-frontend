// A imagem vem do Chromium remoto. Só o gateway autoriza interações da pessoa com a página.
import { useEffect, useRef, useState } from 'react'
import { acompanharNavegador, copilotoApi } from './api'
import type { EstadoDaConversa } from './estado'
import { limpo } from './fontes'
import { Navegador } from './Navegador'
import { criarBarramentoDeQuadros, lerPagina, lerQuadro, type QuadroDoNavegador } from './fluxoNavegador'
import { criarFonteDeVideo, type MotivoDaFalha } from './webrtcNavegador'
import { Globe } from 'lucide-react-original'

/** As ferramentas do Copiloto que abrem ou usam uma página (onda 5, §5.2). */
const FERRAMENTAS_DO_NAVEGADOR = new Set(['abrir_pagina', 'ler_pagina', 'clicar'])
/** Intervalo para verificar se o contexto continua aberto em caso de silêncio. */
export const SEM_QUADRO_MS = 6_000
/** O contexto do navegador fecha depois de 5 minutos parado: depois disso nem vale ficar esperando quadro. */
const PARADO_MS = 5 * 60_000
/** O cursor do Copiloto na tela, em % do quadro: o ponto (meio do item) e a caixa do item. `n` muda a cada evento. */
export interface PonteiroNaTela {
  acao: 'apontar' | 'clicar'
  x: number
  y: number
  caixa: { x: number; y: number; largura: number; altura: number }
  n: number
}

const pct = (v: number, total: number) => Math.min(100, Math.max(0, (v / total) * 100))

/** O ponteiro como o gateway manda (px da tela do navegador); o que vier fora disso não vira cursor. */
export function lerPonteiro(ev: Record<string, unknown>, n: number): PonteiroNaTela | null {
  const tela = (ev.tela ?? {}) as Record<string, unknown>
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const [x, y, l, a, tl, ta] = [num(ev.x), num(ev.y), num(ev.largura), num(ev.altura), num(tela.largura), num(tela.altura)]
  if ((ev.acao !== 'apontar' && ev.acao !== 'clicar') || x === null || y === null || l === null || a === null || !tl || !ta || tl <= 0 || ta <= 0) return null
  // O cursor para um pouco à esquerda e acima do meio, como a ponta de uma seta sobre o texto.
  const meioX = x + Math.min(l / 2, 24)
  const meioY = y + a / 2
  return {
    acao: ev.acao, n,
    x: pct(meioX, tl), y: pct(meioY, ta),
    caixa: { x: pct(x, tl), y: pct(y, ta), largura: pct(Math.max(0, Math.min(l, tl - Math.max(0, x))), tl), altura: pct(Math.max(0, Math.min(a, ta - Math.max(0, y))), ta) },
  }
}

/** A conversa usou o navegador no último pedido, e ele ainda está andando ou terminou há pouco. */
export function usouONavegadorAgora(e: EstadoDaConversa, agora = Date.now()): boolean {
  const t = e.turnos[e.turnos.length - 1]
  if (!t || e.encerrada) return false
  if (!t.itens.some((x) => x.tipo === 'etapa' && FERRAMENTAS_DO_NAVEGADOR.has(x.nome ?? ''))) return false
  return !t.fim || (t.fimEm !== null && agora - new Date(t.fimEm).getTime() < PARADO_MS)
}

/** Há WebRTC neste navegador: o modo vídeo é o primeiro; as fotos JPEG ficam de reserva. */
const temWebRtc = () => typeof RTCPeerConnection === 'function'

/** Os tempos do vídeo (objeto, para os testes encurtarem). */
export const TEMPOS_DO_VIDEO = {
  /** Painel fechado ou aba oculta: o vídeo e a assinatura ficam por este tempo; voltando antes, nada se refaz. */
  manterMs: 30_000,
  /** Sem nenhum `pagina` neste tempo depois de assinar com `midia=webrtc`, o outro lado não fala vídeo. */
  semPaginaMs: 3_000,
  /** Depois de uma falha que não é definitiva, o vídeo volta a ser tentado com estas esperas (a última se repete). */
  esperasMs: [10_000, 30_000, 60_000],
}

/** O vídeo caiu nesta conversa: `definitivo` só para `desligado`; os outros tentam de novo (`retomar`) mais tarde. */
type SemVideo = { conversa: string; motivo: MotivoDaFalha; definitivo: boolean; tentativas: number; retomar: boolean }

/** O quadro mais novo, enquanto os quadros chegam e a pessoa não fechou a janela. */
export function useNavegadorAoVivo(conversaId: string | null, ativo: boolean, copilotoTrabalhando = false) {
  const [quadro, setQuadro] = useState<QuadroDoNavegador | null>(null)
  // As fotos assumem quando o vídeo falha; trocar de conversa zera.
  const [semVideo, setSemVideo] = useState<SemVideo | null>(null)
  useEffect(() => { setSemVideo(s => (s && s.conversa !== conversaId ? null : s)) }, [conversaId])
  const falha = semVideo && semVideo.conversa === conversaId ? semVideo : null
  const modo: 'video' | 'jpeg' = temWebRtc() && (!falha || falha.retomar) ? 'video' : 'jpeg'
  const reserva = falha && !falha.retomar ? falha.motivo : undefined
  const [fechado, setFechado] = useState(false)
  const [ponteiro, setPonteiro] = useState<PonteiroNaTela | null>(null)
  const [legenda, setLegenda] = useState<string | null>(null)
  const ultimoQuadro = useRef(0)
  const contagem = useRef(0)
  /** A conversa acompanhada: trocar só o painel (aberto ou fechado) reconecta sem apagar o que a tela já mostra. */
  const acompanhada = useRef<string | null>(null)
  const [visivel, setVisivel] = useState(!document.hidden)
  useEffect(() => {
    const mudou = () => setVisivel(!document.hidden)
    document.addEventListener('visibilitychange', mudou)
    return () => document.removeEventListener('visibilitychange', mudou)
  }, [])
  // A passagem do primeiro quadro e o fim de um turno mantêm a mesma assinatura.
  const chave = conversaId && (ativo || (acompanhada.current === conversaId && quadro)) ? conversaId : null

  // Painel fechado ou aba oculta por mais de `manterMs`: só aí o modo vídeo larga o vídeo e reassina.
  const parado = fechado || !visivel
  const [ocioso, setOcioso] = useState(false)
  useEffect(() => {
    if (!parado) { setOcioso(false); return }
    const timer = window.setTimeout(() => setOcioso(true), TEMPOS_DO_VIDEO.manterMs)
    return () => window.clearTimeout(timer)
  }, [parado])
  const fonteAtual = useRef<ReturnType<typeof criarFonteDeVideo> | null>(null)
  useEffect(() => { fonteAtual.current?.visivel(visivel) }, [visivel])

  // A falha que não é definitiva volta ao vídeo mais tarde (10 s, 30 s, 60 s e então a cada 60 s), com o painel aberto.
  useEffect(() => {
    if (!falha || falha.definitivo || falha.retomar || parado || !chave) return
    const esperas = TEMPOS_DO_VIDEO.esperasMs
    const timer = window.setTimeout(() => setSemVideo(s => (s === falha ? { ...s, retomar: true } : s)), esperas[Math.min(falha.tentativas, esperas.length) - 1])
    return () => window.clearTimeout(timer)
  }, [falha, parado, chave])

  // No modo vídeo, `fechado` e `visivel` só mudam a assinatura depois de `manterMs`: nem ao-vivo nem oferta novos antes.
  const comVideo = modo === 'video'
  const assinarVisivel = comVideo ? visivel || !ocioso : visivel
  const assinarAberto = comVideo ? !fechado || !ocioso : !fechado

  useEffect(() => {
    // Com página na tela, segue conectado mesmo depois do turno: a página fica até a pessoa fechar (18/12).
    if (acompanhada.current !== chave) {
      acompanhada.current = chave
      ultimoQuadro.current = 0
      setQuadro(null)
      setPonteiro(null)
      setLegenda(null)
    }
    if (!chave || !assinarVisivel) return
    let vivo = true
    // Atualizar só a imagem entre navegações, sem renderizar o histórico do chat a cada quadro.
    let pagina: string | undefined
    const barramento = criarBarramentoDeQuadros()
    const falhar = (motivo: MotivoDaFalha) => setSemVideo(s => {
      const antes = s && s.conversa === chave ? s : null
      if (antes?.definitivo) return antes
      return { conversa: chave, motivo, definitivo: motivo === 'desligado', tentativas: (antes?.tentativas ?? 0) + 1, retomar: false }
    })
    // Modo vídeo com o painel em uso: uma fonte por assinatura. A tela troca para ela já; se ainda há foto (o vídeo
    // voltando), a foto fica até o primeiro quadro de vídeo.
    const video = comVideo && assinarAberto ? criarFonteDeVideo(chave, {
      aoFalhar: motivo => { if (vivo) falhar(motivo) },
      aoPronto: () => {
        if (!vivo) return
        setQuadro(q => (q?.midia === video!.fonte && (q.video || q.src) ? { src: '', endereco: q.endereco, antes: q.antes, dominio: q.dominio, midia: q.midia } : q))
        setSemVideo(s => (s?.conversa === chave ? null : s))
      },
    }, visivel) : null
    fonteAtual.current = video
    if (video) setQuadro(q => (q ? { ...q, midia: video.fonte } : q))
    const mostrarFoto = (ev: Record<string, unknown>) => {
      const q = lerQuadro(ev)
      if (!q) return
      // O primeiro quadro de uma navegação abre o painel sozinho, mesmo que a pessoa tenha fechado o da anterior.
      if (!ultimoQuadro.current) setFechado(false)
      ultimoQuadro.current = Date.now()
      barramento.guardar(q, ev)
      if (pagina === q.endereco) barramento.mostrar()
      else {
        pagina = q.endereco
        setQuadro({ ...q, video: barramento.video, ...(reserva ? { reserva } : {}) })
      }
    }
    // Gateway ou serviço antigo, ou vídeo desligado: nenhum `pagina` logo depois de assinar com `midia=webrtc`.
    let falou = false
    const semPagina = comVideo ? window.setTimeout(() => { if (vivo && !falou) falhar('desligado') }, TEMPOS_DO_VIDEO.semPaginaMs) : 0
    const parar = acompanharNavegador(chave, (ev) => {
      if (!vivo) return
      if (ev.tipo === 'pagina') {
        const p = comVideo && lerPagina(ev)
        if (!p) return
        falou = true
        // O `pagina` faz no vídeo o papel do quadro: abre o painel, é o sinal de vida e traz o endereço e o tamanho.
        if (!ultimoQuadro.current) setFechado(false)
        ultimoQuadro.current = Date.now()
        video?.pagina(p.tela)
        if (pagina !== p.endereco) {
          pagina = p.endereco
          setQuadro(q => ({
            ...(video && q && (q.video || q.src) && !video.pronta() ? { src: q.src, video: q.video } : { src: '' }),
            endereco: p.endereco, antes: p.antes, dominio: p.dominio,
            ...(video ? { midia: video.fonte } : q?.midia ? { midia: q.midia } : {}),
          }))
        }
        return
      }
      if (ev.tipo === 'ponteiro') {
        const p = lerPonteiro(ev, ++contagem.current)
        if (p) setPonteiro(p)
        return
      }
      if (ev.tipo === 'legenda') {
        const texto = typeof ev.texto === 'string' ? limpo(ev.texto, 160) : ''
        if (texto) setLegenda(texto)
        return
      }
      if (ev.tipo !== 'quadro') return
      // Foto no modo vídeo: o outro lado não fala vídeo. A foto já vai à tela, e a assinatura volta sem `midia`.
      if (comVideo) { falou = true; falhar('desligado') }
      mostrarFoto(ev)
    }, undefined, assinarAberto, comVideo ? { midia: 'webrtc' } : {})
    // Uma página sem alterações visuais ou uma queda de rede não encerra uma guia.
    // Verificar uma vez por período de silêncio, sem manter a sessão viva por polling.
    let verificado = 0
    const vigia = window.setInterval(() => {
      const ultimo = ultimoQuadro.current
      if (!ultimo || ultimo === verificado || Date.now() - ultimo < SEM_QUADRO_MS) return
      verificado = ultimo
      void copilotoApi.controlarNavegador(chave, 'estado').then(estado => {
        if (!vivo || ultimoQuadro.current !== ultimo || !Array.isArray(estado?.guias) || estado.guias.length) return
        pagina = undefined
        ultimoQuadro.current = 0
        setQuadro(null)
        setFechado(false)
        setPonteiro(null)
        setLegenda(null)
      }, () => { verificado = 0 })
    }, 1_000)
    return () => {
      vivo = false
      parar()
      window.clearInterval(vigia)
      window.clearTimeout(semPagina)
      barramento.liberar()
      video?.encerrar()
      if (fonteAtual.current === video) fonteAtual.current = null
    }
    // O painel fechado reconecta avisando o gateway: sem ninguém olhando o painel, o Copiloto não faz pausas.
    // A falha do vídeo troca o modo e reassina sem `midia`: as fotos JPEG voltam sozinhas.
  }, [chave, assinarVisivel, assinarAberto, modo])

  // `quadro`: o mais novo, enquanto a página está aberta (a linha na conversa); `aberto`: o painel lateral.
  // "Fechar": com o Copiloto parado, a página fecha de verdade no serviço; trabalhando, só o painel some.
  const fechar = () => {
    setFechado(true)
    if (!conversaId || copilotoTrabalhando) return
    void copilotoApi.fecharNavegador(conversaId).then(() => {
      if (acompanhada.current !== conversaId) return
      ultimoQuadro.current = 0
      setQuadro(null)
      setPonteiro(null)
      setLegenda(null)
      setFechado(false)
    }, () => undefined)
  }
  return { quadro, ponteiro, legenda, aberto: Boolean(quadro) && !fechado, fechar, ocultar: () => setFechado(true), abrir: () => setFechado(false) }
}

export function PainelDoNavegador({ ponteiro = null, ...props }: Omit<React.ComponentProps<typeof Navegador>, 'children'> & { ponteiro?: PonteiroNaTela | null }) {
  return <Navegador {...props}><CursorDoCopiloto ponteiro={ponteiro} /></Navegador>
}

/**
 * O cursor do Copiloto por cima do quadro: duas camadas, uma anda no eixo X e a outra no Y, com acelerações diferentes,
 * e o caminho sai curvo, como o de uma mão. Ao apontar, o item ganha um contorno; ao clicar, um pulso. Só desenho.
 */
function CursorDoCopiloto({ ponteiro }: { ponteiro: PonteiroNaTela | null }) {
  // Antes do primeiro clique, o cursor espera escondido no meio da tela: o primeiro movimento já sai de algum lugar.
  if (!ponteiro) {
    return (
      <div className="c5-nav-camada" aria-hidden>
        <div className="c5-nav-cursor-x" style={{ transform: 'translateX(50%)' }}>
          <div className="c5-nav-cursor-y" style={{ transform: 'translateY(60%)' }}><span className="c5-nav-cursor" data-escondido /></div>
        </div>
      </div>
    )
  }
  const { caixa } = ponteiro
  return (
    <div className="c5-nav-camada" aria-hidden>
      {ponteiro.acao === 'apontar' && (
        <span key={`alvo-${ponteiro.n}`} className="c5-nav-alvo" style={{ left: `${caixa.x}%`, top: `${caixa.y}%`, width: `${caixa.largura}%`, height: `${caixa.altura}%` }} />
      )}
      <div className="c5-nav-cursor-x" style={{ transform: `translateX(${ponteiro.x}%)` }}>
        <div className="c5-nav-cursor-y" style={{ transform: `translateY(${ponteiro.y}%)` }}>
          <span className="c5-nav-cursor" data-acao={ponteiro.acao}>
            <svg width="18" height="18" viewBox="0 0 18 18"><path d="M2 1.5 L2 15 L5.6 11.6 L8.1 16.6 L10.4 15.5 L8 10.6 L13 10.6 Z" fill="#111" stroke="#fff" strokeWidth="1.3" strokeLinejoin="round" /></svg>
            {ponteiro.acao === 'clicar' && <span key={`clique-${ponteiro.n}`} className="c5-nav-clique" />}
          </span>
        </div>
      </div>
    </div>
  )
}

/** Na conversa, só a linha: reabre o painel quando a pessoa o fechou. */
export function LinhaDoNavegador({ quadro, aberto, aoAbrir }: { quadro: QuadroDoNavegador; aberto: boolean; aoAbrir: () => void }) {
  return (
    <button type="button" className="c5-linha-nav" aria-expanded={aberto} onClick={aoAbrir}>
      <Globe size={16} strokeWidth={1.6} aria-hidden />
      <span>Navegador ao vivo</span>
      <span aria-hidden>·</span>
      <bdi dir="ltr"><strong>{quadro.dominio || 'página aberta'}</strong></bdi>
    </button>
  )
}
