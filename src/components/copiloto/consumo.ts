// ─── Consumo visível (onda 3, §5) ────────────────────────────────────────────
//
// O que a franquia gasta, sempre em porcentagem (nunca em dinheiro): por pedido, no fim do turno; antes de enviar um
// pedido caro, quando o típico pesa no que resta; e, para a gestão, o uso do mês por pessoa e por tipo. Os formatos do
// gateway ficam só aqui: o que vier fora deles vira nulo, e a tela não mostra número inventado.

import { useCallback, useEffect, useState } from 'react'
import { copilotoApi, type EstadoDaFranquia, type NivelDaConversa } from './api'

/** O consumo de um pedido (`fim_turno.consumo`), com uma casa decimal. */
export interface ConsumoDoPedido {
  pctDoTurno: number
  usadoPct: number
  /** false: o pedido falhou por conta da plataforma e não foi cobrado. */
  cobrado: boolean
}

export type TipoDoUso = 'pergunta' | 'analise' | 'entrega' | 'configuracao'
/** `GET /copiloto/franquia/uso` (só a gestão). */
export interface UsoDaEquipe {
  mes: string
  porPessoa: Array<{ userId: string; voce: boolean; pct: number; pedidos: number }>
  porTipo: Array<{ tipo: TipoDoUso; pct: number; pedidos: number }>
}

const ehNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const TIPOS_DO_USO = new Set<string>(['pergunta', 'analise', 'entrega', 'configuracao'])

export function lerConsumo(v: unknown): ConsumoDoPedido | null {
  const c = (v ?? null) as Record<string, unknown> | null
  if (!c || typeof c !== 'object' || !ehNumero(c.pctDoTurno) || !ehNumero(c.usadoPct) || typeof c.cobrado !== 'boolean') return null
  return { pctDoTurno: c.pctDoTurno, usadoPct: c.usadoPct, cobrado: c.cobrado }
}

export function lerUsoDaEquipe(v: unknown): UsoDaEquipe | null {
  const u = (v ?? {}) as Record<string, unknown>
  if (typeof u.mes !== 'string' || !Array.isArray(u.porPessoa) || !Array.isArray(u.porTipo)) return null
  const pessoas = u.porPessoa.filter((p): p is UsoDaEquipe['porPessoa'][number] => {
    const x = (p ?? {}) as Record<string, unknown>
    return typeof x.userId === 'string' && typeof x.voce === 'boolean' && ehNumero(x.pct) && ehNumero(x.pedidos)
  })
  const tipos = u.porTipo.filter((t): t is UsoDaEquipe['porTipo'][number] => {
    const x = (t ?? {}) as Record<string, unknown>
    return TIPOS_DO_USO.has(x.tipo as string) && ehNumero(x.pct) && ehNumero(x.pedidos)
  })
  return { mes: u.mes, porPessoa: pessoas, porTipo: tipos }
}

/** "0,7%", "12%"; abaixo de 0,1%, "menos de 0,1%". */
export function pctLegivel(pct: number): string {
  if (pct < 0.1) return 'menos de 0,1%'
  return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

/** A linha discreta debaixo da resposta; nula quando o pedido não foi cobrado. */
export const textoDoConsumo = (c: ConsumoDoPedido | null | undefined): string | null =>
  c?.cobrado ? `Este pedido usou ${pctLegivel(c.pctDoTurno)} da franquia do mês` : null

/** Reserva do limite do aviso, quando a franquia não traz o `avisoPct` do gateway. */
const AVISO_PCT_RESERVA = 5

/**
 * Antes de enviar no Avançado ou com "Análise aprofundada": "Pedidos assim costumam usar cerca de 1,3% da franquia;
 * restam 4%." Só quando o típico de uma análise passa do `avisoPct` (5%, na falta) do que resta.
 */
export function avisoAntesDeEnviar(f: EstadoDaFranquia | null, nivel: NivelDaConversa, profunda: boolean): string | null {
  if (!f || (nivel !== 'avancado' && !profunda)) return null
  const tipico = f.tipicoPct?.analise
  const resta = f.restantePct
  if (!ehNumero(tipico) || !ehNumero(resta) || tipico <= (resta * (ehNumero(f.avisoPct) ? f.avisoPct : AVISO_PCT_RESERVA)) / 100) return null
  return `Pedidos assim costumam usar cerca de ${pctLegivel(tipico)} da franquia; restam ${pctLegivel(resta)}.`
}

/** A franquia do mês, relida a cada minuto e quando `releitura` muda (o fim de um pedido). */
export function useFranquia(releitura = 0): EstadoDaFranquia | null {
  const [f, setF] = useState<EstadoDaFranquia | null>(null)
  const ler = useCallback((vivo: () => boolean) => copilotoApi.franquia().then((x) => { if (vivo()) setF(x) }).catch(() => undefined), [])
  useEffect(() => {
    let ativo = true
    void ler(() => ativo)
    const t = setInterval(() => void ler(() => ativo), 60_000)
    return () => { ativo = false; clearInterval(t) }
  }, [ler, releitura])
  return f
}
