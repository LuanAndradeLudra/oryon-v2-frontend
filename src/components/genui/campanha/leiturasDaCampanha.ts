// As leituras REAIS da campanha montada pelo Copiloto (só leitura) e o rascunho. Nada aqui grava,
// exceto `salvarRascunho`, que só é chamado pelo clique da pessoa em "Salvar como rascunho" e cria a
// campanha como RASCUNHO (sem `scheduledAt`: não agenda nem dispara).

import { campaignsApi, contactsApi, templatesApi } from '@/services/api'
import { regrasDaEmpresaApi } from '@/components/copiloto/regrasDaEmpresa'
import type { CampaignSegment, CampaignVariableMapping, Contact, WhatsAppTemplate } from '@/types'
import { mascararNome, mascararTelefone, proporHorario, type JanelaBloqueada } from '../regras'
import { variaveisDoModelo, type PublicoDoPedido, type QuandoDaCampanha, type VariavelDoModelo } from './pedidoDeCampanha'

const DIA = 86_400_000
const PAGINAS_MAX = 10

const statusDe = (e: unknown) => (e as { response?: { status?: number } })?.response?.status

export interface PublicoLido {
  /** O segmento que vai no rascunho (a lista exata, quando o filtro não existe na API). */
  segmento: CampaignSegment
  total: number
  /** Contatos que aceitam mensagens (a base de onde o público sai), quando lido. */
  base: number | null
  /** O teto da leitura foi atingido: o número é "pelo menos". */
  noTeto: boolean
  descricao: string
  chips: string[]
  amostra: Array<{ id: string; nome: string; telefone: string; detalhe: string | null }>
  /** O primeiro nome de quem está na amostra (para a prévia da mensagem). */
  primeiroNome: string | null
}

export type Leitura<T> = { ok: true; dado: T } | { ok: false; motivo: string; semPermissao: boolean }

async function lida<T>(p: () => Promise<T>, motivo: string): Promise<Leitura<T>> {
  try { return { ok: true, dado: await p() } } catch (e) {
    const sem = statusDe(e) === 401 || statusDe(e) === 403
    return { ok: false, motivo: sem ? 'Seu papel não pode ler isto.' : motivo, semPermissao: sem }
  }
}

const primeiro = (nome: string | null | undefined) => nome?.trim().split(/\s+/)[0] || null

/**
 * Quem aceita mensagens e não conversa há `dias` dias. O segmento da campanha não filtra por "último
 * contato", então a leitura vai pela lista de contatos do mais antigo para o mais recente (até 1.000) e
 * o rascunho leva a lista exata (segmento manual).
 */
async function lerSumidos(dias: number, agora: number): Promise<PublicoLido> {
  const vistos: Contact[] = []
  let base = 0
  let noTeto = false
  const corte = agora - dias * DIA
  for (let pagina = 1; pagina <= PAGINAS_MAX; pagina++) {
    const { data } = await contactsApi.list({ optIn: true, sortBy: 'lastContactedAt', sortDir: 'asc' }, pagina, 100)
    const lista = Array.isArray(data?.data) ? data.data : []
    base = data?.total ?? base
    vistos.push(...lista)
    const ultimo = lista[lista.length - 1]?.lastContactedAt
    if (lista.length < 100 || !ultimo || new Date(ultimo).getTime() > corte) break
    if (pagina === PAGINAS_MAX) noTeto = true
  }
  const lista = vistos.filter((c) => c.lastContactedAt && new Date(c.lastContactedAt).getTime() < corte)
  return {
    segmento: { type: 'manual', contactIds: lista.map((c) => c.id) },
    total: lista.length,
    base,
    noTeto,
    descricao: `quem aceita mensagens e não conversa há mais de ${dias} dias`,
    chips: ['Aceita mensagens', `Último contato há mais de ${dias} dias`],
    amostra: lista.slice(0, 4).map((c) => ({
      id: c.id, nome: mascararNome(c.displayName), telefone: mascararTelefone(c.waId),
      detalhe: `há ${Math.floor((agora - new Date(c.lastContactedAt!).getTime()) / DIA)} dias`,
    })),
    primeiroNome: primeiro(lista[0]?.displayName),
  }
}

async function lerSegmento(segmento: CampaignSegment, descricao: string, chips: string[]): Promise<PublicoLido> {
  const [contagem, amostra] = await Promise.all([
    campaignsApi.countSegment(segmento).then((r) => r.data.count),
    campaignsApi.previewSegment(segmento, 1, 4).then((r) => r.data.data ?? []),
  ])
  return {
    segmento, total: contagem, base: null, noTeto: false, descricao, chips,
    amostra: amostra.map((c) => ({ id: c.id, nome: mascararNome(c.displayName), telefone: mascararTelefone(c.waId), detalhe: c.stage })),
    primeiroNome: primeiro(amostra[0]?.displayName),
  }
}

