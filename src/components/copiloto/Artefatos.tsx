// ─── Artefatos (visual v5) ───────────────────────────────────────────────────
//
// Na conversa: um cartão compacto e neutro (glifo do tipo, título, "Relatório · versão 2"); clicar só
// abre — fechar é pelo X ou Esc. Ao lado (ou por cima, em telas estreitas e no painel): a folha como
// documento, com versões ‹ v2 ›, copiar, baixar, largura total e fechar; abas por tipo (Visão geral /
// Dados / Versões; na campanha, Prévia / Detalhes / Versões); números contando ao abrir.
// A mesma folha abre os arquivos que o Copiloto gerou (PDF, HTML, imagem), com Baixar no cabeçalho.

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { csvDaTabela, NOME_DA_TELA, NOME_DO_TIPO, tabelasDoMarkdown, type Artefato, type Indicador } from './leitorDeArtefatos'
import type { TurnoNaTela } from './estado'
import { OrigemDosNumeros } from './Origem'
import { codigosDasFontes, fontesPorCodigo } from './fontes'
import { FontesDoTurno } from './SeloDeFonte'
import { TextoRico } from './TextoRico'
import { IconeC5 } from './IconesDoCopiloto'
import { BotaoPublicar } from './BotaoPublicar'
import { Marca } from './Marca'
import { useSituacaoDaPagina, type Publicacao } from './publicar'
import { destinoDoPublicar, usePublicacaoManual } from './publicacaoManual'
import { MenuC5 } from './Camada'
import { AlcaDeLargura, useLarguraGuardada } from './AlcaDeLargura'
import { AbasC5, propsDoPainel } from './Abas'
import { OpcoesDeDownload } from './OpcoesDeDownload'
import { avisar, GLIFO_DO_TIPO } from './avisos'
import { tamanhoLegivel } from './anexosNaCaixa'
import { ehIOS, GLIFO_DO_ARQUIVO, NOME_DO_VISUALIZADOR, visualizadorDoArquivo, type ArquivoDoCopiloto } from './arquivosGerados'
import type { NomeDoIcone } from './IconesDoCopiloto'


export function CartaoDeArtefato({ a, versao, aberto, aoAbrir }: { a: Artefato; versao: number; aberto: boolean; aoAbrir: () => void }) {
  return (
    <button type="button" onClick={aoAbrir} aria-pressed={aberto} className={cn('c5-cartao-art', aberto && 'c5-aberto')}>
      <span className="c5-glifo"><IconeC5 nome={GLIFO_DO_TIPO[a.tipo]} tamanho={20} /></span>
      <span className="c5-txt">
        <span className="c5-tt" title={a.titulo}>{a.titulo}</span>
        <span className="c5-k">{NOME_DO_TIPO[a.tipo]}{versao > 1 ? ` · versão ${versao}` : ''}{a.tipo === 'campanha' ? ' · rascunho' : ''}</span>
      </span>
    </button>
  )
}

export function MontandoArtefato() {
  return (
    <div className="c5-cartao-art c5-montando" role="status">
      <span className="c5-glifo"><Marca estado="vivo" tamanho={20} /></span>
      <span className="c5-txt"><span className="c5-tt c5-brilho">Montando o artefato</span><span className="c5-barrinha c5-indet"><i /></span></span>
    </div>
  )
}

/** Conta do zero até o valor (só a parte numérica; o resto do texto fica). */
function NumeroContando({ valor }: { valor: string }) {
  const m = valor.match(/^([^\d-]*)(-?[\d.]+(?:,\d+)?)(.*)$/)
  const alvo = m ? Number(m[2].replace(/\./g, '').replace(',', '.')) : NaN
  const decimais = m && m[2].includes(',') ? m[2].split(',')[1].length : 0
  const parado = !Number.isFinite(alvo) || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const [v, setV] = useState(() => (parado ? alvo : 0))
  const raf = useRef(0)
  useEffect(() => {
    if (parado) return
    const t0 = performance.now()
    const passo = (t: number) => {
      const k = Math.min(1, (t - t0) / 700)
      setV(alvo * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf.current = requestAnimationFrame(passo)
    }
    raf.current = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf.current)
  }, [alvo, parado])
  if (!m || !Number.isFinite(alvo)) return <>{valor}</>
  return <>{m[1]}{v.toLocaleString('pt-BR', { minimumFractionDigits: decimais, maximumFractionDigits: decimais })}{m[3]}</>
}

