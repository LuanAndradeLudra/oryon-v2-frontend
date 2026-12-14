// Os painéis da pessoa. Nesta prévia ficam no navegador (localStorage, por pessoa); no desenho final
// vão para o backend (`telas_personalizadas` + histórico, §7). Só a DESCRIÇÃO é guardada (fonte +
// representação), nunca o dado: abrir de novo relê tudo ao vivo, sem IA.
//
// Edição (§16 "já na v1"): desfazer e REFAZER; cada pedido ao Copiloto vira um ponto de restauração
// ("voltar para antes deste pedido"); o histórico de versões continua. A descrição da versão 2 (prévia
// anterior) é migrada na leitura.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MAX_PAINEIS, VERSAO_DO_SCHEMA, migrarDaV2, validarTela, type TelaSpec } from './tela'

export interface VersaoDoPainel { em: number; descricao: string; spec: TelaSpec }

/** Um pedido ao Copiloto: o texto e o painel como estava antes dele (null = o pedido criou o painel). */
export interface PontoDeRestauracao { id: string; em: number; pedido: string; painel: string; antes: TelaSpec | null }

export interface Guardado {
  versao: 3
  paineis: TelaSpec[]
  historico: Record<string, VersaoDoPainel[]>
  pontos: PontoDeRestauracao[]
  /** Blocos da versão anterior que não têm equivalente (a tela avisa uma vez). */
  migracao?: { descartados: string[] } | null
}

const VAZIO: Guardado = { versao: 3, paineis: [], historico: {}, pontos: [], migracao: null }
export const chaveDosPaineis = (dono: string | null | undefined) => `oryon.genui.paineis.v3:${dono ?? 'anonimo'}`
export const chaveDosPaineisV2 = (dono: string | null | undefined) => `oryon.genui.paineis.v2:${dono ?? 'anonimo'}`
const MAX_VERSOES = 15
const MAX_PONTOS = 20
const MAX_DESFAZER = 30

/** A forma mínima de uma descrição guardada; o resto o validador confere. */
const temForma = (p: unknown): p is TelaSpec => {
  const s = p as TelaSpec | null
  return !!s && typeof s === 'object' && s.versaoDoSchema === VERSAO_DO_SCHEMA && typeof s.painel === 'string' && typeof s.titulo === 'string'
    && s.zonas?.principal?.tipo === 'livre' && Array.isArray(s.zonas.principal.blocos)
}

const lerJson = (chave: string): unknown => {
  try { return JSON.parse(localStorage.getItem(chave) ?? 'null') } catch { return null }
}

/** Os painéis da versão 2, migrados (o histórico antigo não vem: as versões eram de outro formato). */
export function migrarGuardadoV2(bruto: unknown): Guardado | null {
  const g = bruto as { versao?: unknown; paineis?: unknown } | null
  if (!g || g.versao !== 2 || !Array.isArray(g.paineis)) return null
  const descartados: string[] = []
  const paineis: TelaSpec[] = []
  for (const p of g.paineis.slice(0, MAX_PAINEIS)) {
    const m = migrarDaV2(p)
    if (!m) continue
    paineis.push(m.spec)
    descartados.push(...m.descartados)
  }
  const historico: Guardado['historico'] = {}
  for (const p of paineis) historico[p.painel] = [{ em: Date.now(), descricao: 'Trazido da prévia anterior', spec: p }]
  return { versao: 3, paineis, historico, pontos: [], migracao: descartados.length ? { descartados } : null }
}

