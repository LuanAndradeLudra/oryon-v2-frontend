// O pedido de campanha entendido por regras (sem IA): para quem, sobre o quê e quando. Puro e
// testável. O público sai das etiquetas e etapas REAIS da empresa ou de "quem não conversa há N
// dias"; o modelo de mensagem é escolhido PELO ASSUNTO do pedido — se nenhum modelo aprovado fala do
// assunto, o Copiloto diz isso em vez de escolher um sem relação.

import { normalizar, type PlanoDeCampanha } from '../regras'

export type QuandoDaCampanha = PlanoDeCampanha['quando']

export type PublicoDoPedido =
  | { tipo: 'sumidos'; dias: number; diasDito: boolean }
  | { tipo: 'filtro'; etiquetas: Array<{ id: string; nome: string }>; etapas: Array<{ key: string; rotulo: string }> }
  | { tipo: 'todos' }

export interface PedidoDeCampanha {
  texto: string
  /** O objetivo em uma frase. */
  objetivo: string
  tipo: 'Reativação' | 'Segmento' | 'Comunicado'
  publico: PublicoDoPedido
  /** As palavras do assunto (para escolher o modelo aprovado). */
  assunto: string[]
  quando: QuandoDaCampanha
  /** O horário foi dito no pedido (sem isso o Copiloto propõe o próximo horário permitido). */
  quandoDito: boolean
  nome: string
}

export interface CatalogoDoPedido {
  etiquetas: Array<{ id: string; name: string }>
  etapas: Array<{ key: string; label: string }>
}

const NUMEROS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, quinze: 15, trinta: 30, sessenta: 60, noventa: 90 }
const DIAS_DA_UNIDADE: Record<string, number> = { dia: 1, dias: 1, semana: 7, semanas: 7, mes: 30, meses: 30, ano: 365, anos: 365 }
const DIAS_DA_SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']
const DIAS_COM_ACENTO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

const SUMIDOS = /\b(nao (conversa|conversam|fala|falam|volta|voltam|vem|veem|vieram|aparece|aparecem|retorna|retornam|responde|respondem)|sumi\w*|inativ\w*|faz tempo|parou de vir|pararam de vir|sem contato)\b/

/** "quem não conversa há 90 dias" → 90; "há 6 meses" → 180. */
export function lerDiasSemConversa(t: string): { dias: number; dito: boolean } | null {
  if (!SUMIDOS.test(t)) return null
  const m = /\b(?:ha|a mais de|mais de|faz)\s+(\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|doze|quinze|trinta|sessenta|noventa)\s+(dias?|semanas?|mes|meses|anos?)\b/.exec(t)
  if (!m) return { dias: 90, dito: false }
  const qtd = /\d/.test(m[1]) ? Number(m[1]) : NUMEROS[m[1]]
  return { dias: Math.max(1, Math.min(730, qtd * DIAS_DA_UNIDADE[m[2]])), dito: true }
}

/** A frase do horário pedido ("terça, às 09:00"). */
export function descreverQuando(q: Omit<QuandoDaCampanha, 'descricao'>): string {
  const sufixo = q.hora !== undefined ? `, às ${String(q.hora).padStart(2, '0')}:00` : ''
  switch (q.pedido) {
    case 'amanha': return `amanhã${sufixo}`
    case 'hoje': return `hoje${sufixo}`
    case 'dia': return `${DIAS_COM_ACENTO[q.dia ?? 0]}${sufixo}`
    case 'semana': return `semana que vem${sufixo}`
    default: return `no próximo horário permitido${sufixo}`
  }
}

/** Quando: "terça de manhã", "amanhã às 14h", "semana que vem". */
export function lerQuando(t: string): { quando: QuandoDaCampanha; dito: boolean } {
  const hora = /(\d{1,2})\s*(?:h\b|:00|horas)/.exec(t)
  const h = hora ? Math.min(23, Number(hora[1])) : /\bde tarde|\ba tarde|\btarde\b/.test(t) ? 14 : /\bmanha\b/.test(t) ? 9 : undefined
  const d = DIAS_DA_SEMANA.findIndex((dia) => new RegExp(`\\b${dia}`).test(t))
  const com = (pedido: QuandoDaCampanha['pedido']) => ({ pedido, hora: h, descricao: descreverQuando({ pedido, hora: h }) })
  if (/\bamanha\b/.test(t)) return { dito: true, quando: com('amanha') }
  if (/\bhoje\b/.test(t)) return { dito: true, quando: com('hoje') }
  if (d >= 0) return { dito: true, quando: { pedido: 'dia', dia: d, hora: h, descricao: descreverQuando({ pedido: 'dia', dia: d, hora: h }) } }
  if (/semana que vem|proxima semana/.test(t)) return { dito: true, quando: com('semana') }
  return { dito: h !== undefined, quando: com('livre') }
}

