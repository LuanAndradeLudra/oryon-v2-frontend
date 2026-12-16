// ─── Artefatos do Copiloto (fase 9 da auditoria de UI, N2 e N8) ──────────────
//
// O agente entrega relatório, tabela grande ou rascunho de campanha num bloco cercado:
//
//   ```artefato
//   tipo: relatorio
//   titulo: Atendimento · novembro de 2026
//   descricao: Clínica Vida Plena · comparado com outubro
//   indicadores: Atendimentos = 1.284 (↑ 9%); Resolvidos pela IA = 71% (↑ 7 pp)
//   abrir: /dashboard
//   ---
//   (o conteúdo em Markdown: texto, listas e tabelas)
//   ```
//
// O chat mostra um cartão (e os indicadores, quando houver); o conteúdo abre numa folha ao lado.
// O mesmo título em outro pedido é uma versão nova do mesmo artefato. Campanha leva ainda
// `modelo`, `publico` e `envio`, e o conteúdo é o texto da mensagem.

import type { EstadoDaConversa, TurnoNaTela } from './estado'

export type TipoDeArtefato = 'relatorio' | 'tabela' | 'campanha' | 'documento'

export interface Indicador {
  rotulo: string
  valor: string
  variacao: string | null
}

export interface Artefato {
  /** Identidade entre versões: o título normalizado. */
  chave: string
  tipo: TipoDeArtefato
  titulo: string
  descricao: string | null
  indicadores: Indicador[]
  /** Tela do app para continuar (só rotas conhecidas). */
  abrir: string | null
  /** Campos extras (campanha: modelo, publico, envio). */
  campos: Record<string, string>
  corpo: string
  /** Seq da mensagem que trouxe esta versão. */
  seq: number
}

export type Segmento =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'artefato'; artefato: Artefato }
  | { tipo: 'montando' }

const TIPOS: readonly TipoDeArtefato[] = ['relatorio', 'tabela', 'campanha', 'documento']
const ROTAS_PERMITIDAS = ['/dashboard', '/campaigns', '/contacts', '/pipelines', '/conversations', '/agents', '/marketing', '/automations']
const ABRIR_PADRAO: Partial<Record<TipoDeArtefato, string>> = { relatorio: '/dashboard', campanha: '/campaigns' }
export const NOME_DO_TIPO: Record<TipoDeArtefato, string> = { relatorio: 'Relatório', tabela: 'Tabela', campanha: 'Campanha', documento: 'Documento' }
export const NOME_DA_TELA: Record<string, string> = {
  '/dashboard': 'Dashboard', '/campaigns': 'Campanhas', '/contacts': 'Contatos', '/pipelines': 'Funis',
  '/conversations': 'Conversas', '/agents': 'Agentes IA', '/marketing': 'Marketing', '/automations': 'Automações',
}

const ABRE = '```artefato'
const FECHA = '\n```'
/**
 * Os blocos ```artefato fechados do texto, em ordem (o mesmo que `/```artefato[^\n]*\n([\s\S]*?)\n```/g`), numa
 * passada só. A expressão relia o texto até o fim a cada cerca aberta: no texto ao vivo de 200 mil caracteres, com
 * muitas cercas sem fecho, eram centenas de ms a cada pedaço (regra 19). Cerca sem fecho encerra a busca: depois
 * dela não há fecho para nenhuma outra.
 */
function blocosFechados(texto: string): Array<{ inicio: number; fim: number; miolo: string }> {
  const out: Array<{ inicio: number; fim: number; miolo: string }> = []
  for (let de = 0; ;) {
    const inicio = texto.indexOf(ABRE, de)
    if (inicio < 0) break
    const quebra = texto.indexOf('\n', inicio + ABRE.length)
    if (quebra < 0) break
    const fecho = texto.indexOf(FECHA, quebra + 1)
    if (fecho < 0) break
    out.push({ inicio, fim: fecho + FECHA.length, miolo: texto.slice(quebra + 1, fecho) })
    de = fecho + FECHA.length
  }
  return out
}

export const chaveDoTitulo = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

function lerIndicadores(v: string): Indicador[] {
  return v.split(';').map((p) => p.trim()).filter(Boolean).slice(0, 4).map((p) => {
    const [rotulo, resto = ''] = p.split('=').map((x) => x.trim())
    const m = resto.match(/^(.*?)\s*\(([^)]*)\)\s*$/)
    return { rotulo, valor: (m ? m[1] : resto).trim(), variacao: m ? m[2].trim() : null }
  }).filter((i) => i.rotulo && i.valor)
}

