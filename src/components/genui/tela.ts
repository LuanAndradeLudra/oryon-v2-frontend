// A tela como descrição (desenho v2 §3, decisões do §16): TelaSpec com zonas, e as operações que a mudam.
//
// Versão 3 do schema (direção A): cada bloco diz a FONTE (leitura registrada) e a REPRESENTAÇÃO, o seu
// papel (faixa: número, gráfico ou lista), o grupo de assunto e a prioridade. Onde e de que tamanho ele
// fica é o organizador do app que decide (`painel/organizador.ts`); o pedido só pode dar intenções
// ("em destaque", "no topo do grupo", "lado a lado").
//
// O Copiloto e a edição por clique geram AS MESMAS operações. Toda operação passa pelo validador antes
// de entrar: fonte só do registro, representação que a fonte aceita, papel coerente. Operação recusada
// não muda nada e diz por quê (o motivo volta ao Copiloto como mensagem, nunca silêncio).

import {
  FAIXA_DO_VISUAL, NOME_DO_VISUAL, ehGrupo, ehVisual, fonteDoBloco, grupoPorId,
  type Faixa, type FonteDoPainel, type GrupoDoPainel, type VisualDoBloco,
} from './painel/fontesDoPainel'

export const VERSAO_DO_SCHEMA = 3
/** Limites contra o "cemitério" (§7). */
export const MAX_BLOCOS = 16
export const MAX_PAINEIS = 8

export const PERIODOS = ['7d', '30d', '90d'] as const
export type PeriodoDoPainel = (typeof PERIODOS)[number]
export const PERIODO_PADRAO: PeriodoDoPainel = '30d'
export const DIAS_DO_PERIODO: Record<PeriodoDoPainel, number> = { '7d': 7, '30d': 30, '90d': 90 }
export const ehPeriodo = (p: unknown): p is PeriodoDoPainel => typeof p === 'string' && (PERIODOS as readonly string[]).includes(p)

export interface BlocoDaTela {
  id: string
  /** A leitura registrada (o dado vai por referência; nunca o número). */
  fonte: string
  /** A representação, entre as que a fonte aceita. */
  visual: VisualDoBloco
  /** A faixa do bloco: números em cima, gráficos no meio, listas embaixo. */
  papel: Faixa
  /** O assunto (o grupo com título onde o bloco fica). */
  grupo: GrupoDoPainel
  /** Ordem dentro da faixa do grupo (menor primeiro). */
  prioridade: number
  titulo: string
  /** A pessoa deu outro nome: trocar a representação não muda mais o título. */
  tituloProprio?: boolean
  /** Intenção "em destaque": primeiro da faixa e com o dobro da largura. */
  destaque?: boolean
  /** Intenção "no topo do grupo": abre o grupo, antes da faixa dos números. */
  topo?: boolean
  /** Intenção "lado a lado": os blocos com o mesmo `par` ficam na mesma linha. */
  par?: string
  /** Só as métricas do catálogo: chave, rótulo e unidade (para achar a fonte sem o catálogo). */
  args?: Record<string, string>
}

export interface TelaSpec {
  tela: 'dashboard'
  painel: string
  titulo: string
  escopo: { tipo: 'pessoal'; dono: string | null }
  versaoDoSchema: 3
  parametros: { periodo: PeriodoDoPainel; unidade: string | null }
  zonas: { principal: { tipo: 'livre'; blocos: BlocoDaTela[] } }
}

export type IntencaoDePosicao = 'destaque' | 'topo' | 'normal'

export type Operacao =
  | { op: 'criar_painel'; painel: string; titulo: string; periodo?: PeriodoDoPainel }
  | { op: 'adicionar'; bloco: BlocoDaTela }
  | { op: 'remover'; blocoId: string }
  /** Muda a ordem: o bloco vai para antes de `antesDe` (que pode ser de outro grupo, com o mesmo papel); null = fim da faixa. */
  | { op: 'mover'; blocoId: string; antesDe: string | null }
  | { op: 'trocar_visual'; blocoId: string; visual: VisualDoBloco }
  | { op: 'posicionar'; blocoId: string; intencao: IntencaoDePosicao }
  | { op: 'lado_a_lado'; blocoIds: string[] }
  | { op: 'renomear'; alvo: 'painel' | string; titulo: string }
  | { op: 'periodo'; periodo: PeriodoDoPainel }