/** O tipo da campanha sai do público. */
export const tipoDaCampanha = (p: PublicoDoPedido): PedidoDeCampanha['tipo'] => (p.tipo === 'sumidos' ? 'Reativação' : p.tipo === 'filtro' ? 'Segmento' : 'Comunicado')

/** Palavras que não dizem o assunto da mensagem. */
const SEM_ASSUNTO = new Set([
  'monte', 'monta', 'montar', 'crie', 'cria', 'criar', 'faca', 'faz', 'fazer', 'quero', 'queria', 'preciso', 'campanha', 'campanhas', 'disparo', 'mensagem',
  'mensagens', 'para', 'pra', 'quem', 'que', 'com', 'sem', 'nao', 'conversa', 'conversam', 'falam', 'gente', 'contatos', 'contato', 'pacientes', 'paciente',
  'clientes', 'cliente', 'todos', 'todas', 'mandar', 'enviar', 'manda', 'envia', 'dias', 'meses', 'semana', 'semanas', 'anos', 'amanha', 'hoje', 'manha',
  'tarde', 'noite', 'horas', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo', 'etiqueta', 'etapa', 'mais', 'menos', 'tambem', 'apenas',
  'whatsapp', 'aceitam', 'aceita', 'ultimo', 'ultima', 'desde', 'faz', 'tempo', 'proxima', 'nossa', 'nosso', 'nossos', 'deles', 'delas', 'eles', 'elas',
])

/** Sinônimos do assunto "voltar": quem sumiu costuma receber modelo de retorno. */
export const PALAVRAS_DE_RETORNO = ['volta', 'voltar', 'retorno', 'retornar', 'saudade', 'sentimos', 'faz tempo', 'revisao', 'reativ', 'sumiu']

function assuntoDoTexto(t: string, tirar: string[]): string[] {
  let resto = t
  for (const x of tirar) resto = resto.split(x).join(' ')
  const palavras = resto.split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !SEM_ASSUNTO.has(p) && !/^\d+$/.test(p))
  return [...new Set(palavras.map((p) => (p.length > 6 ? p.slice(0, -1) : p)))]
}

const primeiraMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function interpretarPedidoDeCampanha(texto: string, catalogo: CatalogoDoPedido, agora = Date.now()): PedidoDeCampanha | null {
  const original = texto.normalize('NFC').replace(/\s+/g, ' ').trim()
  const t = normalizar(original)
  if (!t) return null
  const etiquetas = catalogo.etiquetas.filter((e) => e.name.trim().length >= 3 && t.includes(normalizar(e.name.trim()))).map((e) => ({ id: e.id, nome: e.name }))
  const etapas = catalogo.etapas.filter((e) => e.label.trim().length >= 3 && t.includes(normalizar(e.label.trim()))).map((e) => ({ key: e.key, rotulo: e.label }))
  const sumidos = lerDiasSemConversa(t)
  const { quando, dito } = lerQuando(t)
  const publico: PublicoDoPedido = sumidos
    ? { tipo: 'sumidos', dias: sumidos.dias, diasDito: sumidos.dito }
    : etiquetas.length || etapas.length ? { tipo: 'filtro', etiquetas, etapas } : { tipo: 'todos' }
  const tirar = [...etiquetas.map((e) => normalizar(e.nome)), ...etapas.map((e) => normalizar(e.rotulo))]
  const assunto = assuntoDoTexto(t, tirar)
  if (sumidos) for (const p of PALAVRAS_DE_RETORNO) if (!assunto.includes(p)) assunto.push(p)
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date(agora))
  const objetivo = publico.tipo === 'sumidos'
    ? `Trazer de volta quem não conversa com a gente há ${publico.dias} dias.`
    : publico.tipo === 'filtro'
      ? `Falar com ${[etiquetas.length ? `quem tem a etiqueta ${etiquetas.map((e) => `“${e.nome}”`).join(' ou ')}` : '', etapas.length ? `quem está em ${etapas.map((e) => `“${e.rotulo}”`).join(' ou ')}` : ''].filter(Boolean).join(' e ')}.`
      : `${primeiraMaiuscula(original.replace(/[.!]+$/, ''))}.`
  const nome = publico.tipo === 'sumidos'
    ? `Reativação ${publico.dias} dias · ${mes}`
    : publico.tipo === 'filtro'
      ? `Campanha · ${[...etiquetas.map((e) => e.nome), ...etapas.map((e) => e.rotulo)].join(', ')}`.slice(0, 60)
      : `Campanha · ${mes}`
  return {
    texto: original,
    objetivo,
    tipo: tipoDaCampanha(publico),
    publico,
    assunto,
    quando,
    quandoDito: dito,
    nome,
  }
}

export type SecaoDaCampanha = 'objetivo' | 'publico' | 'mensagem' | 'quando' | 'custo' | 'revisao'

