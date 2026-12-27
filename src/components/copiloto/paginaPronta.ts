// A página que espera aprovação, já aberta para o cartão e para a folha de revisão.

import { useEffect, useState } from 'react'
import { paginasApi } from './paginas'

export interface PaginaPronta { html: string | null; erro: boolean; tentar: () => void }

/** A página como o servidor vai publicar. Nulo: não há página a mostrar. */
export function usePaginaPronta(arquivoId: string | null): PaginaPronta & { arquivoId: string | null } {
  const [lida, setLida] = useState<{ de: string; vez: number; html: string | null } | null>(null)
  const [vez, setVez] = useState(0)
  useEffect(() => {
    if (!arquivoId) return
    let vale = true
    paginasApi.previa(arquivoId).then((html) => { if (vale) setLida({ de: arquivoId, vez, html }) }, () => { if (vale) setLida({ de: arquivoId, vez, html: null }) })
    return () => { vale = false }
  }, [arquivoId, vez])
  const esta = lida && lida.de === arquivoId && lida.vez === vez ? lida : null
  return { arquivoId, html: esta?.html ?? null, erro: esta !== null && esta.html === null, tentar: () => setVez((x) => x + 1) }
}
