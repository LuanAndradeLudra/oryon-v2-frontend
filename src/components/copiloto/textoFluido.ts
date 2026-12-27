// ─── O texto ao vivo, em ritmo contínuo ──────────────────────────────────────
//
// O servidor manda o texto em pedaços de ~45 letras a cada 150 ms, cortados em qualquer lugar. Mostrar cada pedaço quando ele
// chega faz a resposta andar aos trancos. Aqui a tela fica cerca de um pedaço atrás e solta as palavras no ritmo em que elas
// vêm chegando. Não é imitação de escrita: a tela nunca fica mais de 0,7 s atrás, termina em até 0,25 s quando a mensagem
// fecha, e a resposta que chega inteira aparece inteira (EFI-5).

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { semMovimento } from './saida'

/** Quanto do texto que já chegou fica guardado, para atravessar a pausa entre dois pedaços. */
const FOLGA_MS = 260
const MAIOR_ATRASO_MS = 700
const FIM_MS = 220
/** Letras por milissegundo antes de conhecer o ritmo de verdade (~300 por segundo na trilha real). */
const RITMO_INICIAL = 0.3
/** Palavra maior que isto (um endereço) sai aos pedaços, em vez de segurar o resto. */
const MAIOR_PALAVRA = 28

/** Até onde dá para mostrar sem partir a palavra: meia palavra no fim da linha pularia para a linha de baixo ao se completar. */
export function ateAPalavra(texto: string, ate: number): number {
  if (ate >= texto.length) return texto.length
  for (let i = ate; i > ate - MAIOR_PALAVRA && i > 0; i--) if (/\s/.test(texto[i])) return i
  // Não corta um caractere de duas unidades (emoji) ao meio.
  return /[\uD800-\uDBFF]/.test(texto[ate - 1] ?? '') ? ate - 1 : ate
}

/** O quanto mostrar agora. `completo`: a mensagem já fechou. `passoMs`: o intervalo mínimo entre dois desenhos. */
export function useTextoFluido(alvo: string, completo: boolean, passoMs = 0): { texto: string; terminou: boolean } {
  const [parado] = useState(semMovimento)
  const [n, setN] = useState(() => (completo ? alvo.length : 0))
  const r = useRef({ exato: n, alvo, completo, ritmo: RITMO_INICIAL, chegou: 0, quadro: 0, ultimo: 0, desenhou: 0, mostrado: n, fim: 0 })

  useEffect(() => {
    if (parado) return
    const e = r.current
    const agora = performance.now()
    if (alvo !== e.alvo) {
      // O texto gravado saiu diferente do que estava na tela (um link corrigido, um código retirado): vale o gravado, inteiro.
      if (!alvo.startsWith(e.alvo.slice(0, e.mostrado))) { e.exato = e.mostrado = alvo.length; setN(alvo.length) }
      else if (e.chegou && alvo.length > e.alvo.length) {
        const deste = (alvo.length - e.alvo.length) / Math.max(60, Math.min(1_000, agora - e.chegou))
        e.ritmo = Math.min(2, Math.max(0.05, e.ritmo * 0.75 + deste * 0.25))
      }
      e.chegou = agora
      e.alvo = alvo
    }
    if (completo && !e.completo) e.fim = Math.max(e.ritmo, (alvo.length - e.exato) / FIM_MS)
    e.completo = completo
    const andar = (t: number) => {
      // Aba escondida: os quadros param; na volta, o passo não vale o tempo todo que ela ficou fora.
      const dt = Math.min(100, Math.max(0, t - (e.ultimo || t - 16)))
      e.ultimo = t
      const falta = e.alvo.length - e.exato
      if (falta <= 0) { e.quadro = 0; e.ultimo = 0; return }
      const ideal = falta / FOLGA_MS
      const v = e.completo ? e.fim : falta > e.ritmo * MAIOR_ATRASO_MS ? ideal : Math.min(e.ritmo * 1.8, Math.max(e.ritmo * 0.6, ideal))
      e.exato = Math.min(e.alvo.length, e.exato + v * dt)
      const ate = e.completo || e.exato < e.alvo.length ? ateAPalavra(e.alvo, Math.floor(e.exato)) : e.alvo.length
      if (ate > e.mostrado && (t - e.desenhou >= passoMs || ate === e.alvo.length)) { e.mostrado = ate; e.desenhou = t; setN(ate) }
      e.quadro = requestAnimationFrame(andar)
    }
    if (!e.quadro && e.exato < e.alvo.length) e.quadro = requestAnimationFrame(andar)
  }, [alvo, completo, passoMs, parado])
  useEffect(() => { const e = r.current; return () => { cancelAnimationFrame(e.quadro); e.quadro = 0 } }, [])

  if (parado) return { texto: alvo, terminou: completo }
  return { texto: alvo.slice(0, n), terminou: completo && n >= alvo.length }
}

