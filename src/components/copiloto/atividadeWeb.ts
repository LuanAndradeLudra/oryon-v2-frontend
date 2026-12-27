// ─── O que o Copiloto está fazendo na internet ───────────────────────────────
//
// O gateway conta cada passo (evento `atividade { usoId, o, … }`, `gateway/web/atividade.ts`): o termo buscado, os sites
// achados, a página lida, o lote do mapeamento, as fotos e a conferência dos números. Aqui eles viram etapas do pedido; a
// linha na conversa e o painel ao lado são só o desenho delas. Título e endereço vêm de fora: a tela os mostra como texto.

import type { EventoDaTrilha } from './api'

export interface PaginaVista { url: string; titulo: string; dominio: string; lida: boolean }
export interface NumerosConferidos { achados: number; faltam: string[]; semAbrir: number }
/** Um print da página: de que tela, de que parte e de que endereço (vazios nas conversas de antes de 27/12). */
export interface PrintDaPagina { id: string; tela: string; parte: string; pagina: string }
export type EtapaDaInternet =
  | { tipo: 'pesquisa'; id: string; fase: 'busca' | 'leitura' | 'numeros'; buscas: string[]; paginas: PaginaVista[]; numeros: NumerosConferidos | null }
  | { tipo: 'mapa'; id: string; dominio: string; lidas: number; de: number; paginas: PaginaVista[]; fim: boolean }
  | { tipo: 'visual'; id: string; dominio: string; capturas: PrintDaPagina[]; cores: string[]; fim: boolean }
export interface AtividadeNaInternet { ultimoSeq: number; etapas: EtapaDaInternet[] }

const MAX_PAGINAS = 250
const s = (v: unknown): string => (typeof v === 'string' ? v : '')
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** Só endereço http(s) vira link. */
function lerPagina(v: unknown, lida: boolean): PaginaVista | null {
  const { url, titulo } = (v ?? {}) as { url?: unknown; titulo?: unknown }
  try {
    const u = new URL(s(url))
    return /^https?:$/.test(u.protocol) ? { url: u.href, titulo: s(titulo).trim(), dominio: u.hostname.replace(/^www\./, ''), lida } : null
  } catch {
    return null
  }
}
/** Junta sem repetir o endereço: a página achada na busca e depois lida é uma só, com o título que tiver. */
function comPaginas(antes: PaginaVista[], novas: Array<PaginaVista | null>): PaginaVista[] {
  const out = [...antes]
  for (const p of novas) {
    if (!p) continue
    const i = out.findIndex((x) => x.url === p.url)
    if (i < 0) { if (out.length < MAX_PAGINAS) out.push(p) }
    // A lida vai para o fim da lista: a ordem é a da leitura.
    else if (p.lida && !out[i].lida) {
      const [achada] = out.splice(i, 1)
      out.push({ ...p, titulo: p.titulo || achada.titulo })
    }
    else out[i] = { ...out[i], titulo: out[i].titulo || p.titulo }
  }
  return out
}

