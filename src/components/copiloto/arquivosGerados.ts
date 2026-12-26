// ─── Arquivos que o Copiloto gerou: qual visualizador, cache do blob e download ─
//
// Contrato MARCA-E-RELATORIOS, Frente 1. O cartão do arquivo abre na mesma folha dos artefatos:
// PDF num iframe com URL de blob (o visualizador do navegador), HTML num iframe isolado (srcdoc,
// sandbox só com scripts, sem acesso à sessão), imagem num <img> e texto (md, txt) como texto da
// conversa. Os demais tipos só baixam.

import type { TurnoNaTela } from './estado'
import type { NomeDoIcone } from './IconesDoCopiloto'

/** O arquivo como chega no evento `arquivo` do gateway ({ id, mime, nome, tamanho }; o mime vira `tipo`). */
export type ArquivoDoCopiloto = TurnoNaTela['arquivos'][number]

export type VisualizadorDoArquivo = 'pdf' | 'html' | 'imagem' | 'texto'

const POR_EXTENSAO: Record<string, string> = {
  pdf: 'application/pdf',
  html: 'text/html',
  htm: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  md: 'text/markdown',
  txt: 'text/plain',
}

/**
 * O visualizador e o mime com que o blob é aberto. O mime do evento `arquivo` manda; quando vem
 * vazio ou genérico (octet-stream), a extensão do nome decide. `null` = sem prévia, só Baixar.
 */
export function visualizadorDoArquivo(mime: string, nome: string): { tipo: VisualizadorDoArquivo; mime: string } | null {
  const bruto = mime.split(';')[0].trim().toLowerCase()
  const generico = !bruto || bruto === 'application/octet-stream'
  const efetivo = generico ? POR_EXTENSAO[nome.split('.').pop()?.toLowerCase() ?? ''] ?? '' : bruto
  if (efetivo === 'application/pdf') return { tipo: 'pdf', mime: efetivo }
  if (efetivo === 'text/html') return { tipo: 'html', mime: efetivo }
  if (efetivo.startsWith('image/')) return { tipo: 'imagem', mime: efetivo }
  if (efetivo === 'text/markdown' || efetivo === 'text/plain') return { tipo: 'texto', mime: efetivo }
  return null
}

export const GLIFO_DO_ARQUIVO: Record<VisualizadorDoArquivo | 'outro', NomeDoIcone> = { pdf: 'relatorio', html: 'plano', imagem: 'anexo', texto: 'relatorio', outro: 'planilha' }
export const NOME_DO_VISUALIZADOR: Record<VisualizadorDoArquivo, string> = { pdf: 'PDF', html: 'Página HTML', imagem: 'Imagem', texto: 'Texto' }

/**
 * Cache do blob por arquivo (um download por arquivo, mesmo abrindo e baixando várias vezes).
 * Guarda a promessa; se falhar, sai do cache para a próxima tentativa buscar de novo.
 */
export function cacheDeArquivos(baixar: (id: string) => Promise<Blob>) {
  const guardados = new Map<string, Promise<Blob>>()
  return {
    obter(id: string): Promise<Blob> {
      const ja = guardados.get(id)
      if (ja) return ja
      const p = baixar(id)
      guardados.set(id, p)
      p.catch(() => guardados.delete(id))
      return p
    },
  }
}

/** iPhone e iPad (o iPad novo se apresenta como Mac com toque): o iframe de PDF só mostra a 1ª página. */
export function ehIOS(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.click()
  URL.revokeObjectURL(url)
}
