// ─── Os formatos de download de um artefato ou documento (pedido do João, 18/12) ───
//
// Como no Claude: o mesmo conteúdo sai no formato que a pessoa precisa. PDF (com a marca da empresa), Word, HTML,
// Markdown e texto; as tabelas, também em planilha (.csv). Tudo é feito no navegador, a partir do que está na tela:
// nada vai ao servidor, e nada custa IA. O HTML e o Word saem do mesmo Markdown que a tela desenha.

import { createElement } from 'react'
import { textoLegivel } from './leitorDeArtefatos'
import { DIAS_DA_SEMANA, valorEmTexto, type DocumentoNaTela } from './documentos'

type Valor = number | null

export type Formato = 'pdf' | 'word' | 'html' | 'markdown' | 'texto'

export const NOME_DO_FORMATO: Record<Formato, { nome: string; extensao: string; dica: string }> = {
  pdf: { nome: 'PDF', extensao: '.pdf', dica: 'com a marca da empresa, para enviar ou imprimir' },
  word: { nome: 'Word', extensao: '.doc', dica: 'para editar no Word ou no Google Docs' },
  html: { nome: 'Página da web', extensao: '.html', dica: 'abre em qualquer navegador' },
  markdown: { nome: 'Markdown', extensao: '.md', dica: 'texto com a formatação, para outras ferramentas' },
  texto: { nome: 'Texto simples', extensao: '.txt', dica: 'sem formatação nenhuma' },
}

// ── O documento em blocos como Markdown ─────────────────────────────────────

const celula = (v: string | number | null) => (v === null ? '—' : String(v)).replace(/\|/g, '\\|').replace(/\n/g, ' ')
const tabelaMd = (colunas: string[], linhas: Array<Array<string | number | null>>) =>
  [`| ${colunas.map(celula).join(' | ')} |`, `| ${colunas.map(() => '---').join(' | ')} |`, ...linhas.map((l) => `| ${l.map(celula).join(' | ')} |`)].join('\n')
const ou = (v: Valor, f: Parameters<typeof valorEmTexto>[1]) => (v === null ? 'sem dado' : valorEmTexto(v, f))

/** O documento em blocos em Markdown: os gráficos viram tabela, para os números irem junto. */
export function documentoEmMarkdown(doc: DocumentoNaTela): string {
  const partes: string[] = []
  for (const b of doc.blocos) {
    switch (b.tipo) {
      case 'titulo': partes.push(`${b.nivel === 1 ? '#' : '##'} ${b.texto}`); break
      case 'paragrafo': partes.push(b.texto); break
      case 'recomendacao': partes.push(`- **${b.acao}**${b.responsavel ? ` · responsável: ${b.responsavel}` : ''}${b.prazo ? ` · prazo: ${b.prazo}` : ''}`); break
      case 'numero': partes.push(`**${b.titulo}:** ${ou(b.valor, b.formato)}${b.anterior !== null ? ` (antes: ${valorEmTexto(b.anterior, b.formato)})` : ''}${b.detalhe ? ` · ${b.detalhe}` : ''}`); break
      case 'linha':
      case 'barras':
      case 'rosca': partes.push(`### ${b.titulo}`, tabelaMd(['Item', 'Valor'], b.itens.map((i) => [i.rotulo, ou(i.valor, b.formato)]))); break
      case 'comparativo': partes.push(`### ${b.titulo}`, tabelaMd(['Item', 'Agora', 'Antes'], b.itens.map((i) => [i.rotulo, ou(i.atual, b.formato), ou(i.anterior, b.formato)]))); break
      case 'metas': partes.push(`### ${b.titulo}`, tabelaMd(['Meta', 'Agora', 'Alvo'], b.itens.map((i) => [i.rotulo, ou(i.valor, b.formato), ou(i.meta, b.formato)]))); break
      case 'tabela': partes.push(...(b.titulo ? [`### ${b.titulo}`] : []), tabelaMd(b.colunas, b.linhas)); break
      case 'mapa': partes.push(`### ${b.titulo}`, tabelaMd(['Dia', 'Hora', 'Valor'], b.celulas.map((c) => [DIAS_DA_SEMANA[c.dia] ?? String(c.dia), `${c.hora}h`, c.valor]))); break
      case 'ilegivel': break
    }
  }
  return `${partes.join('\n\n')}\n`
}

