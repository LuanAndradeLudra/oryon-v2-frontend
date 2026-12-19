import { exibirVideo } from './videoNavegador'
import { ouvirEntrada } from './entradaNavegador'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Compass, Copy, Globe, LoaderCircle, Minus, Plus, RotateCw, Search, X } from 'lucide-react-original'
import { copilotoApi, type CampoManual, type GuiasDoNavegador } from './api'
import { MolduraDaFolha } from './Artefatos'
import type { QuadroDoNavegador } from './PainelDoNavegador'
import { criarCanal, type Controle } from './canalNavegador'
import './navegador.css'

const vazio: GuiasDoNavegador = { ativa: 0, voltar: false, avancar: false, guias: [] }
const nova = { id: 0, titulo: '', endereco: '' }
const site = (url: string) => { try { return new URL(url).hostname } catch { return '' } }
export function destinoDaBarra(texto: string) {
  const t = texto.trim()
  if (!t || (t.includes('://') && !/^https?:\/\//i.test(t))) return ''
  if (/^https?:\/\//i.test(t) || /^[^\s/?#]+\.[^\s/?#]+(?:[/?#]|$)/.test(t)) {
    try {
      const url = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t)
      return url.username || url.password ? '' : url.href
    } catch { return '' }
  }
  if (/^[a-z][\w+.-]*:/i.test(t)) return ''
  return 'https://www.google.com/search?q=' + encodeURIComponent(t)
}

export function Navegador({ conversaId, quadro, ocupado, legenda, aoFechar, flutuante, cheia, aoLarguraTotal, children }: {
  conversaId?: string | null
  quadro: QuadroDoNavegador | null
  ocupado?: boolean
  legenda?: string | null
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
  children: ReactNode
}) {
  const [estado, setEstado] = useState(vazio)
  const [digitando, editar] = useState<string | null>(null)
  const [carregando, carregar] = useState(false)
  const [erro, avisar] = useState('')
  const [copiado, copiar] = useState(false)
  const [zoom, ampliar] = useState(100)
  const barra = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const atual = useRef<HTMLButtonElement>(null)
  const ordem = useRef(0)
  const [campo, editarCampo] = useState<CampoManual | null>(null)
  const indicador = useRef<HTMLSpanElement>(null)
  const [controle, atualizarControle] = useState<Controle | null>(null)
  const [solicitando, solicitar] = useState(false)
  const manual = controle?.controle === 'usuario'
  const trabalhando = ocupado && !manual
  const finalizar = useRef<(() => void) | null>(null)
  const img = useRef<HTMLCanvasElement>(null)
  const reserva = useRef<HTMLImageElement>(null)
  const usarCanvas = typeof createImageBitmap === 'function' && !!quadro?.video
  const canal = useRef<ReturnType<typeof criarCanal> | null>(null)
  useEffect(() => {
    if (!conversaId) return
    const c = canal.current = criarCanal(conversaId, estado => {
      atualizarControle(estado)
      solicitar(false)
      if (estado?.erro) avisar(estado.erro)
    })
    return () => { c.fechar(); canal.current = null }
  }, [conversaId])
  const trocarControle = () => {
    finalizar.current?.()
    if (canal.current?.solicitarControle(manual ? 'copiloto' : 'usuario')) {
      solicitar(true)
      avisar('')
    } else avisar('Aguarde a conexão com o navegador e tente novamente.')
  }
  useEffect(() => {
    const tela = img.current ?? reserva.current
    if (!quadro?.video || !tela) return
    return exibirVideo(quadro.video, tela, n => canal.current?.confirmar(n), texto => {
      if (indicador.current && canal.current) indicador.current.title = canal.current.diagnostico() + ' · ' + texto
    })
  }, [quadro])
  const guias = estado.guias.length ? estado.guias : [nova]
  const ativa = guias.find((g) => g.id === estado.ativa) ?? guias[0]
  const url = quadro?.endereco ?? ''
  const endereco = site(url) ? url : site(ativa.endereco) ? ativa.endereco : ''
  const bloqueado = !conversaId || trabalhando || carregando || solicitando
  const podeUsar = !bloqueado && !!estado.ativa && !!quadro?.dominio
  useLayoutEffect(() => { editarCampo(null) }, [url, estado.ativa, podeUsar])
  const foco = () => { barra.current?.focus(); barra.current?.select() }

  useEffect(() => {
    if (!conversaId || carregando) return
    const n = ++ordem.current
    let vivo = true
    void copilotoApi.controlarNavegador(conversaId, 'estado').then((r) => {
      if (vivo && n === ordem.current && r?.guias) setEstado(r)
    }, () => undefined)
    return () => { vivo = false }
  }, [conversaId, url, carregando, trabalhando, controle?.geracao])
  useEffect(() => {
    atual.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [estado.ativa])
  useEffect(() => {
    if (!copiado) return
    const timer = setTimeout(() => copiar(false), 1800)
    return () => clearTimeout(timer)
  }, [copiado])

  // A página remota tem as proporções do espaço disponível, inclusive depois de arrastar a divisória.
  useEffect(() => {
    const el = area.current
    if (!el || !conversaId || !estado.ativa || trabalhando || typeof ResizeObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout>
    let ultimo = 0, vivo = true, enviando = false
    const preferencia = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let pendente: { largura: number; altura: number; movimentoReduzido: boolean } | null = null
    let dimensoes = ''
    async function ajustar() {
      if (enviando || !pendente || !vivo || !canal.current) return
      enviando = true
      ultimo = Date.now()
      const proximo = pendente
      pendente = null
      try {
        await canal.current.enviar('tamanho', { guia: estado.ativa, ...proximo })
      } catch {
        if (!pendente && vivo) pendente = proximo
        ultimo = Date.now() + 900
      } finally {
        enviando = false
        if (pendente && vivo) agendar()
      }
    }
    function agendar() {
      clearTimeout(timer)
      timer = setTimeout(ajustar, Math.max(0, ultimo + 65 - Date.now()))
    }
    function redimensionar({ width, height }: DOMRectReadOnly) {
      if (width < 1 || height < 1) return
      const fator = Math.min(1440 / width, 1080 / height, 100 / zoom)
      const largura = Math.max(320, Math.round(width * fator)), altura = Math.max(240, Math.round(height * fator))
      const movimentoReduzido = preferencia?.matches ?? false
      const chave = [largura, altura, movimentoReduzido].join('/')
      if (dimensoes === chave) return
      dimensoes = chave
      finalizar.current?.()
      pendente = { largura, altura, movimentoReduzido }
      agendar()
    }
    const mudou = () => redimensionar(el.getBoundingClientRect())
    const observer = new ResizeObserver(([entrada]) => redimensionar(entrada.contentRect))
    observer.observe(el)
    preferencia?.addEventListener?.('change', mudou)
    return () => {
      vivo = false
      observer.disconnect()
      preferencia?.removeEventListener?.('change', mudou)
      clearTimeout(timer)
    }
  }, [conversaId, estado.ativa, zoom, trabalhando])

  const executar = async (acao: string, dados: Record<string, unknown> = {}) => {
    if (!conversaId || bloqueado) return
    const n = ++ordem.current
    carregar(true)
    avisar('')
    copiar(false)
    try {
      if (acao === 'abrir') {
        const destino = destinoDaBarra(digitando ?? endereco)
        if (!destino) throw new Error('Digite uma pesquisa ou um endereço http ou https válido.')
        await copilotoApi.abrirNoNavegador(conversaId, destino)
      } else {
        if (acao === 'nova' && !estado.ativa) await copilotoApi.controlarNavegador(conversaId, 'nova')
        const resposta = await copilotoApi.controlarNavegador(conversaId, acao, { guia: estado.ativa, ...dados })
        if (n === ordem.current && resposta?.guias) setEstado(resposta)
      }
      editar(null)
      if (acao === 'nova') requestAnimationFrame(foco)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível navegar. Tente novamente.')
    } finally { if (ordem.current === n) carregar(false) }
  }
  useLayoutEffect(() => {
    const el = area.current
    const c = canal.current
    const tela = img.current ?? reserva.current
    if (!el || !c || !tela || !podeUsar) return
    return ouvirEntrada(el, tela, c, estado.ativa, url, () => finalizar.current?.(), r => {
      if (r?.campo) editarCampo(r.campo)
      else if (r?.guias?.length) { ordem.current++; setEstado(r) }
    }, avisar)
  }, [estado.ativa, podeUsar, url, conversaId, usarCanvas])

  const botao = (nome: string, icone: ReactNode, acao: () => void, desativado = false) => (
    <button className="nv-bt" type="button" title={nome} aria-label={nome} onClick={acao} disabled={desativado}>{icone}</button>
  )
  const abas = <>
    <div role="tablist" aria-label="Guias do navegador" className="nv-guias">
      {guias.map((g, i) => {
        const selecionada = g.id === ativa.id
        const titulo = g.titulo || site(g.endereco) || (selecionada && quadro?.dominio) || 'Nova guia'
        return <div key={g.id} className="nv-guia" data-ativa={selecionada}>
          <button type="button" ref={selecionada ? atual : null} role="tab" aria-selected={selecionada} title={titulo} disabled={bloqueado && !selecionada}
            onClick={() => selecionada ? foco() : void executar('ativar', { guia: g.id })}
            onKeyDown={(e) => {
              if (!['ArrowRight', 'ArrowLeft'].includes(e.key) || bloqueado) return
              e.preventDefault()
              const alvo = guias[(i + (e.key === 'ArrowRight' ? 1 : guias.length - 1)) % guias.length]
              void executar('ativar', { guia: alvo.id }).then(() => atual.current?.focus())
            }}>
            {selecionada && carregando ? <LoaderCircle className="nv-gira" /> : <Globe strokeWidth={1.6} />}
            <bdi>{titulo}</bdi>
          </button>
          {guias.length > 1 && botao('Fechar guia ' + titulo, <X />, () => void executar('remover', { guia: g.id }), !!bloqueado)}
        </div>
      })}
    </div>
    {botao(guias.length >= 4 ? 'Limite de 4 guias' : 'Nova guia', <Plus />, () => void executar('nova'), bloqueado || guias.length >= 4)}
    {controle && <button type="button" className="nv-controle" onClick={trocarControle} disabled={solicitando || carregando}
      title={manual ? 'Permitir que o Copiloto navegue novamente' : 'Pausar as ações do Copiloto nesta página'}>
      {manual ? 'Devolver ao Copiloto' : 'Assumir'}
    </button>}
  </>
  const buscar = (e: React.FormEvent) => { e.preventDefault(); if ((digitando ?? endereco).trim()) void executar('abrir') }
  return <MolduraDaFolha rotulo="O que o Copiloto está vendo na internet" glifo="externo" titulo="Navegador ao vivo"
    subtitulo={quadro?.dominio ?? ''} guias={abas} acoes={null} rotuloFechar="Fechar" aoFechar={aoFechar}
    flutuante={flutuante} cheia={cheia} aoLarguraTotal={aoLarguraTotal}>
    <div className="nv">
      <div className="nv-ferramentas" role="toolbar" aria-label="Navegação">
        {botao('Voltar', <ArrowLeft />, () => void executar('voltar'), bloqueado || !estado.voltar)}
        {botao('Avançar', <ArrowRight />, () => void executar('avancar'), bloqueado || !estado.avancar)}
        {botao('Recarregar', <RotateCw className={carregando ? 'nv-gira' : ''} />, () => void executar('recarregar'), bloqueado || !endereco)}
        <form className="nv-end" onSubmit={buscar}>
          {endereco ? <Globe /> : <Search />}
          <input ref={barra} aria-label="Endereço do site" autoComplete="off" spellCheck={false} dir="ltr"
            placeholder="Pesquise ou digite um endereço" value={digitando ?? endereco}
            onFocus={(e) => e.target.select()} onChange={(e) => editar(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); editar(null); barra.current?.blur() } }}
            readOnly={!!bloqueado} maxLength={2000} />
          {digitando !== null ? <button type="submit" className="nv-bt" aria-label="Abrir" title="Abrir" disabled={bloqueado || !digitando.trim()}><ArrowRight /></button>
            : endereco && botao(copiado ? 'Copiado' : 'Copiar endereço', copiado ? <Check /> : <Copy />, () => {
              void navigator.clipboard.writeText(endereco).then(() => copiar(true), () => avisar('Selecione o endereço e copie com Ctrl+C.'))
            })}
        </form>
      </div>
      {carregando && <div className="nv-progresso" role="progressbar" aria-label="Carregando página" />}
      {erro && <div className="nv-erro" role="alert">{erro}{botao('Dispensar aviso', <X />, () => avisar(''))}</div>}
      <div ref={area} className="nv-area" tabIndex={podeUsar ? 0 : undefined}>
        {quadro?.dominio ? <div className="c5-nav-tela" data-manual={podeUsar}>
          {usarCanvas ? <canvas ref={img} className="nv-video" role="img" aria-label="Página que o Copiloto está lendo" />
            : <img ref={reserva} src={quadro.src} alt="Página que o Copiloto está lendo" draggable={false} onLoad={e => {
              const t = e.currentTarget
              t.dataset.pronta = t.naturalWidth + 'x' + t.naturalHeight
              t.parentElement?.style.setProperty('--proporcao', String(t.naturalWidth / t.naturalHeight))
            }} />}
          <div className="nv-sobreposicao">
            {campo && canal.current && <Edicao finalizar={finalizar} key={campo.id} campo={campo} guia={estado.ativa} endereco={url} canal={canal.current} sair={() => editarCampo(null)} avisar={avisar} />}
            {!manual && children}
          </div>
        </div> : <div className="nv-inicio">
          <div className="nv-astro"><Compass size={38} strokeWidth={1.45} /></div>
          <h2>Nova guia</h2>
          <form onSubmit={buscar} className="nv-end nv-pesquisar">
            <Search />
            <input type="text" placeholder="Pesquisar na web ou abrir um site" aria-label="Pesquisar na web"
              value={digitando ?? ''} readOnly={!!bloqueado} maxLength={2000} autoComplete="off" onChange={(e) => editar(e.target.value)} />
            <button type="submit" title="Pesquisar" aria-label="Pesquisar" className="nv-bt" disabled={bloqueado || !digitando?.trim()}><ArrowRight /></button>
          </form>
          <p>{trabalhando ? 'O Copiloto está navegando' : 'Pesquisa do Google'}</p>
        </div>}
      </div>
      <footer className="nv-rodape">
        {quadro?.dominio ? <span className="c5-navegador-end" data-endereco title={quadro.endereco}>
          <span className="c5-selo-externo">Site externo</span>
          <bdi className="c5-navegador-nome" dir="ltr"><span className="c5-navegador-antes">{quadro.antes}</span><strong>{quadro.dominio}</strong></bdi>
        </span> : <span className="nv-externo"><Globe size={14}/> Navegador do Copiloto</span>}
        <span ref={indicador} className="nv-status" aria-live="polite">{carregando ? 'Carregando…' : manual ? 'Você no controle' : controle?.acao || (trabalhando ? legenda || 'Copiloto navegando' : quadro?.dominio ? 'Ao vivo' : '')}</span>
        {quadro?.dominio && <span className="nv-zoom">
          {botao('Diminuir zoom', <Minus />, () => ampliar(zoom - 10), bloqueado || zoom <= 70)}
          <button type="button" title="Restaurar zoom" onClick={() => ampliar(100)}>{zoom}%</button>
          {botao('Aumentar zoom', <Plus />, () => ampliar(zoom + 10), bloqueado || zoom >= 150)}
        </span>}
      </footer>
    </div>
  </MolduraDaFolha>
}

// A digitação acontece no próprio Chrome. Envia o texto consolidado, sem aguardar uma ida e volta por tecla.
function Edicao({ campo, guia, endereco, canal, sair, avisar, finalizar }: {
  finalizar: React.MutableRefObject<(() => void) | null>
  campo: CampoManual; guia: number; endereco: string; canal: ReturnType<typeof criarCanal>
  sair: () => void; avisar: (texto: string) => void
}) {
  const timer = useRef<number | undefined>(undefined)
  const enviado = useRef(campo.valor)
  const valorAtual = useRef(campo.valor)
  const compondo = useRef(false)
  const enviar = (valor: string, buscar = false) => {
    window.clearTimeout(timer.current)
    if (!buscar && enviado.current === valor) return
    enviado.current = valor
    void canal.enviar('digitar', { guia, endereco, campo: campo.id, valor, buscar }).catch(() =>
      avisar(buscar ? 'O site não permite esta pesquisa pelo painel.' : 'O campo mudou. Clique nele para editar de novo.'))
  }
  useEffect(() => {
    finalizar.current = () => { enviar(valorAtual.current); sair() }
    return () => { finalizar.current = null }
  })
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const mudou = (valor: string) => {
    valorAtual.current = valor
    window.clearTimeout(timer.current)
    if (!compondo.current) timer.current = window.setTimeout(() => enviar(valor), 75)
  }
  return <input autoFocus className="nv-campo" aria-label={campo.pesquisa ? 'Pesquisar no site' : 'Texto no site'}
    autoComplete="off" spellCheck={false} defaultValue={campo.valor} maxLength={Math.min(1000, campo.limite)}
    style={{ left: campo.x * 100 + '%', top: campo.y * 100 + '%', width: campo.largura * 100 + '%',
      height: campo.altura * 100 + '%', fontSize: Math.min(24, Math.max(14, campo.fonte)) }}
    onFocus={e => e.target.select()}
    onCompositionStart={() => { compondo.current = true; window.clearTimeout(timer.current) }}
    onCompositionEnd={e => { compondo.current = false; mudou(e.currentTarget.value) }}
    onChange={e => mudou(e.currentTarget.value)}
    onBlur={e => { enviar(e.currentTarget.value); sair() }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); sair() }
      if (e.key === 'Enter') { e.preventDefault(); enviar(e.currentTarget.value, campo.pesquisa); sair() }
    }} />
}
