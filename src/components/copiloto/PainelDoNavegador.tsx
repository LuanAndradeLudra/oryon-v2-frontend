// A imagem vem do Chromium remoto. Só o gateway autoriza interações da pessoa com a página.
import { useEffect, useRef, useState } from 'react'
import { acompanharNavegador, copilotoApi } from './api'
import type { EstadoDaConversa } from './estado'
import { limpo } from './fontes'
import { Navegador } from './Navegador'
import { Globe } from 'lucide-react-original'

/** As ferramentas do Copiloto que abrem ou usam uma página (onda 5, §5.2). */
const FERRAMENTAS_DO_NAVEGADOR = new Set(['abrir_pagina', 'ler_pagina', 'clicar'])
/** Intervalo para verificar se o contexto continua aberto em caso de silêncio. */
export const SEM_QUADRO_MS = 6_000
/** O contexto do navegador fecha depois de 5 minutos parado: depois disso nem vale ficar esperando quadro. */
const PARADO_MS = 5 * 60_000
/** Um quadro reduzido é pequeno; maior que isto não é o que o gateway manda e não vai à tela. */
const MAIOR_QUADRO = 600_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

export interface QuadroDoNavegador {
  /** Só JPEG em memória, nunca um endereço vindo da página. */
  src: string
  video?: { assinar: (fn: (src: string, n: number, y?: number, jpeg?: Blob) => void) => () => void }
  /** O endereço da página, só o que cabe mostrar (sem caractere invisível). */
  endereco: string
  /** O nome do site partido em dois: o começo ("app.oryon.com.br.") e o domínio que manda nele ("entrar-agora.com"). */
  antes: string
  dominio: string
}

/** Os sufixos de dois níveis mais comuns: o domínio registrável fica com três partes ("clinica.com.br"). */
const SUFIXOS_DE_DOIS_NIVEIS = new Set([
  'com.br', 'gov.br', 'org.br', 'net.br', 'edu.br', 'art.br', 'med.br', 'adv.br', 'eng.br', 'ind.br', 'inf.br', 'blog.br', 'coop.br',
  'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'com.au', 'net.au', 'org.au', 'gov.au', 'com.ar', 'com.mx', 'com.pt', 'co.jp', 'co.nz', 'com.co',
])
/** Quanto do endereço é lido para achar o nome: o gateway manda até 2000; o nome do site cabe sempre nisso. */
const ENDERECO_LIDO = 2000

/**
 * O domínio que manda no nome (item 6 da revisão): as duas últimas partes, ou três quando as duas últimas são um
 * sufixo da lista ("clinica.com.br"). Fora da lista, nada de adivinhar: "app.oryon.com.br.ag" é de "br.ag".
 */
export function partesDoNome(endereco: string): { antes: string; dominio: string } {
  let host = ''
  try {
    host = new URL(endereco).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return { antes: '', dominio: '' }
  }
  const partes = host.split('.')
  const tres = partes.length >= 3 && SUFIXOS_DE_DOIS_NIVEIS.has(partes.slice(-2).join('.'))
  const dominio = partes.slice(tres ? -3 : -2).join('.')
  return { antes: host.slice(0, host.length - dominio.length), dominio }
}

/** O quadro como o gateway manda (`imagem` em base64 e o `endereco`); o que vier fora disso não vira imagem. */
export function lerQuadro(ev: Record<string, unknown>): QuadroDoNavegador | null {
  const { imagem, endereco } = ev
  if (ev.jpeg instanceof Blob && ev.jpeg.type === 'image/jpeg' && ev.jpeg.size <= 450000) {
    const inteiro = typeof endereco === 'string' ? limpo(endereco, ENDERECO_LIDO) : ''
    return { src: typeof createImageBitmap === 'function' ? '' : URL.createObjectURL(ev.jpeg), endereco: inteiro, ...partesDoNome(inteiro) }
  }
  if (typeof imagem !== 'string' || imagem.length === 0 || imagem.length > MAIOR_QUADRO || !BASE64.test(imagem)) return null
  // O nome sai do endereço inteiro, e não do cortado: o corte faria "….app.oryon.com.br.evil.com" parecer da Oryon.
  const inteiro = typeof endereco === 'string' ? limpo(endereco, ENDERECO_LIDO) : ''
  return { src: `data:image/jpeg;base64,${imagem}`, endereco: inteiro, ...partesDoNome(inteiro) }
}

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

/** O quadro mais novo, enquanto os quadros chegam e a pessoa não fechou a janela. */
export function useNavegadorAoVivo(conversaId: string | null, ativo: boolean, copilotoTrabalhando = false) {
  const [quadro, setQuadro] = useState<QuadroDoNavegador | null>(null)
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

  useEffect(() => {
    // Com página na tela, segue conectado mesmo depois do turno: a página fica até a pessoa fechar (18/12).
    if (acompanhada.current !== chave) {
      acompanhada.current = chave
      ultimoQuadro.current = 0
      setQuadro(null)
      setPonteiro(null)
      setLegenda(null)
    }
    if (!chave || !visivel) return
    let vivo = true
    // Atualizar só a imagem entre navegações, sem renderizar o histórico do chat a cada quadro.
    let pagina: string | undefined, imagem = '', numero = 0
    let jpeg: Blob | undefined, y: number | undefined
    const blobs: string[] = []
    let mostrar: ((src: string, n: number, y?: number, jpeg?: Blob) => void) | undefined
    const video = { assinar(fn: (src: string, n: number, y?: number, jpeg?: Blob) => void) {
      mostrar = fn
      fn(imagem, numero, y, jpeg)
      return () => { if (mostrar === fn) mostrar = undefined }
    } }
    const parar = acompanharNavegador(chave, (ev) => {
      if (!vivo) return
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
      const q = lerQuadro(ev)
      if (!q) return
      // O primeiro quadro de uma navegação abre o painel sozinho, mesmo que a pessoa tenha fechado o da anterior.
      if (!ultimoQuadro.current) setFechado(false)
      ultimoQuadro.current = Date.now()
      numero = typeof ev.quadroId === 'number' ? ev.quadroId : 0
      y = typeof ev.scrollY === 'number' ? ev.scrollY : undefined
      jpeg = ev.jpeg instanceof Blob ? ev.jpeg : undefined
      imagem = q.src
      if (imagem.startsWith('blob:')) {
        blobs.push(imagem)
        if (blobs.length > 4) URL.revokeObjectURL(blobs.shift()!)
      }
      if (pagina === q.endereco) mostrar?.(imagem, numero, y, jpeg)
      else {
        pagina = q.endereco
        setQuadro({ ...q, video })
      }
    }, undefined, !fechado)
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
    return () => { vivo = false; parar(); window.clearInterval(vigia); blobs.forEach(url => URL.revokeObjectURL(url)) }
    // O painel fechado reconecta avisando o gateway: sem ninguém olhando o painel, o Copiloto não faz pausas.
  }, [chave, visivel, fechado])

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
