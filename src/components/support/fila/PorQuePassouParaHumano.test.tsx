// ORY-146 — OCO de pico: por que a IA passou para humano. Revisão de 01/12: só motivos e contagens, sem texto;
// e a leitura (que fica registrada) só sai no clique, uma vez enquanto o chamado está aberto.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe, EvidenciasDoChamado } from '@/types/support'
import { PorQuePassouParaHumano, podeSerPico, useLeituraDoPico } from './PorQuePassouParaHumano'
import { picoDaEvidencia } from './picoDaOcorrencia'

vi.mock('@/services/supportApi', () => ({ adminSupportApi: { evidencia: vi.fn() } }))
const api = vi.mocked(adminSupportApi)

const evidencia = (secoes: Record<string, unknown>): EvidenciasDoChamado => ({
  chamado: { id: 'o1', numero: 'OCO-0001', tenantId: 't1', status: 'received' },
  replayHabilitado: false,
  evidencias: [{
    id: 'e1', coletor: 'anomalia', chave: 'sinal', status: 'pronta', refs: {}, secoes, disponibilidade: null, classificacao: [],
    erro: null, bytes: 10, coletadaEm: '2026-11-23T10:00:00Z', expiraEm: '2027-02-23T10:00:00Z',
  }],
} as EvidenciasDoChamado)
const PICO = {
  padrao: { regra: 'pico_encaminhamento', motivo: 'encaminhamento', contagem: 40, conversas: 38 },
  motivos: [
    { motivo: 'resposta_ao_lembrete', rotulo: 'Confirmação ou cancelamento pelo lembrete', contagem: 35, conversas: 34, esperado: true },
    { motivo: 'pergunta_e_transferencia', rotulo: 'Pergunta e transferência na mesma mensagem', contagem: 2, conversas: 2, esperado: false },
  ],
  turnos: { total: 37, conversas: 36, desfechos: { reply_created: 37 } },
}

/** Como no detalhe da fila: a leitura mora em quem vive enquanto o chamado está aberto; o cartão some ao trocar de aba. */
function Cartao({ id = 'o1', naAba = true }: { id?: string; naAba?: boolean }) {
  const { leitura, ler } = useLeituraDoPico(id)
  return naAba ? <PorQuePassouParaHumano leitura={leitura} onLer={ler} /> : null
}
const verMotivos = () => fireEvent.click(screen.getByRole('button', { name: 'Ver os motivos do pico' }))

beforeEach(() => { vi.clearAllMocks() })

describe('Por que passou para humano (ORY-146)', () => {
  it('montar NÃO lê a evidência (a leitura fica registrada); o clique lê uma vez e mostra motivos, dica e contagens', async () => {
    api.evidencia.mockResolvedValue(evidencia(PICO))
    render(<Cartao />)
    expect(screen.getByText(/a leitura fica registrada/)).toBeInTheDocument()
    expect(api.evidencia).not.toHaveBeenCalled()
    verMotivos()
    expect(await screen.findByText('Confirmação ou cancelamento pelo lembrete')).toBeInTheDocument()
    expect(screen.getByText('35')).toBeInTheDocument()
    expect(screen.getByText('esperado')).toBeInTheDocument()
    expect(screen.getByText('revisar')).toBeInTheDocument()
    expect(screen.getByText(/Feriados e fins de semana baixam a média/)).toBeInTheDocument()
    expect(screen.getByText('Na janela: 37 turnos em 36 conversas.')).toBeInTheDocument()
    expect(screen.getByText(/Só contagens, sem o texto das conversas/)).toBeInTheDocument()
    expect(api.evidencia).toHaveBeenCalledTimes(1)
    expect(api.evidencia).toHaveBeenCalledWith('o1')
  })

  it('trocar de aba e voltar mostra o que já foi lido, sem registrar de novo', async () => {
    api.evidencia.mockResolvedValue(evidencia(PICO))
    const { rerender } = render(<Cartao />)
    verMotivos()
    await screen.findByText('Confirmação ou cancelamento pelo lembrete')
    rerender(<Cartao naAba={false} />)
    rerender(<Cartao />)
    expect(screen.getByText('Confirmação ou cancelamento pelo lembrete')).toBeInTheDocument()
    expect(api.evidencia).toHaveBeenCalledTimes(1)
  })

  it('falhou: mostra o motivo e deixa tentar de novo', async () => {
    api.evidencia.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(evidencia(PICO))
    render(<Cartao />)
    verMotivos()
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Confirmação ou cancelamento pelo lembrete')).toBeInTheDocument()
    expect(api.evidencia).toHaveBeenCalledTimes(2)
  })

  it('evidência antiga com as falas na amostra: o texto não aparece', async () => {
    api.evidencia.mockResolvedValue(evidencia({
      ...PICO, turnos: undefined,
      amostra: [{ traceId: 'a', conversationId: 'c1', em: '2026-11-23T10:00:00Z', desfecho: 'reply_created', encaminhou: true, ferramentas: [], contato: 'Confirmo sim', ia: 'Vou passar para a equipe.', motivo: 'resposta_ao_lembrete' }],
    }))
    render(<Cartao id="o2" />)
    verMotivos()
    expect(await screen.findByText('Confirmação ou cancelamento pelo lembrete')).toBeInTheDocument()
    expect(screen.queryByText(/Confirmo sim/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Vou passar para a equipe/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Na janela:/)).not.toBeInTheDocument()
  })

  it('lida sem motivos agrupados: diz isso e aponta a aba Evidência', async () => {
    api.evidencia.mockResolvedValue(evidencia({ padrao: { regra: 'pico_encaminhamento' }, amostra: [] }))
    render(<Cartao />)
    verMotivos()
    expect(await screen.findByText(/não traz os motivos agrupados/)).toBeInTheDocument()
  })

  it('não aparece no bloqueio repetido nem na evidência antiga (sem motivos)', () => {
    expect(picoDaEvidencia(evidencia({ padrao: { regra: 'bloqueio_repetido' }, amostra: [] }))).toBeNull()
    expect(picoDaEvidencia(evidencia({ padrao: { regra: 'pico_encaminhamento' }, amostra: [] }))).toBeNull()
    expect(picoDaEvidencia(evidencia({ ...PICO, padrao: { regra: 'pico_falha', motivo: 'falha' } }))?.tipo).toBe('falha')
    expect(picoDaEvidencia(evidencia(PICO))?.turnos).toEqual({ total: 37, conversas: 36 })
  })

  it('o botão só vale para o alerta automático que não é o de bloqueio repetido', () => {
    const oco = (extra: Partial<ChamadoDaEquipe>) => ({ kind: 'oco', origem: 'sinal_automatico', motivosDaPrioridade: [], ...extra }) as ChamadoDaEquipe
    expect(podeSerPico(oco({ motivosDaPrioridade: ['padrão automático: pico da IA acima da média dos 7 dias anteriores'] }))).toBe(true)
    expect(podeSerPico(oco({ motivosDaPrioridade: ['padrão automático: o mesmo bloqueio da IA repetido no período'] }))).toBe(false)
    expect(podeSerPico(oco({ origem: 'inbox' }))).toBe(false)
    expect(podeSerPico(oco({ kind: 'sup' }))).toBe(false)
  })
})
