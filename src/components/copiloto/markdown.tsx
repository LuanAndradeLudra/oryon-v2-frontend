// ─── Markdown mínimo e seguro das respostas (ORY-198) ────────────────────────
// Vira elementos React, nunca HTML cru. Porte de `md` (`copiloto-lab/public/app.js`).

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { SeloDeFonte } from './SeloDeFonte'
import { NOME_DE_ARQUIVO_NO_TEXTO, NomeDeArquivo } from './NomeDeArquivo'

/** Negrito, itálico, código e selo de fonte dentro de uma linha. */
/** O endereço só vale se for http ou https e bem formado (nada de javascript:, data: ou endereço torto). */
export function enderecoSeguro(url: string): string | null {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}

const ARQUIVO_INTEIRO = new RegExp(`^${NOME_DE_ARQUIVO_NO_TEXTO}$`, 'u')

export function emLinha(s: string, chave: string): ReactNode[] {
  const partes: ReactNode[] = []
  // Onda 5, §6.3: `[F3]` é a citação da fonte do número. 23/12: `[texto](https://…)` vira link (o guia da internet pede
  // o link na célula da tabela; antes aparecia cru). Só http e https, em nova aba e sem passar a página de origem.
  const re = new RegExp(String.raw`(\[[^\]\n]{1,200}\]\(https?:\/\/[^\s)]{1,600}\)|${NOME_DE_ARQUIVO_NO_TEXTO}|` + '`[^`]+`|' + String.raw`\*\*[^*]+\*\*|(?<![\p{L}\p{N}*])\*(?![\s*])[^*\n]{1,600}(?<!\s)\*(?![\p{L}\p{N}*])|\[F\d{1,3}\])`, 'gu')
  let ultimo = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(s))) {
    if (m.index > ultimo) partes.push(s.slice(ultimo, m.index))
    const t = m[0]
    const link = /^\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,600})\)$/.exec(t)
    if (link) {
      const destino = enderecoSeguro(link[2])
      partes.push(destino
        ? <a key={`${chave}-${n++}`} className="c5-link" href={destino} target="_blank" rel="noopener noreferrer nofollow" title={destino}>{emLinha(link[1], `${chave}-${n}l`)}</a>
        : link[1])
      ultimo = m.index + t.length
      continue
    }
    // 24/12: o nome de um arquivo da conversa vira a pílula que abre a prévia (solto ou entre crases).
    const nomeDeArquivo = ARQUIVO_INTEIRO.test(t) ? t : t.startsWith('`') && ARQUIVO_INTEIRO.test(t.slice(1, -1)) ? t.slice(1, -1) : null
    if (nomeDeArquivo) {
      // 26/12: a pontuação que vem logo depois fica colada à pílula, na mesma linha.
      const pontuacao = /^[.,;:!?)]+/.exec(s.slice(m.index + t.length))?.[0] ?? ''
      const pilula = <NomeDeArquivo key={`${chave}-${n++}`} nome={nomeDeArquivo} />
      partes.push(pontuacao ? <span key={`${chave}-${n++}`} className="c5-arq-pt">{pilula}{pontuacao}</span> : pilula)
      ultimo = m.index + t.length + pontuacao.length
      re.lastIndex = ultimo
      continue
    }
    partes.push(t.startsWith('[F')
      ? <SeloDeFonte key={`${chave}-${n++}`} codigo={t.slice(1, -1)} />
      : t.startsWith('`')
      ? <code key={`${chave}-${n++}`} className="rounded bg-surface-800 px-1 py-0.5 text-[0.9em] text-surface-100">{t.slice(1, -1)}</code>
      : !t.startsWith('**') ? <em key={`${chave}-${n++}`}>{emLinha(t.slice(1, -1), `${chave}-${n}i`)}</em>
      : <strong key={`${chave}-${n++}`} className="font-semibold text-surface-50">{emLinha(t.slice(2, -2), `${chave}-${n}n`)}</strong>)
    ultimo = m.index + t.length
  }
  if (ultimo < s.length) partes.push(s.slice(ultimo))
  return partes
}

