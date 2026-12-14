// Regras simples (sem IA) da prévia: resumo, intenção, próximo passo, intenção de campanha e ajustes.
// São funções puras — testáveis e baratas. Onde a IA entraria está marcado com "PONTO DA IA".

import type { Message } from '@/types'

// ─── Formatos ────────────────────────────────────────────────────────────────

const HORA_BRASILIA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
const DATA_BRASILIA = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
const DATA_HORA_BRASILIA = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
})

/** "14:05" no fuso de Brasília. */
export const horaDeBrasilia = (ms: number) => HORA_BRASILIA.format(new Date(ms))
export const dataDeBrasilia = (iso: string | number) => DATA_BRASILIA.format(new Date(iso))
export const dataHoraDeBrasilia = (iso: string | number) => DATA_HORA_BRASILIA.format(new Date(iso))

/** "há 12 min", "há 3 h", "há 2 dias". */
export function haQuanto(iso: string | number, agora = Date.now()): string {
  const min = Math.max(0, Math.round((agora - new Date(iso).getTime()) / 60_000))
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.floor(h / 24)
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`
}

/** Espera em minutos em texto curto: "45 min", "3 h 10 min", "2 dias". */
export function textoDaEspera(min: number): string {
  if (min < 60) return `${Math.round(min)} min`
  const h = Math.floor(min / 60)
  if (h < 24) { const m = Math.round(min % 60); return m ? `${h} h ${m} min` : `${h} h` }
  const d = Math.floor(h / 24)
  return `${d} ${d === 1 ? 'dia' : 'dias'}`
}

export const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Nome mascarado para amostra de público: "Ana F." (o primeiro nome e a inicial do último). */
export function mascararNome(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return 'Sem nome'
  if (partes.length === 1) return partes[0]
  return `${partes[0]} ${partes[partes.length - 1][0].toUpperCase()}.`
}

/** Telefone mascarado: "+55 21 9••••-••12". */
export function mascararTelefone(waId: string | null | undefined): string {
  const d = (waId ?? '').replace(/\D/g, '')
  if (d.length < 6) return '••••'
  const fim = d.slice(-2)
  if (d.startsWith('55') && d.length >= 12) return `+55 ${d.slice(2, 4)} ${d[4]}••••-••${fim}`
  return `•••••••${fim}`
}

/** Sem acento e em minúsculas, para as palavras-chave. */
export const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// ─── Conversa: resumo, intenção, próximo passo ───────────────────────────────

export const textoDaMensagem = (m: Pick<Message, 'body' | 'mediaCaption' | 'transcription' | 'type'>): string =>
  (m.body || m.mediaCaption || m.transcription || '').trim()

export interface ResumoPorRegras {
  total: number
  doContato: number
  daEquipe: number
  daIA: number
  primeiraEm: string | null
  ultimaEm: string | null
  /** Quem falou por último. */
  ultimoLado: 'contato' | 'equipe' | 'ia' | null
  /** Esperando resposta: a última é do contato. */
  esperandoResposta: boolean
  /** As últimas falas do contato (texto EXTERNO: é dado, nunca instrução nem rótulo de botão). */
  ultimasDoContato: Array<{ texto: string; em: string }>
  frase: string
}

/**
 * PONTO DA IA — o resumo por IA entra aqui: na versão final, `resumirConversa` chama o gateway
 * (modelo Rápido, com as mesmas mensagens) e devolve a frase; as contagens abaixo seguem como a parte
 * "Conferida". Nesta prévia a frase sai de regras simples sobre as mensagens reais.
 */
export function resumirPorRegras(mensagens: Message[], agora = Date.now()): ResumoPorRegras {
  const ordenadas = [...mensagens]
    .filter((m) => m.type !== 'reaction')
    .sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
  const lado = (m: Message): 'contato' | 'equipe' | 'ia' =>
    m.direction === 'inbound' ? 'contato' : m.senderKind === 'ai' ? 'ia' : 'equipe'
  const doContato = ordenadas.filter((m) => lado(m) === 'contato')
  const ultima = ordenadas[ordenadas.length - 1]
  const ultimoLado = ultima ? lado(ultima) : null
  const ultimasDoContato = doContato
    .map((m) => ({ texto: textoDaMensagem(m), em: m.sentAt }))
    .filter((x) => x.texto)
    .slice(-3)
  const r: ResumoPorRegras = {
    total: ordenadas.length,
    doContato: doContato.length,
    daEquipe: ordenadas.filter((m) => lado(m) === 'equipe').length,
    daIA: ordenadas.filter((m) => lado(m) === 'ia').length,
    primeiraEm: ordenadas[0]?.sentAt ?? null,
    ultimaEm: ultima?.sentAt ?? null,
    ultimoLado,
    esperandoResposta: ultimoLado === 'contato',
    ultimasDoContato,
    frase: '',
  }
  if (!r.total) { r.frase = 'Ainda não há mensagens nesta conversa.'; return r }
  const quem = { contato: 'do contato', equipe: 'da equipe', ia: 'da IA' } as const
  const partes = [`${r.total} ${r.total === 1 ? 'mensagem' : 'mensagens'} desde ${dataDeBrasilia(r.primeiraEm!)}`]
  partes.push(`a última ${quem[ultimoLado!]}, ${haQuanto(r.ultimaEm!, agora)}`)
  r.frase = `${partes.join('; ')}.${r.esperandoResposta ? ' O contato está esperando resposta.' : ''}`
  return r
}

export type Intencao = 'agendar' | 'remarcar' | 'preco' | 'humano' | 'reclamacao' | 'duvida' | 'nenhuma'

const PALAVRAS: Array<{ intencao: Exclude<Intencao, 'nenhuma'>; rotulo: string; palavras: string[] }> = [
  { intencao: 'remarcar', rotulo: 'Remarcar ou cancelar', palavras: ['remarcar', 'cancelar', 'desmarcar', 'adiar', 'trocar o horario', 'mudar o horario', 'nao vou poder'] },
  { intencao: 'agendar', rotulo: 'Agendar', palavras: ['agendar', 'agendamento', 'marcar', 'consulta', 'horario', 'vaga', 'disponibilidade', 'exame', 'retorno', 'atendimento'] },
  { intencao: 'preco', rotulo: 'Preço ou orçamento', palavras: ['preco', 'valor', 'quanto custa', 'quanto fica', 'orcamento', 'convenio', 'plano', 'particular', 'pagamento', 'pix', 'parcel'] },
  { intencao: 'humano', rotulo: 'Falar com alguém', palavras: ['atendente', 'humano', 'pessoa', 'falar com alguem', 'gerente', 'responsavel'] },
  { intencao: 'reclamacao', rotulo: 'Reclamação', palavras: ['reclamacao', 'reclamar', 'absurdo', 'pessimo', 'demora', 'insatisfeito', 'problema', 'erro'] },
  { intencao: 'duvida', rotulo: 'Dúvida', palavras: ['duvida', 'como funciona', 'informacao', 'endereco', 'onde fica', 'funciona', '?'] },
]

export const ROTULO_DA_INTENCAO: Record<Intencao, string> = {
  ...Object.fromEntries(PALAVRAS.map((p) => [p.intencao, p.rotulo])) as Record<Exclude<Intencao, 'nenhuma'>, string>,
  nenhuma: 'Sem intenção clara',
}

/**
 * PONTO DA IA — a classificação por IA entra aqui (o mesmo `analise_da_conversa` do MCP). Nesta
 * prévia: palavras-chave nas falas do contato, as mais recentes pesando mais.
 */
export function detectarIntencao(falasDoContato: string[]): { intencao: Intencao; palavras: string[] } {
  const pontos = new Map<Intencao, { n: number; palavras: Set<string> }>()
  falasDoContato.forEach((fala, i) => {
    const t = normalizar(fala)
    const peso = 1 + i / Math.max(1, falasDoContato.length) // a mais recente pesa até 2×
    for (const grupo of PALAVRAS) {
      for (const p of grupo.palavras) {
        if (p === '?' ? t.includes('?') : t.includes(p)) {
          const atual = pontos.get(grupo.intencao) ?? { n: 0, palavras: new Set<string>() }
          atual.n += p === '?' ? peso * 0.3 : peso
          if (p !== '?') atual.palavras.add(p)
          pontos.set(grupo.intencao, atual)
        }
      }
    }
  })
  let melhor: Intencao = 'nenhuma'
  let maior = 0
  for (const grupo of PALAVRAS) {
    const p = pontos.get(grupo.intencao)
    if (p && p.n > maior) { maior = p.n; melhor = grupo.intencao }
  }
  // "Remarcar" contém "marcar" e quase sempre vem com "consulta": quando aparece, é ela que vale.
  if (melhor === 'agendar' && pontos.has('remarcar')) melhor = 'remarcar'
  return { intencao: melhor, palavras: melhor === 'nenhuma' ? [] : [...(pontos.get(melhor)?.palavras ?? [])].slice(0, 4) }
}

export type TipoDePasso = 'agendar' | 'mensagem' | 'transferir' | 'aguardar'

/** O próximo passo a partir da intenção e do estado da conversa. */
export function proximoPasso(entrada: {
  intencao: Intencao
  esperandoResposta: boolean
  temDono: boolean
  janelaFechada: boolean
}): { tipo: TipoDePasso; titulo: string; porque: string } {
  const { intencao, esperandoResposta, temDono, janelaFechada } = entrada
  if (intencao === 'humano' || intencao === 'reclamacao') {
    return temDono
      ? { tipo: 'mensagem', titulo: 'Responder pessoalmente', porque: intencao === 'humano' ? 'O contato pediu para falar com alguém da equipe.' : 'Há sinal de insatisfação nas últimas mensagens.' }
      : { tipo: 'transferir', titulo: 'Transferir para alguém da equipe', porque: intencao === 'humano' ? 'O contato pediu para falar com alguém e a conversa está sem dono.' : 'Há sinal de insatisfação e ninguém assumiu a conversa.' }
  }
  if (intencao === 'agendar' || intencao === 'remarcar') {
    return { tipo: 'agendar', titulo: intencao === 'agendar' ? 'Preparar agendamento' : 'Preparar remarcação', porque: 'As últimas mensagens falam de horário ou consulta.' }
  }
  if (janelaFechada) {
    return { tipo: 'mensagem', titulo: 'Retomar com um modelo aprovado', porque: 'A janela de 24 h está fechada: só modelo aprovado pela Meta chega ao contato.' }
  }
  if (esperandoResposta) {
    return { tipo: 'mensagem', titulo: intencao === 'preco' ? 'Responder sobre valores' : 'Responder o contato', porque: 'A última mensagem é do contato e ainda não teve resposta.' }
  }
  return { tipo: 'aguardar', titulo: 'Aguardar o contato', porque: 'A última mensagem é da equipe ou da IA.' }
}

/** Palavras por intenção para achar respostas prontas reais que combinam. */
export const PALAVRAS_DAS_RESPOSTAS: Record<Intencao, string[]> = {
  agendar: ['agenda', 'horario', 'consulta', 'marcar', 'disponib'],
  remarcar: ['remarc', 'cancel', 'horario'],
  preco: ['preco', 'valor', 'convenio', 'pagamento', 'orcamento'],
  humano: ['atendente', 'aguarde', 'transfer'],
  reclamacao: ['descul', 'lament', 'sinto'],
  duvida: ['endereco', 'funciona', 'informa', 'horario'],
  nenhuma: [],
}

/** Escolhe até `n` respostas prontas (reais) que combinam com a intenção; sem combinação, nenhuma. */
export function escolherRespostas<T extends { title: string; body: string; shortcut?: string }>(respostas: T[], intencao: Intencao, n = 3): T[] {
  const palavras = PALAVRAS_DAS_RESPOSTAS[intencao]
  if (!palavras.length) return []
  return respostas
    .map((r) => {
      const t = normalizar(`${r.title} ${r.shortcut ?? ''} ${r.body}`)
      return { r, n: palavras.reduce((s, p) => s + (t.includes(p) ? 1 : 0), 0) }
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, n)
    .map((x) => x.r)
}

// ─── Campanha por intenção ───────────────────────────────────────────────────

export interface PlanoDeCampanha {
  intencao: string
  publico: {
    /** Etiquetas e etapas reconhecidas no texto (por id/key reais). */
    etiquetas: Array<{ id: string; nome: string }>
    etapas: Array<{ key: string; rotulo: string }>
    semConversa: boolean
    todos: boolean
    descricao: string
  }
  mensagem: { palavras: string[] }
  quando: { pedido: 'hoje' | 'amanha' | 'semana' | 'dia' | 'livre'; dia?: number; hora?: number; descricao: string }
}

const DIAS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']
const VAZIAS = new Set(['para', 'quem', 'com', 'sem', 'que', 'nao', 'uma', 'umas', 'uns', 'dos', 'das', 'de', 'da', 'do', 'os', 'as', 'a', 'o', 'e', 'em', 'no', 'na', 'ha', 'mais', 'meses', 'mes', 'dias', 'contatos', 'pacientes', 'clientes', 'todos', 'mandar', 'enviar', 'campanha', 'mensagem', 'quero', 'fazer', 'convidar', 'lembrar', 'avisar', 'amanha', 'hoje', 'semana', 'etiqueta', 'etapa', 'so', 'apenas', 'tambem', 'muda', 'mudar', 'trocar', 'troca', 'usar', 'agora', 'depois', 'manha', 'tarde', 'noite', 'as', 'h', 'horas'])

function lerQuando(t: string): PlanoDeCampanha['quando'] {
  const hora = /(\d{1,2})\s*(?:h|:00|horas)\b/.exec(t)
  const h = hora ? Math.min(23, Number(hora[1])) : t.includes('tarde') ? 14 : t.includes('manha') ? 9 : undefined
  const sufixo = h !== undefined ? `, às ${String(h).padStart(2, '0')}:00` : ''
  const d = DIAS.findIndex((dia) => new RegExp(`\\b${dia}`).test(t))
  if (t.includes('amanha')) return { pedido: 'amanha', hora: h, descricao: `amanhã${sufixo}` }
  if (/\bhoje\b/.test(t)) return { pedido: 'hoje', hora: h, descricao: `hoje${sufixo}` }
  if (d >= 0) return { pedido: 'dia', dia: d, hora: h, descricao: `${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][d]}${sufixo}` }
  if (t.includes('semana que vem') || t.includes('proxima semana')) return { pedido: 'semana', hora: h, descricao: `semana que vem${sufixo}` }
  return { pedido: 'livre', hora: h, descricao: h !== undefined ? `no próximo horário permitido${sufixo}` : 'no próximo horário permitido' }
}

/**
 * PONTO DA IA — a interpretação por IA entra aqui (o Rápido devolve o mesmo `PlanoDeCampanha`, validado
 * por schema). Nesta prévia: o texto é casado com as etiquetas e etapas REAIS da empresa.
 */
export function interpretarCampanha(
  texto: string,
  catalogo: { etiquetas: Array<{ id: string; name: string }>; etapas: Array<{ key: string; label: string }> },
): PlanoDeCampanha {
  const t = normalizar(texto)
  const etiquetas = catalogo.etiquetas.filter((e) => e.name.trim().length >= 3 && t.includes(normalizar(e.name.trim()))).map((e) => ({ id: e.id, nome: e.name }))
  const etapas = catalogo.etapas.filter((e) => e.label.trim().length >= 3 && t.includes(normalizar(e.label.trim()))).map((e) => ({ key: e.key, rotulo: e.label }))
  const semConversa = /(nunca conversou|sem conversa|nao conversa|nunca falou|sem contato)/.test(t)
  const todos = !etiquetas.length && !etapas.length && !semConversa
  const partes: string[] = []
  if (etiquetas.length) partes.push(`com a etiqueta ${etiquetas.map((e) => `“${e.nome}”`).join(' ou ')}`)
  if (etapas.length) partes.push(`na etapa ${etapas.map((e) => `“${e.rotulo}”`).join(' ou ')}`)
  if (semConversa) partes.push('que nunca conversaram')
  const descricao = todos ? 'Todos os contatos que aceitam mensagens' : `Contatos ${partes.join(', ')} que aceitam mensagens`
  const palavras = t.split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !VAZIAS.has(p))
  return { intencao: texto.trim(), publico: { etiquetas, etapas, semConversa, todos, descricao }, mensagem: { palavras }, quando: lerQuando(t) }
}

export type PassoDaCampanha = 'publico' | 'mensagem' | 'quando' | 'custo'

/** Que passo um ajuste em texto mexe. O que não for reconhecido mexe no público (o mais comum). */
export function passoDoAjuste(texto: string): PassoDaCampanha {
  const t = normalizar(texto)
  if (/(mensagem|modelo|template|texto|tom|escrever)/.test(t)) return 'mensagem'
  if (/(amanha|hoje|hora|\d{1,2}\s*h\b|manha|tarde|noite|segunda|terca|quarta|quinta|sexta|sabado|domingo|semana|quando|horario)/.test(t)) return 'quando'
  if (/(custo|preco|orcamento|gasto|previsao)/.test(t)) return 'custo'
  return 'publico'
}

/** Aplica o ajuste só no passo afetado; o resto do plano fica igual. */
export function ajustarPlano(
  plano: PlanoDeCampanha,
  ajuste: string,
  catalogo: Parameters<typeof interpretarCampanha>[1],
): { plano: PlanoDeCampanha; passo: PassoDaCampanha } {
  const passo = passoDoAjuste(ajuste)
  const novo = interpretarCampanha(ajuste, catalogo)
  if (passo === 'mensagem') return { passo, plano: { ...plano, mensagem: novo.mensagem } }
  if (passo === 'quando') return { passo, plano: { ...plano, quando: novo.quando } }
  if (passo === 'custo') return { passo, plano }
  const t = normalizar(ajuste)
  const somar = /(tambem|incluir|e mais|adicionar)/.test(t)
  const publico = novo.publico.todos && !/(todos|todo mundo)/.test(t) ? plano.publico : novo.publico
  if (somar && !novo.publico.todos) {
    const etiquetas = [...plano.publico.etiquetas, ...novo.publico.etiquetas.filter((e) => !plano.publico.etiquetas.some((x) => x.id === e.id))]
    const etapas = [...plano.publico.etapas, ...novo.publico.etapas.filter((e) => !plano.publico.etapas.some((x) => x.key === e.key))]
    const combinado = interpretarCampanha(
      [...etiquetas.map((e) => e.nome), ...etapas.map((e) => e.rotulo), novo.publico.semConversa || plano.publico.semConversa ? 'nunca conversou' : ''].join(' '),
      catalogo,
    )
    return { passo, plano: { ...plano, publico: combinado.publico } }
  }
  return { passo, plano: { ...plano, publico } }
}

/** Escolhe o modelo aprovado que mais combina com as palavras do pedido (ou o mais recente). */
export function escolherModelo<T extends { name: string; body: string; category?: string; updatedAt?: string }>(modelos: T[], palavras: string[]): T | null {
  if (!modelos.length) return null
  const pontos = modelos.map((m) => {
    const t = normalizar(`${m.name.replace(/_/g, ' ')} ${m.body}`)
    return { m, n: palavras.reduce((s, p) => s + (t.includes(p) ? 1 : 0), 0) }
  })
  pontos.sort((a, b) => b.n - a.n || String(b.m.updatedAt ?? '').localeCompare(String(a.m.updatedAt ?? '')))
  return pontos[0].m
}

// ─── Quando: o próximo horário permitido pelas regras da empresa ─────────────

export interface JanelaBloqueada { dia: number; de: string; ate: string }

const minutosDe = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** Dia da semana e minuto do dia em Brasília (UTC−3, sem horário de verão desde 2019). */
export function emBrasilia(ms: number): { dia: number; minuto: number } {
  const d = new Date(ms - 3 * 3_600_000)
  return { dia: d.getUTCDay(), minuto: d.getUTCHours() * 60 + d.getUTCMinutes() }
}

export function bloqueado(ms: number, janelas: JanelaBloqueada[]): JanelaBloqueada | null {
  const { dia, minuto } = emBrasilia(ms)
  return janelas.find((j) => j.dia === dia && minuto >= minutosDe(j.de) && minuto < minutosDe(j.ate)) ?? null
}

/**
 * O horário proposto para o pedido e, se ele cair numa janela sem disparo, o primeiro horário livre
 * depois dela (de hora em hora, até 14 dias). Horário comercial padrão: 10:00.
 */
export function proporHorario(
  quando: PlanoDeCampanha['quando'],
  janelas: JanelaBloqueada[],
  agora = Date.now(),
): { pedidoEm: number; propostoEm: number; conflito: JanelaBloqueada | null } {
  const { dia: hoje } = emBrasilia(agora)
  const meiaNoiteBr = agora - emBrasilia(agora).minuto * 60_000 - (new Date(agora).getUTCSeconds() * 1000 + new Date(agora).getUTCMilliseconds())
  const hora = quando.hora ?? 10
  let dias = 1
  if (quando.pedido === 'hoje') dias = 0
  else if (quando.pedido === 'amanha') dias = 1
  else if (quando.pedido === 'semana') dias = ((8 - hoje) % 7) || 7 // a próxima segunda
  else if (quando.pedido === 'dia' && quando.dia !== undefined) dias = ((quando.dia - hoje + 7) % 7) || 7
  let pedidoEm = meiaNoiteBr + dias * 86_400_000 + hora * 3_600_000
  if (pedidoEm < agora + 15 * 60_000) pedidoEm = Math.ceil((agora + 15 * 60_000) / 3_600_000) * 3_600_000
  const conflito = bloqueado(pedidoEm, janelas)
  let propostoEm = pedidoEm
  for (let i = 0; i < 14 * 24 && bloqueado(propostoEm, janelas); i++) propostoEm += 3_600_000
  return { pedidoEm, propostoEm, conflito }
}

// ─── Pergunte: a receita pelas palavras ──────────────────────────────────────

export type ReceitaDoInicio = 'fila' | 'funil' | 'mes' | 'ia' | 'equipe' | 'campanhas'

const PALAVRAS_DAS_RECEITAS: Array<{ receita: ReceitaDoInicio; palavras: string[] }> = [
  { receita: 'ia', palavras: ['ia ', ' ia', 'robo', 'agente', 'transferiu', 'errou', 'erro', 'verificar', 'verificacao'] },
  { receita: 'funil', palavras: ['funil', 'negocio', 'parado', 'venda', 'etapa', 'pipeline', 'lead'] },
  { receita: 'campanhas', palavras: ['campanha', 'disparo', 'marketing', 'envio em massa'] },
  { receita: 'equipe', palavras: ['equipe', 'atendente', 'quem esta', 'online', 'carga', 'disponivel'] },
  { receita: 'mes', palavras: ['mes', 'resultado', 'metrica', 'desempenho', 'meta', 'numero', 'resumo', 'agendamento'] },
  { receita: 'fila', palavras: ['fila', 'esperando', 'espera', 'aguardando', 'agora', 'pendente', 'sem dono'] },
]

export function escolherReceita(texto: string): ReceitaDoInicio | null {
  const t = ` ${normalizar(texto)} `
  let melhor: ReceitaDoInicio | null = null
  let maior = 0
  for (const r of PALAVRAS_DAS_RECEITAS) {
    const n = r.palavras.reduce((s, p) => s + (t.includes(p) ? 1 : 0), 0)
    if (n > maior) { maior = n; melhor = r.receita }
  }
  return melhor
}
