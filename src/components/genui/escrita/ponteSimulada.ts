// A ponte simulada do modo de desenvolvimento (enquanto `/telas/dados/*` não está na homologação).
// Todo número daqui é "dado de exemplo": a fonte de cada resposta diz isso, e a tela do app mostra a
// faixa "Dados de exemplo" em cima. Os valores saem de uma conta determinística (mesmo pedido, mesmo
// número), com o ritmo de uma clínica (mais movimento em dia útil e no horário comercial), sem nenhum
// número da conta da pessoa. Os ids imitam os do catálogo real para o código de exemplo valer nos dois.

import type { LeitorDaPonte } from './ponte'
import type { Periodo } from './registro'

export const FONTE_DE_EXEMPLO = 'Dados de exemplo (modo de desenvolvimento), não são da sua conta'

interface MetricaDeExemplo { id: string; nome: string; unidade: 'count' | 'percent' | 'seconds'; base: number; quebras: string[] }

const METRICAS: MetricaDeExemplo[] = [
  { id: 'new_contacts', nome: 'Contatos novos', unidade: 'count', base: 38, quebras: ['dia_da_semana', 'hora', 'dia_hora'] },
  { id: 'attendances', nome: 'Atendimentos', unidade: 'count', base: 64, quebras: ['dia_da_semana', 'hora', 'dia_hora', 'unidade'] },
  { id: 'resolution_rate', nome: 'Taxa de resolução', unidade: 'percent', base: 68, quebras: ['unidade'] },
  { id: 'messages_received', nome: 'Mensagens recebidas', unidade: 'count', base: 410, quebras: ['dia_da_semana', 'hora', 'dia_hora'] },
  { id: 'response_time_median_seconds', nome: 'Tempo de resposta (mediana)', unidade: 'seconds', base: 140, quebras: [] },
  { id: 'handoffs', nome: 'Repasses para a equipe', unidade: 'count', base: 12, quebras: ['dia_da_semana', 'hora', 'dia_hora'] },
]

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
/** Peso do dia da semana (0 = domingo) e da hora: o ritmo de uma clínica. */
const PESO_DIA = [0.25, 1.15, 1.1, 1.05, 1.0, 0.95, 0.45]
const pesoHora = (h: number) => (h < 7 ? 0.05 : h < 9 ? 0.6 : h < 12 ? 1.3 : h < 14 ? 0.9 : h < 18 ? 1.2 : h < 21 ? 0.5 : 0.15)

/** Ruído determinístico em [0, 1) a partir de um texto. */
function ruido(semente: string): number {
  let h = 2166136261
  for (let i = 0; i < semente.length; i++) { h ^= semente.charCodeAt(i); h = Math.imul(h, 16777619) }
  return ((h >>> 0) % 10_000) / 10_000
}

const hojeEmSaoPaulo = () => {
  const [d, m, a] = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }).split('/').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}
const iso = (d: Date) => d.toISOString().slice(0, 10)
const maisDias = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)

/** Os dias do período, do primeiro ao último. */
function diasDo(p: Periodo): Date[] {
  const hoje = hojeEmSaoPaulo()
  let de: Date, ate: Date
  if (typeof p !== 'string') { de = new Date(`${p.de}T00:00:00Z`); ate = new Date(`${p.ate}T00:00:00Z`) }
  else if (p === 'mes') { de = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1)); ate = hoje }
  else if (p === 'mes_anterior') { de = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 1, 1)); ate = maisDias(new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1)), -1) }
  else { const n = p === 'hoje' ? 1 : Number.parseInt(p, 10); de = maisDias(hoje, -(n - 1)); ate = hoje }
  const dias: Date[] = []
  for (let d = de; d <= ate && dias.length < 400; d = maisDias(d, 1)) dias.push(d)
  return dias
}

function noDia(m: MetricaDeExemplo, d: Date): number {
  const r = ruido(`${m.id}|${iso(d)}`)
  if (m.unidade === 'percent') return Math.round((m.base - 8 + r * 16) * 10) / 10
  if (m.unidade === 'seconds') return Math.round(m.base * (0.7 + r * 0.6))
  return Math.round(m.base * PESO_DIA[d.getUTCDay()] * (0.75 + r * 0.5))
}

function total(m: MetricaDeExemplo, dias: Date[]): number | null {
  if (!dias.length) return null
  const v = dias.map((d) => noDia(m, d))
  if (m.unidade === 'count') return v.reduce((a, b) => a + b, 0)
  return Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10
}

const semDado = (mensagem: string) => ({ erro: { codigo: 'sem_dado', mensagem } })
const carimbo = () => ({ fonte: FONTE_DE_EXEMPLO, lidoEm: new Date().toISOString() })
const esperar = () => new Promise((r) => setTimeout(r, 180 + Math.random() * 320))

