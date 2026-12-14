// O cartão de aprovação da prévia. Toda ação de um bloco passa por aqui — e NADA é executado:
// o cartão mostra o que seria feito (a ferramenta `preparar_*` do caminho de aprovação) e diz com
// todas as letras que nada foi enviado.

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { CheckCircle2, ShieldCheck } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { ContextoDaAprovacao as Contexto, type PedirAprovacao } from './aprovacao'
import type { AcaoDoBloco } from './tipos'

export function ProvedorDeAprovacao({ children }: { children: ReactNode }) {
  const [acao, setAcao] = useState<AcaoDoBloco | null>(null)
  const [aprovada, setAprovada] = useState(false)
  const pedir = useCallback<PedirAprovacao>((a) => { setAprovada(false); setAcao(a) }, [])
  const fechar = useCallback(() => setAcao(null), [])
  const valor = useMemo(() => pedir, [pedir])

  return (
    <Contexto.Provider value={valor}>
      {children}
      <Modal
        open={!!acao}
        onClose={fechar}
        title={acao?.rotulo ?? 'Aprovar'}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="neutral" size="sm" onClick={fechar}>Fechar</Button>
            {!aprovada && <Button size="sm" onClick={() => setAprovada(true)}>Aprovar</Button>}
          </div>
        }
      >
        {acao && (
          <div className="flex flex-col gap-3 text-sm">
            <p className="flex items-start gap-2 rounded-[8px] border border-[var(--bd2)] px-3 py-2 text-surface-100" role="note">
              <ShieldCheck className="w-4 h-4 mt-0.5 flex-shrink-0 text-surface-400" aria-hidden />
              <span><strong className="font-semibold">Prévia: nada foi enviado.</strong> Este cartão mostra o que seria feito; nenhuma mensagem sai e nada é gravado.</span>
            </p>
            <p className="text-surface-100">{acao.resumo}</p>
            {!!acao.detalhes?.length && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                {acao.detalhes.map((d) => (
                  <div key={d.rotulo} className="contents">
                    <dt className="text-surface-400">{d.rotulo}</dt>
                    <dd className="text-surface-100 min-w-0 break-words">{d.valor}</dd>
                  </div>
                ))}
              </dl>
            )}
            {acao.mensagem && (
              <div>
                <div className="text-[11px] font-medium text-surface-400 mb-1">Mensagem</div>
                <p className="whitespace-pre-wrap rounded-[8px] bg-surface-900 border border-surface-700 px-3 py-2 text-[13px] text-surface-100">{acao.mensagem}</p>
              </div>
            )}
            <p className="text-xs text-surface-400">
              Na versão final: <code className="font-mono text-[11px]">{acao.ferramenta}</code> prepara, você aprova aqui, a Oryon executa e mostra o resultado por item.
            </p>
            {aprovada && (
              <p className="flex items-center gap-2 text-[13px] text-surface-100" role="status">
                <CheckCircle2 className="w-4 h-4 text-status-active" aria-hidden />
                Aprovado na prévia. Nada foi enviado nem gravado.
              </p>
            )}
          </div>
        )}
      </Modal>
    </Contexto.Provider>
  )
}
