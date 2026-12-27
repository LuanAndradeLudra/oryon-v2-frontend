// ─── A imagem nascendo na conversa (docs/copiloto-v2/UI-GENERATIVA-IMAGENS-2312.md) ──────────────────────────────────
//
// O molde entra já na proporção pedida (a conversa não pula), com a malha de pontos na cor da marca e a etiqueta com a
// etapa real (sem porcentagem inventada). A arte chega e surge dos pontos; a peça final (texto e logo) entra por cima.
// Pronta: Editar e Baixar sobre a imagem, atalhos embaixo e a tela cheia com as versões e "Descreva as alterações".
// Conversa reaberta: a imagem aparece direto, sem repetir a animação.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconeC5 } from './IconesDoCopiloto'
import type { ArquivoDoCopiloto } from './arquivosGerados'
import { visualizadorDoArquivo } from './arquivosGerados'
import type { ImagemNaTela } from './estado'

/** Um quadro: as versões da mesma peça (a correção entra no mesmo quadro) e a peça final que veio dele. */
export interface QuadroDaImagem { chave: string; versoes: ImagemNaTela[]; final: ArquivoDoCopiloto | null }

/**
 * Junta as imagens do turno em quadros e liga cada peça final (arquivo de imagem) ao quadro, na ordem: a primeira peça
 * ao primeiro quadro que ficou pronto, e assim por diante. O que sobra segue como arquivo comum.
 */
export function quadrosDoTurno(imagens: ImagemNaTela[], arquivos: ArquivoDoCopiloto[]): { quadros: QuadroDaImagem[]; soltos: ArquivoDoCopiloto[] } {
  const quadros: QuadroDaImagem[] = []
  const porId = new Map<string, QuadroDaImagem>()
  for (const i of imagens) {
    const dono = i.corrige ? porId.get(i.corrige) : undefined
    if (dono) { dono.versoes.push(i); porId.set(i.id, dono); continue }
    const q: QuadroDaImagem = { chave: i.usoId, versoes: [i], final: null }
    quadros.push(q)
    porId.set(i.id, q)
  }
  // A peça final liga ao quadro da imagem de onde saiu (`origem`, gravada pelo oryon_peca). Sem origem, pela ordem
  // natural dos nomes (1-capa, 2-…): a ordem de chegada dos arquivos trocava os slides (24/12).
  const deImagem = arquivos.filter((a) => visualizadorDoArquivo(a.tipo, a.nome)?.tipo === 'imagem')
  const livres = quadros.filter((q) => q.versoes.some((v) => v.estado === 'pronta'))
  const usados = new Set<string>()
  for (const a of deImagem) {
    if (!a.origem) continue
    const q = livres.find((x) => !x.final && x.versoes.some((v) => v.id === a.origem))
    if (q) { q.final = a; usados.add(a.id) }
  }
  const semOrigem = deImagem.filter((a) => !usados.has(a.id)).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR', { numeric: true }))
  const vagos = livres.filter((q) => !q.final)
  semOrigem.forEach((a, n) => { if (vagos[n]) { vagos[n].final = a; usados.add(a.id) } })
  return { quadros, soltos: arquivos.filter((a) => !usados.has(a.id)) }
}

const ETAPA = { criando: 'Criando a arte', aplicando: 'Aplicando a logo e o texto', conferindo: 'Conferindo' } as const

function proporcaoCss(p: string): { razao: number; css: string } {
  const [l, a] = p.split(':').map(Number)
  const razao = l > 0 && a > 0 ? l / a : 1
  return { razao, css: `${l || 1} / ${a || 1}` }
}

