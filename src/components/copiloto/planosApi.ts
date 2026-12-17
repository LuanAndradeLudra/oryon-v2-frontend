// ─── O plano de mudança no backend (onda 6, §3.5) ────────────────────────────
//
// `GET` e `PATCH /copiloto/planos/:id`, pela sessão da pessoa (o mesmo `api` das Configurações). Só planos da própria
// pessoa, na empresa dela: o de outra é 404. Editar leva a versão que a pessoa viu; versão velha é 409.

import { api } from '@/services/api'
import { lerPlano, type PlanoNaTela } from './planos'

export const planosApi = {
  ler: async (id: string): Promise<PlanoNaTela> => {
    const { data } = await api.get<unknown>(`/copiloto/planos/${id}`)
    const plano = lerPlano(data)
    if (!plano) throw new Error('plano_torto')
    return plano
  },
  /** `versao`: a que a pessoa viu; o backend recusa (409) se o plano mudou. */
  editar: async (id: string, corpo: { versao: number; marcar?: string[]; desmarcar?: string[] }): Promise<PlanoNaTela> => {
    const { data } = await api.patch<unknown>(`/copiloto/planos/${id}`, corpo)
    const plano = lerPlano(data)
    if (!plano) throw new Error('plano_torto')
    return plano
  },
}