// ── Markdown → texto, HTML e Word ───────────────────────────────────────────

/** Sem a marcação: negrito, crase, títulos e a régua das tabelas saem; as colunas ficam separadas por tabulação. */
export function textoSimples(markdown: string): string {
  return textoLegivel(markdown)
    .split('\n')
    .filter((l) => !/^\s*\|[\s:|-]+\|\s*$/.test(l))
    .map((l) => l.replace(/^\s*\|(.*)\|\s*$/, (_, m: string) => m.split('|').map((c) => c.trim()).join('\t')).replace(/^#{1,6}\s+/, '').replace(/^\s{0,3}>\s?/, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[(F\d{1,3})\]/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n'
}

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** O estilo da página: sóbrio, legível na tela e na impressão. */
const ESTILO = `
  body { margin:0; background:#fff; color:#111827; font:15px/1.65 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif; }
  main { max-width:760px; margin:0 auto; padding:48px 24px 64px; }
  h1 { font-size:26px; line-height:1.25; margin:0 0 6px; letter-spacing:-.01em; }
  .sub { color:#4B5563; margin:0 0 28px; }
  h3 { font-size:18px; margin:28px 0 8px; } h4 { font-size:15px; margin:22px 0 6px; }
  p { margin:0 0 12px; } ul, ol { margin:0 0 12px; padding-left:22px; } li { margin:3px 0; }
  table { width:100%; border-collapse:collapse; margin:8px 0 16px; font-size:14px; }
  th { text-align:left; font-weight:600; color:#374151; border-bottom:1px solid #D1D5DB; padding:6px 10px 6px 0; }
  td { border-bottom:1px solid #E5E7EB; padding:7px 10px 7px 0; vertical-align:top; }
  .text-right { text-align:right; } .tabular-nums { font-variant-numeric:tabular-nums; }
  blockquote, .c5-citacao { margin:8px 0 14px; padding:10px 14px; background:#F3F4F6; border-radius:8px; color:#374151; }
  code { background:#F3F4F6; border-radius:4px; padding:1px 4px; font-size:.9em; }
  pre { background:#F3F4F6; border-radius:8px; padding:12px; overflow-x:auto; font-size:12px; }
  sup { color:#0F766E; font-size:11px; }
  footer { margin-top:36px; padding-top:12px; border-top:1px solid #E5E7EB; color:#6B7280; font-size:12px; }
  @media print { main { padding:0; } }
`

/** O miolo em HTML, com o mesmo Markdown da tela (o React só monta; nenhum HTML do modelo entra cru). */
async function corpoEmHtml(markdown: string): Promise<string> {
  const [{ renderToStaticMarkup }, { TextoRico }] = await Promise.all([import('react-dom/server'), import('./TextoRico')])
  return renderToStaticMarkup(createElement(TextoRico, { texto: markdown }))
}

const rodape = () => `Gerado pelo Copiloto da Oryon em ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date())}.`

/** A página da web inteira, num arquivo só (abre sem internet). */
export async function paginaHtml(titulo: string, markdown: string, sub = ''): Promise<string> {
  const corpo = await corpoEmHtml(markdown)
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapar(titulo)}</title><style>${ESTILO}</style></head>
<body><main><h1>${escapar(titulo)}</h1>${sub ? `<p class="sub">${escapar(sub)}</p>` : ''}${corpo}<footer>${escapar(rodape())}</footer></main></body></html>
`
}

/** O Word abre HTML com estas marcas como documento (.doc): títulos, listas e tabelas chegam editáveis. */
export async function documentoWord(titulo: string, markdown: string, sub = ''): Promise<string> {
  const corpo = await corpoEmHtml(markdown)
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapar(titulo)}</title><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->
<style>${ESTILO} table { border:1px solid #D1D5DB; } th, td { border:1px solid #D1D5DB; padding:4px 6px; }</style></head>
<body><h1>${escapar(titulo)}</h1>${sub ? `<p class="sub">${escapar(sub)}</p>` : ''}${corpo}<p style="color:#6B7280;font-size:10pt">${escapar(rodape())}</p></body></html>
`
}
