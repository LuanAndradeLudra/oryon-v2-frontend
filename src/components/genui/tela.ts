// A tela como descrição (desenho v2 §3): TelaSpec com zonas, e as operações que a mudam.
//
// O Copiloto e a edição por clique geram AS MESMAS operações (§5.4). Toda operação passa pelo
// validador antes de entrar: bloco só do catálogo, dado só por referência a consulta registrada e
// coerente com a fonte. Operação recusada não muda nada e diz por quê.

import { CONSULTAS } from './consultas'
import {
  ROTULO_DO_PERIODO, ehPeriodo, fonteDoBloco, montarBloco,
  type BlocoDoPainel, type Colunas, type PeriodoDoPainel,
} from './fontes'
import { TIPOS_DO_CATALOGO, type Consulta, type OryonView, type TipoDeBloco } from './tipos'

export const VERSAO_DO_SCHEMA = 2
/** Limites contra o "cemitério" (§7). */
export const MAX_BLOCOS = 12
export const MAX_PAINEIS = 8

export interface TelaSpec {
  tela: 'dashboard'
  painel: string
  titulo: string
  escopo: { tipo: 'pessoal'; dono: string | null }
  versaoDoSchema: 2
  parametros: { periodo: PeriodoDoPainel; unidade: string | null }
  zonas: { principal: { tipo: 'livre'; blocos: BlocoDoPainel[] } }
}

export type Operacao =
  | { op: 'criar_painel'; painel: string; titulo: string; periodo?: PeriodoDoPainel }
  | { op: 'adicionar'; bloco: BlocoDoPainel; posicao?: number }
  | { op: 'remover'; blocoId: string }
  | { op: 'mover'; blocoId: string; posicao: number }
  | { op: 'configurar'; blocoId: string; mudancas: { tipo?: TipoDeBloco; periodo?: PeriodoDoPainel; porUnidade?: boolean; colunas?: Colunas } }
  | { op: 'renomear'; alvo: 'painel' | string; titulo: string }

export type ResultadoDaOperacao = { ok: true; spec: TelaSpec } | { ok: false; motivo: string }

const CATALOGO = new Set<string>(TIPOS_DO_CATALOGO)
const COLUNAS = new Set([4, 6, 8, 12])
const TITULO_MAX = 60

export function novoPainel(painel: string, titulo: string, dono: string | null, periodo: PeriodoDoPainel = '7d'): TelaSpec {
  return {
    tela: 'dashboard',
    painel,
    titulo: titulo.slice(0, TITULO_MAX),
    escopo: { tipo: 'pessoal', dono },
    versaoDoSchema: VERSAO_DO_SCHEMA,
    parametros: { periodo, unidade: null },
    zonas: { principal: { tipo: 'livre', blocos: [] } },
  }
}

export const blocosDe = (s: TelaSpec) => s.zonas.principal.blocos
const comBlocos = (s: TelaSpec, blocos: BlocoDoPainel[]): TelaSpec => ({ ...s, zonas: { ...s.zonas, principal: { ...s.zonas.principal, blocos } } })

/** Um bloco entra só se for do catálogo, com consulta registrada e coerente com a fonte (§9). */
export function validarBloco(b: BlocoDoPainel, consultas: Record<string, Consulta> = CONSULTAS): string | null {
  if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !b.id) return 'bloco sem identificação'
  if (!CATALOGO.has(b.tipo)) return `componente fora do catálogo: ${String(b.tipo)}`
  if (!b.dados || typeof b.dados.consulta !== 'string' || !consultas[b.dados.consulta]) return `leitura fora do registro: ${String(b.dados?.consulta)}`
  if (typeof b.titulo !== 'string' || !b.titulo.trim()) return 'bloco sem título'
  if (!COLUNAS.has(b.colunas)) return 'largura fora da grade'
  const fonte = typeof b.fonte === 'string' ? fonteDoBloco(b) : null
  if (!fonte) return `fonte desconhecida: ${String(b.fonte)}`
  if (fonte.tipos[b.tipo] !== b.dados.consulta) return `“${fonte.rotulo}” não se mostra como ${b.tipo}`
  if (b.periodo !== undefined && (!fonte.segue || !ehPeriodo(b.periodo))) return 'período que a fonte não aceita'
  return null
}

