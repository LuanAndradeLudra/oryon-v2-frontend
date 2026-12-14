// O motor da prévia: valida a spec, resolve cada bloco com uma leitura REAL (somente leitura), em
// paralelo, e avisa bloco a bloco — cada um aparece quando o seu dado chega.
//
// Na versão final isto mora no backend (`/v1/visoes/:id/blocos/:b`, com a permissão de quem vê e cache
// de leitura). Aqui roda no navegador sobre as rotas que o app já usa.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Bloco, Consulta, ContextoDaConsulta, EstadoDoBloco, OryonView, ResultadoDoBloco } from './tipos'
import { TIPOS_DO_CATALOGO } from './tipos'

const CATALOGO = new Set<string>(TIPOS_DO_CATALOGO)

/** Tira da spec o que não é do catálogo ou não tem leitura registrada (segurança, §2.4). */
export function validarVisao(
  visao: OryonView,
  consultas: Record<string, Consulta>,
): { visao: OryonView; descartados: Array<{ id: string; motivo: string }> } {
  const descartados: Array<{ id: string; motivo: string }> = []
  const vistos = new Set<string>()
  const blocos = visao.blocos.filter((b) => {
    if (!CATALOGO.has(b.tipo)) { descartados.push({ id: b.id, motivo: `componente fora do catálogo: ${String(b.tipo)}` }); return false }
    if (!consultas[b.dados?.consulta]) { descartados.push({ id: b.id, motivo: `leitura desconhecida: ${String(b.dados?.consulta)}` }); return false }
    if (vistos.has(b.id)) { descartados.push({ id: b.id, motivo: 'bloco repetido' }); return false }
    vistos.add(b.id)
    return true
  })
  if (descartados.length && typeof console !== 'undefined') console.warn('[genui] blocos descartados:', descartados)
  return { visao: { ...visao, blocos }, descartados }
}

/** A chave de cache de um bloco: a mesma consulta com os mesmos argumentos dá o mesmo dado. */
// O tipo entra na chave: trocar lista → barras pede outro formato de props, nunca o resultado antigo.
export const chaveDoBloco = (b: Bloco) => `${b.tipo}|${b.dados.consulta}:${JSON.stringify(b.dados.args ?? {})}`

export function criarContexto(agora: () => number = Date.now): ContextoDaConsulta {
  const memo = new Map<string, Promise<unknown>>()
  return {
    agora,
    umaVez<T>(chave: string, ler: () => Promise<T>) {
      let p = memo.get(chave) as Promise<T> | undefined
      if (!p) {
        p = ler()
        memo.set(chave, p)
        // Leitura que falhou não fica no cache: o "tentar de novo" vai à rede.
        p.catch(() => memo.delete(chave))
      }
      return p
    },
  }
}

/** Traduz o erro do axios no estado do bloco (403 = sem permissão; 404 = rota que não existe aqui). */
export function resultadoDoErro(e: unknown): ResultadoDoBloco {
  const status = (e as { response?: { status?: number } })?.response?.status
  if (status === 401 || status === 403) return { estado: 'sem_permissao' }
  if (status === 404 || status === 501) return { estado: 'sem_dado', mensagem: 'Esta leitura não existe neste ambiente.' }
  return { estado: 'erro', mensagem: 'Não foi possível ler este dado agora.' }
}

/**
 * Resolve todos os blocos ao mesmo tempo; `aoResolver` é chamado por bloco, na ordem em que os dados
 * chegam. Devolve quando todos terminaram. Uma leitura que falha nunca derruba as outras.
 */
