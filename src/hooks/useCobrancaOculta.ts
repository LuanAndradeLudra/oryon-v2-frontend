import { useAuth } from '@/contexts/AuthContext'
import { cobrancaOcultaPara } from '@/config/featureFlags'
import { useUsoDoContrato } from '@/hooks/useUsoDoContrato'

/**
 * Tenant com cobrança fora do Oryon (`FF_OCULTAR_COBRANCA`, PO 12/10): esconde
 * o indicador de créditos, "Plano & faturamento", o atalho da busca e a URL
 * direta. Desmontar o indicador também evita a chamada de billing por trás dele.
 *
 * ORY-84: se a conta tem contrato fechado fora dos créditos (mensagens ou
 * interações), a cobrança volta a aparecer, na versão do contrato. Sem a flag,
 * nada muda (o hook do contrato nem faz requisição).
 */
export function useCobrancaOculta(): boolean {
  const { featureFlags } = useAuth()
  const { contrato } = useUsoDoContrato()
  return cobrancaOcultaPara(featureFlags) && !contrato
}
