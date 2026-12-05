import { SectionHeader } from '../SectionHeader'
import { BillingSettings } from './BillingSettings'
import { ContratoDaUnidade } from '@/components/billing/UsoDoContrato'
import { falhouSemContrato, useUsoDoContrato } from '@/hooks/useUsoDoContrato'

export function BillingPlan() {
  // ORY-84: conta com contrato fechado fora dos créditos vê o contrato; as demais, como hoje.
  // Revisão de 02/12: se a carga falhou sem contrato guardado, também o contrato — com o
  // aviso de "não foi possível carregar" —, nunca a tela de créditos de quem não a tem.
  const resultado = useUsoDoContrato()
  const contrato = !!resultado.contrato || falhouSemContrato(resultado)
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