export function Indicadores({ itens }: { itens: Indicador[]; compacto?: boolean }) {
  if (!itens.length) return null
  return (
    <div className="c5-kpis" role="list" aria-label="Números-chave">
      {itens.map((i) => (
        <div key={i.rotulo} role="listitem" className="c5-kpi">
          <small title={i.rotulo}>{i.rotulo}</small>
          <b className="c5-num"><span aria-hidden="true"><NumeroContando valor={i.valor} /></span><span className="sr-only">{i.valor}</span></b>
          {i.variacao && <span className="c5-var">{i.variacao}</span>}
        </div>
      ))}
    </div>
  )
}

export function baixar(nome: string, conteudo: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }))
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.click()
  URL.revokeObjectURL(url)
}
const nomeDeArquivo = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48).replace(/-+$/, '') || 'artefato'

/** A mensagem da campanha como o paciente vê no WhatsApp; as variáveis {{assim}} em destaque. */
export function PreviaDoWhatsApp({ texto }: { texto: string }) {
  const partes = texto.split(/(\{\{[^}]+\}\})/g)
  return (
    <div className="c5-whats">
      <div className="c5-bolha" style={{ whiteSpace: 'pre-wrap' }}>
        {partes.map((p, i) => (/^\{\{/.test(p) ? <span key={i} className="c5-variavel">{p}</span> : p))}
      </div>
    </div>
  )
}

function TabelaDeDados({ linhas }: { linhas: string[][] }) {
  const [cab, ...resto] = linhas
  return (
    <div className="c5-tabela-wrap">
      <table>
        <thead><tr>{(cab ?? []).map((c, j) => <th key={j} className={j > 0 ? 'c5-n' : undefined}>{c}</th>)}</tr></thead>
        <tbody>{resto.map((l, i) => <tr key={i} className={/^total/i.test(l[0] ?? '') ? 'c5-total' : undefined}>{l.map((c, j) => <td key={j} className={j > 0 ? 'c5-n' : undefined}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

const CHAVE_DA_LARGURA = 'copiloto:largura-da-folha'
const LARGURA_MINIMA = 360
/** O painel estreito (a atividade): começa discreto e com largura própria, que não herda a dos artefatos; a pessoa arrasta
 * até onde quiser, com o mesmo limite dos artefatos e do navegador (pedidos do João, 23/12). */
const ESTREITA = { chave: 'copiloto:largura-da-atividade', minima: 280 }
/** A conversa ao lado nunca fica com menos que isto. */
const CONVERSA_MINIMA = 360
/** Até 75% do espaço da conversa, deixando sempre a conversa legível. */
const maximoDaFolha = (folha: HTMLElement | null) => {
  // A conversa inteira (o envoltório da saída não tem caixa própria).
  const total = (folha?.closest('.c5-conversa') ?? folha?.parentElement)?.getBoundingClientRect().width ?? window.innerWidth
  return Math.max(LARGURA_MINIMA, Math.min(total * 0.75, total - CONVERSA_MINIMA))
}

/** A folha ao lado (ou por cima): o topo com glifo, título e ações, e o corpo. Artefato e arquivo usam a mesma. Ao lado, a borda esquerda arrasta. */
export function MolduraDaFolha({ rotulo, glifo, titulo, subtitulo, guias, meio, acoes, topoExtra, rotuloFechar, aoFechar, flutuante, cheia, aoLarguraTotal, estreita, children }: {
  rotulo: string
  glifo: NomeDoIcone
  titulo: string
  subtitulo: string
  /** Entre o título e as ações (as versões ‹ v2 ›). */
  guias?: ReactNode
  meio?: ReactNode
  /** As ações antes de "Largura total" e "Fechar". */
  acoes: ReactNode
  /** Dentro do topo, depois das ações (o menu ancorado num botão). */
  topoExtra?: ReactNode
  rotuloFechar: string
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
  /** O painel estreito (atividade, ambiente): começa entre 300 e 380 px, com largura guardada à parte (o texto é a
   * chave própria dela); arrasta como os outros. */
  estreita?: boolean | string
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const [guardada, setLargura] = useLarguraGuardada(typeof estreita === 'string' ? estreita : estreita ? ESTREITA.chave : CHAVE_DA_LARGURA)
  const largura = estreita && guardada !== null ? Math.max(guardada, ESTREITA.minima) : guardada
  // Na tela estreita a folha cobre a conversa, e em "largura total" ocupa tudo: aí a largura escolhida não vale.
  const ajustavel = !flutuante && !cheia
  const [arrastando, setArrastando] = useState<number | null>(null)
  const mostrada = arrastando ?? largura
  return (
    <section
      ref={ref}
      aria-label={rotulo}
      className={cn('c5-folha', estreita && 'c5-folha-estreita', flutuante && 'c5-flutuante', cheia && 'c5-cheia')}
      style={ajustavel && mostrada ? ({ '--c5-larg-folha': `${mostrada}px` } as CSSProperties) : undefined}
    >
      {ajustavel && (
        <AlcaDeLargura
          alvo={ref}
          min={estreita ? ESTREITA.minima : LARGURA_MINIMA}
          max={() => maximoDaFolha(ref.current)}
          aoMudar={(l) => { if (l === null) { setArrastando(null); setLargura(null) } else setArrastando(l) }}
          aoSoltar={(l) => { setArrastando(null); setLargura(l) }}
          rotulo={`Largura do painel: ${titulo}`}
          className="c5-alca c5-alca-folha"
        />
      )}
      <div className={guias ? 'c5-folha-topo c5-guias-topo' : 'c5-folha-topo'}>
        {guias ?? <>
        <span className="c5-glifo"><IconeC5 nome={glifo} tamanho={16} /></span>
        <span className="c5-t"><b title={titulo}>{titulo}</b><small>{subtitulo}</small></span>
        {meio}
        </>}
        <span className="c5-dir">
          {acoes}
          {aoLarguraTotal && !flutuante && <button type="button" className="c5-icbt" aria-label="Largura total" title="Largura total" aria-pressed={Boolean(cheia)} onClick={aoLarguraTotal}><IconeC5 nome="expandir" tamanho={16} /></button>}
          <button type="button" className="c5-icbt" onClick={aoFechar} aria-label={rotuloFechar} title="Fechar (Esc)"><IconeC5 nome="fechar" tamanho={16} /></button>
        </span>
        {topoExtra}
      </div>
      {children}
    </section>
  )
}

export function FolhaDoArtefato({ versoes, indice, turno = null, aoTrocarVersao, aoFechar, flutuante, cheia, aoLarguraTotal }: {
  versoes: Artefato[]
  indice: number
  /** O turno que trouxe a versão aberta: de onde vieram os números dela. */
  turno?: TurnoNaTela | null
  aoTrocarVersao: (i: number) => void
  aoFechar: () => void
  /** No painel e em telas estreitas: a folha cobre a conversa. */
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
}) {
  const a = versoes[indice]
  const [aba, setAba] = useState<'visao' | 'dados' | 'versoes'>('visao')
  const idAbas = useId()
  const [menuBaixar, setMenuBaixar] = useState(false)
  const refBaixar = useRef<HTMLButtonElement>(null)
  if (!a) return null
  const campanha = a.tipo === 'campanha'
  const tabelas = tabelasDoMarkdown(a.corpo)
  const markdown = `# ${a.titulo}\n\n${a.descricao ? `${a.descricao}\n\n` : ''}${a.corpo}\n`
  const copiar = () => navigator.clipboard?.writeText(campanha ? a.corpo : markdown).then(() => avisar('Copiado'), () => {})
  const csv = (t: string[][], i: number) => { baixar(`${nomeDeArquivo(a.titulo)}${tabelas.length > 1 ? `-${i + 1}` : ''}.csv`, csvDaTabela(t), 'text/csv;charset=utf-8'); avisar('Planilha baixada', 'baixar') }
  const campos: Array<[string, string]> = [['Modelo', a.campos.modelo], ['Público', a.campos.publico], ['Envio', a.campos.envio]].filter((x): x is [string, string] => Boolean(x[1]))
  const abas: Array<['visao' | 'dados' | 'versoes', string]> = campanha ? [['visao', 'Prévia'], ['dados', 'Detalhes'], ['versoes', 'Versões']] : [['visao', 'Visão geral'], ['dados', 'Dados'], ['versoes', 'Versões']]

  return (
    <MolduraDaFolha
      rotulo={`Artefato: ${a.titulo}`}
      glifo={GLIFO_DO_TIPO[a.tipo]}
      titulo={a.titulo}
      subtitulo={`${NOME_DO_TIPO[a.tipo]}${campanha ? ' · rascunho' : ''}`}
      rotuloFechar="Fechar o artefato"
      aoFechar={aoFechar}
      flutuante={flutuante}
      cheia={cheia}
      aoLarguraTotal={aoLarguraTotal}
      meio={versoes.length > 1 && (
        <span className="c5-versoes">
          <button type="button" className="c5-icbt" aria-label="Versão anterior" disabled={indice === 0} style={indice === 0 ? { opacity: 0.35 } : undefined} onClick={() => aoTrocarVersao(indice - 1)}><span style={{ display: 'inline-grid', transform: 'rotate(90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
          <span className="c5-num">v{indice + 1}</span>
          <button type="button" className="c5-icbt" aria-label="Próxima versão" disabled={indice === versoes.length - 1} style={indice === versoes.length - 1 ? { opacity: 0.35 } : undefined} onClick={() => aoTrocarVersao(indice + 1)}><span style={{ display: 'inline-grid', transform: 'rotate(-90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
        </span>
      )}
      acoes={(
        <>
          <button type="button" className="c5-icbt" onClick={copiar} aria-label="Copiar" title="Copiar"><IconeC5 nome="copiar" tamanho={16} /></button>
          <button ref={refBaixar} type="button" className="c5-icbt" aria-label="Baixar" title="Baixar" aria-haspopup="menu" aria-expanded={menuBaixar} onClick={() => setMenuBaixar((m) => !m)}><IconeC5 nome="baixar" tamanho={16} /></button>
        </>
      )}
      topoExtra={(
        <MenuC5 aberto={menuBaixar} aoFechar={() => setMenuBaixar(false)} ancora={refBaixar} lado="baixo" alinhar="direita" largura={300} className="c5-estreito" rotulo="Baixar">
          {/* Pedido do João (18/12): os formatos do Claude, quando servem ao tipo do conteúdo. */}
          <OpcoesDeDownload
            titulo={a.titulo}
            sub={a.descricao ?? undefined}
            markdown={() => a.corpo}
            semPdf={campanha}
            aoFechar={() => setMenuBaixar(false)}
            planilhas={tabelas.map((t, i) => ({ rotulo: `Tabela ${i + 1}`, aoBaixar: () => csv(t, i) }))}
          />
        </MenuC5>
      )}
    >
      <div className="c5-folha-rol">
        <div className="c5-doc">
          <div><h2>{a.titulo}</h2>{a.descricao && <p className="c5-sub">{a.descricao}</p>}</div>
          <AbasC5 id={idAbas} abas={abas} atual={aba} aoTrocar={setAba} rotulo={`Partes de ${a.titulo}`} />
          <div key={`${aba}-${indice}`} className="c5-painel-aba" {...propsDoPainel(idAbas, aba)}>
            {aba === 'versoes' ? (
              versoes.map((v, i) => (
                <button key={v.seq} type="button" className={cn('c5-versao-it', i === indice && 'c5-atual')} style={{ textAlign: 'left' }} onClick={() => aoTrocarVersao(i)}>
                  <span className="c5-glifo"><IconeC5 nome={GLIFO_DO_TIPO[v.tipo]} tamanho={16} /></span>
                  <span><b>Versão {i + 1}{i === versoes.length - 1 ? ' · a mais nova' : ''}{i === indice ? ' · aberta' : ''}</b><small>{v.descricao ?? v.titulo}</small></span>
                </button>
              ))
            ) : campanha ? (
              aba === 'visao'
                ? <><PreviaDoWhatsApp texto={a.corpo} />{campos.length > 0 && <dl className="c5-ficha">{campos.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}</>
                : <dl className="c5-ficha">{(campos.length ? campos : [['Modelo', '—']]).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}<dt>Envio</dt><dd>Só depois da sua confirmação no chat</dd></dl>
            ) : aba === 'dados' ? (
              tabelas.length ? tabelas.map((t, i) => <TabelaDeDados key={i} linhas={t} />) : <p className="c5-menu-vazio" style={{ padding: 0 }}>Este artefato não tem tabelas.</p>
            ) : (
              <>
                <Indicadores itens={a.indicadores} />
                <FontesDoTurno.Provider value={{ porCodigo: fontesPorCodigo(turno?.conferencia?.fontes), conhecidos: codigosDasFontes(turno?.conferencia?.fontes) }}><TextoRico texto={a.corpo} /></FontesDoTurno.Provider>
                {turno && <OrigemDosNumeros t={turno} />}
              </>
            )}
          </div>
        </div>
      </div>

      {(a.abrir || tabelas.length > 0) && (
        <div className="c5-folha-pe">
          {a.abrir && <Link to={a.abrir} className="c5-lnk"><IconeC5 nome="externo" tamanho={16} />Abrir em {NOME_DA_TELA[a.abrir] ?? 'Oryon'}</Link>}
          {tabelas.length > 0 && !campanha && <button type="button" className="c5-lnk" onClick={() => csv(tabelas[0], 0)}><IconeC5 nome="baixar" tamanho={16} />CSV</button>}
        </div>
      )}
    </MolduraDaFolha>
  )
}

/** As barras de rolagem quase invisíveis do Copiloto (23/12) também na página HTML aberta ao lado, sem mexer no resto dela. */
const ROLAGEM_DO_VISOR = '<style>::-webkit-scrollbar{width:6px;height:6px;background:transparent}::-webkit-scrollbar-button{display:none;width:0;height:0}::-webkit-scrollbar-thumb{background-color:rgba(128,140,138,.28);border:2px solid transparent;background-clip:padding-box;border-radius:999px}::-webkit-scrollbar-thumb:hover{background-color:rgba(128,140,138,.5);border-width:1px}</style>'
/** No celular a barra ocupava 6px e mostrava uma faixa branca ao lado da página (27/12): ali rola com o dedo, sem barra. */
const SEM_BARRA = '<style>::-webkit-scrollbar{display:none}</style>'
const comODedo = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
/**
 * O que a página da IA pode buscar fora: letras do Google e, na folha (que a pessoa abriu), bibliotecas dos dois
 * distribuidores conhecidos. O resto não sai: uma imagem ou um `fetch` para outro endereço levaria dados da conversa.
 */
const LETRAS = "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com; img-src data: blob:; media-src data: blob:"
const COM_CODIGO = `${LETRAS}; script-src 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com`
/**
 * A página para um iframe isolado: a política e as barras de rolagem na frente de tudo, depois de um doctype nosso (sem
 * ele, a página cairia no modo de compatibilidade). O leitor junta o doctype, o <html> e o <head> dela aos já abertos.
 * Procurar o <head> no texto deixaria a página escapar com um <head> escrito num comentário.
 */
export const paginaIsolada = (html: string, comCodigo: boolean): string =>
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="${comCodigo ? COM_CODIGO : LETRAS}">${comODedo() ? SEM_BARRA : ROLAGEM_DO_VISOR}${html.replace(/^\uFEFF/, '')}`

/** Acima disto o texto entra sem formatação: montar os blocos de um arquivo enorme prenderia a tela. */
const MAIOR_TEXTO_FORMATADO = 200_000

type CargaDoArquivo = { estado: 'carregando' } | { estado: 'erro' } | { estado: 'pronto'; url: string | null; html: string | null }

/**
 * Um arquivo gerado pelo Copiloto aberto na folha. O blob vem do cache da conversa; a URL de blob
 * (PDF e imagem) nasce aqui e é liberada ao fechar ou trocar de arquivo (a conversa monta uma folha
 * por arquivo). HTML entra por srcdoc num iframe com `sandbox="allow-scripts"` e SEM
 * `allow-same-origin`: os scripts do relatório rodam, mas numa origem opaca, longe da sessão.
 * No iPhone/iPad o iframe de PDF só mostra a 1ª página: o PDF abre em tela cheia (window.open no
 * clique, para o Safari não bloquear).
 */
export function FolhaDoArquivo({ arquivo, versoes, aoTrocarVersao, obterBlob, aoBaixar, aoFechar, flutuante, cheia, aoLarguraTotal, publicacao }: {
  arquivo: ArquivoDoCopiloto
  /** 26/12: as versões deste arquivo na conversa (mesmo nome), da mais antiga para a mais nova. */
  versoes?: ArquivoDoCopiloto[]
  aoTrocarVersao?: (a: ArquivoDoCopiloto) => void
  obterBlob: (id: string) => Promise<Blob>
  aoBaixar: () => void
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
  /** 27/12: a página com cadastro ganha o botão Publicar no topo. */
  publicacao?: Publicacao
}) {
  const situacao = useSituacaoDaPagina(arquivo, publicacao, obterBlob)
  // 28/12: com o servidor novo, o botão do topo abre o painel de publicar e o subtítulo diz se a página está no ar.
  const manual = usePublicacaoManual(arquivo, publicacao)
  const destino = destinoDoPublicar(manual, publicacao?.de(arquivo) ?? null, situacao)
  const visor = visualizadorDoArquivo(arquivo.tipo, arquivo.nome)
  const [carga, setCarga] = useState<CargaDoArquivo>({ estado: 'carregando' })
  const [tentativa, setTentativa] = useState(0)
  const tipo = visor?.tipo ?? null
  const mime = visor?.mime ?? ''

  useEffect(() => {
    if (!tipo) return
    let vivo = true
    let url: string | null = null
    obterBlob(arquivo.id)
      .then(async (blob) => {
        const html = tipo === 'html' || tipo === 'texto' ? await blob.text() : null
        if (!vivo) return
        // Blob tipado: sem o mime certo o navegador baixa o PDF em vez de mostrar.
        if (tipo !== 'html' && tipo !== 'texto') url = URL.createObjectURL(blob.type === mime ? blob : new Blob([blob], { type: mime }))
        setCarga({ estado: 'pronto', url, html })
      })
      .catch(() => { if (vivo) setCarga({ estado: 'erro' }) })
    return () => {
      vivo = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [arquivo.id, obterBlob, tipo, mime, tentativa])

  // Só abre na folha o que tem visualizador (o cartão dos outros tipos só baixa).
  if (!visor) return null
  const lista = versoes ?? []
  const indiceDaVersao = lista.findIndex((x) => x.id === arquivo.id)
  const pdfEmTelaCheia = visor.tipo === 'pdf' && ehIOS()
  let corpo: ReactNode
  if (carga.estado === 'carregando') {
    corpo = <div className="c5-folha-aviso" role="status"><Marca estado="vivo" tamanho={20} /><span>Abrindo o arquivo…</span></div>
  } else if (carga.estado === 'erro') {
    corpo = <div className="c5-folha-aviso" role="alert"><span>Não consegui abrir o arquivo.</span><button type="button" className="c5-bt-sec" onClick={() => { setCarga({ estado: 'carregando' }); setTentativa((n) => n + 1) }}>Tentar de novo</button></div>
  } else if (visor.tipo === 'html') {
    corpo = <div className="c5-folha-visor"><iframe title={arquivo.nome} sandbox="allow-scripts" srcDoc={paginaIsolada(carga.html ?? '', true)} /></div>
  } else if (visor.tipo === 'texto') {
    corpo = <div className="c5-folha-visor c5-folha-texto">{/\.md$/i.test(arquivo.nome) && (carga.html ?? '').length <= MAIOR_TEXTO_FORMATADO ? <TextoRico texto={carga.html ?? ''} /> : <pre>{carga.html ?? ''}</pre>}</div>
  } else if (pdfEmTelaCheia && carga.url) {
    const url = carga.url
    corpo = (
      <div className="c5-folha-aviso">
        <span>No iPhone e no iPad, o PDF abre em tela cheia para mostrar todas as páginas.</span>
        <button type="button" className="c5-bt-pri" onClick={() => window.open(url, '_blank')}><IconeC5 nome="externo" tamanho={16} />Abrir em tela cheia</button>
      </div>
    )
  } else if (visor.tipo === 'pdf') {
    // Na largura do painel e sem a coluna de miniaturas (o visor do navegador lê estes parâmetros).
    corpo = <div className="c5-folha-visor"><iframe title={arquivo.nome} src={carga.url ? `${carga.url}#view=FitH&navpanes=0` : undefined} /></div>
  } else {
    corpo = <div className="c5-folha-visor c5-img"><img src={carga.url ?? undefined} alt={arquivo.nome} /></div>
  }

  return (
    <MolduraDaFolha
      rotulo={`Arquivo: ${arquivo.nome}`}
      glifo={GLIFO_DO_ARQUIVO[visor.tipo]}
      titulo={arquivo.nome}
      subtitulo={`${NOME_DO_VISUALIZADOR[visor.tipo]} · ${tamanhoLegivel(arquivo.tamanho)}${manual.estado ? ` · ${manual.estado}` : ''}`}
      meio={indiceDaVersao >= 0 && lista.length > 1 && aoTrocarVersao && (
        <span className="c5-versoes">
          <button type="button" className="c5-icbt" aria-label="Versão anterior" disabled={indiceDaVersao === 0} style={indiceDaVersao === 0 ? { opacity: 0.35 } : undefined} onClick={() => aoTrocarVersao(lista[indiceDaVersao - 1])}><span style={{ display: 'inline-grid', transform: 'rotate(90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
          <span className="c5-num" aria-label={`Versão ${indiceDaVersao + 1} de ${lista.length}`}>v{indiceDaVersao + 1}</span>
          <button type="button" className="c5-icbt" aria-label="Próxima versão" disabled={indiceDaVersao === lista.length - 1} style={indiceDaVersao === lista.length - 1 ? { opacity: 0.35 } : undefined} onClick={() => aoTrocarVersao(lista[indiceDaVersao + 1])}><span style={{ display: 'inline-grid', transform: 'rotate(-90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
        </span>
      )}
      rotuloFechar="Fechar o arquivo"
      aoFechar={aoFechar}
      flutuante={flutuante}
      cheia={cheia}
      aoLarguraTotal={aoLarguraTotal}
      acoes={<>
        {destino && publicacao && <BotaoPublicar a={arquivo} situacao={situacao} publicacao={publicacao} depois={flutuante ? aoFechar : undefined} manual={manual} />}
        <button type="button" className="c5-icbt" onClick={aoBaixar} aria-label="Baixar o arquivo" title="Baixar"><IconeC5 nome="baixar" tamanho={16} /></button>
      </>}
    >
      {corpo}
    </MolduraDaFolha>
  )
}
