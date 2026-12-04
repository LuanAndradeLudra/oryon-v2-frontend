// ─── Anexos na caixa de pedido (fase 11 da auditoria de UI) ──────────────────
//
// A mesma regra do gateway (gateway/anexos.ts): planilha, PDF, imagem e documento, até 10 MB, até 5
// por pedido. Conferir aqui evita mandar à toa; o gateway confere de novo.

import { File as IconeDeArquivo, FileImage, FileSpreadsheet, FileText, type LucideIcon } from 'lucide-react'

export interface AnexoNaCaixa {
  /** Chave local (o id do gateway só existe depois do envio). */
  chave: string
  nome: string
  tamanho: number
  estado: 'subindo' | 'pronto' | 'erro'
  id?: string
  erro?: string
}

export const ANEXOS_POR_PEDIDO = 5
export const ANEXO_MAX_BYTES = 10 * 1024 * 1024
export const ACEITOS = '.csv,.txt,.pdf,.xlsx,.xls,.docx,.png,.jpg,.jpeg,.webp'
const EXTENSOES = ACEITOS.split(',').map((e) => e.slice(1))

const ext = (nome: string) => nome.toLowerCase().split('.').pop() ?? ''

/** O motivo de recusar o arquivo, ou null se pode ir. */
export function problemaDoArquivo(nome: string, tamanho: number): string | null {
  if (!EXTENSOES.includes(ext(nome))) return 'Tipo não aceito (use planilha, PDF, imagem ou documento)'
  if (tamanho <= 0) return 'Arquivo vazio'
  if (tamanho > ANEXO_MAX_BYTES) return 'Passa de 10 MB'
  return null
}

export function iconeDoArquivo(nome: string): { Icone: LucideIcon; cor: string } {
  const e = ext(nome)
  if (['csv', 'xlsx', 'xls'].includes(e)) return { Icone: FileSpreadsheet, cor: '#4ADE80' }
  if (e === 'pdf') return { Icone: FileText, cor: '#F87171' }
  if (['png', 'jpg', 'jpeg', 'webp'].includes(e)) return { Icone: FileImage, cor: '#60A5FA' }
  if (['docx', 'txt'].includes(e)) return { Icone: FileText, cor: '#93C5FD' }
  return { Icone: IconeDeArquivo, cor: 'currentColor' }
}

export const tamanhoLegivel = (b: number) => (b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

/** Decisão de 02/12: anexo liberado com este aviso na tela. */
export const AVISO_DOS_ANEXOS = 'O arquivo pode ter dados de pacientes. Ele vai para o Copiloto (processado pela Anthropic) e é apagado junto com a conversa, em até 90 dias sem uso.'
