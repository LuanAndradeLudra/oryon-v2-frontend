// ORY-146 — OCO de pico: por que a IA passou para humano. Revisão de 01/12: só motivos e contagens, sem texto.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe, EvidenciasDoChamado } from '@/types/support'
import { PorQuePassouParaHumano } from './PorQuePassouParaHumano'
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

describe('Por que passou para humano (ORY-146)', () => {
  it('mostra os motivos com contagem, esperado/revisar, a dica e as contagens da janela', async () => {
    api.evidencia.mockResolvedValue(evidencia(PICO))
    render(<PorQuePassouParaHumano c={{ id: 'o1', kind: 'oco' } as ChamadoDaEquipe} />)
    expect(await screen.findByText('Confirmação ou cancelamento pelo lembrete')).toBeInTheDocument()
    expect(screen.getByText('35')).toBeInTheDocument()
    expect(screen.getByText('esperado')).toBeInTheDocument()
    expect(screen.getByText('revisar')).toBeInTheDocument()
    expect(screen.getByText(/Feriados e fins de semana baixam a média/)).toBeInTheDocument()
    expect(screen.getByText('Na janela: 37 turnos em 36 conversas.')).toBeInTheDocument()
    expect(screen.getByText(/Só contagens, sem o texto das conversas/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ver as/ })).not.toBeInTheDocument()
    expect(api.evidencia).toHaveBeenCalledTimes(1)
  })

  it('evidência antiga com as falas na amostra: o texto não aparece', async () => {
    api.evidencia.mockResolvedValue(evidencia({
      ...PICO, turnos: undefined,
      amostra: [{ traceId: 'a', conversationId: 'c1', em: '2026-11-23T10:00:00Z', desfecho: 'reply_created', encaminhou: true, ferramentas: [], contato: 'Confirmo sim', ia: 'Vou passar para a equipe.', motivo: 'resposta_ao_lembrete' }],
    }))
    render(<PorQuePassouParaHumano c={{ id: 'o2', kind: 'oco' } as ChamadoDaEquipe} />)
    expect(await screen.findByText('Confirmação ou cancelamento pelo lembrete')).toBeInTheDocument()
    expect(screen.queryByText(/Confirmo sim/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Vou passar para a equipe/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Na janela:/)).not.toBeInTheDocument()
  })

  it('não aparece no bloqueio repetido nem na evidência antiga (sem motivos)', () => {
    expect(picoDaEvidencia(evidencia({ padrao: { regra: 'bloqueio_repetido' }, amostra: [] }))).toBeNull()
    expect(picoDaEvidencia(evidencia({ padrao: { regra: 'pico_encaminhamento' }, amostra: [] }))).toBeNull()
    expect(picoDaEvidencia(evidencia({ ...PICO, padrao: { regra: 'pico_falha', motivo: 'falha' } }))?.tipo).toBe('falha')
    expect(picoDaEvidencia(evidencia(PICO))?.turnos).toEqual({ total: 37, conversas: 36 })
  })
})
