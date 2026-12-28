// ─── Publicação manual de páginas (28/12) ────────────────────────────────────
//
// A pessoa publica pelo botão Publicar, num painel de uma tela, sem pedir ao Copiloto. Aqui ficam as rotas do contrato
// (as mesmas do app), o que a web sabe das páginas de cada conversa e a publicação em curso, que continua com o painel
// fechado. O servidor antigo responde 404 nas rotas novas: aí nada disto vale, e o botão Publicar continua pedindo ao
// Copiloto, como sempre. A rede e a senha do Wi-Fi passam por aqui só como argumento da chamada: não ficam guardadas
// neste arquivo e não são escritas em log (o registro de escritas de `services/api` esconde `senha`).

import { useEffect, useSyncExternalStore } from 'react'
import { api } from '@/services/api'
import type { ArquivoDoCopiloto } from './arquivosGerados'
import { avisar } from './avisos'
import type { Wifi } from './paginas'
import type { Publicacao, SituacaoDoArquivo } from './publicar'

export interface PaginaNaLista {
  id: string
  /** "wifi-da-recepcao-k7m2qd" */
  endereco: string
  /** O endereço inteiro; nulo: o ambiente não tem domínio para páginas. */
  link: string | null
  titulo: string
  situacao: 'no_ar' | 'pausada'
  versao: number
  etiquetaIds: string[]
  origem: string
  mensagemFinal: string
  /** Já tem a rede e a senha do Wi-Fi guardadas. */
  temEntrega: boolean
  atualizadoEm: string
  envios: { total: number; conferir: number; ultimoEm: string | null }
  /** De qual arquivo da conversa ela veio. */
  arquivo: { id: string; nome: string; conversaId: string } | null
}

export interface Conferencia {
  titulo: string
  campos: Array<{ chave: string; rotulo: string; obrigatorio: boolean }>
  pedeWifi: boolean
  origem: string
  mensagemFinal: string
  avisos: string[]
  /** A sugestão para o começo do endereço; vazio quando o servidor não mandou. */
  nomeNoLink: string
  /** "paginas.exemplo.com/p/": o começo do link de uma página nova, sem o "https://"; vazio quando o servidor não mandou. */
  comecoDoLink: string
}

/** `recusada`: a página ainda não pode ser publicada (falta o formulário, por exemplo). */
export type ResultadoDaConferencia = { tipo: 'pronta'; conferencia: Conferencia } | { tipo: 'recusada'; motivos: string[] } | { tipo: 'falhou' }

export interface DadosDaPublicacao {
  conversaId: string
  arquivo: Pick<ArquivoDoCopiloto, 'id' | 'nome'>
  /** Presente: publica as alterações na página que já existe, no mesmo link. */
  paginaId?: string
  nomeNoLink?: string
  etiquetaIds?: string[]
  origem?: string
  mensagemFinal?: string
  entrega?: Wifi
}

export type ResultadoDaPublicacao =
  | { tipo: 'publicada'; pagina: PaginaNaLista }
  /** 404: o servidor ainda não tem a publicação manual. Quem chamou volta ao caminho de sempre. */
  | { tipo: 'antigo' }
  | { tipo: 'recusada'; mensagem: string; motivos: string[]; faltaOWifi: boolean }
  | { tipo: 'falhou'; mensagem: string }

// ─── Leitura do que o servidor manda ─────────────────────────────────────────

const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const texto = (v: unknown): string => (typeof v === 'string' ? v : '')
const numero = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [])