/** Tira da descrição o que não passa no validador (o armazenamento e o Copiloto passam por aqui). */
export function validarTela(s: TelaSpec, consultas: Record<string, Consulta> = CONSULTAS): { spec: TelaSpec; descartados: Array<{ id: string; motivo: string }> } {
  const descartados: Array<{ id: string; motivo: string }> = []
  const vistos = new Set<string>()
  const blocos = (Array.isArray(s.zonas?.principal?.blocos) ? s.zonas.principal.blocos : []).filter((b) => {
    const motivo = validarBloco(b, consultas) ?? (vistos.has(b.id) ? 'bloco repetido' : null)
    if (motivo) { descartados.push({ id: String(b?.id), motivo }); return false }
    vistos.add(b.id)
    return true
  })
  return { spec: comBlocos(s, blocos.slice(0, MAX_BLOCOS)), descartados }
}

const limitar = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(Number.isFinite(n) ? n : max)))

/** Aplica uma operação. Pura: devolve a nova descrição ou o motivo da recusa (a descrição não muda). */
export function aplicarOperacao(
  spec: TelaSpec | null,
  op: Operacao,
  ctx: { dono?: string | null; consultas?: Record<string, Consulta> } = {},
): ResultadoDaOperacao {
  if (op.op === 'criar_painel') {
    const titulo = op.titulo?.trim()
    if (!op.painel || !titulo) return { ok: false, motivo: 'painel sem nome' }
    return { ok: true, spec: novoPainel(op.painel, titulo, ctx.dono ?? null, op.periodo) }
  }
  if (!spec) return { ok: false, motivo: 'nenhum painel aberto' }
  const blocos = blocosDe(spec)
  const indice = (id: string) => blocos.findIndex((b) => b.id === id)

  switch (op.op) {
    case 'adicionar': {
      const motivo = validarBloco(op.bloco, ctx.consultas)
      if (motivo) return { ok: false, motivo }
      if (indice(op.bloco.id) >= 0) return { ok: false, motivo: 'bloco repetido' }
      if (blocos.length >= MAX_BLOCOS) return { ok: false, motivo: `o painel já tem ${MAX_BLOCOS} blocos` }
      const novos = blocos.slice()
      novos.splice(limitar(op.posicao ?? blocos.length, blocos.length), 0, op.bloco)
      return { ok: true, spec: comBlocos(spec, novos) }
    }
    case 'remover': {
      if (indice(op.blocoId) < 0) return { ok: false, motivo: 'esse bloco não está no painel' }
      return { ok: true, spec: comBlocos(spec, blocos.filter((b) => b.id !== op.blocoId)) }
    }
    case 'mover': {
      const i = indice(op.blocoId)
      if (i < 0) return { ok: false, motivo: 'esse bloco não está no painel' }
      const novos = blocos.slice()
      const [b] = novos.splice(i, 1)
      novos.splice(limitar(op.posicao, novos.length), 0, b)
      return { ok: true, spec: comBlocos(spec, novos) }
    }
    case 'configurar': {
      const i = indice(op.blocoId)
      if (i < 0) return { ok: false, motivo: 'esse bloco não está no painel' }
      const atual = blocos[i]
      const fonte = fonteDoBloco(atual)
      if (!fonte) return { ok: false, motivo: 'fonte desconhecida' }
      const m = op.mudancas
      if (m.tipo && !fonte.tipos[m.tipo]) return { ok: false, motivo: `“${fonte.rotulo}” não se mostra assim` }
      if (m.periodo && !fonte.segue) return { ok: false, motivo: `“${fonte.rotulo}” é de agora: não muda com o período` }
      if (m.porUnidade && !fonte.porUnidade) return { ok: false, motivo: `“${fonte.rotulo}” não tem número por unidade` }
      const periodo = m.periodo ?? atual.periodo
      const porUnidade = m.porUnidade ?? atual.porUnidade
      const novo = montarBloco(fonte, {
        id: atual.id,
        tipo: m.tipo ?? atual.tipo,
        periodo,
        porUnidade,
        colunas: m.colunas ?? atual.colunas,
        ...(atual.tituloProprio ? { titulo: atual.titulo } : {}),
      })
      if (!novo) return { ok: false, motivo: 'combinação que a fonte não tem' }
      const motivo = validarBloco(novo, ctx.consultas)
      if (motivo) return { ok: false, motivo }
      const novos = blocos.slice()
      novos[i] = novo
      return { ok: true, spec: comBlocos(spec, novos) }
    }
    case 'renomear': {
      const titulo = op.titulo?.trim().slice(0, TITULO_MAX)
      if (!titulo) return { ok: false, motivo: 'nome vazio' }
      if (op.alvo === 'painel') return { ok: true, spec: { ...spec, titulo } }
      const i = indice(op.alvo)
      if (i < 0) return { ok: false, motivo: 'esse bloco não está no painel' }
      const novos = blocos.slice()
      novos[i] = { ...novos[i], titulo, tituloProprio: true }
      return { ok: true, spec: comBlocos(spec, novos) }
    }
  }
}

