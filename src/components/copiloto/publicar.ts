// ─── O botão Publicar da página (27/12) ──────────────────────────────────────
//
// Antes, publicar dependia de a pessoa ler "responda pode publicar" no fim da resposta. O botão faz esse pedido por ela e
// a conversa segue igual: o Copiloto prepara e nada vai ao ar sem o cartão de aprovação. Só aparece na página que o
// servidor aceitaria (as marcas do cadastro) e para quem pode publicar.

import { useEffect, useState } from 'react'
import type { ArquivoDoCopiloto } from './arquivosGerados'
import { separarResposta, type TurnoNaTela } from './estado'
import { enderecosNoTexto } from './paginas'

/** `nova`: a página já foi ao ar e esta versão é mais recente. `no_ar`: é esta que está publicada, com o endereço dela. */
export type SituacaoDoArquivo = { fase: 'publicar' | 'nova' } | { fase: 'no_ar'; endereco: string }

export interface Publicacao {
  /** Nula: o arquivo não é uma página que se publica daqui (outro tipo, versão antiga, publicada sem link na conversa). */
  de: (a: ArquivoDoCopiloto) => SituacaoDoArquivo | null
  pedir: (a: ArquivoDoCopiloto, nova: boolean) => void
  verLink: (endereco: string) => void
  /** O Copiloto está trabalhando ou espera uma decisão: o pedido entraria na fila ou viraria resposta dela. */
  ocupada: boolean
  /** 28/12: a conversa dos arquivos, para a publicação manual (`publicacaoManual.ts`). Sem ela, vale só o pedido ao Copiloto. */
  conversaId?: string
}

const EH_PAGINA = /\.html?$/i
const ehPagina = (a: Pick<ArquivoDoCopiloto, 'nome' | 'tipo'>) => /^text\/html\b/i.test(a.tipo) || EH_PAGINA.test(a.nome)

/** O servidor recusa a página sem formulário ou sem estes três campos. */
export const temCadastro = (html: string): boolean =>
  /<form[\s>]/i.test(html) && ['nome', 'telefone', 'aceite'].every((c) => new RegExp(`data-oryon-campo\\s*=\\s*["']?${c}(?![\\w-])`, 'i').test(html))

const FOI_PUBLICADA = /^\s*publicar\b.{0,40}\bp[áa]gina\b/i

/** As publicações que deram certo, com o turno e o endereço que a resposta trouxe (nulo: não trouxe). */
function publicacoes(turnos: readonly TurnoNaTela[]): Array<{ turno: number; endereco: string | null }> {
  return turnos.flatMap((t, turno) => {
    const feita = t.aprovacoes.some((a) => a.estado === 'aprovada' && !a.naoFeita && a.resultado?.some((r) => r.desfecho === 'feita' && FOI_PUBLICADA.test(r.acao)))
    if (!feita) return []
    const [endereco = null] = enderecosNoTexto(separarResposta(t).resposta.map((m) => m.texto).join('\n'))
    return [{ turno, endereco }]
  })
}

/**
 * A situação do arquivo pelo que a conversa conta. A aprovação não diz qual arquivo foi publicado: com mais de uma página
 * na conversa não dá para saber, e o botão continua Publicar (o Copiloto confere as que já estão no ar).
 */
export function situacaoDoArquivo(turnos: readonly TurnoNaTela[], a: ArquivoDoCopiloto): SituacaoDoArquivo | null {
  if (!ehPagina(a) || a.guardado === false) return null
  const paginas = turnos.flatMap((t, turno) => t.arquivos.filter(ehPagina).map((x) => ({ ...x, turno })))
  const versoes = paginas.filter((x) => x.nome === a.nome)
  const ultima = versoes[versoes.length - 1]
  if (ultima?.id !== a.id) return null
  if (new Set(paginas.map((x) => x.nome)).size > 1) return { fase: 'publicar' }
  const feitas = publicacoes(turnos)
  const doArquivo = feitas.filter((p) => p.turno >= ultima.turno).pop()
  if (doArquivo) return doArquivo.endereco ? { fase: 'no_ar', endereco: doArquivo.endereco } : null
  return { fase: feitas.length ? 'nova' : 'publicar' }
}

/** O nome vem do modelo: só entra no pedido quando é um nome de arquivo comum. */
const NOME_COMUM = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,79}$/u
export function pedidoDePublicar(nome: string, nova: boolean): string {
  const qual = NOME_COMUM.test(nome) ? ` ${nome}` : ''
  return nova ? `Publique a versão nova da página${qual}, no mesmo link.` : `Pode publicar a página${qual}.`
}

/** Lê a página (do cache da conversa) só quando há o que publicar. */
export function useSituacaoDaPagina(a: ArquivoDoCopiloto, publicacao?: Publicacao, obter?: (id: string) => Promise<Blob>): SituacaoDoArquivo | null {
  const situacao = publicacao?.de(a) ?? null
  const [comCadastro, setComCadastro] = useState<string | null>(null)
  const olhar = situacao !== null && situacao.fase !== 'no_ar'
  useEffect(() => {
    if (!olhar || !obter) return
    let vale = true
    obter(a.id).then((b) => b.text()).then((html) => { if (vale && temCadastro(html)) setComCadastro(a.id) }, () => {})
    return () => { vale = false }
  }, [a.id, obter, olhar])
  return olhar && comCadastro !== a.id ? null : situacao
}

/** 28/12: o pedido que o painel de publicar deixa na caixa quando falta o formulário (a pessoa confere e envia). */
export const PEDIDO_DE_CADASTRO = 'Inclua na página um formulário de cadastro com nome, telefone e aceite, para eu poder publicar.'

/**
 * Põe um texto na caixa de pedido, sem enviar. Sai o evento `copiloto:preencher`, e a conversa (que cuida da caixa)
 * escreve o texto nela e leva o foco para lá; o que a pessoa já tinha escrito fica.
 */
export function porNoCampoDePedido(texto: string): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('copiloto:preencher', { detail: { texto } }))
  // O painel e a folha, ao sair, podem devolver o foco a quem os abriu: a caixa fica com ele.
  window.setTimeout(() => {
    if (typeof document === 'undefined') return
    const campo = document.getElementById('copiloto-pedido')
    if (!(campo instanceof HTMLTextAreaElement) || campo.disabled || document.activeElement === campo) return
    campo.focus()
    campo.setSelectionRange(campo.value.length, campo.value.length)
  }, 360)
}
