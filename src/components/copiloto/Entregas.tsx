// ─── A entrega no topo da resposta (26/12) ───────────────────────────────────
//
// O arquivo do turno que tem prévia (página, PDF ou imagem) aparece antes do texto, com a capa
// de verdade e "Abrir" como ação principal; "Baixar" vira ícone. Os demais ficam na lista do fim.
// A página HTML é desenhada na largura de um celular, num iframe isolado, e encolhida até caber na capa. A capa aparece
// sem ninguém pedir: o código da página não roda nela, e nada é buscado fora.

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { tamanhoLegivel } from './anexosNaCaixa'
import { paginaIsolada } from './Artefatos'
import { NOME_DO_VISUALIZADOR, visualizadorDoArquivo, type ArquivoDoCopiloto } from './arquivosGerados'
import { IconeC5 } from './IconesDoCopiloto'
import { BotaoPublicar } from './BotaoPublicar'
import { Marca } from './Marca'
import { useSituacaoDaPagina, type Publicacao } from './publicar'
import { destinoDoPublicar, usePublicacaoManual } from './publicacaoManual'

/** Quantas entregas sobem para antes do texto; as outras ficam na lista do fim. */
const MAX_NO_TOPO = 2
/** A largura em que a página é desenhada antes de encolher para a capa. */
const LARGURA_DA_PAGINA = 390
const ALTURA_DA_CAPA = 190
/** Acima disto a capa não carrega sozinha: o arquivo fica na lista do fim. */
const MAIOR_CAPA = 8 * 1024 * 1024

type Versoes = Record<string, { versao: number; de: number }>

/** O que sobe para antes do texto: o arquivo novo com prévia; sem nenhum novo, o que foi regravado. */
export function separarEntregas(arquivos: ArquivoDoCopiloto[], versoes: Versoes): { topo: ArquivoDoCopiloto[]; resto: ArquivoDoCopiloto[] } {
  const comCapa = arquivos.filter((a) => {
    const tipo = visualizadorDoArquivo(a.tipo, a.nome)?.tipo
    return tipo !== undefined && tipo !== 'texto' && a.tamanho <= MAIOR_CAPA
  })
  const novos = comCapa.filter((a) => (versoes[a.id]?.versao ?? a.versao ?? 1) === 1)
  const topo = (novos.length ? novos : comCapa).slice(0, MAX_NO_TOPO)
  const ids = new Set(topo.map((a) => a.id))
  return { topo, resto: arquivos.filter((a) => !ids.has(a.id)) }
}

type Capa = { html: string } | { url: string }

/** `altura`: a da moldura em volta (a do cartão, se nada for dito). */
export function CapaDaEntrega({ a, obter, altura = ALTURA_DA_CAPA }: { a: ArquivoDoCopiloto; obter: (id: string) => Promise<Blob>; altura?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [perto, setPerto] = useState(false)
  const [escala, setEscala] = useState(1)
  const [capa, setCapa] = useState<Capa | null>(null)
  const tipo = visualizadorDoArquivo(a.tipo, a.nome)?.tipo

  // Só desenha quando chega perto da tela, e acompanha a largura do cartão.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Onde o navegador não tem os observadores (ou eles falham), a capa carrega logo e fica na escala inicial.
    let io: IntersectionObserver | null = null
    let ro: ResizeObserver | null = null
    try {
      const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setPerto(true); o.disconnect() } }, { rootMargin: '300px' })
      o.observe(el)
      io = o
    } catch { setPerto(true) }
    try {
      ro = new ResizeObserver(() => setEscala(Math.max(0.1, el.clientWidth / LARGURA_DA_PAGINA)))
      ro.observe(el)
    } catch { /* sem medir: a escala inicial */ }
    return () => { io?.disconnect(); ro?.disconnect() }
  }, [])

  useEffect(() => {
    if (!perto || !tipo) return
    let vivo = true
    let criada: string | null = null
    obter(a.id).then(async (blob) => {
      if (tipo === 'html') { const html = await blob.text(); if (vivo) setCapa({ html }); return }
      if (tipo === 'pdf') {
        const url = await (await import('@/lib/renderPdfThumbnail')).renderPdfThumbnail(blob as File)
        if (vivo && url) setCapa({ url })
        return
      }
      const url = URL.createObjectURL(blob)
      if (!vivo) { URL.revokeObjectURL(url); return }
      criada = url
      setCapa({ url })
    }).catch(() => {})
    return () => { vivo = false; if (criada) URL.revokeObjectURL(criada) }
  }, [a.id, obter, perto, tipo])

  return (
    <span ref={ref} className={cn('c5-entrega-capa-in', capa && 'c5-pronta')} aria-hidden>
      {!capa ? <span className="c5-entrega-molde" />
        : 'html' in capa
          ? <iframe title="" tabIndex={-1} scrolling="no" sandbox="" srcDoc={paginaIsolada(capa.html, false)} style={{ width: LARGURA_DA_PAGINA, height: Math.ceil(altura / escala), transform: `scale(${escala})` }} />
          : <img src={capa.url} alt="" />}
    </span>
  )
}

/**
 * Os arquivos com prévia que o turno está escrevendo e ainda não entregou (a etapa de escrita traz o nome). Segue a regra
 * do topo (`separarEntregas`): o arquivo novo; sem nenhum novo, o que está sendo regravado. `jaExiste`: a conversa já tem um
 * arquivo com esse nome. `vagas`: quantos lugares sobram antes do texto.
 */
