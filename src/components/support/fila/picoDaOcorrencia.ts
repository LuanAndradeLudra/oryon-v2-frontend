import type { EvidenciasDoChamado } from '@/types/support'

/** Um grupo de motivos (backend: `support/dominio/motivos-do-pico.ts`). */
export interface GrupoDoPico { motivo: string; rotulo: string; contagem: number; conversas: number; esperado: boolean }
/** As contagens da janela: só números — a evidência não guarda texto do contato nem da IA (revisão de 01/12). */
export interface ContagensDoPico { total: number; conversas: number }

/**
 * O sinal da ocorrência de pico na evidência (coletor "anomalia"), ou null se não é pico ou é anterior ao ORY-135.
 * Só os motivos agrupados e as contagens: a amostra com as falas (evidência antiga) não é lida.
 */
export function picoDaEvidencia(e: EvidenciasDoChamado | null): { tipo: 'encaminhamento' | 'falha'; motivos: GrupoDoPico[]; turnos: ContagensDoPico | null } | null {
  const sinal = e?.evidencias.find((x) => x.coletor === 'anomalia' && x.secoes)
  const s = sinal?.secoes as { padrao?: { regra?: string; motivo?: string }; motivos?: GrupoDoPico[]; turnos?: Partial<ContagensDoPico> } | undefined
  if (!s?.padrao?.regra?.startsWith('pico') || !Array.isArray(s.motivos)) return null
  const t = s.turnos
  const turnos = t && typeof t.total === 'number' && typeof t.conversas === 'number' ? { total: t.total, conversas: t.conversas } : null
  return { tipo: s.padrao.motivo === 'falha' ? 'falha' : 'encaminhamento', motivos: s.motivos, turnos }
}

