// O modal de campanha volta a ser exatamente o de antes da prévia conduzida (0019832d): sem a prop de
// condução e sem nada da UI generativa. A campanha pedida ao Copiloto vive num fluxo próprio.
import { describe, expect, it } from 'vitest'
import modal from './CampaignWizard.tsx?raw'
import aba from './CampaignsTab.tsx?raw'

describe('modal de campanha igual ao original', () => {
  it('o assistente não tem condução nem nada da UI generativa', () => {
    expect(modal).not.toMatch(/conducao|genui|OperacaoDoFluxo|FaixaDaConducao/)
    expect(modal).toMatch(/export function CampaignWizard\(\{\s+open, onClose, onCreated, initialContactIds, initialName,\s+\}: CampaignWizardProps\)/)
  })

  it('a tela de Campanhas não tem a caixa de pedido antiga e leva ao fluxo novo', () => {
    expect(aba).not.toMatch(/PedidoDeCampanha|ConducaoDoFluxo|conducao=/)
    expect(aba).toMatch(/\/campaigns\/nova-com-copiloto/)
    expect(aba).toMatch(/<CampaignWizard\s+open=\{wizardOpen\}\s+onClose=\{\(\) => setWizardOpen\(false\)\}\s+onCreated=\{handleCreated\}\s+\/>/)
  })
})