/** A malha de pontos com duas manchas de luz que passeiam devagar. Para fora da tela, com a aba escondida e com "reduzir movimento". */
function MalhaDePontos({ apagando }: { apagando: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const parado = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const cor = getComputedStyle(c).getPropertyValue('--brand').trim() || '#2DD4BF'
    let visivel = true
    let quadro = 0
    const inicio = performance.now()
    const desenhar = (agora: number) => {
      const dpr = window.devicePixelRatio || 1
      const w = c.clientWidth, h = c.clientHeight
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = cor
      const t = (agora - inicio) / 1000
      const luzes = [
        { x: w * (0.5 + 0.32 * Math.sin(t * 0.35)), y: h * (0.45 + 0.3 * Math.cos(t * 0.27)) },
        { x: w * (0.5 + 0.3 * Math.cos(t * 0.22 + 1.7)), y: h * (0.55 + 0.32 * Math.sin(t * 0.31 + 0.6)) },
      ]
      const raio = Math.max(w, h) * 0.32
      const passo = 12
      for (let y = passo / 2; y < h; y += passo) {
        for (let x = passo / 2; x < w; x += passo) {
          let luz = 0
          for (const l of luzes) luz = Math.max(luz, 1 - Math.hypot(x - l.x, y - l.y) / raio)
          luz = Math.max(0, luz)
          ctx.globalAlpha = 0.16 + 0.7 * luz
          ctx.beginPath()
          ctx.arc(x, y, 0.8 + 1.5 * luz, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      if (!parado && visivel && !document.hidden) quadro = requestAnimationFrame(desenhar)
    }
    const olhar = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(([e]) => { visivel = e.isIntersecting; cancelAnimationFrame(quadro); if (visivel) quadro = requestAnimationFrame(desenhar) })
      : null
    olhar?.observe(c)
    const aba = () => { cancelAnimationFrame(quadro); if (!document.hidden) quadro = requestAnimationFrame(desenhar) }
    document.addEventListener('visibilitychange', aba)
    quadro = requestAnimationFrame(desenhar)
    return () => { cancelAnimationFrame(quadro); olhar?.disconnect(); document.removeEventListener('visibilitychange', aba) }
  }, [])
  return <canvas ref={ref} className={`c5-img-malha${apagando ? ' c5-img-malha-apaga' : ''}`} aria-hidden />
}

/** A URL de uma imagem da conversa, só depois de decodificada (sem quadro vazio na troca). */
function useImagemPronta(arquivoId: string | undefined, obter?: (id: string) => Promise<Blob>): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!arquivoId || !obter) return
    let vivo = true
    let criada: string | null = null
    obter(arquivoId).then(async (blob) => {
      if (!vivo) return
      criada = URL.createObjectURL(blob)
      const img = new Image()
      img.src = criada
      await img.decode?.().catch(() => undefined)
      if (vivo) setUrl(criada)
    }, () => undefined)
    return () => { vivo = false; if (criada) URL.revokeObjectURL(criada) }
  }, [arquivoId, obter])
  return url
}

function Segundos({ desde }: { desde: string }) {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => { const i = window.setInterval(() => setAgora(Date.now()), 1000); return () => window.clearInterval(i) }, [])
  const s = Math.max(0, Math.round((agora - (Date.parse(desde) || agora)) / 1000))
  return <span className="c5-img-seg" aria-hidden>{s} s</span>
}

export interface AcoesDaImagem {
  obter?: (id: string) => Promise<Blob>
  baixar?: (id: string, nome: string) => Promise<void>
  /** Manda um pedido pronto (atalhos e "Descreva as alterações"). */
  pedir?: (pedido: string) => void
  /** Deixa o pedido na caixa para a pessoa completar. */
  porNaCaixa?: (pedido: string) => void
}

export function ImagemNaConversa({ q, emAndamento, acoes }: { q: QuadroDaImagem; emAndamento: boolean; acoes: AcoesDaImagem }) {
  const atual = q.versoes[q.versoes.length - 1]
  const { razao, css } = proporcaoCss(atual.proporcao)
  // Reabrir a conversa: o que já estava pronto aparece direto, sem a animação.
  const animar = useRef(atual.estado === 'criando').current
  const arte = useImagemPronta(atual.estado === 'pronta' ? atual.arquivoId : undefined, acoes.obter)
  const final = useImagemPronta(q.final?.id, acoes.obter)
  const [cheia, setCheia] = useState<null | 'ver' | 'editar'>(null)
  const nome = q.final?.nome ?? `${atual.id}.png`

  if (atual.estado === 'falhou' || atual.estado === 'parada') {
    const texto = atual.estado === 'falhou' ? `Não deu para criar a imagem. ${atual.motivo ?? ''}`.trim() : 'A imagem não foi criada: o pedido parou antes.'
    return (
      <div className="c5-img-falha c5-entra" role="status">
        <IconeC5 nome="anexo" tamanho={14} /><span>{texto}</span>
        {acoes.pedir && <button type="button" className="c5-bt-sec" onClick={() => acoes.pedir?.('Tente gerar a imagem de novo.')}>Tentar de novo</button>}
      </div>
    )
  }

  const mostrada = final ?? arte
  const etapa = !arte && !final ? ETAPA.criando : !final && emAndamento ? ETAPA.aplicando : null
  const largura = razao < 1 ? 'min(360px, 100%)' : razao > 1.2 ? 'min(560px, 100%)' : 'min(420px, 100%)'
  const versoes = [...q.versoes.filter((v) => v.arquivoId).map((v) => ({ id: v.arquivoId!, nome: `${v.id} · arte` })), ...(q.final ? [{ id: q.final.id, nome: q.final.nome }] : [])]
  const baixar = () => {
    const alvo = q.final ?? (atual.arquivoId ? { id: atual.arquivoId, nome } : null)
    if (alvo) void acoes.baixar?.(alvo.id, alvo.nome)
  }

  return (
    <figure className="c5-img-quadro c5-entra" style={{ width: largura }}>
      <div className="c5-img-molde" style={{ aspectRatio: css }}>
        {(!mostrada || animar) && <MalhaDePontos apagando={Boolean(mostrada)} />}
        {arte && <img className={`c5-img-camada${animar ? ' c5-img-revela' : ''}`} src={arte} alt={final ? '' : `Arte gerada para ${nome}`} />}
        {final && <img className={`c5-img-camada${animar ? ' c5-img-sobe' : ''}`} src={final} alt={`Imagem gerada: ${q.final?.nome ?? nome}`} />}
        {etapa && (
          <span className="c5-img-etapa">
            <span role="status" aria-live="polite">{etapa}</span>
            {atual.desde && <Segundos desde={atual.desde} />}
          </span>
        )}
        {mostrada && !etapa && (
          <>
            <button type="button" className="c5-img-acao c5-img-editar" onClick={() => setCheia('editar')}><IconeC5 nome="nova" tamanho={14} />Editar</button>
            <button type="button" className="c5-img-acao c5-img-baixar" onClick={baixar} aria-label={`Baixar ${nome}`}><IconeC5 nome="baixar" tamanho={14} /></button>
            <button type="button" className="c5-img-ampliar" onClick={() => setCheia('ver')} aria-label={`Ampliar ${nome}`} />
          </>
        )}
      </div>
      {mostrada && !etapa && acoes.pedir && (
        <div className="c5-img-atalhos" role="group" aria-label="Variações da imagem">
          <button type="button" className="c5-chip" onClick={() => acoes.pedir?.(`Faça a versão story (9:16) da imagem ${nome}, com o mesmo texto e a mesma marca.`)}>Versão story</button>
          <button type="button" className="c5-chip" onClick={() => acoes.pedir?.(`Crie outra variação da imagem ${nome}, com outra cena e o mesmo texto.`)}>Outra variação</button>
          <button type="button" className="c5-chip" onClick={() => (acoes.porNaCaixa ?? acoes.pedir)?.(`Troque o texto da imagem ${nome} para: `)}>Trocar o texto</button>
        </div>
      )}
      {cheia && mostrada && (
        <TelaCheiaDaImagem nome={nome} versoes={versoes} inicial={q.final?.id ?? atual.arquivoId ?? ''} obter={acoes.obter} focarEdicao={cheia === 'editar'}
          aoBaixar={(id, n) => void acoes.baixar?.(id, n)} aoPedir={acoes.pedir} aoFechar={() => setCheia(null)} />
      )}
    </figure>
  )
}