export function saidasEmEscrita(itens: ReadonlyArray<{ tipo: string; saida?: string }>, arquivos: readonly ArquivoDoCopiloto[], jaExiste: (nome: string) => boolean, vagas = MAX_NO_TOPO): string[] {
  const prontos = new Set(arquivos.map((a) => a.nome))
  const nomes = [...new Set(itens.flatMap((x) => (x.tipo === 'etapa' && x.saida ? [x.saida] : [])))]
    .filter((n) => { const tipo = visualizadorDoArquivo('', n)?.tipo; return !prontos.has(n) && tipo !== undefined && tipo !== 'texto' })
  const novos = nomes.filter((n) => !jaExiste(n))
  // Com um arquivo novo já entregue neste turno, o regravado vai para a lista do fim.
  const temNovo = novos.length > 0 || arquivos.some((a) => (a.versao ?? 1) === 1 && visualizadorDoArquivo(a.tipo, a.nome) !== null)
  return (temNovo ? novos : nomes).slice(0, Math.max(0, vagas))
}

/** O lugar do cartão enquanto o arquivo é escrito: o cartão de verdade entra no mesmo espaço, sem empurrar o texto. */
export function MoldeDaEntrega({ nome }: { nome: string }) {
  return (
    <div className="c5-entrega c5-entrega-vindo" role="status" aria-label={`Escrevendo ${nome}`}>
      <span className="c5-entrega-capa"><span className="c5-entrega-capa-in"><span className="c5-entrega-molde" /></span></span>
      <div className="c5-entrega-inf"><span className="c5-txt"><b title={nome}>{nome}</b><small>Escrevendo…</small></span></div>
    </div>
  )
}

export function CartaoDaEntrega({ a, aberto, versao, nova, aoAbrir, aoBaixar, obter, publicacao }: {
  a: ArquivoDoCopiloto
  aberto: boolean
  versao?: { versao: number; de: number }
  /** Chegou agora, com a pessoa olhando: entra com movimento. */
  nova?: boolean
  aoAbrir?: (a: ArquivoDoCopiloto) => void
  aoBaixar?: (id: string, nome: string) => Promise<void>
  obter?: (id: string) => Promise<Blob>
  /** 27/12: a página com cadastro ganha o botão Publicar. */
  publicacao?: Publicacao
}) {
  const situacao = useSituacaoDaPagina(a, publicacao, obter)
  // 28/12: com o servidor novo, o botão abre o painel de publicar e o cartão diz o que o servidor sabe da página.
  const manual = usePublicacaoManual(a, publicacao)
  const destino = destinoDoPublicar(manual, publicacao?.de(a) ?? null, situacao)
  // O Publicar é o botão principal enquanto a página não foi ao ar; depois, o principal volta a ser o Abrir.
  const publicarNaFrente = destino === 'painel' ? !manual.pagina : destino === 'pedido' && situacao !== null && situacao.fase !== 'no_ar'
  const [estado, setEstado] = useState<'parado' | 'baixando' | 'erro'>('parado')
  const visor = visualizadorDoArquivo(a.tipo, a.nome)
  if (!visor) return null
  const baixar = () => {
    if (!aoBaixar || estado === 'baixando') return
    setEstado('baixando')
    aoBaixar(a.id, a.nome).then(() => setEstado('parado'), () => setEstado('erro'))
  }
  const detalhe = estado === 'erro' ? 'Não consegui baixar'
    : `${NOME_DO_VISUALIZADOR[visor.tipo]} · ${tamanhoLegivel(a.tamanho)}${versao && versao.de > 1 ? ` · versão ${versao.versao}` : ''}${manual.estado ? ` · ${manual.estado}` : ''}`
  return (
    <div className={cn('c5-entrega', aberto && 'c5-aberto', nova && 'c5-entrega-nova', destino && 'c5-entrega-publica')}>
      <button type="button" className="c5-entrega-capa" onClick={() => aoAbrir?.(a)} disabled={!aoAbrir} aria-label={`Abrir ${a.nome}`} tabIndex={-1}>
        {obter && <CapaDaEntrega a={a} obter={obter} />}
      </button>
      <div className="c5-entrega-inf">
        <span className="c5-txt"><b title={a.nome}>{a.nome}</b><small style={estado === 'erro' ? { color: 'var(--danger)' } : undefined}>{detalhe}</small>{a.guardado === false && <small className="c5-arq-nota">Este arquivo não fica guardado para a conversa continuar.</small>}</span>
        {aoAbrir && <button type="button" className={publicarNaFrente ? 'c5-bt-sec' : 'c5-bt-pri'} onClick={() => aoAbrir(a)} aria-pressed={aberto} aria-label={`Abrir ${a.nome} na folha ao lado`}>Abrir</button>}
        {destino && publicacao && <BotaoPublicar a={a} situacao={situacao} publicacao={publicacao} manual={manual} />}
        <button type="button" className="c5-icbt" onClick={baixar} disabled={!aoBaixar || estado === 'baixando'} aria-label={estado === 'erro' ? `Tentar baixar ${a.nome} de novo` : `Baixar ${a.nome}`} title="Baixar">
          {estado === 'baixando' ? <Marca estado="vivo" tamanho={16} /> : <IconeC5 nome="baixar" tamanho={16} />}
        </button>
      </div>
    </div>
  )
}
