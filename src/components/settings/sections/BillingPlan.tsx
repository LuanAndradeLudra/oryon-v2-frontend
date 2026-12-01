import { SectionHeader } from '../SectionHeader'
import { BillingSettings } from './BillingSettings'
import { ContratoDaUnidade } from '@/components/billing/UsoDoContrato'
import { useUsoDoContrato } from '@/hooks/useUsoDoContrato'

export function BillingPlan() {
  // ORY-84: conta com contrato fechado fora dos créditos vê o contrato; as demais, como hoje.
  const { contrato } = useUsoDoContrato()
  return (
    <div>
      <SectionHeader
        title="Plano & Faturamento"
        description={
          contrato
            ? 'Seu plano, o uso do mês e o excedente previsto.'
            : 'Gerencie sua assinatura, créditos de IA e histórico de pagamentos.'
        }
      />
      {contrato ? <ContratoDaUnidade /> : <BillingSettings />}
    </div>
  )
}
