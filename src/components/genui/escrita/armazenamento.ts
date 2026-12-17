// Os painéis escritos pelo Copiloto (contrato §7): `{ codigo, versoes[] }`, no navegador nesta prova,
// numa chave PRÓPRIA (os painéis montáveis da chave v3 não são lidos nem regravados aqui). Cada versão
// é o código inteiro de um pedido; `atual` aponta a versão na tela (0 = a mais nova; `versoes.length` =
// antes do primeiro pedido, tela vazia). Desfazer e refazer andam nesse índice; pedido novo depois de
// desfazer descarta as versões à frente, como num editor.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { lerPaineis } from '../armazenamento'
import { MAX_PAINEIS } from '../tela'

export interface VersaoEscrita {
  id: string
  em: number
  pedido: string
  codigo: string
  resumo: string
  alertas: string[]
  origem: 'gateway' | 'exemplo'
}

export interface PainelEscrito {
  tipo: 'escrito'
  painel: string
  titulo: string
  dono: string | null
  /** O código na tela (o da versão `atual`; vazio antes do primeiro pedido). */
  codigo: string
  /** Da mais nova para a mais antiga. */
  versoes: VersaoEscrita[]
  atual: number
}

interface Guardado { versao: 1; paineis: PainelEscrito[] }

export const chaveDosEscritos = (dono: string | null | undefined) => `oryon.genui.escritos.v1:${dono ?? 'anonimo'}`
export const MAX_VERSOES_ESCRITAS = 12
export const MAX_CODIGO = 60_000

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

function versaoValida(v: unknown): VersaoEscrita | null {
  const x = v as Partial<VersaoEscrita> | null
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || typeof x.em !== 'number' || typeof x.codigo !== 'string' || x.codigo.length > MAX_CODIGO) return null
  return {
    id: x.id, em: x.em, pedido: texto(x.pedido, 2000), codigo: x.codigo, resumo: texto(x.resumo, 2000),
    alertas: Array.isArray(x.alertas) ? x.alertas.filter((a): a is string => typeof a === 'string').slice(0, 20) : [],
    origem: x.origem === 'exemplo' ? 'exemplo' : 'gateway',
  }
}

/** Lê e confere: o que vier fora do formato some (nunca quebra o Dashboard). */
export function lerEscritos(dono: string | null | undefined): PainelEscrito[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(chaveDosEscritos(dono)) ?? 'null') as Partial<Guardado> | null
    if (!bruto || bruto.versao !== 1 || !Array.isArray(bruto.paineis)) return []
    return bruto.paineis.flatMap((p): PainelEscrito[] => {
      if (!p || p.tipo !== 'escrito' || typeof p.painel !== 'string' || typeof p.titulo !== 'string') return []
      const versoes = (Array.isArray(p.versoes) ? p.versoes : []).map(versaoValida).filter((v): v is VersaoEscrita => !!v).slice(0, MAX_VERSOES_ESCRITAS)
      const atual = Number.isInteger(p.atual) ? Math.max(0, Math.min(versoes.length, p.atual)) : 0
      return [{ tipo: 'escrito', painel: p.painel, titulo: p.titulo.slice(0, 60), dono: p.dono ?? null, versoes, atual, codigo: versoes[atual]?.codigo ?? '' }]
    })
  } catch {
    return []
  }
}

/** Outra parte do app gravou nesta aba (o `storage` do navegador só avisa as outras abas). */
const MUDOU_FORA = 'oryon:escritos'

/** Grava; sem espaço, tenta de novo com menos versões. Falso = ficou só nesta aba. */
function gravar(dono: string | null | undefined, paineis: PainelEscrito[]): boolean {
  const tentar = (ps: PainelEscrito[]) => {
    try { localStorage.setItem(chaveDosEscritos(dono), JSON.stringify({ versao: 1, paineis: ps } satisfies Guardado)); return true } catch { return false }
  }
  if (tentar(paineis)) return true
  return tentar(paineis.map((p) => {
    const versoes = p.versoes.slice(p.atual, p.atual + 3)
    return { ...p, versoes, atual: 0, codigo: versoes[0]?.codigo ?? '' }
  }))
}

// ─── As mudanças (puras) ─────────────────────────────────────────────────────

export function novoPainelEscrito(painel: string, titulo: string, dono: string | null): PainelEscrito {
  return { tipo: 'escrito', painel, titulo, dono, codigo: '', versoes: [], atual: 0 }
}

/** A versão nova vai para a frente; as que estavam "à frente" do desfazer saem. */
export function comVersao(p: PainelEscrito, v: VersaoEscrita): PainelEscrito {
  const versoes = [v, ...p.versoes.slice(p.atual)].slice(0, MAX_VERSOES_ESCRITAS)
  return { ...p, versoes, atual: 0, codigo: v.codigo }
}