/** Lê o miolo de um bloco ```artefato (cabeçalho `chave: valor`, `---`, conteúdo). */
export function lerArtefato(miolo: string, seq: number): Artefato | null {
  const linhas = miolo.replace(/\r\n/g, '\n').split('\n')
  const fimDoCabecalho = linhas.findIndex((l) => l.trim() === '---')
  if (fimDoCabecalho < 0) return null
  const cab: Record<string, string> = {}
  for (const l of linhas.slice(0, fimDoCabecalho)) {
    const m = l.match(/^\s*([a-zçãéí_]+)\s*:\s*(.*)$/i)
    if (m) cab[m[1].toLowerCase()] = m[2].trim()
  }
  const titulo = cab.titulo?.trim()
  if (!titulo) return null
  const tipo = (TIPOS as readonly string[]).includes(cab.tipo) ? (cab.tipo as TipoDeArtefato) : 'documento'
  const pedida = cab.abrir && ROTAS_PERMITIDAS.includes(cab.abrir.split('?')[0]) ? cab.abrir.split('?')[0] : null
  const campos: Record<string, string> = {}
  for (const k of ['modelo', 'publico', 'público', 'envio']) if (cab[k]) campos[k.replace('público', 'publico')] = cab[k]
  return {
    chave: chaveDoTitulo(titulo),
    tipo,
    titulo,
    descricao: cab.descricao || cab['descrição'] || null,
    indicadores: cab.indicadores ? lerIndicadores(cab.indicadores) : [],
    abrir: pedida ?? ABRIR_PADRAO[tipo] ?? null,
    campos,
    corpo: linhas.slice(fimDoCabecalho + 1).join('\n').trim(),
    seq,
  }
}

/** Separa a mensagem em texto e artefatos. Bloco aberto sem fechar (ainda chegando) vira "montando". */
export function segmentosDaMensagem(texto: string, seq: number): Segmento[] {
  const out: Segmento[] = []
  let ultimo = 0
  for (const b of blocosFechados(texto)) {
    const antes = texto.slice(ultimo, b.inicio).trim()
    if (antes) out.push({ tipo: 'texto', texto: antes })
    const a = lerArtefato(b.miolo, seq)
    out.push(a ? { tipo: 'artefato', artefato: a } : { tipo: 'texto', texto: b.miolo })
    ultimo = b.fim
  }
  const resto = texto.slice(ultimo)
  const aberto = resto.indexOf('```artefato')
  if (aberto >= 0) {
    const antes = resto.slice(0, aberto).trim()
    if (antes) out.push({ tipo: 'texto', texto: antes })
    out.push({ tipo: 'montando' })
  } else if (resto.trim()) {
    out.push({ tipo: 'texto', texto: resto.trim() })
  }
  return out
}

/** O texto sem a cerca: o artefato vira título + conteúdo (para copiar e exportar). */
export function textoLegivel(texto: string): string {
  let out = ''
  let ultimo = 0
  for (const b of blocosFechados(texto)) {
    const a = lerArtefato(b.miolo, 0)
    out += texto.slice(ultimo, b.inicio) + (a ? `### ${a.titulo}\n\n${a.corpo}` : b.miolo)
    ultimo = b.fim
  }
  return (out + texto.slice(ultimo)).trim()
}

/** Todos os artefatos da conversa, agrupados por título, com as versões na ordem em que vieram. */
export function artefatosDaConversa(e: EstadoDaConversa, resposta: (t: TurnoNaTela) => Array<{ seq: number; texto: string }>): Array<{ chave: string; versoes: Artefato[] }> {
  const grupos = new Map<string, Artefato[]>()
  for (const t of e.turnos) {
    for (const m of resposta(t)) {
      for (const s of segmentosDaMensagem(m.texto, m.seq)) {
        if (s.tipo !== 'artefato') continue
        const lista = grupos.get(s.artefato.chave) ?? []
        lista.push(s.artefato)
        grupos.set(s.artefato.chave, lista)
      }
    }
  }
  return [...grupos].map(([chave, versoes]) => ({ chave, versoes }))
}

/** As tabelas do Markdown do artefato, como linhas de células (para o CSV). */
export function tabelasDoMarkdown(md: string): string[][][] {
  const tabelas: string[][][] = []
  let atual: string[][] | null = null
  for (const l of md.replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*\|.*\|\s*$/.test(l)) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue
      atual = atual ?? []
      atual.push(l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim().replace(/\*\*|`/g, '')))
    } else if (atual) {
      tabelas.push(atual)
      atual = null
    }
  }
  if (atual) tabelas.push(atual)
  return tabelas
}

/** CSV no formato do Excel em português: ponto e vírgula, aspas quando preciso e BOM. */
export function csvDaTabela(linhas: string[][]): string {
  const celula = (c: string) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)
  return '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n') + '\r\n'
}