/** Os trechos separados por linha em branco, sem partir um bloco de código. */
export function trechosDoTexto(texto: string): string[] {
  const out: string[] = []
  let atual: string[] = []
  let codigo = false
  for (const l of texto.split(/\r?\n/)) {
    if (/^```/.test(l)) codigo = !codigo
    if (codigo || l.trim()) atual.push(l)
    else if (atual.length) { out.push(atual.join('\n')); atual = [] }
  }
  if (atual.length) out.push(atual.join('\n'))
  return out
}

const SO_A_MARCA = /^\s*(?:[-*+]|\d{1,3}[.)]?|#{1,6}|>|[-*_]{2,}|`{1,3})\s*$/
/**
 * O fim do texto que ainda chega, sem marca crua na tela: o `**` aberto já sai em negrito, e a marca que ainda não tem texto
 * (o "-" da lista, o "##" do título, a linha de tabela pela metade) espera. Só mexe no último parágrafo.
 */
export function fecharMarcas(texto: string): string {
  if ((texto.match(/^```/gm) ?? []).length % 2) return texto
  const corte = texto.lastIndexOf('\n') + 1
  let antes = texto.slice(0, corte)
  let linha = texto.slice(corte)
  if (/^\s*\|/.test(linha)) linha = '' // a linha da tabela entra inteira
  // O cabeçalho sozinho ainda não é tabela: espera a linha de separação.
  if (!linha) antes = antes.replace(/(^|\n)([ \t]*\|[^\n]*)\n$/, (tudo, sep: string, _l, onde: number) => (/\|\s*$/.test(antes.slice(0, onde)) ? tudo : sep))
  if (!linha || SO_A_MARCA.test(linha)) return antes
  linha = linha.replace(/\[F?\d{0,3}$/, '')
  if ((linha.match(/`/g) ?? []).length % 2) return antes + (linha.endsWith('`') ? linha.slice(0, -1) : `${linha}\``)
  // O parágrafo pode ter o `**` aberto na linha de cima.
  const paragrafo = (antes.split(/\n\s*\n/).pop() ?? '') + linha
  if ((paragrafo.match(/\*\*/g) ?? []).length % 2) {
    linha = linha.replace(/\s+$/, '').replace(/([^*])\*$/, '$1')
    // O espaço sem largura diz que o negrito ainda está aberto: a linha não vira título antes de terminar.
    return antes + (linha.endsWith('**') ? linha.slice(0, -2) : `${linha}**\u200B`)
  }
  linha = linha.replace(/(^|[^*])\*$/, '$1')
  const semNegrito = linha.replace(/\*\*[^*]*\*\*/g, (x) => ' '.repeat(x.length))
  const aberto = /(?:^|[^\p{L}\p{N}*])\*(?![\s*])[^*]*$/u.exec(semNegrito)
  if (aberto && (semNegrito.replace(/^\s*\*\s/, '').match(/\*/g) ?? []).length % 2) return `${antes}${linha.replace(/\s+$/, '')}*`
  return antes + linha
}

/** O fim do texto está numa frase, e não dentro de um componente ou do código que a interface traz? */
export function foraDeComponente(texto: string): boolean {
  const linha = texto.slice(texto.lastIndexOf('\n') + 1)
  return texto.lastIndexOf('<') <= texto.lastIndexOf('>') && !/[<{]/.test(linha) && (texto.match(/^---/gm) ?? []).length % 2 === 0
}

// ── A tinta ──────────────────────────────────────────────────────────────────

/** As faixas de "tinta" que ainda está secando, da mais nova à mais velha (`::highlight(c5-tinta-N)` em v5-app.css). */
const TINTAS = [60, 130, 210]
const podePintar = () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function' && !semMovimento()

/** Os trechos do texto do elemento entre duas distâncias do fim. */
function trechosDoFim(el: Element, cortes: number[]): Range[][] {
  const out: Range[][] = cortes.map(() => [])
  const nos: Text[] = []
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let total = 0
  for (let no = w.lastChild() ? ultimoTexto(w) : null; no && total < cortes[cortes.length - 1]; no = w.previousNode() as Text | null) { nos.push(no); total += no.length }
  let de = 0
  for (const no of nos) {
    let antes = 0
    cortes.forEach((c, i) => {
      const a = Math.max(antes - de, 0)
      const b = Math.min(c - de, no.length)
      if (b > a) { const f = document.createRange(); f.setStart(no, no.length - b); f.setEnd(no, no.length - a); out[i].push(f) }
      antes = c
    })
    de += no.length
  }
  return out
}
function ultimoTexto(w: TreeWalker): Text | null {
  while (w.lastChild());
  return (w.currentNode.nodeType === Node.TEXT_NODE ? w.currentNode : w.previousNode()) as Text | null
}

/**
 * As palavras novas aparecem aos poucos em vez de surgir de uma vez. Usa os realces do navegador: nada muda no texto nem na
 * estrutura da página, e onde eles não existem o texto só aparece direto.
 */
export function useTinta(ref: RefObject<HTMLElement | null>, escrevendo: boolean, texto: string): void {
  const r = useRef({ total: 0, novas: [] as Array<{ em: number; n: number }>, quadro: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !podePintar()) return
    const e = r.current
    const total = el.textContent?.length ?? 0
    if (escrevendo && total > e.total) e.novas.push({ em: performance.now(), n: total - e.total })
    e.total = total
    const pintar = () => {
      const agora = performance.now()
      e.novas = e.novas.filter((x) => agora - x.em < TINTAS[TINTAS.length - 1])
      if (!e.novas.length) { TINTAS.forEach((_, i) => CSS.highlights.delete(`c5-tinta-${i + 1}`)); e.quadro = 0; return }
      const cortes = TINTAS.map((ms) => e.novas.reduce((a, x) => a + (agora - x.em < ms ? x.n : 0), 0))
      trechosDoFim(el, cortes).forEach((faixas, i) => { CSS.highlights.set(`c5-tinta-${i + 1}`, new Highlight(...faixas)) })
      e.quadro = requestAnimationFrame(pintar)
    }
    cancelAnimationFrame(e.quadro)
    if (e.novas.length) pintar()
  }, [ref, escrevendo, texto])
  useEffect(() => {
    const e = r.current
    return () => { cancelAnimationFrame(e.quadro); if (e.novas.length && podePintar()) TINTAS.forEach((_, i) => CSS.highlights.delete(`c5-tinta-${i + 1}`)) }
  }, [])
}
