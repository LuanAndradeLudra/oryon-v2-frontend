// ─── Os prints de uma página (27/12) ─────────────────────────────────────────
//
// No painel de atividade, uma faixa que desliza para o lado com todos os prints. Tocar num deles abre a tela cheia:
// desliza de um para o outro, com as miniaturas embaixo, as setas do teclado e o toque duplo para ampliar.

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { cn } from '@/lib/utils'
import type { PrintDaPagina } from './atividadeWeb'
import { ModalC5 } from './Camada'
import { IconeC5 } from './IconesDoCopiloto'
import { nomeDoPrint, urlDoPrint } from './prints'
import { semMovimento } from './saida'

function Imagem({ conversaId, c, alt }: { conversaId: string; c: PrintDaPagina; alt: string }) {
  const [url, setUrl] = useState<string | 'erro' | null>(null)
  useEffect(() => {
    let vivo = true
    urlDoPrint(conversaId, c.id).then((u) => { if (vivo) setUrl(u) }, () => { if (vivo) setUrl('erro') })
    return () => { vivo = false }
  }, [conversaId, c.id])
  if (url === 'erro') return <small>Imagem indisponível</small>
  return url ? <img src={url} alt={alt} draggable={false} /> : null
}

export function FaixaDePrints({ conversaId, dominio, prints }: { conversaId: string; dominio: string; prints: PrintDaPagina[] }) {
  const [aberto, setAberto] = useState<number | null>(null)
  return (
    <>
      <div className="c5-faixa-prints" role="group" aria-label={`Prints de ${dominio}`}>
        {prints.map((c, i) => (
          <button key={c.id} type="button" className={cn('c5-foto', c.tela === 'celular' && 'c5-foto-cel')} aria-label={`Abrir o print ${i + 1} de ${prints.length}: ${nomeDoPrint(c)}`} title={nomeDoPrint(c)} onClick={() => setAberto(i)}>
            <Imagem conversaId={conversaId} c={c} alt="" />
          </button>
        ))}
      </div>
      <p className="c5-atv-nota">{prints.length === 1 ? '1 print. Abra para ampliar.' : `${prints.length} prints. Abra um para ampliar.`}</p>
      <ModalC5 aberto={aberto !== null} aoFechar={() => setAberto(null)} rotulo={`Prints de ${dominio}`} className="c5-visor">
        <Visor conversaId={conversaId} dominio={dominio} prints={prints} inicial={aberto ?? 0} aoFechar={() => setAberto(null)} />
      </ModalC5>
    </>
  )
}

const suave = (): ScrollBehavior => (semMovimento() ? 'auto' : 'smooth')

function Visor({ conversaId, dominio, prints, inicial, aoFechar }: { conversaId: string; dominio: string; prints: PrintDaPagina[]; inicial: number; aoFechar: () => void }) {
  const [atual, setAtual] = useState(inicial)
  const [ampliado, setAmpliado] = useState(false)
  const trilho = useRef<HTMLDivElement>(null)
  const minis = useRef<HTMLDivElement>(null)
  /** Para onde vai: duas setas seguidas andam dois prints, mesmo com a primeira ainda deslizando. */
  const alvo = useRef(inicial)
  const parou = useRef(0)
  /** Onde a pessoa tocou para ampliar (0 a 1): o ponto fica no meio da tela. */
  const ponto = useRef({ x: 0.5, y: 0 })

  const irPara = (i: number) => {
    const n = Math.max(0, Math.min(prints.length - 1, i))
    alvo.current = n
    setAmpliado(false)
    setAtual(n)
    const el = trilho.current
    el?.scrollTo?.({ left: n * el.clientWidth, behavior: suave() })
  }
  const ir = useRef(irPara)
  ir.current = irPara

  useLayoutEffect(() => {
    const el = trilho.current
    const acertar = () => { if (el) el.scrollLeft = alvo.current * el.clientWidth }
    acertar()
    window.addEventListener('resize', acertar)
    return () => { window.removeEventListener('resize', acertar); window.clearTimeout(parou.current) }
  }, [])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!passo) return
      e.preventDefault()
      ir.current(alvo.current + passo)
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [])
  useEffect(() => { minis.current?.children[atual]?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: suave() }) }, [atual])
  useLayoutEffect(() => {
    const quadro = trilho.current?.children[atual]
    if (!quadro || !ampliado) return
    quadro.scrollLeft = ponto.current.x * quadro.scrollWidth - quadro.clientWidth / 2
    quadro.scrollTop = ponto.current.y * quadro.scrollHeight - quadro.clientHeight / 2
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao ampliar
  }, [ampliado])

  const aoRolar = () => {
    const el = trilho.current
    if (!el?.clientWidth) return
    const i = Math.round(el.scrollLeft / el.clientWidth)
    if (i !== atual && prints[i]) { setAtual(i); setAmpliado(false) }
    window.clearTimeout(parou.current)
    parou.current = window.setTimeout(() => { alvo.current = i }, 140)
  }
  const ampliar = (e?: MouseEvent) => {
    const r = trilho.current?.children[atual]?.querySelector('img')?.getBoundingClientRect()
    ponto.current = e && r?.width ? { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } : { x: 0.5, y: 0 }
    setAmpliado(!ampliado)
  }

  return (
    <>
      <header className="c5-visor-cab">
        <button type="button" className="c5-icbt" aria-label="Fechar" onClick={aoFechar}><IconeC5 nome="fechar" tamanho={18} /></button>
        <div><b><bdi>{dominio}</bdi></b><small aria-live="polite">{nomeDoPrint(prints[atual])} · {atual + 1} de {prints.length}</small></div>
        <button type="button" className="c5-icbt" aria-label="Ampliar" aria-pressed={ampliado} onClick={() => ampliar()}><IconeC5 nome="expandir" tamanho={18} /></button>
      </header>
      <div className="c5-visor-meio">
        <div ref={trilho} className={cn('c5-visor-trilho', ampliado && 'c5-travado')} onScroll={(e) => { if (e.target === e.currentTarget) aoRolar() }}>
          {prints.map((c, i) => (
            <div key={c.id} className={cn('c5-visor-quadro', c.tela === 'celular' && 'c5-visor-cel', ampliado && i === atual && 'c5-ampliado')} aria-hidden={i !== atual || undefined} onDoubleClick={ampliar}>
              <Imagem conversaId={conversaId} c={c} alt={`${dominio}: ${nomeDoPrint(c)}`} />
            </div>
          ))}
        </div>
        {atual > 0 && <button type="button" className="c5-visor-seta c5-visor-antes" aria-label="Print anterior" onClick={() => irPara(alvo.current - 1)}><IconeC5 nome="chev" tamanho={20} /></button>}
        {atual < prints.length - 1 && <button type="button" className="c5-visor-seta c5-visor-depois" aria-label="Próximo print" onClick={() => irPara(alvo.current + 1)}><IconeC5 nome="chev" tamanho={20} /></button>}
      </div>
      {prints.length > 1 && (
        <div ref={minis} className="c5-visor-minis" role="group" aria-label="Todos os prints">
          {prints.map((c, i) => <button key={c.id} type="button" aria-label={`Print ${i + 1}: ${nomeDoPrint(c)}`} aria-current={i === atual || undefined} onClick={() => irPara(i)}><Imagem conversaId={conversaId} c={c} alt="" /></button>)}
        </div>
      )}
    </>
  )
}
