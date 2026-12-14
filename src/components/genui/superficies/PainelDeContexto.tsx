// Conversas: o painel lateral "Contexto" da conversa aberta, montado pela receita
// `contexto-da-conversa` com as mensagens, a ficha e a equipe REAIS. Trocar de conversa gera outra
// visão: volta o esqueleto e os blocos nascem de novo.

import { useMemo, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Conversation } from '@/types'
import { ProvedorDeAprovacao } from '../AprovacaoDaPrevia'
import { receitaContextoDaConversa } from '../receitas'
import { Visao } from '../Visao'

export function PainelDeContexto({ conversa, onFechar }: { conversa: Conversation; onFechar?: () => void }) {
  const visao = useMemo(
    () => receitaContextoDaConversa(conversa.id, conversa.contact?.id ?? ''),
    [conversa.id, conversa.contact?.id],
  )
  return (
    <ProvedorDeAprovacao>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3">
        <div className="flex items-center justify-between gap-2 mb-3">
          <p className="text-[11px] text-surface-400">Montado agora com os dados desta conversa. Prévia: nenhuma ação é executada.</p>
          {onFechar && (
            <button type="button" onClick={onFechar} aria-label="Fechar painel" className="p-1 rounded-[6px] text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)]">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <Visao key={visao.id} visao={visao} />
      </div>
    </ProvedorDeAprovacao>
  )
}

const CHAVE_DA_ABA = 'oryon.genui.abaDoPainel'
type Aba = 'contexto' | 'contato'

function abaSalva(): Aba {
  try { return localStorage.getItem(CHAVE_DA_ABA) === 'contato' ? 'contato' : 'contexto' } catch { return 'contexto' }
}

/**
 * A coluna lateral da conversa com duas abas: "Contexto" (gerado) e "Contato" (o painel que já
 * existia, intacto). A aba escolhida fica lembrada neste navegador.
 */
export function PainelLateralComContexto({ conversa, contato, onFechar, className }: {
  conversa: Conversation
  contato: ReactNode
  onFechar?: () => void
  className?: string
}) {
  const [aba, setAba] = useState<Aba>(abaSalva)
  const trocar = (a: Aba) => {
    setAba(a)
    try { localStorage.setItem(CHAVE_DA_ABA, a) } catch { /* sem armazenamento: só não lembra */ }
  }
  return (
    <aside className={cn('conv-surface w-full md:w-[340px] flex-shrink-0 flex flex-col h-full min-h-0 bg-surface-800 md:border-l md:border-surface-700', className)}>
      <div role="tablist" aria-label="Painel da conversa" className="flex items-center gap-1 px-3 pt-2.5 border-b border-surface-700">
        {(['contexto', 'contato'] as const).map((a) => (
          <button
            key={a}
            role="tab"
            type="button"
            aria-selected={aba === a}
            onClick={() => trocar(a)}
            className={cn(
              'px-2.5 pb-2 text-[13px] font-medium border-b-2 -mb-px transition-colors',
              aba === a ? 'border-[var(--color-accent-dark)] text-surface-100' : 'border-transparent text-surface-400 hover:text-surface-100',
            )}
          >
            {a === 'contexto' ? 'Contexto' : 'Contato'}
          </button>
        ))}
      </div>
      {/* O painel do contato traz a própria borda e largura: aqui ele ocupa a coluna inteira. */}
      <div className="flex-1 min-h-0 flex flex-col [&>aside]:border-l-0 md:[&>aside]:border-l-0 md:[&>aside]:w-full">
        {aba === 'contexto' ? <PainelDeContexto conversa={conversa} onFechar={onFechar} /> : contato}
      </div>
    </aside>
  )
}
