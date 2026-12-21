// O painel de atividade (docs/copiloto-v2/painel-de-atividade, aprovado em 21/12): o que o Copiloto busca, lê, fotografa e
// confere na internet, na ordem em que acontece. Na conversa fica só uma linha viva com os ícones dos sites; depois da
// resposta, ela vira o botão das fontes. Os ícones vêm do gateway: nenhum terceiro sabe quais sites foram lidos.

import { useEffect, useState, type ReactNode } from 'react'
import { Globe, Search } from 'lucide-react-original'
import { cn } from '@/lib/utils'
import { copilotoApi } from './api'
import { MolduraDaFolha } from './Artefatos'
import { agoraNaInternet, resumoDaInternet, sitesDaInternet, type AtividadeNaInternet, type EtapaDaInternet, type PaginaVista } from './atividadeWeb'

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
const Pilha = ({ sites }: { sites: string[] }) => <span className="c5-sites" aria-hidden>{sites.map((d) => <IconeDoSite key={d} dominio={d} />)}</span>

// ── Na conversa ──────────────────────────────────────────────────────────────

/** Enquanto trabalha: o que ele faz agora. `viva`: a internet é o passo de agora; se não, só o resumo do que já leu. */
export function LinhaDaInternet({ a, viva, aberta, aoAbrir }: { a: AtividadeNaInternet; viva: boolean; aberta: boolean; aoAbrir: () => void }) {
  const texto = viva ? agoraNaInternet(a.etapas[a.etapas.length - 1]) : resumoDaInternet(a)
  return (
    <button type="button" className="c5-linha-web c5-entra" aria-expanded={aberta} onClick={aoAbrir}>
      <Pilha sites={sitesDaInternet(a, 5)} />
      <bdi className={cn('c5-linha-web-t', viva && 'c5-brilho')}>{texto}</bdi>
    </button>
  )
}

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
function Foto({ conversaId, captura, tela }: { conversaId: string; captura: string; tela: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [falhou, setFalhou] = useState(false)
  useEffect(() => {
    let vivo = true
    let feita: string | null = null
    copilotoApi.baixarCaptura(conversaId, captura).then((b) => {
      if (!vivo) return
      feita = URL.createObjectURL(b)
      setUrl(feita)
    }, () => { if (vivo) setFalhou(true) })
    return () => { vivo = false; if (feita) URL.revokeObjectURL(feita) }
  }, [conversaId, captura])
  const nome = tela === 'celular' ? 'A página no celular' : 'A página no computador'
  return <span className={cn('c5-foto', tela === 'celular' && 'c5-foto-cel')}>{url ? <img src={url} alt={nome} /> : falhou ? <small>Imagem indisponível</small> : null}</span>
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
          <div className="c5-fotos">{e.capturas.length ? e.capturas.map((c) => <Foto key={c.id} conversaId={conversaId} captura={c.id} tela={c.tela} />) : <><span className="c5-foto" /><span className="c5-foto c5-foto-cel" /></>}</div>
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

export function PainelDeAtividade({ a, viva, trabalhando, conversaId, aoVerNavegador, aoFechar, flutuante, cheia, aoLarguraTotal }: {
  a: AtividadeNaInternet
  /** A internet é o passo de agora (a última etapa ganha o brilho). */
  viva: boolean
  trabalhando: boolean
  conversaId: string
  /** Há uma página aberta no navegador do Copiloto. */
  aoVerNavegador?: () => void
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
}) {
  return (
    <MolduraDaFolha rotulo="O que o Copiloto fez na internet" glifo="externo" titulo="Atividade" subtitulo={trabalhando ? 'Em andamento' : resumoDaInternet(a)} rotuloFechar="Fechar" aoFechar={aoFechar}
      acoes={aoVerNavegador && <button type="button" className="c5-bt-sec" onClick={aoVerNavegador}>Ver navegador</button>}
      flutuante={flutuante} cheia={cheia} aoLarguraTotal={aoLarguraTotal}>
      <ol className="c5-atvs">
        {a.etapas.map((e, i) => <Etapa key={e.id} e={e} viva={viva && i === a.etapas.length - 1} conversaId={conversaId} />)}
        {!viva && trabalhando && <Passo titulo="Escrevendo a resposta" vivo />}
      </ol>
    </MolduraDaFolha>
  )
}
