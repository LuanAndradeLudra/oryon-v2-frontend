import { useContext } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { failureReason } from '@/lib/messageStatus'
import { pedirTemplate } from '@/lib/pedidoDeTemplate'
import { isAdminTier } from '@/lib/roleHelpers'
import type { Message } from '@/types'
import { JanelaDaConversaContexto } from './janelaContexto'

// Falha só acontece em mensagem de SAÍDA: as cores são as da bolha de saída
// (o teal de destaque some sobre o fundo teal da bolha — conferência de 26/10).
const ACAO = 'mt-1 inline-flex text-[11px] font-semibold text-bubble-out-fg underline underline-offset-2 hover:opacity-80 cursor-pointer'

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
  // FJ6 — trocou de número: template para o número antigo também não chega.
  const trocouDeNumero = useContext(JanelaDaConversaContexto)?.motivo === 'trocou_numero'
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
      {/* Etiqueta vermelha com letra branca: o texto vermelho solto sumia sobre o
          teal da bolha no tema claro (conferência de 26/10). */}
      <p className="text-[11px] font-semibold text-bubble-out-fg flex flex-wrap items-center gap-x-1.5">
        <span className="rounded-[4px] bg-danger px-1 text-[10px] font-bold text-white">Falha no envio</span>
        <span>{falha.titulo}</span>
      </p>
      <p className="text-[11px] text-bubble-out-time leading-snug mt-0.5">{falha.explicacao} {falha.oQueFazer}</p>
      {falha.acao === 'enviar_template' && !trocouDeNumero && (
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