export function lerPublico(p: PublicoDoPedido, agora = Date.now()): Promise<Leitura<PublicoLido>> {
  const motivo = 'Não foi possível ler os contatos agora.'
  if (p.tipo === 'sumidos') return lida(() => lerSumidos(p.dias, agora), motivo)
  if (p.tipo === 'filtro') {
    const segmento: CampaignSegment = {
      type: 'filter', filterOptIn: true,
      ...(p.etiquetas.length ? { filterTagIds: p.etiquetas.map((e) => e.id) } : {}),
      ...(p.etapas.length ? { filterStages: p.etapas.map((e) => e.key) } : {}),
    }
    const chips = ['Aceita mensagens', ...p.etiquetas.map((e) => `Etiqueta “${e.nome}”`), ...p.etapas.map((e) => `Etapa “${e.rotulo}”`)]
    return lida(() => lerSegmento(segmento, `quem aceita mensagens ${[p.etiquetas.length ? `e tem ${p.etiquetas.map((e) => `“${e.nome}”`).join(' ou ')}` : '', p.etapas.length ? `e está em ${p.etapas.map((e) => `“${e.rotulo}”`).join(' ou ')}` : ''].filter(Boolean).join(' ')}`, chips), motivo)
  }
  return lida(() => lerSegmento({ type: 'filter', filterOptIn: true }, 'todos os contatos que aceitam mensagens', ['Aceita mensagens']), motivo)
}

export const lerModelosAprovados = () => lida(
  () => templatesApi.list('APPROVED').then((r) => (Array.isArray(r.data) ? r.data : []).filter((t) => t.status === 'APPROVED')),
  'Não foi possível ler os modelos aprovados agora.',
)

export interface QuandoLido { pedidoEm: number; propostoEm: number; conflito: JanelaBloqueada | null; regras: number; janelas: JanelaBloqueada[]; conferido: boolean }

/** O horário proposto, conferido com as janelas sem disparo da empresa (sem as regras, diz que não conferiu). */
export async function lerQuando(q: QuandoDaCampanha, agora = Date.now()): Promise<QuandoLido> {
  const regras = await lida(() => regrasDaEmpresaApi.ler(), 'Não foi possível ler as regras de envio da empresa.')
  const janelas = regras.ok ? regras.dado.semDisparo : []
  return { ...proporHorario(q, janelas, agora), regras: janelas.length, janelas, conferido: regras.ok }
}

export interface PrevisaoLida { taxa: number; campanhas: number }

/** A taxa de resposta das últimas campanhas enviadas com entrega (sem nenhuma, não há previsão). */
export const lerPrevisao = () => lida(async (): Promise<PrevisaoLida | null> => {
  const { data } = await campaignsApi.list('sent')
  const comEntrega = (Array.isArray(data) ? data : []).filter((c) => c.stats && c.stats.delivered > 0).slice(0, 5)
  if (!comEntrega.length) return null
  return {
    taxa: comEntrega.reduce((t, c) => t + (c.stats.replied ?? 0), 0) / comEntrega.reduce((t, c) => t + c.stats.delivered, 0),
    campanhas: comEntrega.length,
  }
}, 'Não foi possível ler as campanhas já enviadas.')

// ─── O rascunho ──────────────────────────────────────────────────────────────

export interface DadosDoRascunho {
  nome: string
  modelo: Pick<WhatsAppTemplate, 'id' | 'body' | 'bodyVariables' | 'whatsappNumberId'> | null
  publico: PublicoLido | null
  /** O texto fixo das variáveis sem campo do contato (posição → texto). */
  literais: Record<number, string>
}

export type DtoDoRascunho = Parameters<typeof campaignsApi.create>[0] & { whatsappNumberId?: string }

/** O que falta para salvar (vazio = pode salvar). */
export function faltaParaRascunho(d: DadosDoRascunho): string[] {
  const falta: string[] = []
  if (!d.nome.trim()) falta.push('dar um nome')
  if (!d.publico || !d.publico.total) falta.push('um público com pelo menos um contato')
  if (!d.modelo) falta.push('escolher um modelo aprovado')
  else for (const v of variaveisDoModelo(d.modelo)) if (!v.campo && !(d.literais[v.posicao] ?? '').trim()) falta.push(`preencher “${v.nome}”`)
  return falta
}

/** Monta o pedido de criação do rascunho: SEM `scheduledAt` (rascunho não agenda nem dispara). */
export function montarRascunho(d: DadosDoRascunho): DtoDoRascunho | null {
  if (faltaParaRascunho(d).length || !d.modelo || !d.publico) return null
  const variableMappings: CampaignVariableMapping[] = variaveisDoModelo(d.modelo).map((v: VariavelDoModelo) => (v.campo
    ? { position: v.posicao, variableName: v.nome, source: 'contact_field', contactField: v.campo }
    : { position: v.posicao, variableName: v.nome, source: 'literal', literal: (d.literais[v.posicao] ?? '').trim() }))
  return {
    name: d.nome.trim().slice(0, 120),
    templateId: d.modelo.id,
    segment: d.publico.segmento,
    variableMappings,
    ...(d.modelo.whatsappNumberId ? { whatsappNumberId: d.modelo.whatsappNumberId } : {}),
  }
}

/** A única escrita desta prévia: cria a campanha como rascunho. Só pelo clique da pessoa. */
export async function salvarRascunho(dto: DtoDoRascunho) {
  const { data } = await campaignsApi.create(dto)
  return data
}
