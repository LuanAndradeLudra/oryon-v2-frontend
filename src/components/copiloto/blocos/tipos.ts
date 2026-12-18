// ─── Os blocos visuais do chat: a cópia do contrato do gateway ────────────────
//
// O original é `src/copiloto/gateway/blocos/contrato.ts` do agent-server: mudou lá, muda aqui. O gateway valida,
// confere os números e manda os blocos no evento `mensagem`; a tela nunca desenha o JSON da cerca.

import type { Formato } from '../documentos'

export type { Formato }

export const TIPOS_DO_CHAT = ['numeros', 'barras', 'linha', 'comparativo', 'alerta', 'plano', 'fluxo', 'acoes', 'rosca', 'metas', 'mensagem', 'lista'] as const
export type TipoDoChat = (typeof TIPOS_DO_CHAT)[number]

/** Um valor, ou uma conta que a tela faz (`num` ÷ `den`, em porcentagem). */
export type Medida = { valor: number } | { num: number; den: number }
export type Sentido = 'sobe' | 'desce'

/** `rolante`: o período relativo do pedido ("30d"), só para o painel do Dashboard, que anda com o calendário. */
export interface Periodo { de: string; ate: string; rolante?: 'hoje' | '7d' | '30d' | '90d' | 'mes' | 'mes_anterior' }
export interface LeituraDeValor { metrica: string; periodo: Periodo; comparar?: true }
export interface LeituraDeSerie extends LeituraDeValor { por: 'dia' | 'semana' | 'mes' }
export interface LeituraDeDistribuicao { metrica: string; periodo: Periodo; por: 'dia_da_semana' | 'hora' | 'etapa' | 'unidade' }

export interface ItemDeNumeros {
  rotulo: string
  detalhe?: string
  formato: Formato
  /** Nulo: sem dado (o `detalhe` diz por quê). Ausente: vem da `leitura`, pela ponte. */
  medida?: Medida | null
  anterior?: Medida
  /** Para que lado o número melhora (a cor da variação). Ausente: neutra. */
  melhor?: Sentido
  fonte?: string
  leitura?: LeituraDeValor
}
export interface Estimativa { de: number; ate?: number; unidade: string; fonte?: string; conferida: boolean }

export type BlocoDoChat =
  | { tipo: 'numeros'; titulo?: string; sub?: string; itens: ItemDeNumeros[] }
  | { tipo: 'barras'; titulo: string; sub?: string; fonte?: string; formato: Formato; destaque?: number; itens?: Array<{ rotulo: string; medida: Medida }>; leitura?: LeituraDeDistribuicao }
  | { tipo: 'linha'; titulo: string; sub?: string; fonte?: string; formato: Formato; pontos?: Array<{ rotulo: string; valor: number | null }>; leitura?: LeituraDeSerie }
  | { tipo: 'comparativo'; titulo: string; sub?: string; colunas: [string, string]; fonte?: string; fonte2?: string; pares: Array<{ rotulo: string; formato: Formato; antes: Medida; depois: Medida; melhor?: Sentido }> }
  /** `semFonte` (alerta, plano e fluxo): o texto traz um número que a conversa não leu. */
  | { tipo: 'alerta'; nivel: 'atencao' | 'grave'; titulo: string; frase: string; abrir?: string; semFonte?: true }
  | { tipo: 'plano'; titulo: string; sub?: string; etapas: Array<{ quando?: string; titulo: string; linha?: string; agora?: true; estimativa?: Estimativa }>; semFonte?: true }
  | { tipo: 'fluxo'; titulo: string; nos: Array<{ id: string; rotulo: string; forma: 'inicio' | 'passo' | 'decisao' | 'fim' }>; ligacoes: Array<{ de: string; para: string; rotulo?: string }>; semFonte?: true }
  | { tipo: 'acoes'; itens: Array<{ rotulo: string; pedido: string }> }
  | { tipo: 'rosca'; titulo: string; sub?: string; fonte?: string; formato: Formato; itens: Array<{ rotulo: string; medida: Medida }> }
  | { tipo: 'metas'; titulo: string; sub?: string; fonte?: string; itens: Array<{ rotulo: string; formato: Formato; atual: Medida; meta: number; menor?: true }> }
  | { tipo: 'mensagem'; titulo: string; texto: string; nota?: string; semFonte?: true }
  | { tipo: 'lista'; titulo: string; sub?: string; itens: Array<{ rotulo: string; detalhe?: string; pedido?: string }>; semFonte?: true }
  /** O lugar de um desenho escrito (`desenhos.ts`). */
  | { tipo: 'desenho'; id: string }
export type BlocoDoTipo<T extends BlocoDoChat['tipo']> = Extract<BlocoDoChat, { tipo: T }>

/** Onde a cerca está no texto da mensagem e o que fazer com ela: desenhar, mostrar em texto com o aviso, ou sumir. */
export interface BlocoGravado {
  inicio: number
  fim: number
  estado: 'ok' | 'texto' | 'invalido'
  bloco?: BlocoDoChat
  /** Com `texto`: falso, um número não bateu com o que foi lido; verdadeiro, não deu para comparar (sem fonte). */
  semComparar?: boolean
}
/** Os motivos do gateway em que nada foi comparado. */
const SEM_COMPARAR = ['sem_fonte', 'fonte_desconhecida']

/** As telas que o alerta abre, com o nome do botão. */
export const TELA_DO_ALERTA: Readonly<Record<string, string>> = {
  '/dashboard': 'Abrir o Dashboard', '/campaigns': 'Abrir Campanhas', '/contacts': 'Abrir Contatos', '/pipelines': 'Abrir Funis', '/conversations': 'Abrir Conversas',
  '/agents': 'Abrir os Agentes IA', '/marketing': 'Abrir Marketing', '/automations': 'Abrir Automações', '/settings/numbers': 'Abrir as linhas de WhatsApp',
  '/settings/team': 'Abrir a Equipe', '/settings/tags': 'Abrir as Etiquetas',
}

/**
 * Os blocos do evento. O gateway já validou cada um; aqui só se confere o que quebraria o desenho: a posição dentro do
 * texto, em ordem, e um tipo que esta versão da tela conhece (o gateway pode ser mais novo que a aba aberta).
 */
export function lerBlocos(v: unknown, tamanho: number): BlocoGravado[] {
  if (!Array.isArray(v)) return []
  const out: BlocoGravado[] = []
  let de = 0
  for (const x of v as Array<(Partial<BlocoGravado> & { motivos?: unknown }) | null>) {
    if (!x || !Number.isInteger(x.inicio) || !Number.isInteger(x.fim) || x.inicio! < de || x.fim! <= x.inicio! || x.fim! > tamanho) continue
    const conhecido = (x.estado === 'ok' || x.estado === 'texto') && x.bloco && (x.bloco.tipo === 'desenho' || TIPOS_DO_CHAT.includes(x.bloco.tipo))
    const semComparar = x.estado === 'texto' && Array.isArray(x.motivos) && x.motivos.length > 0 && x.motivos.every((m) => SEM_COMPARAR.includes(String(m)))
    out.push(conhecido ? { inicio: x.inicio!, fim: x.fim!, estado: x.estado!, bloco: x.bloco, ...(semComparar ? { semComparar } : {}) } : { inicio: x.inicio!, fim: x.fim!, estado: 'invalido' })
    de = x.fim!
  }
  return out
}
