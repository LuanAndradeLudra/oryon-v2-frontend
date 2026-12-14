// "Fixar" leva um bloco ao Início. Nesta prévia a spec fixada (só a spec: consulta + argumentos, nunca
// o dado) fica no localStorage deste navegador; na versão final, salva e versionada no backend.
// Abrir o Início de novo relê os dados ao vivo: visão salva não custa IA.

import { useCallback, useState } from 'react'
import { TIPOS_DO_CATALOGO, type Bloco } from './tipos'
import { chaveDoBloco } from './motor'

export const CHAVE_DOS_FIXADOS = 'oryon.genui.fixados.v1'
const TIPOS = new Set<string>(TIPOS_DO_CATALOGO)

export function lerFixados(): Bloco[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_DOS_FIXADOS) ?? '[]') as unknown
    if (!Array.isArray(bruto)) return []
    // O que vem do armazenamento passa pela mesma validação de forma (catálogo fechado).
    return bruto.filter((b): b is Bloco =>
      !!b && typeof b === 'object' && typeof (b as Bloco).id === 'string' && TIPOS.has((b as Bloco).tipo)
      && typeof (b as Bloco).titulo === 'string' && typeof (b as Bloco).dados?.consulta === 'string')
  } catch {
    return []
  }
}

function gravar(blocos: Bloco[]) {
  try { localStorage.setItem(CHAVE_DOS_FIXADOS, JSON.stringify(blocos)) } catch { /* sem armazenamento: vale só nesta aba */ }
}

export function useFixados() {
  const [fixados, setFixados] = useState<Bloco[]>(lerFixados)
  const fixado = useCallback((b: Bloco) => fixados.some((f) => chaveDoBloco(f) === chaveDoBloco(b)), [fixados])
  const alternar = useCallback((b: Bloco) => {
    setFixados((atual) => {
      const chave = chaveDoBloco(b)
      const novo = atual.some((f) => chaveDoBloco(f) === chave)
        ? atual.filter((f) => chaveDoBloco(f) !== chave)
        : [...atual, { ...b, id: `fixado:${chave}`, colunas: b.colunas ?? 6 }]
      gravar(novo)
      return novo
    })
  }, [])
  return { fixados, fixado, alternar }
}
