// ─── O navegador do Copiloto, ao vivo (onda 5, §5.2) ─────────────────────────
//
// Quando o Copiloto abre uma página da internet para ler, a pessoa vê o quadro, o endereço e pode fechar a
// janela. O quadro chega do gateway só para a dona da conversa (um JPEG reduzido por segundo, sem gravar nada) e só
// existe enquanto há página aberta: a janela some sozinha quando os quadros param. "Fechar" fecha a janela, não o
// que o Copiloto está fazendo; quando a página fecha, a janela volta ao normal e a próxima página a abre de novo.
// M3 da auditoria ofensiva: o quadro é só uma imagem de uma página de fora, que pode imitar a Oryon ou um login. O
// domínio de verdade vem em destaque (o começo do nome não engana), com o selo "Site externo", e nada na imagem é
// clicável nem arrastável.
// Fase 1 do navegador ao vivo (docs/copiloto-v2/NAVEGADOR-AO-VIVO-FASE-1.md): o quadro vira vídeo, e por cima dele o app
// desenha o cursor do Copiloto, o contorno do item que ele vai clicar e a legenda do que está fazendo. O cursor é só
// desenho do app (a página não o vê nem o imita); o clique de verdade continua no serviço, com as regras de sempre.

import { useEffect, useRef, useState } from 'react'
import { acompanharNavegador, copilotoApi } from './api'
import type { EstadoDaConversa } from './estado'
import { limpo } from './fontes'
import { MolduraDaFolha } from './Artefatos'
import { IconeC5 } from './IconesDoCopiloto'

/** As ferramentas do Copiloto que abrem ou usam uma página (onda 5, §5.2). */
const FERRAMENTAS_DO_NAVEGADOR = new Set(['abrir_pagina', 'ler_pagina', 'clicar'])
/** Sem quadro por tanto tempo, a página fechou. */
export const SEM_QUADRO_MS = 6_000
/** O contexto do navegador fecha depois de 5 minutos parado: depois disso nem vale ficar esperando quadro. */
const PARADO_MS = 5 * 60_000
/** Um quadro reduzido é pequeno; maior que isto não é o que o gateway manda e não vai à tela. */
const MAIOR_QUADRO = 600_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

export interface QuadroDoNavegador {
  /** Pronto para `<img src>`: só JPEG em base64, nunca um endereço. */
  src: string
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
/** Quanto do endereço é lido para achar o nome: o gateway manda até 500; o nome do site cabe sempre nisso. */
const ENDERECO_LIDO = 500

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
  const temPagina = quadro !== null

  useEffect(() => {
    // Com página na tela, segue conectado mesmo depois do turno: a página fica até a pessoa fechar (18/12).
    const chave = conversaId && (ativo || temPagina) ? conversaId : null
    if (acompanhada.current !== chave) {
      acompanhada.current = chave
      ultimoQuadro.current = 0
      setQuadro(null)
      setPonteiro(null)
      setLegenda(null)
    }
    if (!chave) return
    const parar = acompanharNavegador(conversaId, (ev) => {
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
      setQuadro(q)
    }, undefined, !fechado)
    // Sem quadro novo por um tempo, a página fechou.
    const vigia = window.setInterval(() => {
      if (ultimoQuadro.current && Date.now() - ultimoQuadro.current > SEM_QUADRO_MS) { ultimoQuadro.current = 0; setQuadro(null); setFechado(false); setPonteiro(null); setLegenda(null) }
    }, 1_000)
    return () => { parar(); window.clearInterval(vigia) }
    // O painel fechado reconecta avisando o gateway: sem ninguém olhando o painel, o Copiloto não faz pausas.
  }, [conversaId, ativo, temPagina, fechado])

  // `quadro`: o mais novo, enquanto a página está aberta (a linha na conversa); `aberto`: o painel lateral.
  // "Fechar": com o Copiloto parado, a página fecha de verdade no serviço; trabalhando, só o painel some.
  const fechar = () => {
    setFechado(true)
    if (!conversaId || copilotoTrabalhando) return
    void copilotoApi.fecharNavegador(conversaId).then(() => {
      ultimoQuadro.current = 0
      setQuadro(null)
      setPonteiro(null)
      setLegenda(null)
      setFechado(false)
    }, () => undefined)
  }
  return { quadro, ponteiro, legenda, aberto: Boolean(quadro) && !fechado, fechar, abrir: () => setFechado(false) }
}