function Miniatura({ id, nome, obter, ativa, aoEscolher }: { id: string; nome: string; obter?: (id: string) => Promise<Blob>; ativa: boolean; aoEscolher: () => void }) {
  const url = useImagemPronta(id, obter)
  return <button type="button" className={`c5-img-versao${ativa ? ' c5-ativa' : ''}`} onClick={aoEscolher} aria-pressed={ativa} aria-label={nome}>{url && <img src={url} alt="" />}</button>
}

function TelaCheiaDaImagem({ nome, versoes, inicial, obter, focarEdicao, aoBaixar, aoPedir, aoFechar }: {
  nome: string; versoes: Array<{ id: string; nome: string }>; inicial: string; obter?: (id: string) => Promise<Blob>; focarEdicao: boolean
  aoBaixar: (id: string, nome: string) => void; aoPedir?: (pedido: string) => void; aoFechar: () => void
}) {
  const [escolhida, setEscolhida] = useState(inicial)
  const atual = useMemo(() => versoes.find((v) => v.id === escolhida) ?? versoes[versoes.length - 1], [versoes, escolhida])
  const url = useImagemPronta(atual?.id, obter)
  const [texto, setTexto] = useState('')
  const caixa = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (focarEdicao) caixa.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [focarEdicao, aoFechar])
  const enviar = () => {
    const t = texto.trim()
    if (!t || !aoPedir) return
    aoPedir(`Ajuste a imagem ${nome}: ${t}`)
    aoFechar()
  }
  return createPortal(
    <div className="c5 c5-img-cheia" role="dialog" aria-modal="true" aria-label={`Imagem ${nome}`} onClick={(e) => { if (e.target === e.currentTarget) aoFechar() }}>
      <div className="c5-img-cheia-topo">
        <b>{nome}</b>
        <span className="c5-img-cheia-acoes">
          {atual && <button type="button" className="c5-bt-sec" onClick={() => aoBaixar(atual.id, atual.nome.includes('·') ? `${nome}` : atual.nome)}><IconeC5 nome="baixar" tamanho={16} />Baixar</button>}
          <button type="button" className="c5-icbt" onClick={aoFechar} aria-label="Fechar"><IconeC5 nome="fechar" tamanho={18} /></button>
        </span>
      </div>
      <div className="c5-img-cheia-meio">
        {versoes.length > 1 && (
          <div className="c5-img-versoes" aria-label="Versões">
            {versoes.map((v) => <Miniatura key={v.id} id={v.id} nome={v.nome} obter={obter} ativa={v.id === atual?.id} aoEscolher={() => setEscolhida(v.id)} />)}
          </div>
        )}
        <div className="c5-img-cheia-visor">{url && <img src={url} alt={`Imagem ${atual?.nome ?? nome}`} />}</div>
      </div>
      {aoPedir && (
        <div className="c5-img-cheia-caixa">
          <textarea ref={caixa} rows={1} value={texto} placeholder="Descreva as alterações" aria-label="Descreva as alterações" onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() } }} />
          <button type="button" className="c5-bt-pri" onClick={enviar} disabled={!texto.trim()}>Enviar</button>
        </div>
      )}
    </div>,
    document.body,
  )
}