const LINHA_DE_TABELA = /^\s*\|.*\|\s*$/
const SEPARADOR = /^\s*\|[\s:|-]+\|\s*$/
const ITEM = /^\s*([-*]|\d+\.)\s+/
const TITULO = /^(#{1,4})\s+(.*)/
const CITACAO = /^\s{0,3}>\s?/
/**
 * A linha abre outro bloco (cerca, tabela, lista, título)? O parágrafo para nela. São os MESMOS testes dos ramos de
 * `blocosDoTexto`: antes o parágrafo parava em qualquer linha que começasse com barra, e a linha de tabela ainda sem o
 * fecho (o texto ao vivo chega cortado, "| Pe") não era de ramo nenhum e o laço girava sem fim (a aba congelava, 16/12).
 */
const abreBloco = (l: string) => /^```/.test(l) || LINHA_DE_TABELA.test(l) || ITEM.test(l) || TITULO.test(l) || CITACAO.test(l)
// Célula numérica (para alinhar à direita): 1.234 · 12,5% · R$ 1.200,00 · -3 · +8 pp · 4 h · 2x.
const NUMERO = /^[+\-−]?\s*(R\$\s*|US\$\s*)?[\d.,]+\s*(%|pp|p\.p\.|x|h|min|s|d|dias?)?$/i

/** O caminho interno onde o arquivo foi gerado: o gestor só precisa do nome (o cartão do arquivo abre e baixa). */
const CAMINHO_DE_SAIDA = /\/mnt\/session\/outputs\/[^\s`'"<>)\]*]+/g

/**
 * A linha que só aponta a pasta ("Arquivo em `/mnt/session/outputs/`:", "Os arquivos estão em /mnt/session/outputs:"): sai
 * inteira, porque o cartão do arquivo, logo abaixo, já mostra o nome e abre (auditoria de UX de 17/12, achado 9).
 */
const LINHA_DA_PASTA = /^[ \t]*(?:[-*][ \t]+)?(?:(?:os|o)[ \t]+)?arquivos?[ \t]+(?:(?:est[ãa]o|est[áa]|fica(?:m)?|salvos?|gerados?)[ \t]+)?em[ \t]+`?\/mnt\/session\/outputs\/?`?[ \t]*:?[ \t]*$\n?/gim
/** No meio da frase ("o relatório está pronto em /mnt/session/outputs/"), sai só o "em <pasta>". */
const EM_PASTA = /[ \t]*(?:em|na pasta)[ \t]+`?\/mnt\/session\/outputs\/?`?(?=[ \t.,;:!?)]|$)/gim

/** O endereço interno de um objeto (`[Ver a campanha](oryon://campanhas/<id>)`) não abre no chat: fica só o texto do link. */
const LINK_INTERNO = /\[([^\]\n]{1,200})\]\(oryon:\/\/[^)\s]{0,300}\)/g

/** Troca `/mnt/session/outputs/pasta/relatorio.pdf` por `relatorio.pdf`, sem levar a pontuação final da frase. */
export function semCaminhoTecnico(texto: string): string {
  return texto.replace(LINK_INTERNO, '$1').replace(LINHA_DA_PASTA, '').replace(EM_PASTA, '').replace(CAMINHO_DE_SAIDA, (caminho) => {
    const pontuacao = caminho.match(/[.,;:!?]+$/)?.[0] ?? ''
    const limpo = caminho.slice(0, caminho.length - pontuacao.length)
    return (limpo.split('/').pop() || limpo) + pontuacao
  })
}