/**
 * O navegador ao vivo no painel lateral (pedido do João, 18/12), o mesmo dos relatórios: ajustável ao lado da
 * conversa e por cima dela no celular, como o navegador do Claude Code. Continua só imagem.
 */
export function PainelDoNavegador({ quadro, conversaId = null, ponteiro = null, legenda = null, aoFechar, flutuante, cheia, aoLarguraTotal }: {
  quadro: QuadroDoNavegador | null
  /** Com a conversa, o painel ganha a barra de endereço: a pessoa abre um site sem a IA (18/12). */
  conversaId?: string | null
  ponteiro?: PonteiroNaTela | null
  legenda?: string | null
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
}) {
  return (
    <MolduraDaFolha
      rotulo="O que o Copiloto está vendo na internet"
      glifo="externo"
      titulo="Navegador ao vivo"
      subtitulo={quadro?.dominio || 'Página aberta'}
      acoes={null}
      rotuloFechar="Fechar"
      aoFechar={aoFechar}
      flutuante={flutuante}
      cheia={cheia}
      aoLarguraTotal={aoLarguraTotal}
    >
      <div className="c5-folha-nav">
        {conversaId && <BarraDeEndereco conversaId={conversaId} />}
        {!quadro ? <p className="c5-nav-legenda">Digite um site para abrir aqui. Depois, é só pedir ao Copiloto para trabalhar nele.</p> : <>
        <div className="c5-navegador-rod">
          <span className="c5-navegador-end" data-endereco title={quadro.endereco}>
            <span className="c5-selo-externo">Site externo</span>
            {/* Só o começo do nome encolhe com reticências: o domínio aparece sempre inteiro. */}
            {quadro.dominio ? <bdi className="c5-navegador-nome" dir="ltr"><span className="c5-navegador-antes">{quadro.antes}</span><strong>{quadro.dominio}</strong></bdi> : <bdi>Página aberta</bdi>}
          </span>
        </div>
        {/* Só a imagem de uma página de fora: nada nela é clicável nem arrastável (M3). */}
        <div className="c5-nav-tela">
          <img src={quadro.src} alt="Página que o Copiloto está lendo" draggable={false} />
          <CursorDoCopiloto ponteiro={ponteiro} />
        </div>
        {legenda && <p className="c5-nav-legenda" aria-live="polite"><bdi>{legenda}</bdi></p>}
        </>}
      </div>
    </MolduraDaFolha>
  )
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

/** A barra de endereço: abre o site no navegador da conversa, com as regras de sempre (sem login nem formulário). */
function BarraDeEndereco({ conversaId }: { conversaId: string }) {
  const [endereco, setEndereco] = useState('')
  const [estado, setEstado] = useState<{ abrindo: boolean; erro: string | null }>({ abrindo: false, erro: null })
  const abrir = (e: { preventDefault(): void }) => {
    e.preventDefault()
    if (!endereco.trim() || estado.abrindo) return
    setEstado({ abrindo: true, erro: null })
    copilotoApi.abrirNoNavegador(conversaId, endereco).then(
      () => setEstado({ abrindo: false, erro: null }),
      (erro: unknown) => setEstado({ abrindo: false, erro: erro instanceof Error ? erro.message : 'Não consegui abrir esse endereço.' }),
    )
  }
  return (
    <form className="c5-nav-barra" onSubmit={abrir}>
      <input aria-label="Endereço do site" placeholder="Digite um site, como gov.br" value={endereco} onChange={(e) => setEndereco(e.target.value)} maxLength={2_000} />
      <button type="submit" disabled={estado.abrindo || !endereco.trim()}>{estado.abrindo ? 'Abrindo…' : 'Abrir'}</button>
      {estado.erro && <span className="c5-nav-erro" role="alert">{estado.erro}</span>}
    </form>
  )
}

/** Na conversa, só a linha: reabre o painel quando a pessoa o fechou. */
export function LinhaDoNavegador({ quadro, aberto, aoAbrir }: { quadro: QuadroDoNavegador; aberto: boolean; aoAbrir: () => void }) {
  return (
    <button type="button" className="c5-linha-nav" aria-expanded={aberto} onClick={aoAbrir}>
      <IconeC5 nome="externo" tamanho={14} />
      <span>Navegador ao vivo</span>
      <span aria-hidden>·</span>
      <bdi dir="ltr"><strong>{quadro.dominio || 'página aberta'}</strong></bdi>
    </button>
  )
}