/** Lê e valida: descrição de outra versão é migrada; bloco fora do registro não entra (nunca quebra a tela). */
export function lerPaineis(dono: string | null | undefined): Guardado {
  try {
    const bruto = lerJson(chaveDosPaineis(dono)) as Partial<Guardado> | null
    if (!bruto || bruto.versao !== 3 || !Array.isArray(bruto.paineis)) {
      const migrado = migrarGuardadoV2(lerJson(chaveDosPaineisV2(dono)))
      if (migrado) gravar(dono, migrado)
      return migrado ?? VAZIO
    }
    const paineis = bruto.paineis.filter(temForma).map((p) => validarTela(p).spec).slice(0, MAX_PAINEIS)
    const ids = new Set(paineis.map((p) => p.painel))
    const historico: Guardado['historico'] = {}
    for (const p of paineis) {
      const h = bruto.historico?.[p.painel]
      historico[p.painel] = Array.isArray(h) ? h.filter((v) => v && typeof v.em === 'number' && temForma(v.spec)).map((v) => ({ ...v, spec: validarTela(v.spec).spec })) : []
    }
    const pontos = (Array.isArray(bruto.pontos) ? bruto.pontos : [])
      .filter((p) => p && typeof p.id === 'string' && typeof p.pedido === 'string' && ids.has(p.painel) && (p.antes === null || temForma(p.antes)))
      .map((p) => ({ ...p, antes: p.antes ? validarTela(p.antes).spec : null }))
      .slice(0, MAX_PONTOS)
    return { versao: 3, paineis, historico, pontos, migracao: bruto.migracao ?? null }
  } catch {
    return VAZIO
  }
}

function gravar(dono: string | null | undefined, g: Guardado) {
  try { localStorage.setItem(chaveDosPaineis(dono), JSON.stringify(g)) } catch { /* sem armazenamento: vale só nesta aba */ }
}

// ─── As mudanças (puras, testáveis) ──────────────────────────────────────────

export function comPainel(g: Guardado, spec: TelaSpec, versao?: string): Guardado {
  const existe = g.paineis.some((p) => p.painel === spec.painel)
  const paineis = existe ? g.paineis.map((p) => (p.painel === spec.painel ? spec : p)) : [...g.paineis, spec].slice(-MAX_PAINEIS)
  const anteriores = g.historico[spec.painel] ?? []
  const historico = versao
    ? { ...g.historico, [spec.painel]: [{ em: Date.now(), descricao: versao, spec }, ...anteriores].slice(0, MAX_VERSOES) }
    : { ...g.historico, [spec.painel]: anteriores }
  return { ...g, paineis, historico }
}

export function semPainel(g: Guardado, painel: string): Guardado {
  const historico = { ...g.historico }
  delete historico[painel]
  return { ...g, paineis: g.paineis.filter((p) => p.painel !== painel), historico, pontos: g.pontos.filter((p) => p.painel !== painel) }
}

/** Volta o painel a como estava antes do pedido (se o pedido criou o painel, o painel sai). */
export function antesDoPonto(g: Guardado, ponto: PontoDeRestauracao): Guardado {
  return ponto.antes ? comPainel(g, ponto.antes, `Voltou para antes de “${ponto.pedido}”`) : semPainel(g, ponto.painel)
}

export interface Paineis {
  paineis: TelaSpec[]
  historico: (painel: string) => VersaoDoPainel[]
  /** Os pedidos ao Copiloto deste painel, do mais novo para o mais antigo. */
  pontos: (painel: string) => PontoDeRestauracao[]
  migracao: Guardado['migracao']
  esquecerMigracao: () => void
  /** Grava a descrição do painel (cria se não existe). `versao` anota no histórico; `desfazer` abre um passo de Desfazer. */
  salvar: (spec: TelaSpec, opcoes?: { versao?: string; desfazer?: boolean }) => void
  excluir: (painel: string) => void
  /** Volta ao padrão do produto: só Agora e Relatórios (com Desfazer). */
  voltarAoPadrao: () => void
  /** Guarda o estado atual como um passo de Desfazer (o pedido inteiro ao Copiloto vira um passo só). */
  marcarPasso: () => void
  /** Registra o ponto de restauração de um pedido (antes de aplicar a primeira operação). */
  marcarPonto: (ponto: Omit<PontoDeRestauracao, 'id' | 'em'>) => PontoDeRestauracao
  voltarAoPonto: (id: string) => boolean
  desfazer: () => boolean
  refazer: () => boolean
  podeDesfazer: boolean
  podeRefazer: boolean
}

