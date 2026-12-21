// ─── Editar um bloco do documento (onda 6, §4) ───────────────────────────────
//
// A pessoa mexe em texto (campos de formulário); aqui o texto vira o conteúdo do bloco no formato que o gateway
// valida (`PUT …/blocos/:blocoId { conteudo, versao }`). O tipo do bloco não muda. O gateway confere tudo de novo;
// a tela só poupa a ida e volta nos erros que a pessoa mesma vê (campo vazio, número que não é número).

import { HEX, MAX_CORES, lerNumeroEscrito, numeroParaEditar, type BlocoEditavel, type ConteudoDoBloco } from './documentos'

/** Tudo em texto: é o que a pessoa digita. `itens` e `linhas` seguem a ordem do bloco. */
export interface Rascunho {
  campos: Record<string, string>
  itens: Array<Record<string, string>>
  colunas: string[]
  linhas: string[][]
}

const num = (v: number | null) => numeroParaEditar(v)
const celulaEmTexto = (c: string | number | null) => (typeof c === 'string' ? c : num(c))

/** O que a pessoa vê ao começar a editar. */
export function rascunhoDoBloco(b: BlocoEditavel): Rascunho {
  const vazio: Rascunho = { campos: {}, itens: [], colunas: [], linhas: [] }
  switch (b.tipo) {
    case 'titulo':
    case 'paragrafo':
      return { ...vazio, campos: { texto: b.texto } }
    case 'recomendacao':
      return { ...vazio, campos: { acao: b.acao, responsavel: b.responsavel, prazo: b.prazo } }
    case 'numero':
      return { ...vazio, campos: { titulo: b.titulo, valor: num(b.valor), anterior: num(b.anterior), detalhe: b.detalhe ?? '' } }
    case 'linha':
    case 'barras':
    case 'rosca':
      return { ...vazio, campos: { titulo: b.titulo }, itens: b.itens.map((i) => ({ rotulo: i.rotulo, valor: num(i.valor) })) }
    case 'comparativo':
      return { ...vazio, campos: { titulo: b.titulo }, itens: b.itens.map((i) => ({ rotulo: i.rotulo, atual: num(i.atual), anterior: num(i.anterior) })) }
    case 'metas':
      return { ...vazio, campos: { titulo: b.titulo }, itens: b.itens.map((i) => ({ rotulo: i.rotulo, valor: num(i.valor), meta: num(i.meta) })) }
    case 'tabela':
      return { ...vazio, campos: { titulo: b.titulo }, colunas: [...b.colunas], linhas: b.linhas.map((l) => l.map(celulaEmTexto)) }
    case 'mapa':
      return { ...vazio, campos: { titulo: b.titulo } }
    case 'paleta':
      return { ...vazio, campos: { titulo: b.titulo }, itens: b.cores.map((c) => ({ hex: c.hex, nome: c.nome, uso: c.uso })) }
    case 'imagem':
      return { ...vazio, campos: { titulo: b.titulo, legenda: b.legenda } }
  }
}

export type ConteudoPronto = { ok: true; conteudo: ConteudoDoBloco } | { ok: false; erro: string }

const falha = (erro: string): ConteudoPronto => ({ ok: false, erro })

/** O número do campo, ou o motivo em palavras simples. */
function numeroDo(texto: string, campo: string): { v: number | null } | { erro: string } {
  const n = lerNumeroEscrito(texto)
  return n === 'invalido' ? { erro: `“${texto.trim().slice(0, 30)}” não é um número (${campo}). Use só dígitos, com vírgula para os centavos.` } : { v: n }
}

/**
 * O conteúdo para salvar, ou o motivo de não dar. Vazio num campo de número é "sem dado" (nunca zero);
 * título, texto e rótulo vazios não passam.
 */
