// O painel de atividade (docs/copiloto-v2/painel-de-atividade, aprovado em 21/12): o que o Copiloto busca, lê, fotografa e
// confere na internet, na ordem em que acontece. Desde 22/12 (docs/copiloto-v2/detalhe-das-etapas) mostra o pedido
// inteiro: cada consulta abre com o que ele pediu e o que voltou, e a conversa fica só com a lista curta. Na conversa fica só uma linha viva com os ícones dos sites; depois da
// resposta, ela vira o botão das fontes. Os ícones vêm do gateway: nenhum terceiro sabe quais sites foram lidos.

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Globe, Search } from 'lucide-react-original'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { copilotoApi, type DetalheDaEtapa } from './api'
import { MolduraDaFolha } from './Artefatos'
import { agoraNaInternet, etapasSemItem, resumoDaInternet, sitesDaInternet, type AtividadeNaInternet, type EtapaDaInternet, type PaginaVista } from './atividadeWeb'
import { emCurso } from './emCurso'
import { duracao, internetViva, separarResposta, type ItemDaTrilha, type TurnoNaTela } from './estado'
import { adiantarDetalhe, detalheGuardado, lerDetalhe, lerPedido } from './detalhesDasEtapas'
import { destinoDaFonte, lerDias, lerFiltros, lerPeriodo } from './fontes'
import { IconeC5 } from './IconesDoCopiloto'
import { semMovimento } from './saida'
import { FaixaDePrints } from './VisorDePrints'

// ── O ícone de um site ───────────────────────────────────────────────────────

const MAX_ICONES = 300
/** Um pedido por site enquanto a página está aberta. `null`: ele não tem ícone. */
const icones = new Map<string, Promise<string | null>>()
function iconeDo(dominio: string): Promise<string | null> {
  let p = icones.get(dominio)
  if (!p) {
    p = copilotoApi.icone(dominio).then((b) => (b ? URL.createObjectURL(b) : null), () => { icones.delete(dominio); return null })
    icones.set(dominio, p)
    if (icones.size > MAX_ICONES) {
      const [velho, dele] = icones.entries().next().value!
      icones.delete(velho)
      void dele.then((u) => u && URL.revokeObjectURL(u))
    }
  }
  return p
}
export function IconeDoSite({ dominio }: { dominio: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    void iconeDo(dominio).then((u) => { if (vivo) setUrl(u) })
    return () => { vivo = false }
  }, [dominio])
  return <span className="c5-site" aria-hidden>{url ? <img src={url} alt="" onError={() => setUrl(null)} /> : <Globe strokeWidth={1.8} />}</span>
}
export const Pilha = ({ sites }: { sites: string[] }) => <span className="c5-sites" aria-hidden>{sites.map((d) => <IconeDoSite key={d} dominio={d} />)}</span>

// ── Na conversa ──────────────────────────────────────────────────────────────

/** Depois da resposta: de onde veio, com a lista inteira a um clique. */
export function BotaoDasFontes({ a, aberta, aoAbrir }: { a: AtividadeNaInternet; aberta: boolean; aoAbrir: () => void }) {
  return (
    <button type="button" className="c5-fontes-web" aria-expanded={aberta} onClick={aoAbrir}>
      <Pilha sites={sitesDaInternet(a, 4)} />
      <bdi>{resumoDaInternet(a)}</bdi>
    </button>
  )
}

// ── O painel ─────────────────────────────────────────────────────────────────

const PAGINAS_AO_VIVO = 8
const PAGINAS_NO_FIM = 12