export function aplicarAtividade(a: AtividadeNaInternet | undefined, ev: EventoDaTrilha): AtividadeNaInternet | undefined {
  const usoId = s(ev.usoId)
  const o = s(ev.o)
  if (!usoId || !['busca', 'achou', 'lendo', 'numeros', 'mapa', 'visual'].includes(o)) return a
  const etapas = a?.etapas ?? []
  const id = `${o === 'mapa' || o === 'visual' ? o : 'pesquisa'}:${usoId}`
  const i = etapas.findIndex((e) => e.id === id)
  const antes = etapas[i]
  let nova: EtapaDaInternet
  if (o === 'mapa') {
    const m = antes?.tipo === 'mapa' ? antes : null
    nova = { tipo: 'mapa', id, dominio: s(ev.dominio), lidas: Math.max(n(ev.lidas), m?.lidas ?? 0), de: n(ev.de), paginas: comPaginas(m?.paginas ?? [], lista(ev.paginas).map((p) => lerPagina(p, true))), fim: ev.fim === true }
  } else if (o === 'visual') {
    nova = {
      tipo: 'visual', id, dominio: s(ev.dominio), fim: ev.fim === true, cores: lista(ev.cores).map(s).filter((c) => /^#[\da-f]{6}$/i.test(c)),
      capturas: lista(ev.capturas).flatMap((c) => { const { id: captura, tela, parte, pagina } = (c ?? {}) as Record<string, unknown>; return s(captura) ? [{ id: s(captura), tela: s(tela), parte: s(parte), pagina: s(pagina) }] : [] }),
    }
  } else {
    const p = antes?.tipo === 'pesquisa' ? antes : { tipo: 'pesquisa' as const, id, fase: 'busca' as const, buscas: [], paginas: [], numeros: null }
    if (o === 'busca') nova = { ...p, fase: 'busca', buscas: s(ev.texto) && !p.buscas.includes(s(ev.texto)) ? [...p.buscas, s(ev.texto)] : p.buscas }
    else if (o === 'achou') nova = { ...p, paginas: comPaginas(p.paginas, lista(ev.paginas).map((x) => lerPagina(x, false))) }
    else if (o === 'lendo') nova = { ...p, fase: 'leitura', paginas: comPaginas(p.paginas, [lerPagina(ev, true)]) }
    else nova = { ...p, fase: 'numeros', numeros: { achados: n(ev.achados), faltam: lista(ev.faltam).map(s).filter(Boolean), semAbrir: n(ev.semAbrir) } }
  }
  return { ultimoSeq: ev.seq, etapas: i < 0 ? [...etapas, nova] : etapas.map((e, k) => (k === i ? nova : e)) }
}

const paginas = (q: number): string => `${q} ${q === 1 ? 'página' : 'páginas'}`

/** O que ele faz agora, em uma linha. */
export function agoraNaInternet(e: EtapaDaInternet): string {
  if (e.tipo === 'mapa') return e.fim ? `Leu ${e.dominio}` : `Lendo ${e.dominio} · ${e.lidas} de ${paginas(Math.max(e.de, e.lidas))}`
  if (e.tipo === 'visual') return e.fim ? `Mediu o visual de ${e.dominio}` : `Fotografando ${e.dominio}`
  if (e.fase === 'numeros') return 'Conferiu os números nas páginas'
  const ultima = [...e.paginas].reverse().find((p) => p.lida)
  if (e.fase === 'leitura' && ultima) return `Lendo ${ultima.dominio}`
  return e.buscas.length ? `Buscando “${e.buscas[e.buscas.length - 1]}”` : 'Buscando'
}

/** As páginas que contam como fonte: as lidas; se nenhuma foi lida por inteiro, as que a busca trouxe. */
export function fontesDaInternet(a: AtividadeNaInternet): PaginaVista[] {
  const todas = new Map<string, PaginaVista>()
  for (const e of a.etapas) if (e.tipo !== 'visual') for (const p of e.paginas) if (!todas.get(p.url)?.lida) todas.set(p.url, p)
  const lidas = [...todas.values()].filter((p) => p.lida)
  return lidas.length ? lidas : [...todas.values()]
}
/** Os sites, sem repetir, dos mais novos para trás. */
export function sitesDaInternet(a: AtividadeNaInternet, max: number): string[] {
  const doVisual = a.etapas.flatMap((e) => (e.tipo === 'visual' ? [e.dominio] : []))
  return [...new Set([...fontesDaInternet(a).map((p) => p.dominio), ...doVisual])].slice(-max)
}
/** "8 fontes", "12 páginas de serramed.com.br", "1 site analisado". */
export function resumoDaInternet(a: AtividadeNaInternet): string {
  const sites = new Set([...fontesDaInternet(a).map((p) => p.dominio), ...a.etapas.flatMap((e) => (e.tipo === 'visual' ? [e.dominio] : []))])
  const mapas = a.etapas.filter((e) => e.tipo === 'mapa')
  if (mapas.length === 1 && a.etapas.every((e) => e.tipo !== 'pesquisa')) return `${paginas(mapas[0].lidas)} de ${mapas[0].dominio}`
  const q = fontesDaInternet(a).length
  if (!q) return sites.size === 1 ? '1 site analisado' : `${sites.size} sites analisados`
  return `${q} ${q === 1 ? 'fonte' : 'fontes'}`
}

/** O resumo de um passo só: "5 fontes", "12 páginas de serramed.com.br". */
export const resumoDaEtapa = (e: EtapaDaInternet): string => resumoDaInternet({ ultimoSeq: 0, etapas: [e] })
/** Os passos na internet que não têm linha própria na trilha (o gateway não deu rótulo à ferramenta). */
export const etapasSemItem = (web: readonly EtapaDaInternet[], trilha: ReadonlyArray<{ tipo: string; id?: string }>): EtapaDaInternet[] =>
  web.filter((e) => !trilha.some((x) => x.tipo === 'etapa' && x.id && e.id.endsWith(`:${x.id}`)))

const CHAVE_DO_PAINEL = 'copiloto:atividade-sozinha'
/** O painel abre sozinho até a pessoa o fechar; a escolha fica neste navegador. */
export function atividadeAbreSozinha(): boolean {
  try { return localStorage.getItem(CHAVE_DO_PAINEL) !== '0' } catch { return true }
}
export function guardarAtividadeSozinha(abre: boolean): void {
  try { localStorage.setItem(CHAVE_DO_PAINEL, abre ? '1' : '0') } catch { /* só não guarda */ }
}
