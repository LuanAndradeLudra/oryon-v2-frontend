// ─── Arquivar e desarquivar os seis cadastros (onda 5 do Copiloto, FER-19) ───
//
// Etiqueta, campo personalizado, setor, etapa do contato, etapa do funil e resposta pronta. O contrato (§8.2) descreve
// as rotas da API pública (`POST /v1/<cadastro>/:id/arquivar` e `/desarquivar`, `?incluirArquivados=true`). A tela fala
// com as rotas do app, que seguem o mesmo desenho sobre o caminho de cada lista; os caminhos ficam todos aqui.

import { api } from '@/services/api'
import { estaArquivado, type ComArquivo } from '@/lib/arquivados'

export type TipoDeCadastro = 'etiqueta' | 'campo' | 'setor' | 'etapa_do_contato' | 'etapa_do_funil' | 'resposta_pronta'

/** Quem se arquiva: o `id`, a `key` (campo) e, na etapa do funil, o funil dela. */
export interface AlvoDoCadastro {
  id: string
  /** Só na etapa do funil. */
  funilId?: string
}

/** O caminho da lista e do cadastro de cada tipo. */
const CAMINHOS: Record<TipoDeCadastro, { lista: (a: Pick<AlvoDoCadastro, 'funilId'>) => string; um: (a: AlvoDoCadastro) => string }> = {
  etiqueta: { lista: () => '/tags', um: (a) => `/tags/${a.id}` },
  campo: { lista: () => '/settings/custom-fields', um: (a) => `/settings/custom-fields/${a.id}` },
  setor: { lista: () => '/departments', um: (a) => `/departments/${a.id}` },
  etapa_do_contato: { lista: () => '/settings/stages', um: (a) => `/settings/stages/${a.id}` },
  etapa_do_funil: { lista: (a) => `/settings/pipelines/${a.funilId}/stages`, um: (a) => `/settings/pipelines/${a.funilId}/stages/${a.id}` },
  resposta_pronta: { lista: () => '/canned-responses', um: (a) => `/canned-responses/${a.id}` },
}

/** Como a tela fala de cada um, no singular, e o que muda ao arquivar (o texto vai ao aviso). */
export const TEXTOS_DO_CADASTRO: Record<TipoDeCadastro, { nome: string; feminino: boolean; oQueMuda: string }> = {
  etiqueta: { nome: 'etiqueta', feminino: true, oQueMuda: 'Ela sai das listas para etiquetar. Quem já tem a etiqueta continua com ela.' },
  campo: { nome: 'campo', feminino: false, oQueMuda: 'Ele sai dos formulários novos. Os dados já salvos nos contatos ficam.' },
  setor: { nome: 'setor', feminino: false, oQueMuda: 'Ele sai das listas para transferir. As conversas que já estão nele ficam.' },
  etapa_do_contato: { nome: 'situação', feminino: true, oQueMuda: 'Ela sai das listas para escolher. Quem já está nela continua.' },
  etapa_do_funil: { nome: 'etapa', feminino: true, oQueMuda: 'Ela sai das listas para escolher. Os negócios que já passaram por ela ficam.' },
  resposta_pronta: { nome: 'resposta pronta', feminino: true, oQueMuda: 'Ela sai da lista de respostas. Nada que já foi enviado muda.' },
}

export async function arquivarCadastro(tipo: TipoDeCadastro, alvo: AlvoDoCadastro, arquivar: boolean): Promise<void> {
  await api.post(`${CAMINHOS[tipo].um(alvo)}/${arquivar ? 'arquivar' : 'desarquivar'}`)
}

/** Quantas páginas de 100 a leitura percorre antes de parar e avisar. */
const MAX_PAGINAS = 10

/** Só os arquivados (os seletores e as listas de uso não os trazem). A lista vem paginada: lê até `hasMore` acabar, ou até o teto (`cortou`). */
export async function listarArquivados<T extends ComArquivo>(tipo: TipoDeCadastro, funilId?: string): Promise<{ itens: T[]; cortou: boolean }> {
  const caminho = CAMINHOS[tipo].lista({ funilId })
  const achados: T[] = []
  for (let page = 1; page <= MAX_PAGINAS; page++) {
    const { data } = await api.get<{ data: T[]; hasMore?: boolean } | T[]>(caminho, { params: { incluirArquivados: true, limit: 100, page } })
    const itens = Array.isArray(data) ? data : data?.data
    if (Array.isArray(itens)) achados.push(...itens.filter(estaArquivado))
    // Lista sem paginação (um vetor) ou sem mais páginas: acabou.
    if (Array.isArray(data) || !data?.hasMore) return { itens: achados, cortou: false }
  }
  return { itens: achados, cortou: true }
}