export function naVersao(p: PainelEscrito, indice: number): PainelEscrito {
  const atual = Math.max(0, Math.min(p.versoes.length, indice))
  return { ...p, atual, codigo: p.versoes[atual]?.codigo ?? '' }
}

export const podeDesfazer = (p: PainelEscrito) => p.atual < p.versoes.length
export const podeRefazer = (p: PainelEscrito) => p.atual > 0

/**
 * "Fixar no Dashboard" da conversa do Copiloto: um painel novo com o código pronto. Sem lugar (o teto é o dos painéis
 * montáveis e escritos juntos) ou sem espaço no navegador, nada muda.
 */
export function fixarEscrito(dono: string, titulo: string, codigo: string): { ok: true; painel: string } | { ok: false; motivo: 'cheio' | 'sem_espaco' } {
  const paineis = lerEscritos(dono)
  if (paineis.length + lerPaineis(dono).paineis.length >= MAX_PAINEIS) return { ok: false, motivo: 'cheio' }
  const marca = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const vazio = novoPainelEscrito(`p-${marca}`, titulo.slice(0, 60), dono)
  const novo = comVersao(vazio, { id: `v-${marca}`, em: Date.now(), pedido: 'Fixado da conversa com o Copiloto', codigo, resumo: '', alertas: [], origem: 'gateway' })
  if (!gravar(dono, [...paineis, novo])) return { ok: false, motivo: 'sem_espaco' }
  window.dispatchEvent(new Event(MUDOU_FORA))
  return { ok: true, painel: novo.painel }
}

// ─── O gancho ────────────────────────────────────────────────────────────────

export interface Escritos {
  paineis: PainelEscrito[]
  /** A versão mais recente de um painel (as operações do fluxo chegam antes do próximo render). */
  vivo: (painel: string) => PainelEscrito | null
  criar: (painel: string, titulo: string) => PainelEscrito
  aplicar: (painel: string, v: VersaoEscrita) => boolean
  irPara: (painel: string, indice: number) => void
  renomear: (painel: string, titulo: string) => void
  excluir: (painel: string) => PainelEscrito | null
  restaurar: (p: PainelEscrito) => void
}

export function useEscritos(dono: string | null | undefined): Escritos {
  const [paineis, setPaineis] = useState<PainelEscrito[]>(() => lerEscritos(dono))
  const atual = useRef(paineis)
  const donoLido = useRef(dono)
  useEffect(() => {
    if (donoLido.current === dono) return
    donoLido.current = dono
    atual.current = lerEscritos(dono)
    setPaineis(atual.current)
  }, [dono])

  // O painel fixado pela conversa, ou por outra aba, entra aqui: sem reler, a próxima gravação o apagaria.
  useEffect(() => {
    const reler = (e: Event) => {
      if (e instanceof StorageEvent && e.key !== chaveDosEscritos(dono)) return
      atual.current = lerEscritos(dono)
      setPaineis(atual.current)
    }
    window.addEventListener(MUDOU_FORA, reler)
    window.addEventListener('storage', reler)
    return () => { window.removeEventListener(MUDOU_FORA, reler); window.removeEventListener('storage', reler) }
  }, [dono])

  const trocar = useCallback((novos: PainelEscrito[]) => {
    atual.current = novos
    setPaineis(novos)
    return gravar(dono, novos)
  }, [dono])

  const mudar = useCallback((painel: string, f: (p: PainelEscrito) => PainelEscrito) => {
    if (!atual.current.some((p) => p.painel === painel)) return false
    return trocar(atual.current.map((p) => (p.painel === painel ? f(p) : p)))
  }, [trocar])

  const vivo = useCallback((painel: string) => atual.current.find((p) => p.painel === painel) ?? null, [])
  const criar = useCallback((painel: string, titulo: string) => {
    const p = novoPainelEscrito(painel, titulo, dono ?? null)
    trocar([...atual.current, p])
    return p
  }, [dono, trocar])
  const aplicar = useCallback((painel: string, v: VersaoEscrita) => mudar(painel, (p) => comVersao(p, v)), [mudar])
  const irPara = useCallback((painel: string, indice: number) => { mudar(painel, (p) => naVersao(p, indice)) }, [mudar])
  const renomear = useCallback((painel: string, titulo: string) => { mudar(painel, (p) => ({ ...p, titulo: titulo.slice(0, 60) })) }, [mudar])
  const excluir = useCallback((painel: string) => {
    const p = atual.current.find((x) => x.painel === painel) ?? null
    if (p) trocar(atual.current.filter((x) => x.painel !== painel))
    return p
  }, [trocar])
  const restaurar = useCallback((p: PainelEscrito) => {
    if (!atual.current.some((x) => x.painel === p.painel)) trocar([...atual.current, p])
  }, [trocar])

  return useMemo(() => ({ paineis, vivo, criar, aplicar, irPara, renomear, excluir, restaurar }), [paineis, vivo, criar, aplicar, irPara, renomear, excluir, restaurar])
}