export async function resolverVisao(
  visao: OryonView,
  consultas: Record<string, Consulta>,
  aoResolver: (blocoId: string, r: ResultadoDoBloco) => void,
  ctx: ContextoDaConsulta = criarContexto(),
): Promise<void> {
  await Promise.all(visao.blocos.map(async (b) => {
    const consulta = consultas[b.dados.consulta]
    let r: ResultadoDoBloco
    try {
      r = consulta ? await consulta(b.dados.args ?? {}, ctx) : { estado: 'sem_dado', mensagem: 'Leitura não registrada.' }
    } catch (e) {
      r = resultadoDoErro(e)
    }
    aoResolver(b.id, r)
  }))
}

export interface VisaoResolvida {
  visao: OryonView
  estados: Record<string, EstadoDoBloco>
  /** Atraso da entrada de cada bloco (ms): os que chegam juntos entram escalonados, 60 ms um do outro. */
  atrasos: Record<string, number>
  descartados: Array<{ id: string; motivo: string }>
  recarregarBloco: (id: string) => void
}

/**
 * O hook do renderer. Guarda o resultado por chave de bloco: refazer só um passo (o "ajustar em texto"
 * das Campanhas) não relê os outros. Trocar de visão (outra conversa) volta ao esqueleto.
 */
export function useVisao(visaoBruta: OryonView, consultas: Record<string, Consulta>): VisaoResolvida {
  const { visao, descartados } = useMemo(() => validarVisao(visaoBruta, consultas), [visaoBruta, consultas])
  const cache = useRef(new Map<string, ResultadoDoBloco>())
  const ctx = useRef<ContextoDaConsulta>(criarContexto())
  const idDaVisao = useRef(visao.id)
  const [estadosComChave, setEstados] = useState<Record<string, { chave: string; estado: EstadoDoBloco }>>({})
  const [atrasos, setAtrasos] = useState<Record<string, number>>({})
  const [rodada, setRodada] = useState<{ id: string | null; n: number }>({ id: null, n: 0 })

  // Visão nova (outra conversa, outra pergunta): cache e contexto zerados.
  if (idDaVisao.current !== visao.id) {
    idDaVisao.current = visao.id
    cache.current = new Map()
    ctx.current = criarContexto()
  }

  useEffect(() => {
    let vivo = true
    let chegada = 0
    const t0 = Date.now()
    const iniciais: Record<string, { chave: string; estado: EstadoDoBloco }> = {}
    const faltam: Bloco[] = []
    for (const b of visao.blocos) {
      const chave = chaveDoBloco(b)
      const r = cache.current.get(chave)
      if (r && rodada.id !== b.id) iniciais[b.id] = { chave, estado: r }
      else { iniciais[b.id] = { chave, estado: { estado: 'carregando' } }; faltam.push(b) }
    }
    setEstados(iniciais)
    if (!faltam.length) return () => { vivo = false }
    void resolverVisao({ ...visao, blocos: faltam }, consultas, (id, r) => {
      const b = faltam.find((x) => x.id === id)
      if (b && r.estado !== 'erro') cache.current.set(chaveDoBloco(b), r)
      if (!vivo) return
      const atraso = Math.max(0, Math.min(240, chegada++ * 60 - (Date.now() - t0)))
      setAtrasos((o) => ({ ...o, [id]: atraso }))
      if (b) setEstados((e) => ({ ...e, [id]: { chave: chaveDoBloco(b), estado: r } }))
    }, ctx.current)
    return () => { vivo = false }
  }, [visao, consultas, rodada])

  // Só vale o estado lido para o bloco como ele é AGORA (mesmo tipo e mesmos dados); senão, carregando.
  const estados: Record<string, EstadoDoBloco> = {}
  for (const b of visao.blocos) {
    const e = estadosComChave[b.id]
    if (e && e.chave === chaveDoBloco(b)) estados[b.id] = e.estado
  }

  return {
    visao,
    estados,
    atrasos,
    descartados,
    recarregarBloco: (id) => {
      const b = visao.blocos.find((x) => x.id === id)
      if (b) cache.current.delete(chaveDoBloco(b))
      setRodada((r) => ({ id, n: r.n + 1 }))
    },
  }
}
