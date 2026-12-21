// ─── O documento em PDF, feito no próprio app (onda 6, §4 e §7 #3) ───────────
//
// O mesmo componente da tela (`BlocoDoDocumentoView`) é montado fora da vista, num papel branco com o kit da marca da
// empresa (cores, fonte, logo e rodapé), e cada bloco vira uma imagem na página (`html2canvas`), sem cortar um bloco
// no meio, a não ser que ele sozinho passe de uma página. `jspdf` junta as páginas. As duas bibliotecas só carregam
// quando a pessoa pede o PDF. Sem o kit (falha ou empresa sem cores), sai no padrão neutro e a tela avisa.

import type { CSSProperties, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { contraste, textoNoBranco } from '@/components/settings/sections/contrasteDoRelatorio'
import { CORES_NEUTRAS, combinarRodape, marcaDaEmpresaApi, type CoresDaMarca, type EstiloDaMarca, type MarcaDaEmpresa } from '@/services/marcaDaEmpresa'
import { copilotoApi } from './api'
import { BlocoDoDocumentoView, ModoDoDocumento, type Paleta } from './BlocosDoDocumento'
import { nomeDeArquivo, type DocumentoNaTela } from './documentos'
import { blocosDoTexto } from './markdown'

// A4 em milímetros; o papel na tela tem 680 px de largura (a imagem de cada bloco entra nos 180 mm do miolo).
const PAGINA = { largura: 210, altura: 297, lateral: 15, topo: 15, rodape: 18 } as const
const LARGURA_UTIL_MM = PAGINA.largura - 2 * PAGINA.lateral
const ALTURA_UTIL_MM = PAGINA.altura - PAGINA.topo - PAGINA.rodape
const LARGURA_DO_PAPEL_PX = 680
/** Espaço entre um bloco e o seguinte. */
const FOLGA_MM = 3

/** Onde cada pedaço de bloco vai: página (a partir de 0), altura na página e o trecho da imagem (em mm da imagem do bloco). */
export interface Posicao {
  bloco: number
  pagina: number
  y: number
  de: number
  ate: number
}

/**
 * Distribui blocos (altura em mm, já na largura da página) pelas páginas. Um bloco que cabe numa página não é cortado:
 * se não cabe no que sobra, vai para a página seguinte. Um bloco mais alto que uma página é fatiado.
 */
export function paginar(alturas: number[], util = ALTURA_UTIL_MM, folga = FOLGA_MM): Posicao[] {
  const saida: Posicao[] = []
  let pagina = 0
  let y = 0
  alturas.forEach((h, bloco) => {
    if (!(h > 0)) return
    if (h <= util) {
      if (y > 0 && y + h > util + 0.01) { pagina += 1; y = 0 }
      saida.push({ bloco, pagina, y, de: 0, ate: h })
      y += h + folga
      return
    }
    // Alto demais: começa numa página limpa e segue em fatias do tamanho da página.
    if (y > 0) { pagina += 1; y = 0 }
    for (let de = 0; de < h; de += util) {
      const ate = Math.min(h, de + util)
      saida.push({ bloco, pagina, y: 0, de, ate })
      if (ate < h) pagina += 1
      else y = ate - de + folga
    }
  })
  return saida
}

const FIXAS = ['#0F766E', '#1D4ED8', '#B45309', '#BE185D', '#6D28D9', '#15803D']

/** As cores dos gráficos no papel: as da marca que dão pelo menos 3:1 sobre o branco, e as fixas para completar. */
export function paletaDoPapel(cores: CoresDaMarca): Paleta {
  const daMarca = [cores.destaque, cores.primaria, cores.secundaria].filter((c) => contraste(c, '#FFFFFF') >= 3)
  const serie = [...new Set([...daMarca, ...FIXAS].map((c) => c.toUpperCase()))].slice(0, 6)
  return { tx: '#111827', tx2: '#374151', grade: '#D1D5DB', marca: textoNoBranco(cores.primaria), serie }
}

const SERIFADAS = new Set(['Source Serif 4', 'Merriweather'])
const familia = (fonte: string) => `"${fonte}", ${SERIFADAS.has(fonte) ? 'Georgia, serif' : 'system-ui, sans-serif'}`

const linhaDoRodape = (m: MarcaDaEmpresa | null): string => {
  const r = m ? combinarRodape(m.rodape, m.rodapeDoPerfil) : null
  return r ? [r.endereco, r.telefone, r.email, r.site, r.instagram].map((x) => x?.trim()).filter(Boolean).join(' · ') : ''
}

interface Papel {
  cores: CoresDaMarca
  fonte: string
  estilo: EstiloDaMarca
  logo: string | null
  rodape: string
  data: string
  /** As capturas do documento, já buscadas (id → imagem em data URL; `null` é a que não veio). */
  imagens?: Record<string, string | null>
}

/** O texto de um artefato (Markdown) no mesmo papel: cada parágrafo, lista ou tabela é um bloco da paginação. */
function PapelDoTexto({ titulo, markdown, papel }: { titulo: string; markdown: string; papel: Papel }) {
  return (
    <MolduraDoPapel papel={papel}>
      <div data-pdf="bloco"><h1 className="c5-papel-titulo" style={{ color: textoNoBranco(papel.cores.primaria) }}>{titulo}</h1></div>
      {blocosDoTexto(markdown).map((b, i) => <div key={i} data-pdf="bloco" className="c5-resposta c5-papel-texto">{b}</div>)}
    </MolduraDoPapel>
  )
}

function PapelDoDocumento({ doc, papel }: { doc: DocumentoNaTela; papel: Papel }) {
  return <MolduraDoPapel papel={papel} imagens={papel.imagens}>{doc.blocos.map((b) => <div key={b.id} data-pdf="bloco"><BlocoDoDocumentoView b={b} /></div>)}</MolduraDoPapel>
}

function MolduraDoPapel({ papel, children, imagens }: { papel: Papel; children: ReactNode; imagens?: Record<string, string | null> }) {
  const paleta = paletaDoPapel(papel.cores)
  const moderno = papel.estilo === 'moderno'
  const titulo = textoNoBranco(papel.cores.primaria)
  // O tema claro é do papel, em qualquer tema do app; os tokens saem daqui para o resto do CSS do Copiloto.
  const tokens = { '--bg': '#FFFFFF', '--raise': '#FFFFFF', '--hover': '#F3F4F6', '--borda': '#E5E7EB', '--borda2': '#D1D5DB', '--tx': paleta.tx, '--tx2': paleta.tx2, '--tx3': '#4B5563', '--brand': paleta.marca } as CSSProperties
  return (
    <div data-theme="light">
      <div className="c5 c5-papel" style={{ ...tokens, width: LARGURA_DO_PAPEL_PX, background: '#FFFFFF', color: paleta.tx, fontFamily: familia(papel.fonte) }}>
        <ModoDoDocumento value={{ paleta, papel: true, largura: LARGURA_DO_PAPEL_PX - 2, imagens }}>
          <div data-pdf="cabecalho" className="c5-papel-cabecalho" style={moderno ? { borderTop: `6px solid ${papel.cores.primaria}` } : { borderBottom: `1px solid ${papel.cores.secundaria}` }}>
            {papel.logo ? <img src={papel.logo} alt="" style={{ height: 36, maxWidth: 140, objectFit: 'contain' }} /> : <span />}
            <span style={{ color: titulo, fontSize: 12 }}>{papel.data}</span>
          </div>
          {children}
          <div data-pdf="rodape" className="c5-papel-rodape" style={{ borderTop: `1px solid ${papel.cores.secundaria}` }}>{papel.rodape || ' '}</div>
        </ModoDoDocumento>
      </div>
    </div>
  )
}

const lerComoDataUrl = (b: Blob) => new Promise<string | null>((resolve) => {
  const r = new FileReader()
  r.onload = () => resolve(typeof r.result === 'string' ? r.result : null)
  r.onerror = () => resolve(null)
  r.readAsDataURL(b)
})

/** O kit da marca da empresa e o logo; qualquer falha vira o padrão neutro (o resultado diz que faltou). */
async function carregarPapel(): Promise<{ papel: Papel; semMarca: boolean }> {
  const data = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date())
  let marca: MarcaDaEmpresa | null = null
  try { marca = await marcaDaEmpresaApi.ler() } catch { marca = null }
  let logo: string | null = null
  // O logo é PNG ou JPEG ou SVG; o `<img>` do papel desenha os três.
  if (marca?.logo) { try { logo = await lerComoDataUrl(await marcaDaEmpresaApi.baixarLogo()) } catch { logo = null } }
  return {
    semMarca: !marca,
    papel: { cores: marca?.cores ?? CORES_NEUTRAS, fonte: marca?.fonte ?? 'Inter', estilo: marca?.estilo ?? 'sobrio', logo, rodape: linhaDoRodape(marca), data },
  }
}

