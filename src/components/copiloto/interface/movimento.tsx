// O movimento das peças: a espera com a forma do que vem e o que abre e fecha dobrando. Quem muda de lugar desliza (`medir.ts`).
// Com "reduzir movimento", tudo acontece na hora.

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { useSaida } from '../saida'
import type { Contrato } from './contrato'

const DOBRA_MS = 240
const guardar = (onde: { conteudo: ReactNode }, conteudo: ReactNode): void => { onde.conteudo = conteudo }
/** O que aparece embaixo ao tocar: empurra o resto aos poucos, na abertura e no fechamento. Sem filhos, está fechada. */
export function Dobra({ children }: { children: ReactNode }) {
  const aberta = Boolean(children)
  const { montado } = useSaida(aberta, DOBRA_MS)
  const [ultimo] = useState<{ conteudo: ReactNode }>(() => ({ conteudo: null }))
  useEffect(() => { if (aberta) guardar(ultimo, children) })
  if (!montado) return null
  return <div className={cn('c5-ui-dobra', !aberta && 'c5-ui-fechando')} aria-hidden={!aberta || undefined} inert={!aberta || undefined}><div>{aberta ? children : ultimo.conteudo}</div></div>
}

const vezes = (n: number) => Array.from({ length: n }, (_, i) => i)
const Osso = ({ w, h }: { w: string; h: number }) => <i className="c5-ui-osso" style={{ width: w, height: h }} />
/**
 * O lugar da peça enquanto nenhum item chegou, com a forma dela: quem espera já sabe o que vem. Do tamanho de um item, nunca
 * maior: a peça só cresce enquanto chega, e nada abaixo dela sobe de volta.
 */
/** O número que ainda não chegou: o lugar dele, do tamanho de um número. */
export const NumeroQueVem = ({ h = 20 }: { h?: number }) => <i className="c5-ui-osso c5-ui-numero-que-vem" style={{ height: h }} aria-label="chegando" />

export function Espera({ planta, colunas }: Pick<Contrato, 'planta' | 'colunas'>) {
  const dentro = colunas ? <div className="c5-ui-espera-colunas" style={{ '--n': String(colunas) } as CSSProperties}>{vezes(colunas).map((i) => <i key={i} className="c5-ui-osso c5-ui-lugar" />)}</div>
    : planta === 'cartoes' ? <div className="c5-ui-espera-linha"><Osso w="24%" h={12} /><Osso w="18%" h={32} /></div>
    : planta === 'barras' ? <div className="c5-ui-espera-linha"><Osso w="36%" h={14} /><Osso w="100%" h={10} /></div>
    : planta === 'linhas' || planta === 'grade' || planta === 'texto' ? <Osso w="44%" h={14} />
    : planta === 'cartao' ? <div className="c5-ui-espera-linha"><Osso w="30%" h={12} /><Osso w="22%" h={32} /></div>
    : <Osso w="100%" h={120} />
  return <div className="c5-ui-espera" aria-hidden="true">{dentro}</div>
}