/** Um ajuste em texto mexe só na seção dele (o resto do pedido fica igual). */
export function ajustarPedidoDeCampanha(atual: PedidoDeCampanha, texto: string, catalogo: CatalogoDoPedido): { pedido: PedidoDeCampanha; secoes: SecaoDaCampanha[]; resposta: string } | null {
  const t = normalizar(texto)
  const novo = interpretarPedidoDeCampanha(texto, catalogo)
  if (!novo) return null
  if (/\b(modelo|template|mensagem|texto|assunto|fale de|falando de|sobre)\b/.test(t)) {
    const assunto = novo.assunto.filter((p) => !['modelo', 'template', 'troque', 'troca', 'mude', 'muda', 'outro', 'outra', 'fale', 'falando', 'sobre', 'use', 'usar'].includes(p))
    if (!assunto.length) return null
    return { pedido: { ...atual, assunto }, secoes: ['mensagem', 'revisao'], resposta: `Procurei um modelo aprovado sobre “${assunto.join(', ')}”.` }
  }
  if (novo.quandoDito) return { pedido: { ...atual, quando: novo.quando, quandoDito: true }, secoes: ['quando', 'revisao'], resposta: `Refiz o horário: ${novo.quando.descricao}.` }
  if (novo.publico.tipo !== 'todos' || /\b(todos|todo mundo)\b/.test(t)) {
    const objetivo = novo.publico.tipo === atual.publico.tipo ? novo.objetivo : atual.objetivo
    return { pedido: { ...atual, publico: novo.publico, objetivo: novo.publico.tipo === 'todos' ? 'Falar com todos os contatos que aceitam mensagens.' : objetivo }, secoes: ['publico', 'custo', 'revisao'], resposta: 'Refiz o público.' }
  }
  if (/\b(nome|chame|chamar|renomei\w*)\b/.test(t)) {
    const m = /\b(?:para|de|como)\s+["“']?([^"”']+?)["”']?\s*$/i.exec(texto.trim())
    if (m) return { pedido: { ...atual, nome: m[1].trim().slice(0, 60) }, secoes: ['objetivo', 'revisao'], resposta: `A campanha agora se chama “${m[1].trim()}”.` }
  }
  return null
}

// ─── O modelo pelo assunto ───────────────────────────────────────────────────

export interface ModeloEscolhido<T> { modelo: T; casadas: string[] }

/**
 * O modelo aprovado que mais fala do assunto do pedido. Sem nenhuma palavra em comum devolve null: o
 * Copiloto diz que nenhum modelo fala disso (nunca escolhe "o mais recente" sem relação com o pedido).
 */
export function escolherModeloPeloAssunto<T extends { name: string; body: string; updatedAt?: string }>(modelos: T[], assunto: string[]): ModeloEscolhido<T> | null {
  if (!modelos.length || !assunto.length) return null
  const pontos = modelos.map((m) => {
    const t = normalizar(`${m.name.replace(/[_-]/g, ' ')} ${m.body}`)
    return { m, casadas: assunto.filter((p) => t.includes(p)) }
  }).filter((x) => x.casadas.length > 0)
  if (!pontos.length) return null
  pontos.sort((a, b) => b.casadas.length - a.casadas.length || String(b.m.updatedAt ?? '').localeCompare(String(a.m.updatedAt ?? '')))
  return { modelo: pontos[0].m, casadas: pontos[0].casadas }
}

const CAMPO_DA_VARIAVEL: Array<{ re: RegExp; campo: string; rotulo: string }> = [
  { re: /nome|name|paciente|cliente|contato|primeiro/, campo: 'displayName', rotulo: 'nome do contato' },
  { re: /e-?mail/, campo: 'email', rotulo: 'e-mail do contato' },
  { re: /cidade|city/, campo: 'city', rotulo: 'cidade do contato' },
  { re: /empresa|company/, campo: 'company', rotulo: 'empresa do contato' },
]

export interface VariavelDoModelo { posicao: number; nome: string; campo: string | null; rotulo: string | null }

/** As variáveis do corpo ({{1}}, {{2}}…) com o campo do contato que dá para ligar a cada uma. */
export function variaveisDoModelo(m: { body: string; bodyVariables?: string[] }): VariavelDoModelo[] {
  const posicoes = [...new Set([...m.body.matchAll(/\{\{(\d+)\}\}/g)].map((x) => Number(x[1])))].sort((a, b) => a - b)
  return posicoes.map((posicao) => {
    const nome = m.bodyVariables?.[posicao - 1] ?? `variável ${posicao}`
    const achado = CAMPO_DA_VARIAVEL.find((c) => c.re.test(normalizar(nome)))
    return { posicao, nome, campo: achado?.campo ?? null, rotulo: achado?.rotulo ?? null }
  })
}