/** Nulo: veio torta (sem id ou sem endereço). O link só vale se for http(s): é ele que a tela abre e copia. */
export function lerPaginaDaLista(v: unknown): PaginaNaLista | null {
  const p = obj(v)
  if (typeof p.id !== 'string' || !p.id || typeof p.endereco !== 'string' || !p.endereco) return null
  const envios = obj(p.envios)
  const arquivo = obj(p.arquivo)
  return {
    id: p.id,
    endereco: p.endereco,
    link: typeof p.link === 'string' && /^https?:\/\//.test(p.link) ? p.link : null,
    titulo: texto(p.titulo),
    situacao: p.situacao === 'no_ar' ? 'no_ar' : 'pausada',
    versao: numero(p.versao),
    etiquetaIds: textos(p.etiquetaIds),
    origem: texto(p.origem),
    mensagemFinal: texto(p.mensagemFinal),
    temEntrega: p.temEntrega === true,
    atualizadoEm: texto(p.atualizadoEm),
    envios: { total: numero(envios.total), conferir: numero(envios.conferir), ultimoEm: typeof envios.ultimoEm === 'string' ? envios.ultimoEm : null },
    arquivo: typeof arquivo.id === 'string' && typeof arquivo.nome === 'string' ? { id: arquivo.id, nome: arquivo.nome, conversaId: texto(arquivo.conversaId) } : null,
  }
}

type Resposta = { status: number; data: unknown }
/** O estado e o corpo, venha a resposta como sucesso ou como erro do cliente. Zero: não houve resposta (sem rede). */
async function chamar(f: () => Promise<Resposta>): Promise<Resposta> {
  try {
    const r = await f()
    return { status: r.status, data: r.data }
  } catch (e) {
    const r = (e as { response?: { status?: unknown; data?: unknown } } | null)?.response
    return { status: typeof r?.status === 'number' ? r.status : 0, data: r?.data ?? null }
  }
}
const deuCerto = (status: number) => status >= 200 && status < 300
/** A frase do servidor, quando é uma frase curta; senão, a nossa. */
const fraseDoServidor = (data: unknown, nossa: string): string => {
  const m = obj(data).message
  return typeof m === 'string' && m.trim() && m.length <= 200 ? m.trim() : nossa
}

// ─── O que a web sabe das páginas de cada conversa ───────────────────────────

/**
 * `antigo`: o servidor respondeu 404 (ainda não tem a publicação manual). `sem_permissao`: 403, a pessoa não pode
 * publicar. `falhou`: sem rede ou erro do servidor; como não dá para saber, vale o caminho de sempre.
 */
type PaginasDaConversa = { estado: 'novo'; paginas: PaginaNaLista[] } | { estado: 'antigo' } | { estado: 'sem_permissao' } | { estado: 'falhou' }

const VALE_POR_MS = 60_000
/** O servidor antigo é perguntado de novo só de vez em quando: a versão nova sobe com ordem do dono, não a toda hora. */
const ANTIGO_VALE_POR_MS = 5 * 60_000

const guardadas = new Map<string, { lista: PaginasDaConversa; lidaEm: number }>()
const emVoo = new Map<string, Promise<PaginasDaConversa>>()
/** Sobe a cada mudança feita por aqui (publicar, tirar do ar): a leitura que começou antes não vale mais. */
const geracao = new Map<string, number>()
const publicando = new Set<string>()
const ouvintes = new Set<() => void>()
let versao = 0
const mudou = () => { versao++; for (const f of ouvintes) f() }
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
const lerVersao = () => versao
const chaveDe = (conversaId: string, arquivoNome: string) => `${conversaId}\n${arquivoNome}`

function lerPaginas(conversaId: string): Promise<PaginasDaConversa> {
  const ja = emVoo.get(conversaId)
  if (ja) return ja
  const feita = (async (): Promise<PaginasDaConversa> => {
    const de = geracao.get(conversaId) ?? 0
    const r = await chamar(() => api.get<unknown>(`/paginas/da-conversa/${encodeURIComponent(conversaId)}`))
    emVoo.delete(conversaId)
    // Publicaram ou tiraram do ar enquanto a lista vinha: ela já nasceu velha.
    if ((geracao.get(conversaId) ?? 0) !== de) return lerPaginas(conversaId)
    const lista: PaginasDaConversa = deuCerto(r.status) && Array.isArray(r.data)
      ? { estado: 'novo', paginas: r.data.flatMap((x: unknown) => { const p = lerPaginaDaLista(x); return p ? [p] : [] }) }
      : r.status === 404 ? { estado: 'antigo' } : r.status === 403 ? { estado: 'sem_permissao' } : { estado: 'falhou' }
    // Uma leitura que falhou não apaga o que já se sabia da conversa.
    const antes = guardadas.get(conversaId)
    guardadas.set(conversaId, { lista: lista.estado === 'falhou' && antes?.lista.estado === 'novo' ? antes.lista : lista, lidaEm: Date.now() })
    mudou()
    return lista
  })()
  emVoo.set(conversaId, feita)
  return feita
}

