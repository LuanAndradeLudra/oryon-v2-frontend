// A caixa de pedido na tela de Campanhas: o pedido vira a condução do assistente real. Lê só o que a
// conta tem (modelos aprovados, etiquetas, etapas e as regras de envio) e entrega a fila de
// operações para o assistente abrir e preencher à vista.

import { useState } from 'react'
import { tagsApi, templatesApi } from '@/services/api'
import { regrasDaEmpresaApi } from '@/components/copiloto/regrasDaEmpresa'
import { useCRMConfig } from '@/contexts/CRMConfigContext'
import { interpretarCampanhaConduzida, type ConducaoDoFluxo } from './conducao'
import { PedidoAoCopiloto } from './PedidoAoCopiloto'

export const EXEMPLOS_DE_CAMPANHA = [
  'Campanha para quem não volta há 6 meses, terça de manhã',
  'Campanha para quem nunca conversou, amanhã às 10h',
]

export function PedidoDeCampanha({ aoConduzir, desligado, celular }: {
  aoConduzir: (c: ConducaoDoFluxo) => void
  /** Sem linha de WhatsApp não há campanha (o botão "Nova campanha" também fica desligado). */
  desligado?: boolean
  celular?: boolean
}) {
  const { stages } = useCRMConfig()
  const [pensando, setPensando] = useState(false)
  const [resposta, setResposta] = useState<{ texto: string; entendeu: boolean } | null>(null)

  const pedir = async (texto: string) => {
    setResposta(null)
    if (desligado) { setResposta({ texto: 'Conecte uma linha de WhatsApp antes: sem ela não há campanha.', entendeu: false }); return }
    if (celular) { setResposta({ texto: 'A criação de campanha abre no computador; no celular ela fica apertada demais para eu preencher à vista.', entendeu: false }); return }
    setPensando(true)
    try {
      const [modelos, etiquetas, regras] = await Promise.all([
        templatesApi.list('APPROVED').then((r) => (Array.isArray(r.data) ? r.data : []).filter((t) => t.status === 'APPROVED')),
        tagsApi.list().then((r) => (Array.isArray(r.data) ? r.data : [])).catch(() => []),
        regrasDaEmpresaApi.ler().catch(() => ({ semDisparo: [] })),
      ])
      const r = interpretarCampanhaConduzida(texto, {
        modelos,
        etiquetas,
        etapas: (stages ?? []).map((s) => ({ key: s.key, label: s.label })),
        janelas: regras.semDisparo,
      })
      setResposta({ texto: r.resposta, entendeu: !!r.conducao })
      if (r.conducao) aoConduzir(r.conducao)
    } catch {
      setResposta({ texto: 'Não consegui ler os modelos da conta agora. Tente de novo em instantes.', entendeu: false })
    } finally {
      setPensando(false)
    }
  }

  return (
    <PedidoAoCopiloto
      placeholder="Peça uma campanha ao Copiloto"
      exemplos={EXEMPLOS_DE_CAMPANHA}
      aoPedir={(t) => { void pedir(t) }}
      estado="parada"
      narracao={null}
      resposta={resposta}
      aoFecharResposta={() => setResposta(null)}
      aoContinuar={() => undefined}
      aoParar={() => undefined}
      pensando={pensando}
    />
  )
}
