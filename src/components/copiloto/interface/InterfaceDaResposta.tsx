// A resposta em interface, ao vivo e gravada. O mesmo componente recebe o texto que chega e o texto final: a cada pedaço ele
// compila de novo, e o que já está na tela continua o mesmo elemento, com o controle onde a pessoa deixou.

import { useMemo, useState, type ReactNode } from 'react'
import { compilar } from './compilador'
import { DaInterface } from './contexto'
import { montar } from './motor'
import { Varias } from './Pecas'
import type { InterfaceGravada } from './tipos'

const SEM_CERCAS: readonly ReactNode[] = []

export function InterfaceDaResposta({ texto, cercas = SEM_CERCAS, ui, aoPedir, aoVivo = false }: {
  texto: string
  /** Os blocos e artefatos no meio da resposta, na ordem dos `lugarDaCerca` do texto. */
  cercas?: readonly ReactNode[]
  /** A conferência dos números, que chega com a mensagem gravada. */
  ui?: InterfaceGravada
  aoPedir?: (pedido: string) => void
  aoVivo?: boolean
}) {
  // Os valores dos `useState` da resposta, na ordem. Mudou um, a resposta inteira é montada de novo.
  const [estado, setEstado] = useState<{ valores: unknown[] }>(() => ({ valores: [] }))
  const c = useMemo(() => compilar(texto), [texto])
  const { pecas } = useMemo(() => montar(c, { valores: estado.valores, aoMudar: (valores) => setEstado({ valores }) }), [c, estado])
  const semFonte = useMemo(() => new Map((ui?.semFonte ?? []).map((a) => [a.i, a.numeros])), [ui])
  const contexto = useMemo(() => ({ pedir: aoPedir, semFonte, cercas, aoVivo }), [aoPedir, semFonte, cercas, aoVivo])
  const doTexto = semFonte.get(-1)
  return (
    <DaInterface.Provider value={contexto}>
      <div className="c5-ui">
        <Varias ns={pecas} />
        {doTexto && <p className="c5-ui-ressalva">Confira antes de usar: não achei {doTexto.join(', ')} nos dados que li.</p>}
      </div>
    </DaInterface.Provider>
  )
}