export function usePaineis(dono: string | null | undefined): Paineis {
  const [g, setG] = useState<Guardado>(() => lerPaineis(dono))
  const atual = useRef(g)
  atual.current = g
  const pilha = useRef<Guardado[]>([])
  const refazerPilha = useRef<Guardado[]>([])
  const [tamanhos, setTamanhos] = useState({ desfazer: 0, refazer: 0 })
  const contar = () => setTamanhos({ desfazer: pilha.current.length, refazer: refazerPilha.current.length })

  // Outra pessoa no mesmo navegador: os painéis (e o desfazer) são outros.
  const donoLido = useRef(dono)
  useEffect(() => {
    if (donoLido.current === dono) return
    donoLido.current = dono
    pilha.current = []
    refazerPilha.current = []
    contar()
    setG(lerPaineis(dono))
  }, [dono])

  const trocar = useCallback((novo: Guardado) => {
    atual.current = novo
    setG(novo)
    gravar(dono, novo)
  }, [dono])

  const marcarPasso = useCallback(() => {
    pilha.current = [...pilha.current, atual.current].slice(-MAX_DESFAZER)
    // Mudança nova depois de desfazer: o que dava para refazer deixa de valer.
    refazerPilha.current = []
    contar()
  }, [])

  const salvar = useCallback<Paineis['salvar']>((spec, opcoes = {}) => {
    if (opcoes.desfazer) marcarPasso()
    trocar(comPainel(atual.current, spec, opcoes.versao))
  }, [marcarPasso, trocar])

  const excluir = useCallback((painel: string) => { marcarPasso(); trocar(semPainel(atual.current, painel)) }, [marcarPasso, trocar])
  const voltarAoPadrao = useCallback(() => { marcarPasso(); trocar({ ...VAZIO }) }, [marcarPasso, trocar])

  const marcarPonto = useCallback<Paineis['marcarPonto']>((p) => {
    const ponto: PontoDeRestauracao = { ...p, id: `pt-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, em: Date.now() }
    trocar({ ...atual.current, pontos: [ponto, ...atual.current.pontos].slice(0, MAX_PONTOS) })
    return ponto
  }, [trocar])

  const voltarAoPonto = useCallback((id: string) => {
    const ponto = atual.current.pontos.find((p) => p.id === id)
    if (!ponto) return false
    marcarPasso()
    trocar(antesDoPonto(atual.current, ponto))
    return true
  }, [marcarPasso, trocar])

  const desfazer = useCallback(() => {
    const anterior = pilha.current[pilha.current.length - 1]
    if (!anterior) return false
    pilha.current = pilha.current.slice(0, -1)
    refazerPilha.current = [...refazerPilha.current, atual.current].slice(-MAX_DESFAZER)
    contar()
    // Os pontos de restauração não voltam com o desfazer: são o histórico dos pedidos.
    trocar({ ...anterior, pontos: atual.current.pontos })
    return true
  }, [trocar])

  const refazer = useCallback(() => {
    const proximo = refazerPilha.current[refazerPilha.current.length - 1]
    if (!proximo) return false
    refazerPilha.current = refazerPilha.current.slice(0, -1)
    pilha.current = [...pilha.current, atual.current].slice(-MAX_DESFAZER)
    contar()
    trocar({ ...proximo, pontos: atual.current.pontos })
    return true
  }, [trocar])

  const esquecerMigracao = useCallback(() => trocar({ ...atual.current, migracao: null }), [trocar])
  const historico = useCallback((painel: string) => g.historico[painel] ?? [], [g])
  const pontos = useCallback((painel: string) => g.pontos.filter((p) => p.painel === painel), [g])

  return useMemo(() => ({
    paineis: g.paineis, historico, pontos, migracao: g.migracao ?? null, esquecerMigracao, salvar, excluir, voltarAoPadrao, marcarPasso, marcarPonto,
    voltarAoPonto, desfazer, refazer, podeDesfazer: tamanhos.desfazer > 0, podeRefazer: tamanhos.refazer > 0,
  }), [g.paineis, g.migracao, historico, pontos, esquecerMigracao, salvar, excluir, voltarAoPadrao, marcarPasso, marcarPonto, voltarAoPonto, desfazer, refazer, tamanhos])
}