export const leitorDeExemplo: LeitorDaPonte = async (chamada, bruto) => {
  await esperar()
  const args = bruto as Record<string, unknown>
  const metrica = (id: unknown) => METRICAS.find((m) => m.id === id) ?? null
  switch (chamada) {
    case 'catalogo':
      return {
        metricas: METRICAS.map((m) => ({ id: m.id, nome: m.nome, unidade: m.unidade, serie: true, distribuicoes: m.quebras })),
        conjuntos: [{ id: 'team_performance', nome: 'Desempenho da equipe', colunas: [{ id: 'nome', rotulo: 'Pessoa' }, { id: 'atendimentos', rotulo: 'Atendimentos' }, { id: 'resolucao', rotulo: 'Resolução' }] }],
        porUnidade: true,
        ...carimbo(),
      }
    case 'valores': {
      const dias = diasDo(args.periodo as Periodo)
      const antes = dias.map((d) => maisDias(d, -dias.length))
      return {
        itens: (args.metricas as string[]).map((id) => {
          const m = metrica(id)
          if (!m) return { metrica: id, nome: id, unidade: 'count', valor: null, anterior: null, variacao: null }
          const valor = total(m, dias)
          const anterior = args.comparar === 'anterior' ? total(m, antes) : null
          return { metrica: m.id, nome: m.nome, unidade: m.unidade, valor, anterior, variacao: null }
        }),
        ...carimbo(),
      }
    }
    case 'serie': {
      const m = metrica(args.metrica)
      if (!m) return semDado('Esta métrica não está nos dados de exemplo.')
      const dias = diasDo(args.periodo as Periodo)
      const grupos = new Map<string, Date[]>()
      for (const d of dias) {
        const chave = args.por === 'dia' ? iso(d) : args.por === 'semana' ? iso(maisDias(d, -((d.getUTCDay() + 6) % 7))) : `${iso(d).slice(0, 7)}-01`
        grupos.set(chave, [...(grupos.get(chave) ?? []), d])
      }
      return { metrica: m.id, nome: m.nome, unidade: m.unidade, pontos: [...grupos].map(([x, ds]) => ({ x, y: total(m, ds) })), ...carimbo() }
    }
    case 'distribuicao': {
      const m = metrica(args.metrica)
      if (!m || !m.quebras.includes(args.por as string)) return semDado('Esta quebra não está nos dados de exemplo.')
      const dias = diasDo(args.periodo as Periodo)
      const porDia = (d: number) => dias.filter((x) => x.getUTCDay() === d).reduce((t, x) => t + noDia(m, x), 0)
      const somaHoras = Array.from({ length: 24 }, (_, h) => pesoHora(h)).reduce((a, b) => a + b, 0)
      const fatia = (v: number, h: number, sem: string) => Math.round((v * pesoHora(h) / somaHoras) * (0.8 + ruido(sem) * 0.4))
      let itens: Array<{ chave: string; rotulo: string; valor: number }>
      if (args.por === 'dia_da_semana') itens = DIAS.map((r, d) => ({ chave: String(d), rotulo: r, valor: porDia(d) }))
      else if (args.por === 'hora') {
        const todos = dias.reduce((t, d) => t + noDia(m, d), 0)
        itens = Array.from({ length: 24 }, (_, h) => ({ chave: String(h), rotulo: `${h}h`, valor: fatia(todos, h, `${m.id}|h${h}`) }))
      } else if (args.por === 'dia_hora') {
        itens = DIAS.flatMap((r, d) => Array.from({ length: 24 }, (_, h) => ({ chave: `${d}-${h}`, rotulo: `${r} ${h}h`, valor: fatia(porDia(d), h, `${m.id}|${d}-${h}`) })))
      } else {
        const todos = total(m, dias) ?? 0
        itens = [{ chave: 'u1', rotulo: 'Unidade de exemplo A', valor: Math.round(todos * 0.6) }, { chave: 'u2', rotulo: 'Unidade de exemplo B', valor: Math.round(todos * 0.4) }]
      }
      return { metrica: m.id, nome: m.nome, unidade: m.unidade, por: args.por, itens, ...carimbo() }
    }
    case 'lista': {
      if (args.conjunto !== 'team_performance') return semDado('Este conjunto não está nos dados de exemplo.')
      const nomes = ['Pessoa de exemplo 1', 'Pessoa de exemplo 2', 'Pessoa de exemplo 3', 'Pessoa de exemplo 4']
      const linhas = nomes.map((nome, i) => ({ nome, atendimentos: 40 + Math.round(ruido(`eq${i}`) * 80), resolucao: 55 + Math.round(ruido(`r${i}`) * 300) / 10 }))
      const limite = typeof args.limite === 'number' ? args.limite : linhas.length
      return {
        colunas: [{ id: 'nome', rotulo: 'Pessoa', tipo: 'texto' }, { id: 'atendimentos', rotulo: 'Atendimentos', tipo: 'count' }, { id: 'resolucao', rotulo: 'Resolução', tipo: 'percent' }],
        linhas: linhas.slice(0, limite), total: linhas.length, ...carimbo(),
      }
    }
  }
  return semDado('Chamada fora dos dados de exemplo.')
}
