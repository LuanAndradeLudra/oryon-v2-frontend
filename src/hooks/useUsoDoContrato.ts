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

let estado: Estado = { tenantId: null, uso: null, carregando: false, erro: false, em: 0 }
const assinantes = new Set<() => void>()

function emitir() {
  for (const fn of assinantes) fn()
}

async function carregar(tenantId: string) {
  estado = { tenantId, uso: estado.tenantId === tenantId ? estado.uso : null, carregando: true, erro: false, em: estado.em }
  emitir()
  try {
    const uso = await billingApi.getUsoDoContrato()
    if (estado.tenantId !== tenantId) return // trocou de conta no meio
    estado = { tenantId, uso, carregando: false, erro: false, em: Date.now() }
  } catch {
    if (estado.tenantId !== tenantId) return
    // Sem dado: mantém o último que houver; a tela mostra "indisponível".
    estado = { ...estado, carregando: false, erro: true, em: Date.now() }
  }
  emitir()
}

/** Zera o store (usado nos testes; o logout zera só o billingLinks, e o store é por conta). */
export function resetUsoDoContrato() {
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

export function useUsoDoContrato(): UsoDoContratoResultado {
  const { user, featureFlags } = useAuth()
  const tenantId = user?.tenantId ?? null
  const ativo = !!tenantId && cobrancaOcultaPara(featureFlags) && isOwnerTier(user?.role)
  const [, renderizar] = useState(0)

  useEffect(() => {
    if (!ativo || !tenantId) return
    const r = () => renderizar((n) => n + 1)
    assinantes.add(r)
    const outraConta = estado.tenantId !== tenantId
    const velho = Date.now() - estado.em >= FRESCO_MS
    if (!estado.carregando && (outraConta || velho)) void carregar(tenantId)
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
