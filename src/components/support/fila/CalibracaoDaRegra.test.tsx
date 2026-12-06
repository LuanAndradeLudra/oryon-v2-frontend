// SCRUM-1392 — calibração da regra por empresa (só a equipe). Critério na tela:
// a simulação com o histórico mostra a distribuição antes e depois; cada
// indicador com numerador, denominador e período; ligar o ajuste pede motivo.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { LayerProvider } from '@/contexts/LayerContext'
import { showToast } from '@/hooks/useToast'
import { adminSupportApi } from '@/services/supportApi'
import type { VisaoDaCalibracao } from '@/types/support'
import { PaginaDaCalibracao } from './CalibracaoDaRegra'

vi.mock('@/services/supportApi', () => ({ adminSupportApi: { calibracao: vi.fn(), definirConfiguracao: vi.fn() } }))
vi.mock('@/hooks/useToast', async (original) => ({ ...(await original<typeof import('@/hooks/useToast')>()), showToast: vi.fn() }))

const api = vi.mocked(adminSupportApi)

const VISAO: VisaoDaCalibracao = {
  config: { ligado: false, janelaDias: 90, minimo: 10, limiar: 0.5 },
  empresas: [
    { tenantId: 'a', empresa: 'Clínica Exagerada', triados: 10, confirmados: 3, taxa: 30, situacao: 'inflado', janelaDias: 90, ajusteLigado: false, rebaixados: 7, elevados: 1, aConfirmar: 4, naoConfirmados: 3 },
    { tenantId: 'b', empresa: 'Clínica Serra', triados: 2, confirmados: 2, taxa: 100, situacao: 'poucos_dados', janelaDias: 90, ajusteLigado: false, rebaixados: 0, elevados: 0, aConfirmar: 0, naoConfirmados: 0 },
  ],
  simulacao: { chamados: 40, antes: { P0: 1, P1: 3, P2: 20, P3: 16 }, depois: { P0: 1, P1: 3, P2: 9, P3: 27 }, mudariam: 11 },
}

beforeEach(() => vi.clearAllMocks())

describe('Calibração da regra (SCRUM-1392)', () => {
  it('página (ORY-148): a simulação numa frase e a barra de confirmados por empresa, com a situação', async () => {
    api.calibracao.mockResolvedValue(VISAO)
    render(<LayerProvider><PaginaDaCalibracao /></LayerProvider>)
    const ajuste = await screen.findByRole('region', { name: 'Ajuste automático' })
    expect(ajuste).toHaveTextContent('Ajuste automático desligado')
    expect(ajuste).toHaveTextContent('Ligando hoje, 11 de 40 chamados mudariam de prioridade (P1: 3 → 3 · P2: 20 → 9 · P3: 16 → 27).')
    expect(within(ajuste).getByRole('switch', { name: 'Ajuste automático da prioridade' })).toHaveAttribute('aria-checked', 'false')
    const empresas = screen.getByRole('region', { name: 'Empresas' })
    const exagerada = within(empresas).getByRole('rowheader', { name: 'Clínica Exagerada' }).closest('tr')!
    expect(exagerada).toHaveTextContent('3 de 10')
    expect(exagerada).toHaveTextContent('Exagera')
    expect(within(empresas).getByRole('rowheader', { name: 'Clínica Serra' }).closest('tr')).toHaveTextContent('Poucos dados (2 triados)')
    expect(screen.getByRole('region', { name: 'Como ler' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('erro ao carregar: alerta e "Tentar novamente" (revisão do Portão 5)', async () => {
    api.calibracao.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(VISAO)
    render(<LayerProvider><PaginaDaCalibracao /></LayerProvider>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a calibração')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByRole('region', { name: 'Ajuste automático' })).toBeInTheDocument()
  })

  it('ligar o ajuste pede motivo e recarrega', async () => {
    api.calibracao.mockResolvedValueOnce(VISAO).mockResolvedValueOnce({ ...VISAO, config: { ...VISAO.config, ligado: true } })
    api.definirConfiguracao.mockResolvedValue({ chave: 'calibracao', valor: { ...VISAO.config, ligado: true } })
    render(<LayerProvider><PaginaDaCalibracao /></LayerProvider>)
    fireEvent.click(await screen.findByRole('switch', { name: 'Ajuste automático da prioridade' }))
    const ligar = screen.getByRole('button', { name: 'Ligar' })
    expect(ligar).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motivo da mudança do ajuste'), { target: { value: 'A Clínica Exagerada rebaixa 7 de 10' } })
    fireEvent.click(ligar)
    await waitFor(() => expect(api.definirConfiguracao).toHaveBeenCalledWith('calibracao', { ...VISAO.config, ligado: true }, 'A Clínica Exagerada rebaixa 7 de 10'))
    expect(showToast).toHaveBeenCalledWith('Ajuste automático ligado. O motivo ficou no histórico.', 'success')
    expect(await screen.findByText('Ajuste automático ligado')).toBeInTheDocument()
  })
})
