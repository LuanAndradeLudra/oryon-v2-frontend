import type { EvidenciasDoChamado } from '@/types/support'

/** Um grupo de motivos (backend: `support/dominio/motivos-do-pico.ts`). */
export interface GrupoDoPico { motivo: string; rotulo: string; contagem: number; conversas: number; esperado: boolean }
/** Um turno da janela, já mascarado no backend. */
export interface TurnoDoPico {
  traceId: string; conversationId: string | null; em: string; desfecho: string; encaminhou: boolean
  ferramentas: Array<{ nome: string; ok: boolean }>; contato: string | null; ia: string | null; motivo: string
}

/** O sinal da ocorrência de pico na evidência (coletor "anomalia"), ou null se não é pico ou é anterior ao ORY-135. */
export function picoDaEvidencia(e: EvidenciasDoChamado | null): { tipo: 'encaminhamento' | 'falha'; motivos: GrupoDoPico[]; turnos: TurnoDoPico[] } | null {
  const sinal = e?.evidencias.find((x) => x.coletor === 'anomalia' && x.secoes)
  const s = sinal?.secoes as { padrao?: { regra?: string; motivo?: string }; motivos?: GrupoDoPico[]; amostra?: TurnoDoPico[] } | undefined
  if (!s?.padrao?.regra?.startsWith('pico') || !Array.isArray(s.motivos)) return null
  return { tipo: s.padrao.motivo === 'falha' ? 'falha' : 'encaminhamento', motivos: s.motivos, turnos: Array.isArray(s.amostra) ? s.amostra : [] }
}