export type ResultadoDaOperacao = { ok: true; spec: TelaSpec } | { ok: false; motivo: string }

const TITULO_MAX = 60

export function novoPainel(painel: string, titulo: string, dono: string | null, periodo: PeriodoDoPainel = PERIODO_PADRAO): TelaSpec {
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
const comBlocos = (s: TelaSpec, blocos: BlocoDaTela[]): TelaSpec => ({ ...s, zonas: { ...s.zonas, principal: { ...s.zonas.principal, blocos } } })

/** Um bloco novo de uma fonte numa representação (null se a fonte não aceita: nunca se inventa bloco). */
export function montarBloco(
  f: FonteDoPainel,
  opcoes: { id: string; visual?: VisualDoBloco; prioridade?: number; titulo?: string; destaque?: boolean; topo?: boolean },
): BlocoDaTela | null {
  const visual = opcoes.visual ?? (Object.keys(f.visuais)[0] as VisualDoBloco)
  const tituloDaFonte = f.visuais[visual]
  if (!tituloDaFonte) return null
  return {
    id: opcoes.id,
    fonte: f.id,
    visual,
    papel: FAIXA_DO_VISUAL[visual],
    grupo: f.grupo,
    prioridade: opcoes.prioridade ?? 0,
    titulo: (opcoes.titulo ?? tituloDaFonte).slice(0, TITULO_MAX),
    ...(opcoes.titulo ? { tituloProprio: true } : {}),
    ...(opcoes.destaque ? { destaque: true } : {}),
    ...(opcoes.topo ? { topo: true } : {}),
    ...(f.args ? { args: { ...f.args } } : {}),
  }
}

/** Um bloco entra só se a fonte for do registro, a representação for dela e o papel for coerente (§9). */
export function validarBloco(b: BlocoDaTela): string | null {
  if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !b.id) return 'bloco sem identificação'
  if (typeof b.fonte !== 'string') return 'bloco sem fonte'
  const fonte = fonteDoBloco(b)
  if (!fonte) return `leitura fora do registro: ${String(b.fonte)}`
  if (!ehVisual(b.visual)) return `representação fora do catálogo: ${String(b.visual)}`
  if (!fonte.visuais[b.visual]) return `“${fonte.rotulo}” não se mostra como ${NOME_DO_VISUAL[b.visual]}`
  if (b.papel !== FAIXA_DO_VISUAL[b.visual]) return 'papel que não combina com a representação'
  if (!ehGrupo(b.grupo)) return `grupo desconhecido: ${String(b.grupo)}`
  if (typeof b.prioridade !== 'number' || !Number.isFinite(b.prioridade)) return 'bloco sem prioridade'
  if (typeof b.titulo !== 'string' || !b.titulo.trim()) return 'bloco sem título'
  return null
}

/** Renumera as prioridades de cada faixa de cada grupo (1, 2, 3…), mantendo a ordem. */
export function normalizarPrioridades(blocos: BlocoDaTela[]): BlocoDaTela[] {
  const contagem = new Map<string, number>()
  const ordem = blocos.map((b, i) => ({ b, i })).sort((x, y) => x.b.prioridade - y.b.prioridade || x.i - y.i)
  const nova = new Map<string, number>()
  for (const { b } of ordem) {
    const k = `${b.grupo}|${b.papel}`
    const n = (contagem.get(k) ?? 0) + 1
    contagem.set(k, n)
    nova.set(b.id, n)
  }
  // Par que ficou com um bloco só não é mais par.
  const pares = new Map<string, number>()
  for (const b of blocos) if (b.par) pares.set(b.par, (pares.get(b.par) ?? 0) + 1)
  return blocos.map((b) => {
    const p = nova.get(b.id)!
    const semPar = b.par && (pares.get(b.par) ?? 0) < 2
    if (p === b.prioridade && !semPar) return b
    const x = { ...b, prioridade: p }
    if (semPar) delete x.par
    return x
  })
}

