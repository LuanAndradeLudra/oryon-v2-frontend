// Os painéis da pessoa. Nesta prévia ficam no navegador (localStorage, por pessoa); no desenho final
// vão para o backend (`telas_personalizadas` + histórico, §7). Só a DESCRIÇÃO é guardada (consulta +
// argumentos), nunca o dado: abrir de novo relê tudo ao vivo, sem IA.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MAX_PAINEIS, VERSAO_DO_SCHEMA, validarTela, type TelaSpec } from './tela'

export interface VersaoDoPainel { em: number; descricao: string; spec: TelaSpec }

interface Guardado {
  versao: 2
  paineis: TelaSpec[]
  historico: Record<string, VersaoDoPainel[]>
}

const VAZIO: Guardado = { versao: 2, paineis: [], historico: {} }
export const chaveDosPaineis = (dono: string | null | undefined) => `oryon.genui.paineis.v2:${dono ?? 'anonimo'}`
const MAX_VERSOES = 15
const MAX_DESFAZER = 30

/** A forma mínima de uma descrição guardada; o resto o validador confere. */
const temForma = (p: unknown): p is TelaSpec => {
  const s = p as TelaSpec | null
  return !!s && typeof s === 'object' && s.versaoDoSchema === VERSAO_DO_SCHEMA && typeof s.painel === 'string' && typeof s.titulo === 'string'
    && s.zonas?.principal?.tipo === 'livre' && Array.isArray(s.zonas.principal.blocos)
}

/** Lê e valida: descrição de outra versão ou com bloco fora do catálogo não entra (nunca quebra a tela). */
export function lerPaineis(dono: string | null | undefined): Guardado {
  try {
    const bruto = JSON.parse(localStorage.getItem(chaveDosPaineis(dono)) ?? 'null') as Partial<Guardado> | null
    if (!bruto || bruto.versao !== 2 || !Array.isArray(bruto.paineis)) return VAZIO
    const paineis = bruto.paineis
      .filter(temForma)
      .map((p) => validarTela(p).spec)
      .slice(0, MAX_PAINEIS)
    const historico: Guardado['historico'] = {}
    for (const p of paineis) {
      const h = bruto.historico?.[p.painel]
      historico[p.painel] = Array.isArray(h) ? h.filter((v) => v && typeof v.em === 'number' && temForma(v.spec)).map((v) => ({ ...v, spec: validarTela(v.spec).spec })) : []
    }
    return { versao: 2, paineis, historico }
  } catch {
    return VAZIO
  }
}

function gravar(dono: string | null | undefined, g: Guardado) {
  try { localStorage.setItem(chaveDosPaineis(dono), JSON.stringify(g)) } catch { /* sem armazenamento: vale só nesta aba */ }
}

export interface Paineis {
  paineis: TelaSpec[]
  historico: (painel: string) => VersaoDoPainel[]
  /** Grava a descrição do painel (cria se não existe). `versao` = anota no histórico e abre um passo de Desfazer. */
  salvar: (spec: TelaSpec, opcoes?: { versao?: string; desfazer?: boolean }) => void
  excluir: (painel: string) => void
  /** Volta ao padrão do produto: só Agora e Relatórios (com Desfazer). */
  voltarAoPadrao: () => void
  /** Guarda o estado atual como um passo de Desfazer (a montagem do Copiloto vira um passo só). */
  marcarPasso: () => void
  desfazer: () => boolean
  podeDesfazer: boolean
}

export function usePaineis(dono: string | null | undefined): Paineis {
  const [g, setG] = useState<Guardado>(() => lerPaineis(dono))
  const atual = useRef(g)
  atual.current = g
  const pilha = useRef<Guardado[]>([])
  const [tamanhoDaPilha, setTamanhoDaPilha] = useState(0)

  // Outra pessoa no mesmo navegador: os painéis (e o desfazer) são outros.
  const donoLido = useRef(dono)
  useEffect(() => {
    if (donoLido.current === dono) return
    donoLido.current = dono
    pilha.current = []
    setTamanhoDaPilha(0)
    setG(lerPaineis(dono))
  }, [dono])

  const trocar = useCallback((novo: Guardado) => {
    atual.current = novo
    setG(novo)
    gravar(dono, novo)
  }, [dono])

  const marcarPasso = useCallback(() => {
    pilha.current = [...pilha.current, atual.current].slice(-MAX_DESFAZER)
    setTamanhoDaPilha(pilha.current.length)
  }, [])

  const salvar = useCallback<Paineis['salvar']>((spec, opcoes = {}) => {
    if (opcoes.desfazer) marcarPasso()
    const g0 = atual.current
    const existe = g0.paineis.some((p) => p.painel === spec.painel)
    const paineis = existe ? g0.paineis.map((p) => (p.painel === spec.painel ? spec : p)) : [...g0.paineis, spec].slice(-MAX_PAINEIS)
    const anteriores = g0.historico[spec.painel] ?? []
    const historico = opcoes.versao
      ? { ...g0.historico, [spec.painel]: [{ em: Date.now(), descricao: opcoes.versao, spec }, ...anteriores].slice(0, MAX_VERSOES) }
      : { ...g0.historico, [spec.painel]: anteriores }
    trocar({ versao: 2, paineis, historico })
  }, [marcarPasso, trocar])

  const excluir = useCallback((painel: string) => {
    marcarPasso()
    const g0 = atual.current
    const historico = { ...g0.historico }
    delete historico[painel]
    trocar({ versao: 2, paineis: g0.paineis.filter((p) => p.painel !== painel), historico })
  }, [marcarPasso, trocar])

  const voltarAoPadrao = useCallback(() => { marcarPasso(); trocar(VAZIO) }, [marcarPasso, trocar])

  const desfazer = useCallback(() => {
    const anterior = pilha.current[pilha.current.length - 1]
    if (!anterior) return false
    pilha.current = pilha.current.slice(0, -1)
    setTamanhoDaPilha(pilha.current.length)
    trocar(anterior)
    return true
  }, [trocar])

  const historico = useCallback((painel: string) => g.historico[painel] ?? [], [g])

  return useMemo(() => ({
    paineis: g.paineis, historico, salvar, excluir, voltarAoPadrao, marcarPasso, desfazer, podeDesfazer: tamanhoDaPilha > 0,
  }), [g.paineis, historico, salvar, excluir, voltarAoPadrao, marcarPasso, desfazer, tamanhoDaPilha])
}
