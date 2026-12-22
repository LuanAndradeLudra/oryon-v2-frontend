// O detalhe das etapas guardado nesta página (docs/copiloto-v2/detalhe-das-etapas). A leitura começa quando a pessoa
// mostra a intenção (o mouse ou o foco na etapa): no clique, quase sempre já chegou, e a etapa abre direto no tamanho
// certo. A etapa pronta não muda mais e fica guardada; a que está em andamento é lida de novo quando termina.

import { copilotoApi, type DetalheDaEtapa } from './api'

const MAX_GUARDADOS = 200
const guardados = new Map<string, DetalheDaEtapa>()
const lendo = new Map<string, Promise<DetalheDaEtapa>>()
const chave = (conversaId: string, id: string, pronta: boolean) => `${conversaId}:${id}:${pronta ? 1 : 0}`

/** O detalhe que já chegou, para abrir sem esperar. */
export const detalheGuardado = (conversaId: string, id: string, pronta: boolean): DetalheDaEtapa | null => guardados.get(chave(conversaId, id, pronta)) ?? null

/** Lê uma vez: quem pede de novo enquanto a leitura anda recebe a mesma. */
export function lerDetalhe(conversaId: string, id: string, pronta: boolean): Promise<DetalheDaEtapa> {
  const k = chave(conversaId, id, pronta)
  const ja = guardados.get(k)
  if (ja) return Promise.resolve(ja)
  const andando = lendo.get(k)
  if (andando) return andando
  const nova = copilotoApi.detalheDaEtapa(conversaId, id).then((d) => {
    if (d.estado !== 'andamento') {
      guardados.set(k, d)
      if (guardados.size > MAX_GUARDADOS) guardados.delete(guardados.keys().next().value!)
    }
    return d
  }).finally(() => lendo.delete(k))
  lendo.set(k, nova)
  return nova
}

/** A intenção de abrir: começa a leitura e ignora a falha (o clique tenta de novo). */
export const adiantarDetalhe = (conversaId: string, id: string, pronta: boolean): void => { void lerDetalhe(conversaId, id, pronta).catch(() => undefined) }

/** Só para os testes. */
export const esquecerDetalhes = (): void => { guardados.clear(); lendo.clear() }
