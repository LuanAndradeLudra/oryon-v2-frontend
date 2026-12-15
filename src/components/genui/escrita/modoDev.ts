// O seletor SÓ de desenvolvimento (enquanto as rotas novas não estão na homologação): quem escreve a
// tela (o gateway ou o código de exemplo) e de onde vêm os números (a ponte do backend ou os dados de
// exemplo). Fora do `vite` em modo de desenvolvimento, é sempre gateway + ponte, sem seletor.

import { useCallback, useState } from 'react'
import { gerarExemplo, gerarPeloGateway, type Gerador } from './gerar'
import { leitorDoBackend, type LeitorDaPonte } from './ponte'
import { leitorDeExemplo } from './ponteSimulada'

export interface ModoDaEscrita { gerador: 'gateway' | 'exemplo'; dados: 'ponte' | 'exemplo' }

export const EM_DESENVOLVIMENTO = import.meta.env.DEV
const CHAVE = 'oryon.genui.escrita.modo-dev'
const PADRAO: ModoDaEscrita = { gerador: 'gateway', dados: 'ponte' }

function ler(): ModoDaEscrita {
  if (!EM_DESENVOLVIMENTO) return PADRAO
  try {
    const m = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Partial<ModoDaEscrita> | null
    return { gerador: m?.gerador === 'exemplo' ? 'exemplo' : 'gateway', dados: m?.dados === 'exemplo' ? 'exemplo' : 'ponte' }
  } catch {
    return PADRAO
  }
}

export function useModoDaEscrita(): { modo: ModoDaEscrita; mudar: (m: Partial<ModoDaEscrita>) => void; gerador: Gerador; leitor: LeitorDaPonte } {
  const [modo, setModo] = useState(ler)
  const mudar = useCallback((m: Partial<ModoDaEscrita>) => {
    if (!EM_DESENVOLVIMENTO) return
    setModo((atual) => {
      const novo = { ...atual, ...m }
      try { localStorage.setItem(CHAVE, JSON.stringify(novo)) } catch { /* só nesta aba */ }
      return novo
    })
  }, [])
  return {
    modo,
    mudar,
    gerador: modo.gerador === 'exemplo' ? gerarExemplo : gerarPeloGateway,
    leitor: modo.dados === 'exemplo' ? leitorDeExemplo : leitorDoBackend,
  }
}