function Passo({ titulo, conta, vivo, children }: { titulo: string; conta?: string; vivo?: boolean; children?: ReactNode }) {
  return (
    <li className={cn('c5-atv', vivo && 'c5-atv-viva')}>
      <h3><span className={cn(vivo && 'c5-brilho')}>{titulo}</span>{conta && <small className="c5-num">{conta}</small>}</h3>
      {children}
    </li>
  )
}
/** Entre uma etapa e outra o Copiloto pensa, e o provedor não manda o texto: o painel diz há quanto tempo (23/12). */
function PensandoAgora({ desde }: { desde: string | null }) {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  const inicio = desde ? Date.parse(desde) : NaN
  const s = Number.isFinite(inicio) ? Math.max(0, Math.floor((agora - inicio) / 1000)) : null
  return <Passo titulo="Pensando" conta={s === null ? undefined : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`} vivo />
}
const nomeDaPagina = (p: PaginaVista): string => {
  if (p.titulo) return p.titulo
  try {
    const fim = decodeURIComponent(new URL(p.url).pathname).split('/').filter(Boolean).pop() ?? ''
    return fim.replace(/\.\w{2,5}$/, '').replace(/[-_]+/g, ' ').trim() || p.dominio
  } catch {
    return p.dominio
  }
}
const Pagina = ({ p, semDominio }: { p: PaginaVista; semDominio?: boolean }) => (
  <li>
    <a className="c5-pag" href={p.url} target="_blank" rel="noopener noreferrer" title={p.url}>
      <IconeDoSite dominio={p.dominio} />
      <bdi className="c5-pag-t">{nomeDaPagina(p)}</bdi>
      {!semDominio && <bdi className="c5-pag-d" dir="ltr">{p.dominio}</bdi>}
    </a>
  </li>
)
/** Ao vivo, as últimas; parado, as primeiras e o resto num clique. */
function Paginas({ paginas, vivo, rotulo, semDominio }: { paginas: PaginaVista[]; vivo: boolean; rotulo: string; semDominio?: boolean }) {
  const [todas, setTodas] = useState(false)
  const quantas = vivo ? PAGINAS_AO_VIVO : PAGINAS_NO_FIM
  const mostradas = todas ? paginas : vivo ? paginas.slice(-quantas) : paginas.slice(0, quantas)
  const resto = paginas.length - mostradas.length
  return (
    <>
      <ul className="c5-pags" aria-label={rotulo}>{mostradas.map((p) => <Pagina key={p.url} p={p} semDominio={semDominio} />)}</ul>
      {!vivo && resto > 0 && <button type="button" className="c5-lnk c5-atv-mais" onClick={() => setTodas(true)}>Ver mais {resto}</button>}
    </>
  )
}
function Etapa({ e, viva, conversaId }: { e: EtapaDaInternet; viva: boolean; conversaId: string }) {
  if (e.tipo === 'mapa') {
    const andando = viva && !e.fim
    const de = Math.max(e.de, e.lidas)
    return (
      <Passo titulo={andando ? `Lendo ${e.dominio}` : `Leu ${e.dominio}`} conta={andando ? `${e.lidas} de ${de}` : `${e.lidas} ${e.lidas === 1 ? 'página' : 'páginas'}`} vivo={andando}>
        {andando && <div className="c5-atv-barra" role="progressbar" aria-valuemin={0} aria-valuemax={de} aria-valuenow={e.lidas} aria-label="Páginas lidas"><i style={{ transform: `scaleX(${de ? e.lidas / de : 0})` }} /></div>}
        <Paginas paginas={e.paginas} vivo={andando} rotulo={`Páginas lidas de ${e.dominio}`} semDominio />
      </Passo>
    )
  }
  if (e.tipo === 'visual') {
    const andando = viva && !e.fim
    if (!andando && !e.capturas.length && !e.cores.length) return <Passo titulo={`Não consegui fotografar ${e.dominio}`} />
    return (
      <>
        <Passo titulo={andando ? `Fotografando ${e.dominio}` : `Fotografou ${e.dominio}`} vivo={andando}>
          {e.capturas.length ? <FaixaDePrints conversaId={conversaId} dominio={e.dominio} prints={e.capturas} /> : <div className="c5-faixa-prints"><span className="c5-foto" /><span className="c5-foto c5-foto-cel" /></div>}
        </Passo>
        {e.cores.length > 0 && <Passo titulo="Mediu as cores"><div className="c5-atv-cores">{e.cores.map((c) => <i key={c} style={{ background: c }} title={c}><span className="sr-only">{c}</span></i>)}</div></Passo>}
      </>
    )
  }
  const lidas = e.paginas.filter((p) => p.lida)
  const achadas = e.paginas.filter((p) => !p.lida)
  const buscando = viva && e.fase === 'busca'
  const lendo = viva && e.fase === 'leitura'
  return (
    <>
      {e.buscas.length > 0 && (
        <Passo titulo={buscando ? 'Buscando' : 'Buscou'} vivo={buscando}>
          <ul className="c5-buscas" aria-label="Termos buscados">{e.buscas.map((b) => <li key={b}><Search size={14} strokeWidth={1.8} aria-hidden /><bdi>{b}</bdi></li>)}</ul>
        </Passo>
      )}
      {lidas.length > 0 && <Passo titulo={lendo ? 'Lendo páginas' : 'Leu páginas'} conta={String(lidas.length)} vivo={lendo}><Paginas paginas={lidas} vivo={lendo} rotulo="Páginas lidas" /></Passo>}
      {achadas.length > 0 && !buscando && <Passo titulo={lidas.length ? 'Achou também nas buscas' : 'Achou nas buscas'} conta={String(achadas.length)}><Paginas paginas={achadas} vivo={false} rotulo="Páginas achadas nas buscas" /></Passo>}
      {buscando && achadas.length > 0 && <Passo titulo="Achou nas buscas" conta={String(achadas.length)}><Paginas paginas={achadas} vivo rotulo="Páginas achadas nas buscas" /></Passo>}
      {e.numeros && (
        <Passo titulo="Conferiu os números nas páginas">
          {e.numeros.achados > 0 && <p>{e.numeros.achados === 1 ? '1 número achado na página citada' : `${e.numeros.achados} números achados na página citada`}</p>}
          {e.numeros.faltam.length > 0 && <p className="c5-atv-nao"><bdi>{e.numeros.faltam.join(', ')}</bdi>: não {e.numeros.faltam.length === 1 ? 'estava' : 'estavam'} na página citada</p>}
          {e.numeros.semAbrir > 0 && <p>{e.numeros.semAbrir === 1 ? '1 página não abriu para conferir' : `${e.numeros.semAbrir} páginas não abriram para conferir`}</p>}
        </Passo>
      )}
    </>
  )
}

// ── As etapas que não são da internet (detalhe das etapas, aprovado em 22/12) ──

type EtapaDaTrilha = Extract<ItemDaTrilha, { tipo: 'etapa' }>
/** Toda etapa tem detalhe (23/12: "toda atividade, leitura ou uso de ferramenta"); estas o mouse em cima já adianta. */
const ADIANTA = new Set(['dados', 'acao', 'web'])
const FRASE_DA_ETAPA: Record<string, string> = {
  guia: 'Um dos guias que orientam o Copiloto. O texto dos guias não aparece aqui.',
  memoria: 'A memória da conta, com o que a equipe já combinou com o Copiloto.',
  arquivo: 'Os arquivos do pedido ficam na resposta, para baixar.',
}
/** A frase entre duas consultas; maior que isto é resposta, e não andamento. */
const MAX_LETRAS_DA_FRASE = 400

function tempoDa(x: EtapaDaTrilha): string | null {
  const a = x.em ? Date.parse(x.em) : NaN
  const b = x.fimEm ? Date.parse(x.fimEm) : NaN
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null
  return b - a < 10_000 ? `${((b - a) / 1000).toFixed(1).replace('.', ',').replace(',0', '')} s` : duracao(b - a)
}

/**
 * A altura acompanha o conteúdo devagar (o esqueleto vira o detalhe, a consulta ao vivo se completa): nada pula. A
 * primeira medida não anima; a abertura em si é da dobra.
 */
function AlturaSuave({ children }: { children: ReactNode }) {
  const dentro = useRef<HTMLDivElement>(null)
  const [altura, setAltura] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = dentro.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(() => setAltura(el.offsetHeight))
    o.observe(el)
    return () => o.disconnect()
  }, [])
  return <div className="c5-altura-suave" style={altura === null ? undefined : { height: altura }}><div ref={dentro}>{children}</div></div>
}

/** O lugar do detalhe enquanto ele chega: o mesmo desenho (pedido e linhas), com o brilho dos esqueletos do Copiloto. */
const EsqueletoDoDetalhe = () => (
  <div className="c5-atv-esq" role="status">
    <span className="sr-only">Carregando o detalhe</span>
    <div className="c5-atv-esq-chips" aria-hidden="true"><i /><i /><i /></div>
    {[92, 80, 66].map((w) => <span key={w} className="c5-esq-l" style={{ width: `${w}%` }} aria-hidden="true" />)}
  </div>
)

/** O código ou a saída de um trabalho no ambiente (23/12), como no Claude Code: recolhido, com o nome e o tamanho; abre inteiro. */
/**
 * O nome do bloco de código (27/12). O comando solto vinha com o título "O comando" em letra de código, e a pessoa lia
 * "0 comando": agora o bloco se chama Comando. O script continua com o nome do arquivo.
 */
function rotuloDoCodigo(c: { titulo: string }): { rotulo: string; titulo?: string } {
  if (/^(o )?comando$/i.test(c.titulo.trim())) return { rotulo: 'Comando' }
  return { rotulo: 'Código', titulo: c.titulo }
}

/** Uma linha sobre a etapa, sem abrir: o que fez; na consulta, o recorte pedido ou a primeira linha do que voltou. */
function resumoDaEtapa(d: DetalheDaEtapa | 'erro' | null): string | null {
  if (!d || d === 'erro') return null
  if (d.descricao?.feito) return d.descricao.feito
  if (d.pedido.length) return d.pedido.map((p) => p.valor).join(' · ')
  return d.resultado?.linhas[0] ?? null
}

function BlocoDeTexto({ rotulo, titulo, texto, cortada, style }: { rotulo: string; titulo?: string; texto: string; cortada?: boolean; style?: CSSProperties }) {
  const [aberto, setAberto] = useState(false)
  const id = useId()
  const linhas = texto.split('\n').length
  return (
    <div className={cn('c5-atv-bloco', aberto && 'c5-atv-bloco-aberto')} style={style}>
      <button type="button" className="c5-atv-bloco-cab" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto(!aberto)}>
        <IconeC5 nome="chev" tamanho={14} className="c5-chev" />
        <span>{rotulo}</span>
        {titulo && <span className="c5-atv-bloco-nome">{titulo}</span>}
        <span className="c5-atv-bloco-tam">{linhas} {linhas === 1 ? 'linha' : 'linhas'}</span>
      </button>
      {aberto && (
        <>
          <pre id={id} className="c5-atv-codigo" tabIndex={0} aria-label={titulo ? `${rotulo}: ${titulo}` : rotulo}>{texto}</pre>
          {cortada && <p className="c5-atv-nota">A saída era maior e foi cortada aqui.</p>}
        </>
      )}
    </div>
  )
}

function DetalheDaConsulta({ d, frase }: { d: DetalheDaEtapa; frase?: string }) {
  // Cada parte entra um pouco depois da anterior (`--i`), de cima para baixo.
  let i = 0
  const vez = () => ({ '--i': i++ }) as CSSProperties
  return (
    <div className="c5-atv-det c5-atv-surge">
      {d.pedido.length > 0 && (
        <>
          <h4 style={vez()}>O que pediu</h4>
          <ul className="c5-atv-chips" style={vez()}>{d.pedido.map((p) => <li key={p.rotulo} title={p.rotulo}><bdi>{p.valor}</bdi></li>)}</ul>
        </>
      )}
      {/* O objetivo (a fala do Copiloto) já aparece na trilha, logo acima da etapa: aqui só o que fez (23/12). */}
      {d.descricao && (
        <>
          <h4 style={vez()}>O que fez</h4>
          <p className="c5-atv-feito" style={vez()}>{d.descricao.feito}</p>
          {d.descricao.arquivos && d.descricao.arquivos.length > 0 && <ul className="c5-atv-chips" style={vez()}>{d.descricao.arquivos.map((a) => <li key={a} title={a}><bdi>{a}</bdi></li>)}</ul>}
          {d.descricao.codigo && <BlocoDeTexto {...rotuloDoCodigo(d.descricao.codigo)} texto={d.descricao.codigo.texto} style={vez()} />}
          {d.descricao.saida && <BlocoDeTexto rotulo="Saída" texto={d.descricao.saida.texto} cortada={d.descricao.saida.cortada} style={vez()} />}
        </>
      )}
      {d.estado === 'andamento' && <p className="c5-atv-nota" style={vez()}>Esperando a resposta…</p>}
      {d.estado === 'erro' && <p className="c5-atv-nao" style={vez()}>Não deu certo.</p>}
      {d.nota && <p className="c5-atv-nota" style={vez()}>{d.nota}</p>}
      {d.estado === 'pronta' && !d.nota && !d.descricao && !d.pedido.length && !d.resultado?.linhas.length && <p className="c5-atv-nota" style={vez()}>{frase ?? 'Sem detalhe para mostrar.'}</p>}
      {d.resultado && d.resultado.linhas.length > 0 && (
        <>
          <h4 style={vez()}>O que voltou</h4>
          <ul className="c5-atv-linhas">{d.resultado.linhas.map((l, n) => <li key={n} style={vez()}><bdi>{l}</bdi></li>)}</ul>
          {d.resultado.mais > 0 && <p className="c5-atv-nota" style={vez()}>e mais {d.resultado.mais} {d.resultado.mais === 1 ? 'linha' : 'linhas'}</p>}
        </>
      )}
      {d.fontes.length > 0 && (
        <div className="c5-atv-acoes" style={vez()}>
          {d.fontes.map((f) => {
            // Abre a tela no mesmo recorte da consulta (filtros e período); o que a tela não aplica fica dito ao lado.
            const { href, semFiltro } = destinoDaFonte({ codigo: '', rotulo: f.rotulo, periodo: lerPeriodo(f.periodo), tela: f.tela, filtros: lerFiltros(f.filtros), dias: lerDias(f.periodo) })
            return (
              <span key={href} className="c5-atv-fonte">
                <Link to={href} className="c5-bt-sec">Ver em {f.rotulo}</Link>
                {semFiltro.length > 0 && <small>abre sem {semFiltro.join(', ')}</small>}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** 26/12: o nome interno da busca de recurso, como ficou gravado em conversas antigas, e o que a pessoa lê. */
const ROTULO_ANTIGO: Record<string, string> = { 'Consultou achar ferramenta': 'Procurou o recurso certo', 'Fez um cálculo no ambiente': 'Rodou um código no ambiente' }

/** Etapas iguais em sequência viram uma linha só, com "× N" (a escolhida e a que ainda corre ficam à parte). */
function semRepetidas<T extends { tipo: string }>(linhas: T[], igual: (a: T, b: T) => boolean): Array<{ x: T; vezes: number }> {
  const saida: Array<{ x: T; vezes: number }> = []
  for (const x of linhas) {
    const antes = saida[saida.length - 1]
    if (antes && x.tipo === 'etapa' && antes.x.tipo === 'etapa' && igual(antes.x, x)) antes.vezes += 1
    else saida.push({ x, vezes: 1 })
  }
  return saida
}

function EtapaDaConta({ x, conversaId, viva, escolhida, vezes = 1, lote = false }: { x: EtapaDaTrilha; conversaId: string; viva: boolean; escolhida: boolean; vezes?: number; /** O detalhe de todas as etapas do pedido já chegou. */ lote?: boolean }) {
  const pronta = Boolean(x.pronta)
  const [aberta, setAberta] = useState(escolhida)
  const [detalhe, setDetalhe] = useState<DetalheDaEtapa | 'erro' | null>(() => detalheGuardado(conversaId, x.id, pronta))
  const ref = useRef<HTMLLIElement>(null)
  const id = useId()
  // A etapa sem id (de antes do detalhe) fica só com a frase.
  const comDetalhe = Boolean(x.id)
  const adiantar = comDetalhe && ADIANTA.has(x.icone) ? () => adiantarDetalhe(conversaId, x.id, pronta) : undefined
  // O que já chegou (o mouse em cima) entra no mesmo quadro do clique: a etapa abre direto no tamanho certo.
  const abrirOuFechar = () => {
    const ja = !aberta && comDetalhe ? detalheGuardado(conversaId, x.id, pronta) : null
    if (ja) setDetalhe(ja)
    setAberta(!aberta)
  }
  useEffect(() => {
    if (!escolhida) return
    setAberta(true)
    // Depois de o painel começar a abrir: a rolagem desliza até a etapa, sem salto.
    const t = window.setTimeout(() => ref.current?.scrollIntoView?.({ block: 'nearest', behavior: semMovimento() ? 'auto' : 'smooth' }), 60)
    return () => window.clearTimeout(t)
  }, [escolhida])
  // Lê ao abrir (quase sempre já veio, desde o mouse em cima) e de novo quando a etapa termina: a consulta aberta ao vivo
  // se completa sozinha, e o que já estava na tela fica até o novo chegar.
  useEffect(() => {
    if (!aberta || !comDetalhe) return
    let vivo = true
    lerDetalhe(conversaId, x.id, pronta).then((d) => { if (vivo) setDetalhe(d) }, () => { if (vivo) setDetalhe((a) => (a && a !== 'erro' ? a : 'erro')) })
    return () => { vivo = false }
  }, [aberta, comDetalhe, conversaId, x.id, pronta])
  const tempo = viva ? 'agora' : tempoDa(x)
  const falhou = x.erro
  // 27/12: toda etapa pronta diz para que serviu, sem precisar abrir (aberta, o detalhe já conta).
  const resumo = !aberta && comDetalhe && !viva ? resumoDaEtapa(detalhe ?? (lote ? detalheGuardado(conversaId, x.id, pronta) : null)) : null
  return (
    <li ref={ref} className={cn('c5-atv', viva && 'c5-atv-viva', falhou && 'c5-atv-falhou')}>
      <h3>
        <button type="button" className="c5-atv-bt" aria-expanded={aberta} aria-controls={id} onClick={abrirOuFechar} onPointerEnter={adiantar} onFocus={adiantar}>
          <span className={cn(viva && 'c5-brilho')}>{viva ? emCurso(x.texto) : ROTULO_ANTIGO[x.texto] ?? x.texto}{vezes > 1 && <small className="c5-atv-vezes"> × {vezes}</small>}</span>
          <IconeC5 nome="chev" tamanho={14} className="c5-chev" />
        </button>
        {tempo && <small className="c5-num">{tempo}</small>}
      </h3>
      {resumo && <p className="c5-atv-resumo"><bdi>{resumo}</bdi></p>}
      <div id={id} className={cn('c5-dobra', !aberta && 'c5-recolhida')}><div>
        {!comDetalhe ? <p className="c5-atv-nota c5-atv-surge">{FRASE_DA_ETAPA[x.icone] ?? (falhou ? 'Não deu certo.' : 'Sem detalhe para mostrar.')}</p> : (
          <AlturaSuave>
            {detalhe === null ? <EsqueletoDoDetalhe />
              : detalhe === 'erro' ? <p className="c5-atv-nota c5-atv-surge">{FRASE_DA_ETAPA[x.icone] ?? 'O detalhe desta etapa não veio.'}</p>
                : <DetalheDaConsulta d={detalhe} frase={FRASE_DA_ETAPA[x.icone]} />}
          </AlturaSuave>
        )}
      </div></div>
    </li>
  )
}

/** O pedido inteiro na ordem: as consultas, as frases entre elas e o que foi feito na internet. */
export function PainelDeAtividade({ t, trabalhando, conversaId, etapa = null, aoVerNavegador, aoFechar, flutuante, cheia, aoLarguraTotal }: {
  t: TurnoNaTela
  trabalhando: boolean
  conversaId: string
  /** A etapa que a pessoa clicou na conversa: abre já aberta. */
  etapa?: string | null
  /** Há uma página aberta no navegador do Copiloto. */
  aoVerNavegador?: () => void
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
}) {
  const a = t.web
  const webViva = internetViva(t)
  const { trilha } = separarResposta(t)
  const daInternet = a?.etapas ?? []
  const linhas = trilha.filter((x) => x.tipo === 'etapa' || x.tipo === 'passo' || (x.tipo === 'mensagem' && x.texto.trim().length <= MAX_LETRAS_DA_FRASE))
  const ultimaEtapa = [...linhas].reverse().find((x): x is EtapaDaTrilha => x.tipo === 'etapa')
  const vivaDaConta = trabalhando && ultimaEtapa && !ultimaEtapa.pronta && !daInternet.some((e) => e.id.endsWith(`:${ultimaEtapa.id}`)) ? ultimaEtapa.seq : null
  const semLugar = etapasSemItem(daInternet, trilha)
  const n = trilha.filter((x) => x.tipo === 'etapa').length
  // O pensamento começa no fim da última etapa (ou no começo do pedido).
  const ultima = [...trilha].reverse().find((x): x is EtapaDaTrilha => x.tipo === 'etapa')
  const desdeDoPensamento = (ultima ? ultima.fimEm ?? ultima.em : null) ?? t.inicioEm ?? null
  const subtitulo = trabalhando ? 'Em andamento' : [`${n} ${n === 1 ? 'etapa' : 'etapas'}`, a?.etapas.length ? resumoDaInternet(a) : null].filter(Boolean).join(' · ')
  // Abrir o painel já traz o detalhe de todas as etapas prontas; as que terminam com ele aberto vêm uma a uma.
  const [emLote, setEmLote] = useState<string | null>(null)
  const pedido = `${conversaId}:${t.seq}`
  useEffect(() => {
    let vivo = true
    void lerPedido(conversaId, t.seq).then((deu) => { if (vivo && deu) setEmLote(pedido) })
    return () => { vivo = false }
  }, [conversaId, t.seq, pedido])
  const prontas = trilha.flatMap((x) => (x.tipo === 'etapa' && x.id && x.pronta && !daInternet.some((e) => e.id.endsWith(`:${x.id}`)) ? [x.id] : [])).join(' ')
  useEffect(() => {
    if (!trabalhando || emLote !== pedido) return
    for (const id of prontas.split(' ').filter(Boolean)) adiantarDetalhe(conversaId, id, true)
  }, [trabalhando, emLote, pedido, conversaId, prontas])
  const algoVivo = webViva || vivaDaConta !== null
  return (
    <MolduraDaFolha rotulo="O que o Copiloto fez" glifo="atividade" titulo="Atividade" subtitulo={subtitulo} rotuloFechar="Fechar" aoFechar={aoFechar}
      acoes={aoVerNavegador && <button type="button" className="c5-bt-sec" onClick={aoVerNavegador}>Ver navegador</button>}
      flutuante={flutuante} cheia={cheia} aoLarguraTotal={aoLarguraTotal} estreita>
      <ol className="c5-atvs">
        {semRepetidas(linhas, (a, b) => a.tipo === 'etapa' && b.tipo === 'etapa' && a.texto === b.texto && Boolean(a.pronta) && Boolean(b.pronta) && !a.erro && !b.erro && a.id !== etapa && b.id !== etapa && !daInternet.some((e) => e.id.endsWith(`:${a.id}`) || e.id.endsWith(`:${b.id}`))).map(({ x, vezes }) => {
          if (x.tipo === 'passo') return <Passo key={x.seq} titulo={x.texto} />
          if (x.tipo === 'mensagem') return <li key={x.seq} className="c5-atv c5-atv-frase"><p><bdi>{x.texto.trim()}</bdi></p></li>
          if (x.tipo !== 'etapa') return null
          const naInternet = daInternet.find((e) => e.id.endsWith(`:${x.id}`))
          if (naInternet) return <Etapa key={x.seq} e={naInternet} viva={webViva && naInternet === daInternet[daInternet.length - 1]} conversaId={conversaId} />
          return <EtapaDaConta key={x.seq} x={x} conversaId={conversaId} viva={x.seq === vivaDaConta} escolhida={x.id === etapa} vezes={vezes} lote={emLote === pedido} />
        })}
        {semLugar.map((e) => <Etapa key={e.id} e={e} viva={webViva && e === daInternet[daInternet.length - 1]} conversaId={conversaId} />)}
        {!algoVivo && trabalhando && <PensandoAgora desde={desdeDoPensamento} />}
      </ol>
    </MolduraDaFolha>
  )
}
