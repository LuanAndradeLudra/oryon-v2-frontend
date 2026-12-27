// ─── Sair com movimento (auditoria de UX de 17/12, lote L3) ──────────────────
//
// Menus, janelas e o painel ao lado entravam com animação e sumiam de uma vez. Aqui, quem fecha continua na tela por
// um instante, com a classe `c5-saindo`, e só então sai. Sem animação (preferência "reduzir movimento" ou ambiente
// sem `matchMedia`) e nos testes, sai na hora: nada muda para quem não vê o movimento.

import { useEffect, useState, type ReactNode } from 'react'

/** Saída de menus e avisos; janelas e painéis usam a mais longa. */
export const SAIDA_CURTA_MS = 120
export const SAIDA_MS = 180
/** O painel ao lado, na abertura e no fechamento (`--painel` em v5.css). */
export const PAINEL_MS = 320

export function semMovimento(): boolean {
  // Nos testes, a saída é imediata: eles conferem o que está na tela logo depois de fechar.
  if (import.meta.env?.MODE === 'test') return true
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** `montado`: ainda na tela. `saindo`: na tela, mas fechando (use a classe `c5-saindo` e tire da leitura). */
export function useSaida(aberto: boolean, ms = SAIDA_MS): { montado: boolean; saindo: boolean } {
  const [montado, setMontado] = useState(aberto)
  useEffect(() => {
    if (aberto) { setMontado(true); return }
    if (semMovimento()) { setMontado(false); return }
    const t = window.setTimeout(() => setMontado(false), ms)
    return () => window.clearTimeout(t)
  }, [aberto, ms])
  return { montado: aberto || montado, saindo: !aberto && montado }
}

const guardar = (onde: { conteudo: ReactNode }, conteudo: ReactNode): void => { onde.conteudo = conteudo }

/**
 * O conteúdo que some continua desenhado durante a saída, como estava ao fechar. Serve ao painel ao lado, que
 * é escolhido entre três (artefato, documento, arquivo): trocar de um para outro não anima; fechar, sim.
 */
export function ComSaida({ chave, children, ms = PAINEL_MS }: { chave: string | null; children: ReactNode; ms?: number }) {
  const temAgora = chave !== null && Boolean(children)
  // O que está na tela agora fica guardado depois de cada desenho, sem pedir outro (a conversa redesenha a cada pedaço de texto
  // ao vivo). Ao fechar, é ele que sai: guardar só o da abertura fazia o painel voltar ao começo enquanto sumia.
  const [ultimo] = useState<{ conteudo: ReactNode }>(() => ({ conteudo: null }))
  useEffect(() => { if (temAgora) guardar(ultimo, children) })
  // Abrindo: só quando aparece um painel onde não havia nenhum (trocar de um artefato para outro não anima a largura).
  const [abriuEm, setAbriuEm] = useState<string | null>(null)
  const [aberto, setAberto] = useState(temAgora)
  if (temAgora !== aberto) {
    setAberto(temAgora)
    if (temAgora && !semMovimento()) setAbriuEm(chave)
  }
  useEffect(() => {
    if (abriuEm === null) return
    const t = window.setTimeout(() => setAbriuEm(null), ms + 40)
    return () => window.clearTimeout(t)
  }, [abriuEm, ms])
  const { montado } = useSaida(temAgora, ms)
  if (!temAgora && !montado) return null
  // O mesmo envoltório aberto e fechando: o painel não é montado de novo (o PDF não recarrega) ao começar a sair.
  const saindo = !temAgora
  const classe = saindo ? 'c5-envolve c5-saindo-envolve' : abriuEm !== null ? 'c5-envolve c5-abrindo' : 'c5-envolve'
  return <div className={classe} aria-hidden={saindo || undefined} inert={saindo || undefined}>{saindo ? ultimo.conteudo : children}</div>
}