/** Markdown → blocos React. */
export function blocosDoTexto(fonte: string): ReactNode[] {
  const linhas = semCaminhoTecnico(String(fonte ?? '')).replace(/\r\n/g, '\n').split('\n')
  const out: ReactNode[] = []
  let i = 0
  let k = 0
  while (i < linhas.length) {
    const l = linhas[i]
    const chave = `b${k++}`
    if (/^```/.test(l)) {
      const bloco: string[] = []
      i++
      while (i < linhas.length && !/^```/.test(linhas[i])) bloco.push(linhas[i++])
      i++
      out.push(<pre key={chave} className="overflow-x-auto rounded-lg bg-surface-900 p-3 text-xs text-surface-200">{bloco.join('\n')}</pre>)
      continue
    }
    if (LINHA_DE_TABELA.test(l)) {
      const rows: string[] = []
      while (i < linhas.length && LINHA_DE_TABELA.test(linhas[i])) rows.push(linhas[i++])
      const celulas = (r: string) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
      const sep = rows.find((r) => SEPARADOR.test(r))
      const [cab, ...resto] = rows.filter((r) => !SEPARADOR.test(r))
      const corpo = resto.map(celulas)
      // Fase 6 da auditoria de UI (P3): como nos grandes, sem grade nem moldura; só a linha entre as
      // fileiras, o cabeçalho discreto e os números alinhados à direita, com algarismos de mesma largura.
      const direita = celulas(cab ?? '').map((_, j) => {
        if (j === 0) return false // a primeira coluna é o rótulo da linha (mesmo quando é um número, como a semana)
        const marca = sep ? celulas(sep)[j] ?? '' : ''
        if (/^:-+:$/.test(marca)) return false
        if (/-:$/.test(marca)) return true
        const vals = corpo.map((r) => (r[j] ?? '').replace(/\*\*|`/g, '').trim()).filter((v) => v && v !== '-' && v !== '—')
        return vals.length > 0 && vals.every((v) => NUMERO.test(v))
      })
      out.push(
        <div key={chave} className="my-3 overflow-x-auto" role="region" aria-label={`Tabela com ${resto.length} ${resto.length === 1 ? 'linha' : 'linhas'}`} tabIndex={0}>
          <table className={cn('w-full border-collapse text-[14px] leading-5', celulas(cab ?? '').length >= 3 && 'c5-tabela-cartoes')}>
            <thead>
              <tr className="border-b border-surface-700">{celulas(cab ?? '').map((c, j) => <th key={j} scope="col" className={cn('px-3 pb-2 text-[13px] font-semibold text-surface-400 first:pl-0 last:pr-0', direita[j] ? 'text-right' : 'text-left')}>{emLinha(c, `${chave}h${j}`)}</th>)}</tr>
            </thead>
            <tbody>
              {corpo.map((r, ri) => (
                <tr key={ri} className="border-b border-surface-800 last:border-b-0">
                  {r.map((c, j) => <td key={j} data-r={celulas(cab ?? '')[j]?.replace(/\*\*|`/g, '') || undefined} className={cn('px-3 py-2 align-top text-surface-200 first:pl-0 last:pr-0', direita[j] && 'text-right tabular-nums')}>{emLinha(c, `${chave}r${ri}c${j}`)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }
    if (ITEM.test(l)) {
      const ordenada = /^\s*\d+\./.test(l)
      // Lista numerada separada por linha em branco continua a contagem.
      const inicio = ordenada ? parseInt(l, 10) || 1 : 1
      const itens: string[] = []
      while (i < linhas.length && ITEM.test(linhas[i])) itens.push(linhas[i++].replace(ITEM, ''))
      const lis = itens.map((x, j) => <li key={j}>{emLinha(x, `${chave}i${j}`)}</li>)
      out.push(ordenada
        ? <ol key={chave} start={inicio > 1 ? inicio : undefined} className="my-2 list-decimal space-y-1 pl-5">{lis}</ol>
        : <ul key={chave} className="my-2 list-disc space-y-1 pl-5">{lis}</ul>)
      continue
    }
    if (CITACAO.test(l)) {
      // A citação (o texto de um modelo de mensagem, por exemplo): era mostrada com o ">" na frente.
      const trecho: string[] = []
      while (i < linhas.length && CITACAO.test(linhas[i])) trecho.push(linhas[i++].replace(CITACAO, ''))
      out.push(<blockquote key={chave} className="c5-citacao">{trecho.map((x, j) => (x.trim() ? <p key={j}>{emLinha(x, `${chave}q${j}`)}</p> : null))}</blockquote>)
      continue
    }
    const h = l.match(TITULO)
    if (h) {
      // Auditoria de UX (17/12, L4): título de verdade, em dois níveis, que o leitor de tela percorre. Antes era um
      // parágrafo em negrito, e a resposta longa não tinha por onde correr o olho.
      out.push(h[1].length <= 2
        ? <h3 key={chave} className="c5-md-titulo">{emLinha(h[2], chave)}</h3>
        : <h4 key={chave} className="c5-md-subtitulo">{emLinha(h[2], chave)}</h4>)
      i++
      continue
    }
    if (!l.trim()) {
      i++
      continue
    }
    // A primeira linha entra sempre (nenhum ramo acima a quis): cada volta do laço avança ao menos uma linha.
    const par: string[] = [linhas[i++]]
    while (i < linhas.length && linhas[i].trim() && !abreBloco(linhas[i])) par.push(linhas[i++])
    // A linha inteira em negrito ("**O que levantei**", "**IA × equipe:**") é como o modelo escreve título: vira subtítulo.
    const soNegrito = par.length === 1 ? /^\*\*([^*]{1,80})\*\*:?\s*$/.exec(par[0].trim()) : null
    out.push(soNegrito
      ? <h4 key={chave} className="c5-md-subtitulo">{emLinha(soNegrito[1], chave)}</h4>
      : <p key={chave} className="my-1.5">{emLinha(par.join(' '), chave)}</p>)
  }
  return out
}
