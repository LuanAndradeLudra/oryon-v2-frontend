// ─── Confirmar "Apagar conversa" (visual v5) ─────────────────────────────────

import { cn } from '@/lib/utils'
import { ModalC5 } from './Camada'
import type { DialogoDeApagar } from './useAcoesDaConversa'

export function ApagarConversa({ dialogo }: { dialogo: DialogoDeApagar }) {
  const titulo = dialogo.alvo?.titulo ?? 'Conversa sem pedido'
  // O gateway apaga a família de versões inteira (onda 2, §5): a pessoa precisa saber antes.
  const versoes = dialogo.alvo && dialogo.alvo.versoes > 1 ? ` com as ${dialogo.alvo.versoes} versões,` : ', com'
  return (
    <ModalC5 aberto={Boolean(dialogo.alvo)} aoFechar={dialogo.cancelar} rotulo="Apagar a conversa?" tipo="confirma">
      <div className="c5-corpo">
        <h2>Apagar a conversa?</h2>
        <p>{dialogo.erro ?? `“${titulo}” sai da sua lista${versoes} os artefatos e os arquivos dela, aqui e na Anthropic. Não dá para desfazer. Os números de uso continuam.`}</p>
      </div>
      <div className="c5-pe">
        <button type="button" className="c5-bt-sec" onClick={dialogo.cancelar} disabled={dialogo.ocupado}>Manter</button>
        <button type="button" className={cn('c5-bt-pri c5-perigo', dialogo.ocupado && 'c5-carregando')} autoFocus disabled={dialogo.ocupado} onClick={dialogo.confirmar}>Apagar</button>
      </div>
    </ModalC5>
  )
}