/** As capturas dos blocos de imagem, buscadas antes de desenhar o papel; o que falha vira `null` (o bloco mostra a legenda). */
async function buscarImagens(doc: DocumentoNaTela, conversaId: string | undefined): Promise<Record<string, string | null>> {
  const ids = [...new Set(doc.blocos.flatMap((b) => (b.tipo === 'imagem' ? [b.captura] : [])))]
  const saida: Record<string, string | null> = {}
  for (const id of ids) {
    try { saida[id] = conversaId ? await lerComoDataUrl(await copilotoApi.baixarCaptura(conversaId, id)) : null } catch { saida[id] = null }
  }
  return saida
}

/** Espera as imagens do papel terminarem de carregar (o html2canvas só desenha o que já está pronto). */
const esperarAsImagens = (raiz: HTMLElement) => Promise.all([...raiz.querySelectorAll('img')].map((img) => (img.complete || typeof img.decode !== 'function' ? Promise.resolve() : img.decode().catch(() => undefined)))).then(() => undefined)

const esperarOPapel = () => new Promise<void>((resolve) => {
  const fontes = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready ?? Promise.resolve()
  void fontes.catch(() => undefined).then(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
})

/** O pedaço de uma imagem (em px da imagem) como outra imagem, para o bloco que passa de uma página. */
function fatia(origem: HTMLCanvasElement, de: number, ate: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = origem.width
  c.height = Math.max(1, Math.round(ate - de))
  c.getContext('2d')?.drawImage(origem, 0, de, origem.width, c.height, 0, 0, origem.width, c.height)
  return c
}

export interface ResultadoDoPdf {
  /** Não deu para ler o kit da marca: o PDF saiu no padrão neutro. */
  semMarca: boolean
  paginas: number
}

/** Gera e baixa o PDF do documento. `aoAndar(feitos, total)` conta os blocos já desenhados. */
export function exportarPdf(doc: DocumentoNaTela, aoAndar?: (feitos: number, total: number) => void, conversaId?: string): Promise<ResultadoDoPdf> {
  return montarPdf((papel) => <PapelDoDocumento doc={doc} papel={papel} />, `${nomeDeArquivo(doc.titulo)}-v${doc.versao}.pdf`, aoAndar, () => buscarImagens(doc, conversaId))
}

/** O mesmo PDF com a marca, para um artefato em Markdown (relatório, análise, plano): pedido do João em 18/12. */
export function exportarPdfDoTexto(titulo: string, markdown: string, aoAndar?: (feitos: number, total: number) => void): Promise<ResultadoDoPdf> {
  return montarPdf((papel) => <PapelDoTexto titulo={titulo} markdown={markdown} papel={papel} />, `${nomeDeArquivo(titulo)}.pdf`, aoAndar)
}

async function montarPdf(desenhar: (papel: Papel) => ReactNode, nome: string, aoAndar?: (feitos: number, total: number) => void, imagensDoDocumento?: () => Promise<Record<string, string | null>>): Promise<ResultadoDoPdf> {
  const [{ default: html2canvas }, { jsPDF }, { papel: base, semMarca }, imagens] = await Promise.all([import('html2canvas'), import('jspdf'), carregarPapel(), imagensDoDocumento?.()])
  const papel: Papel = imagens ? { ...base, imagens } : base
  const palco = document.createElement('div')
  // Fora da vista, mas desenhado (o html2canvas precisa do layout).
  palco.style.cssText = `position:fixed;left:-${LARGURA_DO_PAPEL_PX + 200}px;top:0;width:${LARGURA_DO_PAPEL_PX}px;pointer-events:none;`
  palco.setAttribute('aria-hidden', 'true')
  document.body.appendChild(palco)
  const raiz = createRoot(palco)
  try {
    flushSync(() => raiz.render(desenhar(papel)))
    await esperarOPapel()
    await esperarAsImagens(palco)
    const blocos = [...palco.querySelectorAll<HTMLElement>('[data-pdf="bloco"]')]
    const cabecalho = palco.querySelector<HTMLElement>('[data-pdf="cabecalho"]')
    const rodape = palco.querySelector<HTMLElement>('[data-pdf="rodape"]')
    const partes = [cabecalho, ...blocos].filter((e): e is HTMLElement => Boolean(e))
    const opcoes = { scale: 2, backgroundColor: '#FFFFFF', logging: false } as const
    const imagens: HTMLCanvasElement[] = []
    for (const [i, el] of partes.entries()) {
      imagens.push(await html2canvas(el, opcoes))
      aoAndar?.(i + 1, partes.length)
      // Uma volta para o navegador respirar: um documento grande não trava a aba.
      await new Promise((r) => setTimeout(r, 0))
    }
    const imagemDoRodape = rodape && papel.rodape ? await html2canvas(rodape, opcoes) : null

    const mmPorPx = LARGURA_UTIL_MM / (LARGURA_DO_PAPEL_PX * opcoes.scale)
    const alturas = imagens.map((c) => c.height * mmPorPx)
    const lugares = paginar(alturas)
    const paginas = (lugares[lugares.length - 1]?.pagina ?? 0) + 1
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    for (let p = 0; p < paginas; p++) {
      if (p > 0) pdf.addPage()
      if (imagemDoRodape) pdf.addImage(imagemDoRodape.toDataURL('image/jpeg', 0.92), 'JPEG', PAGINA.lateral, PAGINA.altura - PAGINA.rodape + 2, LARGURA_UTIL_MM, imagemDoRodape.height * mmPorPx)
      pdf.setFontSize(8)
      pdf.text(`${p + 1} / ${paginas}`, PAGINA.largura - PAGINA.lateral, PAGINA.altura - 6, { align: 'right' })
    }
    for (const l of lugares) {
      pdf.setPage(l.pagina + 1)
      const origem = imagens[l.bloco]
      const inteiro = l.de === 0 && l.ate >= alturas[l.bloco]
      const tela = inteiro ? origem : fatia(origem, l.de / mmPorPx, l.ate / mmPorPx)
      pdf.addImage(tela.toDataURL('image/jpeg', 0.92), 'JPEG', PAGINA.lateral, PAGINA.topo + l.y, LARGURA_UTIL_MM, l.ate - l.de)
    }
    pdf.save(nome)
    return { semMarca, paginas }
  } finally {
    raiz.unmount()
    palco.remove()
  }
}
