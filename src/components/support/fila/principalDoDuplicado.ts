import type { ItemDaFila } from '@/types/support'

/** De onde vem a escolha: a empresa dos chamados que vão ser encerrados e quais são eles (não podem ser o principal). */
export interface EscolhaDoPrincipal { tenantId: string; tenantNome: string; excluir: string[] }

/** Quem pode ser o principal: chamado da empresa (SUP), outro, ainda em aberto (o backend confere de novo). */
export function candidatosAPrincipal(itens: ItemDaFila[], excluir: string[], busca = ''): ItemDaFila[] {
  const termo = busca.trim().toLowerCase()
  return itens.filter((x) => x.kind === 'sup' && x.status !== 'resolved' && x.status !== 'closed' && !excluir.includes(x.id))
    .filter((x) => !termo || x.numero.toLowerCase().includes(termo) || x.descricao.toLowerCase().includes(termo))
}
