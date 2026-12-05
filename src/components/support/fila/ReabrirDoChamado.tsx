import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { showToast } from '@/hooks/useToast'
import { getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe } from '@/types/support'
import { ehConflito } from './modeloDaFila'

/**
 * Revisão de 02/12 — só o encerramento feito pela EQUIPE volta por aqui: o chamado da
 * empresa encerrado sem resposta (`encerramento`) ou a ocorrência interna encerrada.
 * O que a empresa encerrou (avaliação, encerramento automático), só ela reabre.
 */
export function podeReabrir(c: Pick<ChamadoDaEquipe, 'kind' | 'status' | 'encerramento'>): boolean {
  return !!c.encerramento || (c.kind === 'oco' && c.status === 'closed')
}

/**
 * "Reabrir" no painel do chamado: confirmação na própria linha, com o motivo opcional.
 * Vai com a versão da tela (409 recarrega, como as outras ações da fila); ao concluir, a
 * tela recebe o chamado devolvido, já em análise.
 */
export function ReabrirDoChamado({ c, onAtualizar, onRecarregar }: {
  c: ChamadoDaEquipe
  onAtualizar: (c: ChamadoDaEquipe) => void
  onRecarregar: () => void
}) {
  const [confirmando, setConfirmando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const interno = c.kind === 'oco'

  const cancelar = () => { setConfirmando(false); setMotivo('') }
  const reabrir = async () => {
    if (salvando) return
    setSalvando(true)
    try {
      const texto = motivo.trim()
      const novo = await adminSupportApi.reabrir(c.id, { version: c.version, ...(texto ? { motivo: texto } : {}) })
      onAtualizar(novo)
      showToast('Chamado reaberto', 'success')
      cancelar()
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Não foi possível reabrir. Tente de novo.'), 'error')
      if (ehConflito(err)) onRecarregar()
    } finally {
      setSalvando(false)
    }
  }

  if (!confirmando) {
    return (
      <div className="flex gap-1.5 mt-1.5 mb-1">
        <Button size="sm" variant="neutral" type="button" className="flex-1" onClick={() => setConfirmando(true)}>
          <RotateCcw className="w-3.5 h-3.5" aria-hidden />Reabrir
        </Button>
      </div>
    )
  }
  return (
    <form className="flex flex-col gap-1.5 mt-1.5 mb-1" aria-label="Reabrir o chamado"
      onSubmit={(e) => { e.preventDefault(); void reabrir() }}>
      <p className="text-[12.5px] text-surface-100">
        {interno ? 'Reabrir a ocorrência? Ela volta para a análise.' : 'Reabrir o chamado? Ele volta para a análise da equipe.'}
      </p>
      <Input size="sm" autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500}
        placeholder="Motivo (opcional)" aria-label="Motivo da reabertura"
        onKeyDown={(e) => { if (e.key === 'Escape') cancelar() }} />
      <p className="text-[11.5px] text-surface-400">
        {interno ? 'O motivo fica no histórico interno.' : 'A empresa verá este motivo no histórico.'}
      </p>
      <div className="flex gap-1.5">
        <Button size="sm" type="submit" loading={salvando}>Reabrir</Button>
        <Button size="sm" variant="ghost" type="button" onClick={cancelar} disabled={salvando}>Cancelar</Button>
      </div>
    </form>
  )
}
