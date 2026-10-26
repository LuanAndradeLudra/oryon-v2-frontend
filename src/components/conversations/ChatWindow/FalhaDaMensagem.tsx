import { Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { failureReason } from '@/lib/messageStatus'
import { pedirTemplate } from '@/lib/pedidoDeTemplate'
import { isAdminTier } from '@/lib/roleHelpers'
import type { Message } from '@/types'

const ACAO = 'mt-1 inline-flex text-[11px] font-semibold text-accent-dark hover:underline underline-offset-2 cursor-pointer'

/** Papel de quem vê — sem quebrar onde a bolha roda sem AuthProvider (testes, demo). */
function usePapel(): string | undefined {
  try {
    return useAuth().user?.role
  } catch {
    return undefined
  }
}

/**
 * SCRUM-JANELA FJ2 — a falha de envio em pt-BR, com o que fazer e um botão
 * (PLANO §3.7). O texto vem do catálogo único do backend (`message.falha`);
 * sem ele (backend antigo), a linha de antes com o motivo cru.
 */
export function FalhaDaMensagem({ message }: { message: Message }) {
  const papel = usePapel()
  const falha = message.falha
  if (!falha) {
    const motivo = failureReason(message)
    return (
      <p className="text-[11px] text-danger mt-1" title={motivo ?? undefined}>
        Falha no envio{motivo ? `: ${motivo}` : ''}
      </p>
    )
  }
  return (
    <div className="mt-1 max-w-[320px]" data-testid="falha-da-mensagem">
      <p className="text-[11px] text-danger font-semibold">Falha no envio · {falha.titulo}</p>
      <p className="text-[11px] text-surface-400 leading-snug mt-0.5">{falha.explicacao} {falha.oQueFazer}</p>
      {falha.acao === 'enviar_template' && (
        <button type="button" className={ACAO} onClick={() => pedirTemplate(message.conversationId)}>
          Enviar template
        </button>
      )}
      {falha.acao === 'revisar_template' && (
        <Link to="/campaigns?tab=templates" className={ACAO}>Revisar template</Link>
      )}
      {falha.acao === 'reconectar_numero' && isAdminTier(papel) && (
        <Link to="/settings/numbers" className={ACAO}>Reconectar número</Link>
      )}
    </div>
  )
}
