// ─── A miniatura do arquivo anexado (26/12) ──────────────────────────────────
//
// Todo anexo aparece no chat como uma miniatura, na caixa de pedido e no balão do pedido enviado: a imagem, a primeira
// página do PDF, as primeiras linhas do texto ou da planilha em CSV; os outros (planilha do Excel, documento) ganham a
// ficha do tipo, com o nome. A miniatura é feita aqui, na hora de anexar, e fica só na memória desta tela: o anexo pode
// ter dado de paciente, e nada dele é guardado no navegador (a mesma regra de `interface/guardado.ts`). Recarregou a
// página, fica a ficha do tipo.

import { useSyncExternalStore } from 'react'

export type Miniatura = { tipo: 'imagem'; url: string } | { tipo: 'texto'; linhas: string[] }

const MAIOR_LADO = 360
const MAX_NA_MEMORIA = 60
const LINHAS = 18
const COLUNAS = 46
/** O começo do arquivo de texto que vira miniatura. */
const TRECHO_BYTES = 4096

const feitas = new Map<string, Miniatura>()
/** A chave do anexo na caixa (antes de o gateway dar o id) e o id que ele ganhou. */
const idDaChave = new Map<string, string>()
const ouvintes = new Set<() => void>()

function guardar(chave: string, m: Miniatura): void {
  for (const k of [chave, idDaChave.get(chave)]) {
    if (!k) continue
    feitas.delete(k)
    feitas.set(k, m)
  }
  while (feitas.size > MAX_NA_MEMORIA) feitas.delete(feitas.keys().next().value as string)
  ouvintes.forEach((f) => f())
}

async function daImagem(arquivo: File): Promise<Miniatura | null> {
  if (typeof createImageBitmap !== 'function') return null
  const bmp = await createImageBitmap(arquivo)
  const k = Math.min(1, MAIOR_LADO / Math.max(bmp.width, bmp.height))
  const tela = document.createElement('canvas')
  tela.width = Math.max(1, Math.round(bmp.width * k))
  tela.height = Math.max(1, Math.round(bmp.height * k))
  tela.getContext('2d')?.drawImage(bmp, 0, 0, tela.width, tela.height)
  bmp.close()
  return { tipo: 'imagem', url: tela.toDataURL('image/jpeg', 0.8) }
}

async function doPdf(arquivo: File): Promise<Miniatura | null> {
  const url = await (await import('@/lib/renderPdfThumbnail')).renderPdfThumbnail(arquivo)
  return url ? { tipo: 'imagem', url } : null
}

async function doTexto(arquivo: File): Promise<Miniatura | null> {
  const linhas = (await arquivo.slice(0, TRECHO_BYTES).text()).replace(/\r/g, '').split('\n').slice(0, LINHAS).map((l) => l.replace(/\t/g, '  ').slice(0, COLUNAS))
  return linhas.some((l) => l.trim()) ? { tipo: 'texto', linhas } : null
}

/** Faz a miniatura sem segurar o envio. `chave`: a do anexo na caixa. O que não tem como virar miniatura fica com a ficha do tipo. */
export function fazerMiniatura(chave: string, arquivo: File): void {
  feitas.delete(chave)
  idDaChave.delete(chave)
  const ext = arquivo.name.toLowerCase().split('.').pop() ?? ''
  const fazer = ['png', 'jpg', 'jpeg', 'webp'].includes(ext) ? daImagem : ext === 'pdf' ? doPdf : ['csv', 'txt'].includes(ext) ? doTexto : null
  if (!fazer) return
  void fazer(arquivo).then((m) => { if (m) guardar(chave, m) }).catch(() => undefined)
}

/** O gateway deu o id: o balão do pedido enviado acha a miniatura por ele. */
export function ligarAoId(chave: string, id: string): void {
  if (!id) return
  idDaChave.set(chave, id)
  const m = feitas.get(chave)
  if (m) guardar(chave, m)
}

/** O anexo saiu da caixa antes de ser enviado. */
export function esquecerMiniatura(chave: string): void {
  const id = idDaChave.get(chave)
  feitas.delete(chave)
  if (id) feitas.delete(id)
  idDaChave.delete(chave)
}

const ouvir = (f: () => void): (() => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
/** A miniatura de um anexo, pela chave da caixa ou pelo id; nula enquanto não há (ou quando o tipo não tem). */
export const useMiniatura = (chave: string): Miniatura | null => useSyncExternalStore(ouvir, () => feitas.get(chave) ?? null, () => null)
