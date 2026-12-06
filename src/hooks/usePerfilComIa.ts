import { useEffect, useState } from 'react'
import { api } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'

// ─── Perfil do contato com IA: opção da empresa (Política de Privacidade A2) ──
// `organizations.aiContactProfileEnabled`, desligado por padrão. O backend
// recusa a geração com 403 quando está desligado; aqui a tela só lê o valor
// para esconder o botão e explicar. Fonte: GET /settings/company (aberto a
// todos os papéis). Um valor por tenant, compartilhado entre o card do contato
// e Configurações › Perfil com IA — ligar lá vale aqui sem recarregar.

/** `null` enquanto não chegou (ou se a leitura falhou): a tela não oferece o botão. */
type Estado = { tenantId: string; ligado: boolean | null }

let atual: Estado | null = null
let pedido: { tenantId: string; promessa: Promise<void> } | null = null
const ouvintes = new Set<() => void>()

function publicar(tenantId: string, ligado: boolean | null) {
  atual = { tenantId, ligado }
  ouvintes.forEach((f) => f())
}

function carregar(tenantId: string) {
  if (atual?.tenantId === tenantId && atual.ligado !== null) return
  if (pedido?.tenantId === tenantId) return
  const promessa = api.get('/settings/company')
    .then((r) => publicar(tenantId, (r.data as { aiContactProfileEnabled?: unknown })?.aiContactProfileEnabled === true))
    .catch(() => publicar(tenantId, null))
    .finally(() => { if (pedido?.promessa === promessa) pedido = null })
  pedido = { tenantId, promessa }
}

/** Grava o valor conhecido (depois do PATCH em Configurações, ou de um 403 do backend). */
export function definirPerfilComIa(tenantId: string, ligado: boolean) {
  publicar(tenantId, ligado)
}

/** Só para testes: esquece o valor guardado entre um caso e outro. */
export function esquecerPerfilComIa() {
  atual = null
  pedido = null
}

export function usePerfilComIa(): { ligado: boolean | null; tenantId: string | null } {
  const { user } = useAuth()
  const tenantId = user?.tenantId ?? null
  const [, render] = useState(0)

  useEffect(() => {
    const ouvir = () => render((n) => n + 1)
    ouvintes.add(ouvir)
    return () => { ouvintes.delete(ouvir) }
  }, [])

  useEffect(() => {
    if (tenantId) carregar(tenantId)
  }, [tenantId])

  const ligado = tenantId && atual?.tenantId === tenantId ? atual.ligado : null
  return { ligado, tenantId }
}