/** Aplica uma lista; a recusada é pulada e anotada (as outras seguem). */
export function aplicarOperacoes(spec: TelaSpec | null, ops: Operacao[], ctx: Parameters<typeof aplicarOperacao>[2] = {}) {
  let atual = spec
  const recusadas: Array<{ op: Operacao; motivo: string }> = []
  for (const op of ops) {
    const r = aplicarOperacao(atual, op, ctx)
    if (r.ok) atual = r.spec
    else recusadas.push({ op, motivo: r.motivo })
  }
  return { spec: atual, recusadas }
}

/** A descrição como visão para o motor de blocos (mesmo renderer, mesmo cache por bloco). */
export function visaoDoPainel(s: TelaSpec): OryonView {
  return { id: `painel:${s.painel}`, titulo: s.titulo, receita: 'painel', layout: 'grade', parametros: { ...s.parametros }, blocos: blocosDe(s), versao: 1 }
}

/** O nome do bloco na narração ("agendamentos de ontem"). */
export const nomeNaFrase = (b: Pick<BlocoDoPainel, 'titulo'>) => b.titulo.charAt(0).toLowerCase() + b.titulo.slice(1)

const TIPO_NA_FRASE: Partial<Record<TipoDeBloco, string>> = { metrica: 'número', barras: 'barras', lista: 'lista', alerta: 'aviso' }
const LARGURA_NA_FRASE: Record<Colunas, string> = { 4: 'um terço', 6: 'metade', 8: 'dois terços', 12: 'largura inteira' }

/** A linha que o Copiloto diz enquanto aplica a operação. */
export function narrar(op: Operacao, spec: TelaSpec | null): string {
  const bloco = (id: string) => spec ? blocosDe(spec).find((b) => b.id === id) : undefined
  switch (op.op) {
    case 'criar_painel': return `Criando o painel “${op.titulo}”…`
    case 'adicionar': return `Acrescentando: ${nomeNaFrase(op.bloco)}…`
    case 'remover': { const b = bloco(op.blocoId); return b ? `Tirando: ${nomeNaFrase(b)}…` : 'Tirando um bloco…' }
    case 'mover': {
      const b = bloco(op.blocoId)
      const onde = op.posicao === 0 ? 'para o topo' : spec && op.posicao >= blocosDe(spec).length - 1 ? 'para o fim' : 'de lugar'
      return b ? `Movendo ${nomeNaFrase(b)} ${onde}…` : 'Movendo um bloco…'
    }
    case 'configurar': {
      const b = bloco(op.blocoId)
      const nome = b ? nomeNaFrase(b) : 'o bloco'
      const m = op.mudancas
      if (m.porUnidade) return `Abrindo ${nome} por unidade…`
      if (m.tipo) return `Trocando ${nome} para ${TIPO_NA_FRASE[m.tipo] ?? m.tipo}…`
      if (m.periodo) return `Mudando ${nome} para ${ROTULO_DO_PERIODO[m.periodo]}…`
      if (m.colunas) return `Deixando ${nome} com ${LARGURA_NA_FRASE[m.colunas]}…`
      return `Ajustando ${nome}…`
    }
    case 'renomear': return op.alvo === 'painel' ? `Renomeando o painel para “${op.titulo}”…` : `Renomeando o bloco para “${op.titulo}”…`
  }
}