export function conteudoDoRascunho(b: BlocoEditavel, r: Rascunho): ConteudoPronto {
  const c = r.campos
  const preenchido = (t: string | undefined, nome: string) => (t ?? '').trim() ? null : falha(`Preencha ${nome}.`)
  switch (b.tipo) {
    case 'titulo':
      return preenchido(c.texto, 'o título') ?? { ok: true, conteudo: { tipo: 'titulo', texto: c.texto.trim(), nivel: b.nivel } }
    case 'paragrafo':
      return preenchido(c.texto, 'o texto') ?? { ok: true, conteudo: { tipo: 'paragrafo', texto: c.texto.trim() } }
    case 'recomendacao':
      return preenchido(c.acao, 'a ação') ?? preenchido(c.responsavel, 'o responsável') ?? preenchido(c.prazo, 'o prazo')
        ?? { ok: true, conteudo: { tipo: 'recomendacao', acao: c.acao.trim(), responsavel: c.responsavel.trim(), prazo: c.prazo.trim() } }
    case 'numero': {
      const erroDoTitulo = preenchido(c.titulo, 'o título')
      if (erroDoTitulo) return erroDoTitulo
      const v = numeroDo(c.valor, 'valor')
      if ('erro' in v) return falha(v.erro)
      const a = numeroDo(c.anterior, 'valor de antes')
      if ('erro' in a) return falha(a.erro)
      const detalhe = c.detalhe.trim()
      return { ok: true, conteudo: { tipo: 'numero', titulo: c.titulo.trim(), valor: v.v, anterior: a.v, formato: b.formato, ...(detalhe ? { detalhe } : {}) } }
    }
    case 'linha':
    case 'barras':
    case 'rosca':
    case 'comparativo':
    case 'metas': {
      const erroDoTitulo = preenchido(c.titulo, 'o título')
      if (erroDoTitulo) return erroDoTitulo
      const itens: Array<Record<string, string | number | null>> = []
      for (const [i, it] of r.itens.entries()) {
        const erroDoRotulo = preenchido(it.rotulo, `o nome do item ${i + 1}`)
        if (erroDoRotulo) return erroDoRotulo
        const campos = b.tipo === 'comparativo' ? ['atual', 'anterior'] : b.tipo === 'metas' ? ['valor', 'meta'] : ['valor']
        const lido: Record<string, string | number | null> = { rotulo: it.rotulo.trim() }
        for (const k of campos) {
          const n = numeroDo(it[k] ?? '', `${k} do item ${i + 1}`)
          if ('erro' in n) return falha(n.erro)
          lido[k] = n.v
        }
        if (b.tipo === 'metas' && lido.meta === null) return falha(`Diga a meta do item ${i + 1}.`)
        itens.push(lido)
      }
      return { ok: true, conteudo: { tipo: b.tipo, titulo: c.titulo.trim(), formato: b.formato, itens } as ConteudoDoBloco }
    }
    case 'tabela': {
      const erroDoTitulo = preenchido(c.titulo, 'o título')
      if (erroDoTitulo) return erroDoTitulo
      for (const [k, col] of r.colunas.entries()) { const e = preenchido(col, `o nome da coluna ${k + 1}`); if (e) return e }
      // A célula que era número continua número quando o que a pessoa escreve é um número; senão, vira texto.
      const linhas = r.linhas.map((l, i) => l.map((t, k) => {
        const antes = b.linhas[i]?.[k]
        if (typeof antes === 'string') return t
        const n = lerNumeroEscrito(t)
        return n === 'invalido' ? t : n
      }))
      return { ok: true, conteudo: { tipo: 'tabela', titulo: c.titulo.trim(), colunas: r.colunas.map((x) => x.trim()), linhas } }
    }
    case 'paleta': {
      const erroDoTitulo = preenchido(c.titulo, 'o título')
      if (erroDoTitulo) return erroDoTitulo
      if (r.itens.length < 1 || r.itens.length > MAX_CORES) return falha(`A paleta leva de 1 a ${MAX_CORES} cores.`)
      const cores: Array<{ hex: string; nome: string; uso: string }> = []
      for (const [i, it] of r.itens.entries()) {
        const hex = (it.hex ?? '').trim()
        if (!HEX.test(hex)) return falha(`O código da cor ${i + 1} precisa ter o formato #rrggbb (por exemplo, #0F766E).`)
        cores.push({ hex: hex.toUpperCase(), nome: (it.nome ?? '').trim(), uso: (it.uso ?? '').trim() })
      }
      return { ok: true, conteudo: { tipo: 'paleta', titulo: c.titulo.trim(), cores } }
    }
    case 'imagem':
      // A captura não se troca: só o título e a legenda mudam.
      return preenchido(c.titulo, 'o título') ?? preenchido(c.legenda, 'a legenda') ?? { ok: true, conteudo: { tipo: 'imagem', titulo: c.titulo.trim(), captura: b.captura, legenda: c.legenda.trim() } }
    case 'mapa':
      return preenchido(c.titulo, 'o título') ?? { ok: true, conteudo: { tipo: 'mapa', titulo: c.titulo.trim(), celulas: b.celulas } }
  }
}