/** Lê as páginas da conversa quando ainda não leu, ou quando o que tem já é velho. */
function conferirPaginas(conversaId: string): void {
  const g = guardadas.get(conversaId)
  if (!g || Date.now() - g.lidaEm > (g.lista.estado === 'antigo' ? ANTIGO_VALE_POR_MS : VALE_POR_MS)) void lerPaginas(conversaId)
}

/** O painel abriu: traz de novo a situação e os cadastros recebidos. Com o servidor antigo, não pergunta. */
export function atualizarPaginas(conversaId: string): void {
  if (guardadas.get(conversaId)?.lista.estado === 'novo') void lerPaginas(conversaId)
}

function guardarPagina(conversaId: string, pagina: PaginaNaLista): void {
  const g = guardadas.get(conversaId)
  const outras = g?.lista.estado === 'novo' ? g.lista.paginas.filter((p) => p.id !== pagina.id) : []
  guardadas.set(conversaId, { lista: { estado: 'novo', paginas: [...outras, pagina] }, lidaEm: Date.now() })
  geracao.set(conversaId, (geracao.get(conversaId) ?? 0) + 1)
  mudou()
}

/** A página deste arquivo: a que veio de um arquivo com o mesmo nome. Com mais de uma, a que está no ar. */
const paginaDoArquivo = (paginas: readonly PaginaNaLista[], nome: string): PaginaNaLista | null => {
  const dele = paginas.filter((p) => p.arquivo?.nome === nome)
  return dele.find((p) => p.situacao === 'no_ar') ?? dele[0] ?? null
}

/** O começo dos links das páginas ("paginas.exemplo.com/p/"), tirado de uma página já publicada; nulo: ainda não se sabe. */
export function comecoDosLinks(): string | null {
  for (const g of guardadas.values()) {
    if (g.lista.estado !== 'novo') continue
    for (const p of g.lista.paginas) {
      const m = p.link?.match(/^https?:\/\/(.+\/p\/)[^/]+$/)
      if (m) return m[1]
    }
  }
  return null
}

export interface PublicacaoManual {
  /**
   * `esperando`: ainda perguntando ao servidor. `novo`: o painel de publicar vale. `antigo`: o servidor ainda não tem a
   * publicação manual (ou não deu para saber), e o botão faz o que sempre fez. `oculto`: a pessoa não pode publicar.
   */
  modo: 'esperando' | 'novo' | 'antigo' | 'oculto'
  conversaId: string | null
  /** A página publicada a partir deste arquivo; nula: ainda não foi publicada. */
  pagina: PaginaNaLista | null
  /** O arquivo mudou depois de a página ir ao ar: quem abre o link ainda vê a versão anterior. */
  alterada: boolean
  publicando: boolean
  /** O estado para a segunda linha do cartão e do topo do arquivo ("no ar", "fora do ar"); nulo: ainda não foi publicada. */
  estado: string | null
}

const FORA: PublicacaoManual = { modo: 'antigo', conversaId: null, pagina: null, alterada: false, publicando: false, estado: null }

/**
 * A publicação manual deste arquivo. Sem `publicacao` (quem não pode publicar), sem a conversa nela e para o arquivo que
 * não se publica daqui, não pergunta nada ao servidor e devolve o modo `antigo`.
 */
