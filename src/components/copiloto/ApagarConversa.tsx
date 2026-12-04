// ─── Confirmar "Apagar conversa" (visual v5) ─────────────────────────────────

import { cn } from '@/lib/utils'
import { ModalC5 } from './Camada'
import type { DialogoDeApagar } from './useAcoesDaConversa'

export function ApagarConversa({ dialogo }: { dialogo: DialogoDeApagar }) {
  const titulo = dialogo.alvo?.titulo ?? 'Conversa sem pedido'
  return (
    <ModalC5 aberto={Boolean(dialogo.alvo)} aoFechar={dialogo.cancelar} rotulo="Apagar a conversa?" tipo="confirma">
      <div className="c5-corpo">
        <h2>Apagar a conversa?</h2>
        <p>{dialogo.erro ?? `“${titulo}” sai da sua lista, com os artefatos e arquivos dela, aqui e na Anthropic. Não dá para desfazer. Os números de uso continuam.`}</p>
      </div>
      <div className="c5-pe">
        <button type="button" className="c5-bt-sec" onClick={dialogo.cancelar} disabled={dialogo.ocupado}>Manter</button>
        <button type="button" className={cn('c5-bt-pri c5-perigo', dialogo.ocupado && 'c5-carregando')} autoFocus disabled={dialogo.ocupado} onClick={dialogo.confirmar}>Apagar</button>
      </div>
    </ModalC5>
  )
}
