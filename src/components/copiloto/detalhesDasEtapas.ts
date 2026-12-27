// O detalhe das etapas guardado nesta página (docs/copiloto-v2/detalhe-das-etapas). Abrir o painel lê todas as etapas do
// pedido de uma vez, e a que termina ao vivo é lida na hora (27/12: cada uma levava de 1 a 4 s para abrir). No clique,
// quase sempre já chegou, e a etapa abre direto no tamanho certo. A etapa pronta não muda mais e fica guardada; a que está em andamento é lida de novo quando termina.

import { copilotoApi, type DetalheDaEtapa } from './api'

const MAX_GUARDADOS = 400
const guardados = new Map<string, DetalheDaEtapa>()
const lendo = new Map<string, Promise<DetalheDaEtapa>>()
const chave = (conversaId: string, id: string, pronta: boolean) => `${conversaId}:${id}:${pronta ? 1 : 0}`

function guardar(k: string, d: DetalheDaEtapa): void {
  if (d.estado === 'andamento') return
  guardados.set(k, d)
  if (guardados.size > MAX_GUARDADOS) guardados.delete(guardados.keys().next().value!)
}

/** As leituras de pedido inteiro em andamento, por conversa. */
const lotes = new Map<string, Promise<boolean>>()

/** Lê de uma vez as etapas de um pedido. Falso: não deu (o gateway de antes não tem a rota), e cada uma é lida ao abrir. */
export function lerPedido(conversaId: string, seq: number): Promise<boolean> {
  const andando = lotes.get(conversaId)
  if (andando) return andando
  const nova = copilotoApi.detalhesDoPedido(conversaId, seq).then((etapas) => {
    for (const [id, d] of Object.entries(etapas)) guardar(chave(conversaId, id, true), d)
    return true
  }, () => false).finally(() => lotes.delete(conversaId))
  lotes.set(conversaId, nova)
  return nova
}

/** O detalhe que já chegou, para abrir sem esperar. */
export const detalheGuardado = (conversaId: string, id: string, pronta: boolean): DetalheDaEtapa | null => guardados.get(chave(conversaId, id, pronta)) ?? null

/** Lê uma vez: quem pede de novo enquanto a leitura anda recebe a mesma. */
export function lerDetalhe(conversaId: string, id: string, pronta: boolean): Promise<DetalheDaEtapa> {
  const k = chave(conversaId, id, pronta)
  const ja = guardados.get(k)
  if (ja) return Promise.resolve(ja)
  const andando = lendo.get(k)
  if (andando) return andando
  const umaSo = () => copilotoApi.detalheDaEtapa(conversaId, id).then((d) => { guardar(k, d); return d })
  // O pedido inteiro já está vindo: espera por ele, em vez de ler o mesmo histórico duas vezes.
  const lote = pronta ? lotes.get(conversaId) : undefined
  const nova = (lote ? lote.then(() => guardados.get(k) ?? umaSo()) : umaSo()).finally(() => lendo.delete(k))
  lendo.set(k, nova)
  return nova
}

/** A intenção de abrir: começa a leitura e ignora a falha (o clique tenta de novo). */
export const adiantarDetalhe = (conversaId: string, id: string, pronta: boolean): void => { void lerDetalhe(conversaId, id, pronta).catch(() => undefined) }

/** Só para os testes. */
export const esquecerDetalhes = (): void => { guardados.clear(); lendo.clear(); lotes.clear() }