export function usePublicacaoManual(a: ArquivoDoCopiloto, publicacao?: Publicacao): PublicacaoManual {
  useSyncExternalStore(assinar, lerVersao, lerVersao)
  const conversaId = publicacao?.conversaId ?? null
  const cabe = conversaId !== null && (publicacao?.de(a) ?? null) !== null
  useEffect(() => { if (cabe && conversaId) conferirPaginas(conversaId) }, [cabe, conversaId])
  if (!cabe || !conversaId) return FORA
  const g = guardadas.get(conversaId)
  if (!g) return { ...FORA, conversaId, modo: 'esperando' }
  if (g.lista.estado === 'sem_permissao') return { ...FORA, conversaId, modo: 'oculto' }
  if (g.lista.estado !== 'novo') return { ...FORA, conversaId }
  const pagina = paginaDoArquivo(g.lista.paginas, a.nome)
  // O botão só existe na versão mais nova do arquivo: se a página veio de outro id, o arquivo mudou depois dela.
  const alterada = pagina !== null && pagina.arquivo !== null && pagina.arquivo.id !== a.id
  const estado = !pagina ? null : pagina.situacao === 'pausada' ? 'fora do ar' : alterada ? 'no ar · com alterações' : 'no ar'
  return { modo: 'novo', conversaId, pagina, alterada, publicando: publicando.has(chaveDe(conversaId, a.nome)), estado }
}

/**
 * Aonde o botão Publicar leva. `painel`: o servidor tem a publicação manual, e o clique abre o painel de publicar.
 * `pedido`: o caminho de sempre, pelo Copiloto (servidor antigo, ou a página que a conversa diz já ter ido ao ar pelo
 * Copiloto e que o servidor não ligou a este arquivo: publicar de novo criaria outro link). Nulo: sem botão.
 * `base` é o que a conversa conta do arquivo; `comCadastro`, o mesmo, só para a página que já tem o formulário (a
 * regra do botão antigo). Com o servidor novo o botão aparece em toda página: é o painel que diz o que falta.
 */
export function destinoDoPublicar(manual: PublicacaoManual, base: SituacaoDoArquivo | null, comCadastro: SituacaoDoArquivo | null): 'painel' | 'pedido' | null {
  if (manual.modo === 'oculto') return null
  if (manual.modo === 'novo' && base && (manual.pagina || base.fase === 'publicar')) return 'painel'
  return comCadastro ? 'pedido' : null
}

// ─── As chamadas ─────────────────────────────────────────────────────────────

