import { rolagemLocal } from './rolagemLocal'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Compass, Copy, Globe, LoaderCircle, Minus, Plus, RotateCw, Search, X } from 'lucide-react-original'
import { copilotoApi, type CampoManual, type GuiasDoNavegador } from './api'
import { MolduraDaFolha } from './Artefatos'
import type { QuadroDoNavegador } from './PainelDoNavegador'
import { criarCanal, pontoNaImagem } from './canalNavegador'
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
  const camada = useRef<HTMLDivElement>(null)
  const local = useRef<ReturnType<typeof rolagemLocal> | null>(null)
  const img = useRef<HTMLCanvasElement>(null)
  const reserva = useRef<HTMLImageElement>(null)
  const usarCanvas = typeof createImageBitmap === 'function' && !!quadro?.video
  const canal = useRef<ReturnType<typeof criarCanal> | null>(null)
  useEffect(() => {
    if (!conversaId) return
    const c = canal.current = criarCanal(conversaId)
    return () => { c.fechar(); canal.current = null }
  }, [conversaId])
  useEffect(() => {
    if (!quadro?.video) return
    const imagem = img.current
    if (!imagem) return quadro.video.assinar((src, n) => {
      if (reserva.current) reserva.current.src = src
      canal.current?.confirmar(n)
    })
    const ctx = imagem.getContext('2d', { alpha: false })
    if (!ctx) return
    let frame = 0, pico = 0, fim = 0, vivo = true, decodificando = false
    let pronto: ImageBitmap | undefined
    const tempos: number[] = []
    let recente: { src: string; jpeg?: Blob } | null = null
    function atualizar() {
      if (indicador.current && canal.current) indicador.current.title = canal.current.diagnostico() +
        ' · pico de ' + pico + ' quadros/s' + (local.current?.diagnostico() ?? '')
    }
    const exibido = () => {
      local.current?.quadro()
      const agora = performance.now()
      tempos.push(agora)
      while (tempos.length && tempos[0] < agora - 1000) tempos.shift()
      pico = Math.max(pico, tempos.length)
      atualizar()
      window.clearTimeout(fim)
      fim = window.setTimeout(atualizar, 900)
    }
    // Só apresentar JPEGs inteiros. O canvas conserva o último quadro até a
    // escrita do próximo, inclusive em caso de falha ou descarte na decodificação.
    async function decodificar() {
      if (!vivo || !recente || decodificando) return
      decodificando = true
      const alvo = recente
      recente = null
      try {
        let blob = alvo.jpeg
        if (!blob) {
          const prefixo = 'data:image/jpeg;base64,'
          if (!alvo.src.startsWith(prefixo)) return
          const bytes = Uint8Array.from(atob(alvo.src.slice(prefixo.length)), letra => letra.charCodeAt(0))
          blob = new Blob([bytes], { type: 'image/jpeg' })
        }
        const bitmap = await createImageBitmap(blob)
        if (!vivo) { bitmap.close(); return }
        pronto?.close()
        pronto = bitmap
        if (!frame) frame = requestAnimationFrame(() => {
          frame = 0
          const b = pronto!
          pronto = undefined
          if (imagem!.width !== b.width || imagem!.height !== b.height) {
            imagem!.width = b.width
            imagem!.height = b.height
            local.current?.limpar()
          }
          ctx!.drawImage(b, 0, 0)
          b.close()
          exibido()
        })
      } catch { /* Manter a tela anterior e aguardar um quadro válido. */ }
      finally { decodificando = false; if (recente && vivo) void decodificar() }
    }
    const parar = quadro.video.assinar((src, n, _pos, jpeg) => {
      recente = { src, jpeg }
      canal.current?.confirmar(n)
      void decodificar()
    })
    return () => {
      vivo = false
      pronto?.close()
      parar()
      cancelAnimationFrame(frame)
      window.clearTimeout(fim)
    }
  }, [quadro])
  const guias = estado.guias.length ? estado.guias : [nova]
  const ativa = guias.find((g) => g.id === estado.ativa) ?? guias[0]
  const url = quadro?.endereco ?? ''
  const endereco = site(url) ? url : site(ativa.endereco) ? ativa.endereco : ''
  const bloqueado = !conversaId || ocupado || carregando
  const podeUsar = !bloqueado && !!estado.ativa && !!quadro?.dominio
  useEffect(() => { editarCampo(null) }, [url, estado.ativa, podeUsar])
  const foco = () => { barra.current?.focus(); barra.current?.select() }

  useEffect(() => {
    if (!conversaId || carregando) return
    const n = ++ordem.current
    let vivo = true
    void copilotoApi.controlarNavegador(conversaId, 'estado').then((r) => {
      if (vivo && n === ordem.current && r?.guias) setEstado(r)
    }, () => undefined)
    return () => { vivo = false }
  }, [conversaId, url, carregando, ocupado])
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
    if (!el || !conversaId || !estado.ativa || ocupado || typeof ResizeObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout>
    let ultimo = 0, vivo = true, enviando = false
    let pendente: { largura: number; altura: number } | null = null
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
    const observer = new ResizeObserver(([entrada]) => {
      clearTimeout(timer)
      const { width, height } = entrada.contentRect
      if (width < 1 || height < 1) return
      const fator = Math.min(1440 / width, 1080 / height, 100 / zoom)
      editarCampo(null)
      local.current?.limpar()
      pendente = { largura: Math.max(320, Math.round(width * fator)), altura: Math.max(240, Math.round(height * fator)) }
      agendar()
    })
    observer.observe(el)
    return () => { vivo = false; observer.disconnect(); clearTimeout(timer) }
  }, [conversaId, estado.ativa, zoom, ocupado])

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
  useEffect(() => {
    const el = area.current
    const c = canal.current
    if (!el || !c || !podeUsar) return
    const guia = estado.ativa
    if (conversaId && camada.current && img.current) local.current = rolagemLocal(camada.current, img.current)
    let vivo = true, delta = 0, rolando = 0, movendo = 0, roda = 0, movimento = 0
    let posicao: ReturnType<typeof pontoNaImagem> = null
    let alvo: ReturnType<typeof pontoNaImagem> = null
    const ponto = (e: { clientX: number; clientY: number }) => {
      const tela = img.current ?? reserva.current
      return tela && pontoNaImagem(tela, e.clientX, e.clientY)
    }
    function mover() {
      movimento = 0
      if (!vivo || !posicao || movendo >= 3) return
      const atual = posicao
      posicao = null
      movendo++
      void c!.enviar('mover', { guia, ...atual }).catch(() => {}).finally(() => {
        movendo--
        if (vivo && posicao && !movimento) movimento = window.setTimeout(mover, 25)
      })
    }
    function apontar(e: MouseEvent) {
      if (e.target instanceof HTMLInputElement || rolando || delta) return
      posicao = ponto(e)
      if (!movimento) movimento = window.setTimeout(mover, c!.conectado() ? 30 : 100)
    }
    function rolar() {
      roda = 0
      if (!vivo || !delta || !alvo || rolando >= (c!.conectado() ? 7 : 1)) return
      const passo = Math.max(-1600, Math.min(1600, delta))
      delta -= passo
      rolando++
      void c!.enviar('rolar', { guia, ...alvo, delta: passo }).catch(() => {
        if (vivo) { delta = 0; local.current?.limpar() }
      }).finally(() => {
        rolando--
        if (vivo && delta && !roda) roda = requestAnimationFrame(rolar)
      })
    }
    function acumular(e: MouseEvent | Touch, pixels: number) {
      const p = ponto(e)
      if (!p) return
      editarCampo(null)
      alvo = p
      posicao = null
      const passo = pixels * p.altura / el!.clientHeight
      delta += passo
      local.current?.rolar(passo)
      if (!roda) {
        rolar()
        roda = requestAnimationFrame(rolar)
      }
    }
    function girar(e: WheelEvent) {
      if (e.ctrlKey || !e.deltaY) return
      e.preventDefault()
      acumular(e, e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el!.clientHeight : 1))
    }
    let y: number | undefined
    function toque(e: TouchEvent) {
      const t = e.touches[0]
      if (e.type === 'touchmove' && t && y !== undefined) acumular(t, y - t.clientY)
      y = t?.clientY
    }
    function clicar(e: MouseEvent) {
      if (e.target instanceof HTMLInputElement) return
      editarCampo(null)
      const p = ponto(e)
      if (!p) return
      posicao = null
      local.current?.limpar()
      const n = ++ordem.current
      avisar('')
      void c!.enviar('clicar', { guia, ...p, endereco: url }).then(r => {
        if (!vivo || ordem.current !== n) return
        if (r?.campo) editarCampo(r.campo)
        else if (r?.guias) setEstado(r)
      }, erro => {
        if (vivo && ordem.current === n) avisar(erro.message)
      })
    }
    el.addEventListener('click', clicar)
    el.addEventListener('mousemove', apontar)
    el.addEventListener('wheel', girar, { passive: false })
    el.addEventListener('touchstart', toque)
    el.addEventListener('touchmove', toque)
    return () => {
      vivo = false
      local.current?.fechar()
      local.current = null
      cancelAnimationFrame(roda)
      window.clearTimeout(movimento)
      el.removeEventListener('click', clicar)
      el.removeEventListener('mousemove', apontar)
      el.removeEventListener('wheel', girar)
      el.removeEventListener('touchstart', toque)
      el.removeEventListener('touchmove', toque)
    }
  }, [conversaId, estado.ativa, podeUsar, url])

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
      <div ref={area} className="nv-area">
        {quadro?.dominio ? <div className="c5-nav-tela" data-manual={podeUsar}>
          {usarCanvas ? <canvas ref={img} className="nv-video" role="img" aria-label="Página que o Copiloto está lendo" />
            : <img ref={reserva} src={quadro.src} alt="Página que o Copiloto está lendo" draggable={false} />}
          <div ref={camada} className="nv-rolagem" aria-hidden="true" />
          {campo && canal.current && <Edicao key={campo.id} campo={campo} guia={estado.ativa} endereco={url} canal={canal.current} sair={() => editarCampo(null)} avisar={avisar} />}
          {children}
        </div> : <div className="nv-inicio">
          <div className="nv-astro"><Compass size={38} strokeWidth={1.45} /></div>
          <h2>Nova guia</h2>
          <form onSubmit={buscar} className="nv-end nv-pesquisar">
            <Search />
            <input type="text" placeholder="Pesquisar na web ou abrir um site" aria-label="Pesquisar na web"
              value={digitando ?? ''} readOnly={!!bloqueado} maxLength={2000} autoComplete="off" onChange={(e) => editar(e.target.value)} />
            <button type="submit" title="Pesquisar" aria-label="Pesquisar" className="nv-bt" disabled={bloqueado || !digitando?.trim()}><ArrowRight /></button>
          </form>
          <p>{ocupado ? 'O Copiloto está navegando' : 'Pesquisa do Google'}</p>
        </div>}
      </div>
      <footer className="nv-rodape">
        {quadro?.dominio ? <span className="c5-navegador-end" data-endereco title={quadro.endereco}>
          <span className="c5-selo-externo">Site externo</span>
          <bdi className="c5-navegador-nome" dir="ltr"><span className="c5-navegador-antes">{quadro.antes}</span><strong>{quadro.dominio}</strong></bdi>
        </span> : <span className="nv-externo"><Globe size={14}/> Navegador do Copiloto</span>}
        <span ref={indicador} className="nv-status" aria-live="polite">{ocupado ? legenda || 'Copiloto navegando' : carregando ? 'Carregando…' : quadro?.dominio ? 'Ao vivo' : ''}</span>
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
function Edicao({ campo, guia, endereco, canal, sair, avisar }: {
  campo: CampoManual; guia: number; endereco: string; canal: ReturnType<typeof criarCanal>
  sair: () => void; avisar: (texto: string) => void
}) {
  const timer = useRef<number | undefined>(undefined)
  const enviado = useRef(campo.valor)
  const enviar = (valor: string, buscar = false) => {
    window.clearTimeout(timer.current)
    if (!buscar && enviado.current === valor) return
    enviado.current = valor
    void canal.enviar('digitar', { guia, endereco, campo: campo.id, valor, buscar }).catch(() =>
      avisar(buscar ? 'O site não permite esta pesquisa pelo painel.' : 'O campo mudou. Clique nele para editar de novo.'))
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return <input autoFocus className="nv-campo" aria-label={campo.pesquisa ? 'Pesquisar no site' : 'Texto no site'}
    autoComplete="off" spellCheck={false} defaultValue={campo.valor} maxLength={Math.min(1000, campo.limite)}
    style={{ left: campo.x * 100 + '%', top: campo.y * 100 + '%', width: campo.largura * 100 + '%',
      height: campo.altura * 100 + '%', fontSize: Math.min(24, Math.max(14, campo.fonte)) }}
    onFocus={e => e.target.select()}
    onChange={e => {
      const valor = e.currentTarget.value
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => enviar(valor), 150)
    }}
    onBlur={e => { enviar(e.currentTarget.value); sair() }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); sair() }
      if (e.key === 'Enter') { e.preventDefault(); enviar(e.currentTarget.value, campo.pesquisa); sair() }
    }} />
}
