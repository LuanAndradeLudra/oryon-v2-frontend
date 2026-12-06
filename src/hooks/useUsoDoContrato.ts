// ─── useUsoDoContrato (ORY-84) ────────────────────────────────────────────────
// Contrato fechado FORA dos créditos de IA (mensagens ou interações) e o uso do
// mês. Só existe para contas com `FF_OCULTAR_COBRANCA` (cobrança fora do Oryon)
// e só o dono vê (o endpoint é de business_admin). Para todas as outras contas
// este hook NÃO faz requisição e devolve "sem contrato": o app segue no caminho
// dos créditos de hoje.
//
// Store em escopo de módulo, como o useBilling: menu lateral, topo, menu de
// configurações e a tela usam o mesmo fetch. O dado é guardado por conta
// (tenantId), então trocar de conta nunca mostra o contrato da anterior.

import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { cobrancaOcultaPara } from '@/config/featureFlags'
import { isOwnerTier } from '@/lib/roleHelpers'
import { definirContratoForaDosCreditos } from '@/lib/billingLinks'
import { billingApi } from '@/services/billingApi'
import type { ContratoForaDosCreditos, UsoDoContrato } from '@/services/billingApi'

interface Estado {
  tenantId: string | null
  uso: UsoDoContrato | null
  carregando: boolean
  erro: boolean
  em: number
}

/** O backend guarda por 10 min; aqui basta recarregar ao montar depois de 5 min. */
const FRESCO_MS = 5 * 60 * 1000
/** Depois de uma falha, tenta de novo bem antes dos 5 min. */
export const RETENTAR_APOS_ERRO_MS = 30 * 1000
let retentativa: ReturnType<typeof setTimeout> | null = null

let estado: Estado = { tenantId: null, uso: null, carregando: false, erro: false, em: 0 }
const assinantes = new Set<() => void>()

function emitir() {
  for (const fn of assinantes) fn()
}

function cancelarRetentativa() {
  if (retentativa) clearTimeout(retentativa)
  retentativa = null
}

async function carregar(tenantId: string) {
  cancelarRetentativa()
  const mesmaConta = estado.tenantId === tenantId
  // Na mesma conta, a falha anterior vale até a resposta nova: a tela que mostra o
  // "não foi possível carregar" (falhouSemContrato) não some a cada nova tentativa.
  estado = { tenantId, uso: mesmaConta ? estado.uso : null, carregando: true, erro: mesmaConta && estado.erro, em: mesmaConta ? estado.em : 0 }
  emitir()
  try {
    const uso = await billingApi.getUsoDoContrato()
    // Trocou de conta (ou saiu) no meio: a resposta é da conta anterior.
    if (estado.tenantId !== tenantId) return
    estado = { tenantId, uso, carregando: false, erro: false, em: Date.now() }
  } catch {
    if (estado.tenantId !== tenantId) return
    // Sem dado: mantém o último que houver; a tela mostra "indisponível". Uma
    // falha não vale como "sem contrato" por 5 min: tenta de novo em 30 s
    // (enquanto alguém usa o dado) e, ao montar, já conta como velho.
    estado = { ...estado, carregando: false, erro: true, em: Date.now() - FRESCO_MS + RETENTAR_APOS_ERRO_MS }
    retentativa = setTimeout(() => {
      retentativa = null
      if (estado.tenantId === tenantId && estado.erro && !estado.carregando && assinantes.size > 0) void carregar(tenantId)
    }, RETENTAR_APOS_ERRO_MS)
  }
  emitir()
}

/** Zera o store: no logout (AuthContext) e nos testes. Resposta em voo da conta anterior é descartada. */
export function resetUsoDoContrato() {
  cancelarRetentativa()
  estado = { tenantId: null, uso: null, carregando: false, erro: false, em: 0 }
  definirContratoForaDosCreditos(false)
  emitir()
}

export interface UsoDoContratoResultado {
  /** O contrato da conta, ou null (conta comum, ou ainda carregando). */
  contrato: ContratoForaDosCreditos | null
  uso: UsoDoContrato | null
  carregando: boolean
  erro: boolean
  /** O hook está ativo para esta conta (flag de cobrança oculta + dono). */
  ativo: boolean
}

/**
 * Revisão de 02/12 — a carga do contrato falhou e não há contrato guardado: não dá para
 * saber se a conta tem contrato. A tela de cobrança não manda para "Minha conta"; mostra o
 * contrato com o aviso de "não foi possível carregar" (o hook tenta de novo em 30 s).
 */
export function falhouSemContrato(r: Pick<UsoDoContratoResultado, 'ativo' | 'erro' | 'contrato'>): boolean {
  return r.ativo && r.erro && !r.contrato
}

/**
 * A guarda da URL /settings/billing (ORY-84 + revisão de 02/12):
 *  • carga falhou sem contrato guardado → abre a tela do contrato (com o aviso), se a tela
 *    de cobrança existe para quem vê (`telaDoContratoLigada`);
 *  • ainda carregando → espera, em vez de redirecionar antes da hora;
 *  • senão, como hoje: abre se a tela está ligada para a conta (`telaLigada`).
 */
export function guardaDaCobranca(
  r: Pick<UsoDoContratoResultado, 'ativo' | 'carregando' | 'erro' | 'contrato'>,
  { telaLigada, telaDoContratoLigada }: { telaLigada: boolean; telaDoContratoLigada: boolean },
): 'esperar' | 'abrir' | 'sair' {
  if (falhouSemContrato(r)) return telaDoContratoLigada ? 'abrir' : 'sair'
  if (r.ativo && r.carregando) return 'esperar'
  return telaLigada ? 'abrir' : 'sair'
}

export function useUsoDoContrato(): UsoDoContratoResultado {
  const { user, featureFlags } = useAuth()
  const tenantId = user?.tenantId ?? null
  const ativo = !!tenantId && cobrancaOcultaPara(featureFlags) && isOwnerTier(user?.role)
  const [, renderizar] = useState(0)

  useEffect(() => {
    if (!ativo || !tenantId) return
    const r = () => renderizar((n) => n + 1)
    assinantes.add(r)
    // Outra conta carrega mesmo com um pedido em voo: esse pedido é da conta
    // anterior (troca de sessão) e a resposta dele é descartada.
    const outraConta = estado.tenantId !== tenantId
    const velho = Date.now() - estado.em >= FRESCO_MS
    if (outraConta || (!estado.carregando && velho)) void carregar(tenantId)
    return () => {
      assinantes.delete(r)
    }
  }, [ativo, tenantId])

  if (!ativo) {
    // Conta comum: nada carregado, nada alterado. É o caminho de hoje.
    return { contrato: null, uso: null, carregando: false, erro: false, ativo }
  }
  const daConta = estado.tenantId === tenantId
  const contrato = daConta ? (estado.uso?.contrato ?? null) : null
  // Como o AuthProvider faz com a flag: no render, para os links de cobrança
  // (billingLinks) deste mesmo render já saberem que a tela existe.
  definirContratoForaDosCreditos(!!contrato)
  return {
    contrato,
    uso: daConta ? estado.uso : null,
    // Ainda sem resposta para esta conta conta como carregando: a guarda da URL
    // de cobrança espera em vez de redirecionar antes da hora.
    carregando: daConta ? estado.carregando || (!estado.uso && !estado.erro) : true,
    erro: daConta ? estado.erro : false,
    ativo,
  }
}