/** Tira da descrição o que não passa no validador (o armazenamento e o Copiloto passam por aqui). */
export function validarTela(s: TelaSpec): { spec: TelaSpec; descartados: Array<{ id: string; motivo: string }> } {
  const descartados: Array<{ id: string; motivo: string }> = []
  const vistos = new Set<string>()
  const blocos = (Array.isArray(s.zonas?.principal?.blocos) ? s.zonas.principal.blocos : []).filter((b) => {
    const motivo = validarBloco(b) ?? (vistos.has(b.id) ? 'bloco repetido' : null)
    if (motivo) { descartados.push({ id: String(b?.id), motivo }); return false }
    vistos.add(b.id)
    return true
  })
  const periodo = ehPeriodo(s.parametros?.periodo) ? s.parametros.periodo : PERIODO_PADRAO
  return { spec: { ...comBlocos(s, normalizarPrioridades(blocos.slice(0, MAX_BLOCOS))), parametros: { ...s.parametros, periodo } }, descartados }
}

const proximaPrioridade = (blocos: BlocoDaTela[], grupo: GrupoDoPainel, papel: Faixa) =>
  blocos.filter((b) => b.grupo === grupo && b.papel === papel).reduce((m, b) => Math.max(m, b.prioridade), 0) + 1

/** Aplica uma operação. Pura: devolve a nova descrição ou o motivo da recusa (a descrição não muda). */
export function aplicarOperacao(spec: TelaSpec | null, op: Operacao, ctx: { dono?: string | null } = {}): ResultadoDaOperacao {
  if (op.op === 'criar_painel') {
    const titulo = op.titulo?.trim()
    if (!op.painel || !titulo) return { ok: false, motivo: 'painel sem nome' }
    return { ok: true, spec: novoPainel(op.painel, titulo, ctx.dono ?? null, op.periodo) }
  }
  if (!spec) return { ok: false, motivo: 'nenhum painel aberto' }
  const blocos = blocosDe(spec)
  const achar = (id: string) => blocos.find((b) => b.id === id)
  const trocar = (id: string, f: (b: BlocoDaTela) => BlocoDaTela) => blocos.map((b) => (b.id === id ? f(b) : b))
  const fim = (novos: BlocoDaTela[]): ResultadoDaOperacao => ({ ok: true, spec: comBlocos(spec, normalizarPrioridades(novos)) })
  const naoEsta = { ok: false as const, motivo: 'esse bloco não está no painel' }

  switch (op.op) {
    case 'adicionar': {
      const motivo = validarBloco(op.bloco)
      if (motivo) return { ok: false, motivo }
      if (achar(op.bloco.id)) return { ok: false, motivo: 'bloco repetido' }
      if (blocos.some((b) => b.fonte === op.bloco.fonte && b.visual === op.bloco.visual)) return { ok: false, motivo: `“${op.bloco.titulo}” já está no painel` }
      if (blocos.length >= MAX_BLOCOS) return { ok: false, motivo: `o painel já tem ${MAX_BLOCOS} blocos; tire um antes` }
      const prioridade = op.bloco.prioridade > 0 ? op.bloco.prioridade : proximaPrioridade(blocos, op.bloco.grupo, op.bloco.papel)
      // Entrar com prioridade de quem já está empurra os outros (o novo vem antes no empate).
      const empurrados = blocos.map((b) => (b.grupo === op.bloco.grupo && b.papel === op.bloco.papel && b.prioridade >= prioridade ? { ...b, prioridade: b.prioridade + 1 } : b))
      return fim([...empurrados, { ...op.bloco, prioridade }])
    }
    case 'remover': {
      if (!achar(op.blocoId)) return naoEsta
      return fim(blocos.filter((b) => b.id !== op.blocoId))
    }
    case 'mover': {
      const b = achar(op.blocoId)
      if (!b) return naoEsta
      if (op.antesDe === op.blocoId) return { ok: true, spec }
      if (op.antesDe === null) return fim(trocar(b.id, (x) => ({ ...x, prioridade: proximaPrioridade(blocos, x.grupo, x.papel) })))
      const alvo = achar(op.antesDe)
      if (!alvo) return naoEsta
      if (alvo.papel !== b.papel) return { ok: false, motivo: `um bloco de ${b.papel === 'numero' ? 'número' : b.papel === 'grafico' ? 'gráfico' : 'lista'} fica na faixa dele; para mudar de faixa, troque a representação` }
      const novos = blocos.map((x) => {
        if (x.id === b.id) return { ...x, grupo: alvo.grupo, prioridade: alvo.prioridade - 0.5 }
        return x
      })
      return fim(novos)
    }
    case 'trocar_visual': {
      const b = achar(op.blocoId)
      if (!b) return naoEsta
      const fonte = fonteDoBloco(b)
      if (!fonte) return { ok: false, motivo: 'fonte desconhecida' }
      if (!fonte.visuais[op.visual]) {
        const aceita = Object.keys(fonte.visuais).map((v) => NOME_DO_VISUAL[v as VisualDoBloco])
        return { ok: false, motivo: `“${b.titulo}” não se mostra como ${NOME_DO_VISUAL[op.visual]} (só ${aceita.join(' ou ')})` }
      }
      if (b.visual === op.visual) return { ok: false, motivo: `“${b.titulo}” já está como ${NOME_DO_VISUAL[op.visual]}` }
      if (blocos.some((x) => x.id !== b.id && x.fonte === b.fonte && x.visual === op.visual)) return { ok: false, motivo: `já há “${fonte.visuais[op.visual]}” no painel` }
      const papel = FAIXA_DO_VISUAL[op.visual]
      return fim(trocar(b.id, (x) => ({
        ...x,
        visual: op.visual,
        papel,
        titulo: x.tituloProprio ? x.titulo : fonte.visuais[op.visual]!,
        prioridade: papel === x.papel ? x.prioridade : proximaPrioridade(blocos, x.grupo, papel),
      })))
    }
    case 'posicionar': {
      const b = achar(op.blocoId)
      if (!b) return naoEsta
      if (op.intencao === 'destaque') return fim(trocar(b.id, (x) => ({ ...x, destaque: true, prioridade: 0 })))
      if (op.intencao === 'topo') {
        // Um bloco por vez no topo do grupo: o que estava volta ao lugar.
        return fim(blocos.map((x) => {
          if (x.id === b.id) { const y = { ...x, topo: true }; delete y.par; return y }
          if (x.topo && x.grupo === b.grupo) { const y = { ...x }; delete y.topo; return y }
          return x
        }))
      }
      return fim(trocar(b.id, (x) => { const y = { ...x }; delete y.destaque; delete y.topo; delete y.par; return y }))
    }
    case 'lado_a_lado': {
      const ids = [...new Set(op.blocoIds)]
      if (ids.length < 2) return { ok: false, motivo: 'diga dois blocos para ficarem lado a lado' }
      if (ids.length > 3) return { ok: false, motivo: 'no máximo três blocos lado a lado' }
      const alvos = ids.map(achar)
      if (alvos.some((x) => !x)) return naoEsta
      const ancora = alvos[0]!
      const par = `par-${ancora.id}`
      return fim(blocos.map((x) => {
        if (ids.includes(x.id)) { const y = { ...x, grupo: ancora.grupo, par }; delete y.topo; return y }
        // Quem estava no mesmo par e não foi citado sai do par.
        if (x.par === par) { const y = { ...x }; delete y.par; return y }
        return x
      }))
    }
    case 'renomear': {
      const titulo = op.titulo?.trim().slice(0, TITULO_MAX)
      if (!titulo) return { ok: false, motivo: 'nome vazio' }
      if (op.alvo === 'painel') return { ok: true, spec: { ...spec, titulo } }
      if (!achar(op.alvo)) return naoEsta
      return fim(trocar(op.alvo, (x) => ({ ...x, titulo, tituloProprio: true })))
    }
    case 'periodo': {
      if (!ehPeriodo(op.periodo)) return { ok: false, motivo: 'período que o painel não tem (7, 30 ou 90 dias)' }
      if (spec.parametros.periodo === op.periodo) return { ok: false, motivo: `o painel já está nos últimos ${DIAS_DO_PERIODO[op.periodo]} dias` }
      return { ok: true, spec: { ...spec, parametros: { ...spec.parametros, periodo: op.periodo } } }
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

/** O bloco que a operação mexe (para o anel e para esperar o dado). */
export function blocoDaOperacao(op: Operacao): string | null {
  switch (op.op) {
    case 'adicionar': return op.bloco.id
    case 'remover': case 'mover': case 'trocar_visual': case 'posicionar': return op.blocoId
    case 'lado_a_lado': return op.blocoIds[0] ?? null
    case 'renomear': return op.alvo === 'painel' ? null : op.alvo
    default: return null
  }
}

/** O nome do bloco na frase ("agendamentos por dia"). */
export const nomeNaFrase = (b: Pick<BlocoDaTela, 'titulo'>) => b.titulo.charAt(0).toLowerCase() + b.titulo.slice(1)

/** A linha do Copiloto enquanto faz a operação. */
export function narrar(op: Operacao, spec: TelaSpec | null): string {
  const bloco = (id: string) => (spec ? blocosDe(spec).find((b) => b.id === id) : undefined)
  const nome = (id: string) => { const b = bloco(id); return b ? nomeNaFrase(b) : 'o bloco' }
  switch (op.op) {
    case 'criar_painel': return `Criando o painel “${op.titulo}”…`
    case 'adicionar': return `Lendo ${nomeNaFrase(op.bloco)} (${grupoPorId(op.bloco.grupo).titulo})…`
    case 'remover': return `Tirando ${nome(op.blocoId)}…`
    case 'mover': return `Mudando ${nome(op.blocoId)} de lugar…`
    case 'trocar_visual': return `Redesenhando ${nome(op.blocoId)} como ${NOME_DO_VISUAL[op.visual]}…`
    case 'posicionar': return op.intencao === 'destaque' ? `Pondo ${nome(op.blocoId)} em destaque…` : op.intencao === 'topo' ? `Levando ${nome(op.blocoId)} para o topo do grupo…` : `Devolvendo ${nome(op.blocoId)} ao lugar dele…`
    case 'lado_a_lado': return `Pondo ${op.blocoIds.map(nome).join(' e ')} lado a lado…`
    case 'renomear': return op.alvo === 'painel' ? `Renomeando o painel para “${op.titulo}”…` : `Renomeando ${nome(op.alvo)} para “${op.titulo}”…`
    case 'periodo': return `Relendo os números dos últimos ${DIAS_DO_PERIODO[op.periodo]} dias…`
  }
}

/** O que fica escrito quando a operação termina (sem dado; o dado, quando houver, vem da leitura). */
export function descreverFeito(op: Operacao, spec: TelaSpec | null): string {
  const bloco = (id: string) => (spec ? blocosDe(spec).find((b) => b.id === id) : undefined)
  const nome = (id: string) => { const b = bloco(id); return b ? `“${b.titulo}”` : 'o bloco' }
  switch (op.op) {
    case 'criar_painel': return `Criei o painel “${op.titulo}”.`
    case 'adicionar': return `Acrescentei “${op.bloco.titulo}”.`
    case 'remover': return `Tirei ${nome(op.blocoId)}.`
    case 'mover': return `Mudei ${nome(op.blocoId)} de lugar.`
    case 'trocar_visual': return `${nome(op.blocoId)} agora é ${NOME_DO_VISUAL[op.visual]}.`
    case 'posicionar': return op.intencao === 'destaque' ? `${nome(op.blocoId)} ficou em destaque; o resto da faixa se reorganizou.` : op.intencao === 'topo' ? `${nome(op.blocoId)} abre o grupo agora.` : `${nome(op.blocoId)} voltou ao lugar dele.`
    case 'lado_a_lado': return `${op.blocoIds.map(nome).join(' e ')} estão lado a lado.`
    case 'renomear': return op.alvo === 'painel' ? `O painel agora se chama “${op.titulo}”.` : `Renomeei para “${op.titulo}”.`
    case 'periodo': return `O painel agora mostra os últimos ${DIAS_DO_PERIODO[op.periodo]} dias, comparados aos ${DIAS_DO_PERIODO[op.periodo]} anteriores.`
  }
}

// ─── Migração da versão 2 (prévia anterior) ──────────────────────────────────

/** A fonte da v2 → a fonte e a representação da v3 (as que não têm equivalente ficam de fora, avisadas). */
const DA_V2: Record<string, (tipo: string) => { fonte: string; visual: VisualDoBloco } | null> = {
  fila: () => ({ fonte: 'fila', visual: 'numero' }),
  ia: () => ({ fonte: 'ia', visual: 'numero' }),
  parados: (t) => ({ fonte: 'parados', visual: t === 'lista' ? 'tabela' : 'numero' }),
  agendamentos: () => ({ fonte: 'agendamentos', visual: 'numero' }),
  conversas_novas: () => ({ fonte: 'conversas', visual: 'numero' }),
  resolvidas: () => ({ fonte: 'resolvidas', visual: 'numero' }),
  tempo_resposta: () => ({ fonte: 'tempo', visual: 'numero' }),
  contatos_novos: () => ({ fonte: 'contatos_novos', visual: 'numero' }),
  origem: () => ({ fonte: 'origem', visual: 'rosca' }),
  funil: (t) => ({ fonte: 'funil', visual: t === 'barras' ? 'barras' : 'rosca' }),
  valor_aberto: () => ({ fonte: 'valor', visual: 'numero' }),
  metas: () => ({ fonte: 'metas', visual: 'metas' }),
}

const PERIODO_DA_V2: Record<string, PeriodoDoPainel> = { hoje: '7d', ontem: '7d', '7d': '7d', '30d': '30d', mes: '30d', mes_anterior: '30d', '90d': '90d' }

interface BlocoV2 { id?: unknown; tipo?: unknown; fonte?: unknown; titulo?: unknown; tituloProprio?: unknown; dados?: { args?: Record<string, unknown> } }

/**
 * Migra uma descrição da versão 2 (colunas fixas, sem papel nem grupo) para a 3. Blocos sem
 * equivalente (equipe, campanhas, onde a IA transferiu, unidades lado a lado) ficam de fora e voltam em
 * `descartados`, para a tela avisar. Devolve null se nem a forma da v2 a descrição tem.
 */
export function migrarDaV2(bruto: unknown): { spec: TelaSpec; descartados: string[] } | null {
  const s = bruto as { versaoDoSchema?: unknown; painel?: unknown; titulo?: unknown; escopo?: { dono?: unknown }; parametros?: { periodo?: unknown }; zonas?: { principal?: { blocos?: unknown } } } | null
  if (!s || typeof s !== 'object' || s.versaoDoSchema !== 2 || typeof s.painel !== 'string' || typeof s.titulo !== 'string') return null
  const brutos = Array.isArray(s.zonas?.principal?.blocos) ? (s.zonas!.principal!.blocos as BlocoV2[]) : []
  const periodo = PERIODO_DA_V2[String(s.parametros?.periodo)] ?? PERIODO_PADRAO
  const spec = novoPainel(s.painel, s.titulo, typeof s.escopo?.dono === 'string' ? s.escopo.dono : null, periodo)
  const blocos: BlocoDaTela[] = []
  const descartados: string[] = []
  brutos.forEach((b, i) => {
    const titulo = typeof b?.titulo === 'string' ? b.titulo : 'bloco'
    const fonteV2 = typeof b?.fonte === 'string' ? b.fonte : ''
    let alvo: { fonte: string; visual: VisualDoBloco } | null = null
    let args: Record<string, string> | undefined
    if (fonteV2.startsWith('metrica:')) {
      const a = b.dados?.args ?? {}
      if (typeof a.chave === 'string' && typeof a.rotulo === 'string') {
        if (a.chave === 'appointments_scheduled') alvo = { fonte: 'agendamentos', visual: b.tipo === 'barras' ? 'linha' : 'numero' }
        else {
          alvo = { fonte: fonteV2, visual: b.tipo === 'barras' ? 'linha' : 'numero' }
          args = { chave: a.chave, rotulo: a.rotulo, unidade: typeof a.unidade === 'string' ? a.unidade : 'count' }
        }
      }
    } else alvo = DA_V2[fonteV2]?.(String(b?.tipo)) ?? null
    const fonte = alvo ? fonteDoBloco({ fonte: alvo.fonte, args }) : null
    const novo = fonte && alvo ? montarBloco(fonte, { id: typeof b.id === 'string' && b.id ? b.id : `b-${i}`, visual: alvo.visual, prioridade: i + 1, ...(b.tituloProprio === true ? { titulo } : {}) }) : null
    if (!novo || blocos.some((x) => x.fonte === novo.fonte && x.visual === novo.visual)) { if (!novo) descartados.push(titulo); return }
    blocos.push(novo)
  })
  return { spec: validarTela(comBlocos(spec, blocos)).spec, descartados }
}