/** Confere a página antes de publicar. Não grava nada. */
export async function conferirPagina(arquivoId: string): Promise<ResultadoDaConferencia> {
  const r = await chamar(() => api.get<unknown>(`/paginas/do-copiloto/${encodeURIComponent(arquivoId)}`))
  const d = obj(r.data)
  if (r.status === 400) {
    const motivos = textos(d.motivos)
    return { tipo: 'recusada', motivos: motivos.length ? motivos : [fraseDoServidor(r.data, 'A página ainda não pode ser publicada.')] }
  }
  if (!deuCerto(r.status) || typeof d.html !== 'string') return { tipo: 'falhou' }
  const campos = (Array.isArray(d.campos) ? d.campos : []).flatMap((x: unknown) => {
    const c = obj(x)
    return typeof c.chave === 'string' ? [{ chave: c.chave, rotulo: texto(c.rotulo), obrigatorio: c.obrigatorio === true }] : []
  })
  // O servidor antigo devolve só o título e a página: os campos novos ficam vazios.
  return { tipo: 'pronta', conferencia: { titulo: texto(d.titulo), campos, pedeWifi: d.pedeWifi === true, origem: texto(d.origem), mensagemFinal: texto(d.mensagemFinal), avisos: textos(d.avisos), nomeNoLink: texto(d.nomeNoLink), comecoDoLink: texto(d.comecoDoLink).replace(/^https?:\/\//, '') } }
}

/**
 * Publica a página do arquivo, ou a versão nova dela. A chamada continua com o painel fechado: quem olha a página (o
 * cartão, o topo do arquivo, o painel) fica sabendo pelo `usePublicacaoManual`.
 */
export async function publicarPagina(d: DadosDaPublicacao): Promise<ResultadoDaPublicacao> {
  const chave = chaveDe(d.conversaId, d.arquivo.nome)
  if (publicando.has(chave)) return { tipo: 'falhou', mensagem: 'Esta página já está sendo publicada.' }
  publicando.add(chave)
  mudou()
  const corpo: Record<string, unknown> = { conversaId: d.conversaId, arquivoNome: d.arquivo.nome }
  if (d.paginaId) corpo.paginaId = d.paginaId
  else {
    if (d.nomeNoLink) corpo.nomeNoLink = d.nomeNoLink
    if (d.etiquetaIds?.length) corpo.etiquetaIds = d.etiquetaIds.slice(0, 10)
    if (d.origem?.trim()) corpo.origem = d.origem.trim().slice(0, 50)
    if (d.mensagemFinal?.trim()) corpo.mensagemFinal = d.mensagemFinal.trim().slice(0, 500)
  }
  if (d.entrega) corpo.entrega = { rede: d.entrega.rede.trim(), senha: d.entrega.senha.trim() }
  const r = await chamar(() => api.post<unknown>(`/paginas/do-copiloto/${encodeURIComponent(d.arquivo.id)}/publicar`, corpo))
  publicando.delete(chave)
  if (deuCerto(r.status)) {
    const lida = lerPaginaDaLista(r.data)
    if (!lida) {
      // Publicou, mas a resposta veio torta: a lista conta o que ficou.
      geracao.set(d.conversaId, (geracao.get(d.conversaId) ?? 0) + 1)
      mudou()
      void lerPaginas(d.conversaId)
      return { tipo: 'falhou', mensagem: 'Não consegui confirmar a publicação. Confira se a página aparece como no ar.' }
    }
    // Foi publicada a partir deste arquivo: sem isto, o botão do arquivo voltaria a dizer Publicar.
    const pagina: PaginaNaLista = { ...lida, arquivo: lida.arquivo ?? { id: d.arquivo.id, nome: d.arquivo.nome, conversaId: d.conversaId } }
    guardarPagina(d.conversaId, pagina)
    avisar(d.paginaId ? 'Alterações no ar' : 'Página no ar')
    return { tipo: 'publicada', pagina }
  }
  if (r.status === 404) {
    guardadas.set(d.conversaId, { lista: { estado: 'antigo' }, lidaEm: Date.now() })
    mudou()
    return { tipo: 'antigo' }
  }
  mudou()
  if (r.status === 400) {
    const corpoDoErro = obj(r.data)
    return { tipo: 'recusada', mensagem: fraseDoServidor(r.data, 'A página ainda não pode ser publicada.'), motivos: textos(corpoDoErro.motivos), faltaOWifi: corpoDoErro.reason === 'falta_o_wifi' }
  }
  if (r.status === 0) return { tipo: 'falhou', mensagem: 'Sem conexão. Confira a internet e tente de novo.' }
  return { tipo: 'falhou', mensagem: fraseDoServidor(r.data, 'Não consegui publicar agora. Tente de novo.') }
}

/** Tira do ar ou põe de volta, direto no servidor. Devolve se deu certo. */
export async function mudarSituacaoDaPagina(conversaId: string, pagina: PaginaNaLista, situacao: 'no_ar' | 'pausada'): Promise<boolean> {
  const r = await chamar(() => api.patch<unknown>(`/paginas/${encodeURIComponent(pagina.id)}`, { situacao }))
  if (!deuCerto(r.status)) return false
  const lida = lerPaginaDaLista(r.data)
  const ficou = obj(r.data).situacao
  // A resposta pode vir sem o arquivo de origem, ou só com a situação: o resto continua como estava.
  guardarPagina(conversaId, lida ? { ...lida, arquivo: lida.arquivo ?? pagina.arquivo } : { ...pagina, situacao: ficou === 'no_ar' || ficou === 'pausada' ? ficou : situacao })
  return true
}

/** Copia o link e avisa. O link é sempre o que o servidor devolveu. */
export function copiarLink(link: string, feito = 'Link copiado'): void {
  const falhou = () => avisar('Não consegui copiar. Selecione o link para copiar.', 'fechar', true)
  if (!navigator.clipboard) { falhou(); return }
  navigator.clipboard.writeText(link).then(() => avisar(feito), falhou)
}
