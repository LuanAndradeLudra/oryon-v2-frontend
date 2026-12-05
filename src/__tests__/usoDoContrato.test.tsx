// ─── ORY-84 — contrato fora dos créditos (mensagens ou interações) ───────────
// O que importa travar:
//  1. conta SEM `FF_OCULTAR_COBRANCA`: nenhuma chamada nova, tudo como hoje;
//  2. flag sem contrato (ou quem não é dono): a cobrança continua oculta;
//  3. com contrato: a tela e o indicador do contrato aparecem, com a conta certa.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const auth = vi.hoisted(() => ({
  value: { user: null as null | { tenantId: string; role: string; email?: string }, featureFlags: [] as string[] },
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.value }))

vi.mock('@/services/billingApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/billingApi')>()),
  billingApi: { getUsoDoContrato: vi.fn() },
}))

vi.mock('@/components/ui/sidebar', () => ({ useSidebar: () => ({ open: true, animate: false }) }))

// A tela de créditos é pesada e não é o assunto aqui: basta saber que é ela.
vi.mock('@/components/settings/sections/BillingSettings', () => ({
  BillingSettings: () => <div>tela de créditos</div>,
}))

import { billingApi } from '@/services/billingApi'
import type { UsoDoContrato } from '@/services/billingApi'
import { useCobrancaOculta } from '@/hooks/useCobrancaOculta'
import { RETENTAR_APOS_ERRO_MS, falhouSemContrato, guardaDaCobranca, resetUsoDoContrato, useUsoDoContrato } from '@/hooks/useUsoDoContrato'
import { billingSettingsEnabled, definirCobrancaOculta } from '@/lib/billingLinks'
import { BillingPlan } from '@/components/settings/sections/BillingPlan'
import { IndicadorDoContrato, resumir } from '@/components/billing/UsoDoContrato'

const getUso = billingApi.getUsoDoContrato as unknown as ReturnType<typeof vi.fn>

const PERIODO = { inicio: '2026-11-01T03:00:00.000Z', fim: '2026-12-01T03:00:00.000Z', mes: '2026-11', diasNoMes: 30, diaAtual: 12 }

const USO_MENSAGENS: UsoDoContrato = {
  contrato: { modelo: 'mensagens', mensalidadeCents: 320_000, incluso: 25_000, excedenteCents: 9, metaPagaPor: 'oryon' },
  periodo: PERIODO,
  mensagens: { entregues: 15_240, gratisDaMeta: 1_000, porCategoria: { service: 13_930, utility: 1_300, marketing: 10 } },
  interacoes: 1_310,
  atualizadoEm: '2026-11-12T15:00:00.000Z',
}

const USO_INTERACOES: UsoDoContrato = {
  ...USO_MENSAGENS,
  contrato: { modelo: 'interacoes', mensalidadeCents: 235_000, incluso: 4_000, excedenteCents: 40, metaPagaPor: 'conta' },
  interacoes: 1_800,
}

const SEM_CONTRATO: UsoDoContrato = { contrato: null, periodo: PERIODO, mensagens: null, interacoes: null, atualizadoEm: '2026-11-12T15:00:00.000Z' }

function Sonda() {
  const oculta = useCobrancaOculta()
  const { contrato, carregando } = useUsoDoContrato()
  return <div data-testid="sonda">{`oculta=${oculta} contrato=${contrato?.modelo ?? 'nenhum'} carregando=${carregando}`}</div>
}

function conta(featureFlags: string[], role = 'business_admin', tenantId = 'tenant-a') {
  auth.value = { user: { tenantId, role }, featureFlags }
  definirCobrancaOculta(featureFlags.includes('FF_OCULTAR_COBRANCA'))
}

beforeEach(() => {
  getUso.mockReset()
  resetUsoDoContrato()
  conta([])
})

describe('resumir (conta do mês)', () => {
  it('mensagens: uso, ritmo e excedente previsto pelo dia de Brasília', () => {
    const r = resumir(USO_MENSAGENS)!
    expect(r.usado).toBe(15_240)
    expect(r.pct).toBeCloseTo(0.6096)
    expect(r.previsao).toBeCloseTo(38_100)
    // (38.100 − 25.000) × R$ 0,09
    expect(r.excedentePrevistoCents).toBe(117_900)
    expect(r.excedenteAgora).toBe(0)
    expect(r.diasParaRenovar).toBe(19)
    expect(r.mesNome).toBe('novembro')
  })

  it('interações: usa as interações, não as mensagens', () => {
    const r = resumir(USO_INTERACOES)!
    expect(r.usado).toBe(1_800)
    expect(r.previsao).toBeCloseTo(4_500)
    // (4.500 − 4.000) × R$ 0,40
    expect(r.excedentePrevistoCents).toBe(20_000)
  })

  it('acima da franquia: excedente até agora', () => {
    const r = resumir({ ...USO_INTERACOES, interacoes: 4_100 })!
    expect(r.excedenteAgora).toBe(100)
    expect(r.excedenteAgoraCents).toBe(4_000)
  })

  it('sem contrato: nada', () => {
    expect(resumir(SEM_CONTRATO)).toBeNull()
  })
})

describe('conta SEM FF_OCULTAR_COBRANCA (todas as outras contas)', () => {
  it('não chama o endpoint e a cobrança segue como hoje', async () => {
    conta([])
    render(<Sonda />)
    expect(screen.getByTestId('sonda').textContent).toBe('oculta=false contrato=nenhum carregando=false')
    render(<BillingPlan />)
    expect(screen.getByText('tela de créditos')).toBeTruthy()
    await new Promise((r) => setTimeout(r, 0))
    expect(getUso).not.toHaveBeenCalled()
    expect(billingSettingsEnabled()).toBe(true)
  })
})

describe('conta COM FF_OCULTAR_COBRANCA', () => {
  it('quem não é dono: não chama e continua oculto', async () => {
    conta(['FF_OCULTAR_COBRANCA'], 'agent')
    render(<Sonda />)
    await new Promise((r) => setTimeout(r, 0))
    expect(getUso).not.toHaveBeenCalled()
    expect(screen.getByTestId('sonda').textContent).toContain('oculta=true')
    expect(billingSettingsEnabled()).toBe(false)
  })

  it('sem contrato: continua oculto depois de carregar', async () => {
    getUso.mockResolvedValue(SEM_CONTRATO)
    conta(['FF_OCULTAR_COBRANCA'])
    render(<Sonda />)
    expect(screen.getByTestId('sonda').textContent).toContain('carregando=true')
    await waitFor(() => expect(screen.getByTestId('sonda').textContent).toBe('oculta=true contrato=nenhum carregando=false'))
    expect(getUso).toHaveBeenCalledTimes(1)
    expect(billingSettingsEnabled()).toBe(false)
  })

  it('com contrato de mensagens: libera a tela e mostra o contrato', async () => {
    getUso.mockResolvedValue(USO_MENSAGENS)
    conta(['FF_OCULTAR_COBRANCA'])
    render(<MemoryRouter><Sonda /><BillingPlan /></MemoryRouter>)
    await waitFor(() => expect(screen.getByTestId('sonda').textContent).toBe('oculta=false contrato=mensagens carregando=false'))
    expect(billingSettingsEnabled()).toBe(true)
    expect(screen.queryByText('tela de créditos')).toBeNull()
    expect(screen.getByText('Mensagens entregues em novembro')).toBeTruthy()
    expect(screen.getByText('15.240 de 25.000')).toBeTruthy()
    expect(screen.getByText(/A Meta está incluída na mensalidade e é paga pela Oryon/)).toBeTruthy()
    // Nas unidades em que a Oryon paga a Meta, a gratuidade não aparece.
    expect(screen.queryByText('Dessas, grátis pela Meta')).toBeNull()
    // Um fetch só, mesmo com dois consumidores.
    expect(getUso).toHaveBeenCalledTimes(1)
  })

  it('com contrato de interações: Meta no cartão e grátis só como informação', async () => {
    getUso.mockResolvedValue(USO_INTERACOES)
    conta(['FF_OCULTAR_COBRANCA'])
    render(<MemoryRouter><BillingPlan /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Interações em novembro')).toBeTruthy())
    expect(screen.getByText('1.800 de 4.000')).toBeTruthy()
    expect(screen.getByText(/A Meta é cobrada direto no cartão da unidade/)).toBeTruthy()
    expect(screen.getByText('Dessas, grátis pela Meta')).toBeTruthy()
    expect(screen.getByText(/Não é o mesmo número do card "Atendimentos"/)).toBeTruthy()
  })

  it('indicador do menu lateral: uso curto e dias para renovar', async () => {
    getUso.mockResolvedValue(USO_MENSAGENS)
    conta(['FF_OCULTAR_COBRANCA'])
    render(<MemoryRouter><IndicadorDoContrato /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Mensagens')).toBeTruthy())
    expect(screen.getByText('15,2 mil / 25 mil · renova em 19 d')).toBeTruthy()

    // Hover: a janela de detalhes, como a do anel de créditos.
    fireEvent.mouseEnter(screen.getByRole('button', { name: /Mensagens do mês/ }).parentElement!)
    const janela = await screen.findByRole('dialog', { name: 'Mensagens do mês' })
    expect(janela.textContent).toContain('Mensagens do mês')
    expect(janela.textContent).toContain('Renova em 19 dias · 01 dez')
    expect(janela.textContent).toContain('61%')
    expect(janela.textContent).toContain('Entregues no mês15.240')
    expect(janela.textContent).toContain('Restam9.760')
    expect(janela.textContent).toContain('≈ 1.270/dia · passa')
    expect(janela.textContent).toMatch(/Excedente previstoR\$\s1\.179,00/)
    expect(janela.textContent).toContain('A Meta está incluída')
    expect(screen.getByRole('button', { name: 'Ver faturamento' })).toBeTruthy()
  })

  it('troca de conta: não mostra o contrato da conta anterior', async () => {
    getUso.mockResolvedValueOnce(USO_MENSAGENS)
    conta(['FF_OCULTAR_COBRANCA'], 'business_admin', 'tenant-a')
    const { rerender } = render(<Sonda />)
    await waitFor(() => expect(screen.getByTestId('sonda').textContent).toContain('contrato=mensagens'))

    let liberar: (u: UsoDoContrato) => void = () => {}
    getUso.mockReturnValueOnce(new Promise<UsoDoContrato>((r) => { liberar = r }))
    conta(['FF_OCULTAR_COBRANCA'], 'business_admin', 'tenant-b')
    rerender(<Sonda />)
    expect(screen.getByTestId('sonda').textContent).toBe('oculta=true contrato=nenhum carregando=true')
    await act(async () => { liberar(SEM_CONTRATO) })
    expect(screen.getByTestId('sonda').textContent).toBe('oculta=true contrato=nenhum carregando=false')
  })

  it('troca de sessão com o pedido da conta anterior em voo: a nova carrega e a resposta antiga é descartada', async () => {
    let liberarA: (u: UsoDoContrato) => void = () => {}
    let liberarB: (u: UsoDoContrato) => void = () => {}
    getUso
      .mockReturnValueOnce(new Promise<UsoDoContrato>((r) => { liberarA = r }))
      .mockReturnValueOnce(new Promise<UsoDoContrato>((r) => { liberarB = r }))
    conta(['FF_OCULTAR_COBRANCA'], 'business_admin', 'tenant-a')
    const { rerender } = render(<Sonda />)
    expect(getUso).toHaveBeenCalledTimes(1)

    conta(['FF_OCULTAR_COBRANCA'], 'business_admin', 'tenant-b')
    rerender(<Sonda />)
    // Antes: com o pedido de A em voo, B nem pedia — e ficava "carregando" para sempre.
    expect(getUso).toHaveBeenCalledTimes(2)
    await act(async () => { liberarA(USO_MENSAGENS) })
    expect(screen.getByTestId('sonda').textContent).toBe('oculta=true contrato=nenhum carregando=true')
    await act(async () => { liberarB(USO_INTERACOES) })
    expect(screen.getByTestId('sonda').textContent).toBe('oculta=false contrato=interacoes carregando=false')
  })

  it('logout (reset) com pedido em voo: a resposta da conta que saiu não volta para o store', async () => {
    let liberar: (u: UsoDoContrato) => void = () => {}
    getUso.mockReturnValueOnce(new Promise<UsoDoContrato>((r) => { liberar = r }))
    conta(['FF_OCULTAR_COBRANCA'], 'business_admin', 'tenant-a')
    const { unmount } = render(<Sonda />)
    unmount()
    act(() => { resetUsoDoContrato() })
    await act(async () => { liberar(USO_MENSAGENS) })
    expect(billingSettingsEnabled()).toBe(false)
    getUso.mockResolvedValueOnce(SEM_CONTRATO)
    conta(['FF_OCULTAR_COBRANCA'], 'business_admin', 'tenant-b')
    render(<Sonda />)
    await waitFor(() => expect(screen.getByTestId('sonda').textContent).toBe('oculta=true contrato=nenhum carregando=false'))
  })

  it('falha na 1ª carga: tenta de novo em 30 s, não espera os 5 min', async () => {
    vi.useFakeTimers()
    try {
      getUso.mockRejectedValueOnce(new Error('fora do ar')).mockResolvedValueOnce(USO_MENSAGENS)
      conta(['FF_OCULTAR_COBRANCA'])
      render(<Sonda />)
      await act(async () => { await Promise.resolve() })
      expect(getUso).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('sonda').textContent).toContain('contrato=nenhum')
      await act(async () => { vi.advanceTimersByTime(RETENTAR_APOS_ERRO_MS) })
      expect(getUso).toHaveBeenCalledTimes(2)
      await act(async () => { await Promise.resolve() })
      expect(screen.getByTestId('sonda').textContent).toBe('oculta=false contrato=mensagens carregando=false')
    } finally {
      vi.useRealTimers()
    }
  })

  it('falha: quem monta depois dos 30 s já pede de novo (o erro não conta como "sem contrato" por 5 min)', async () => {
    getUso.mockRejectedValueOnce(new Error('fora do ar'))
    conta(['FF_OCULTAR_COBRANCA'])
    const primeira = render(<Sonda />)
    await waitFor(() => expect(screen.getByTestId('sonda').textContent).toContain('carregando=false'))
    primeira.unmount()
    const agora = Date.now()
    const spy = vi.spyOn(Date, 'now').mockReturnValue(agora + RETENTAR_APOS_ERRO_MS + 1)
    try {
      getUso.mockResolvedValueOnce(USO_MENSAGENS)
      render(<Sonda />)
      expect(getUso).toHaveBeenCalledTimes(2)
    } finally {
      spy.mockRestore()
    }
  })
})

describe('falha na 1ª carga: a tela de cobrança mostra o contrato com o aviso (revisão de 02/12)', () => {
  const CONTRATO = USO_MENSAGENS.contrato
  const ligadas = { telaLigada: false, telaDoContratoLigada: true }

  it('guarda: falhou sem contrato → abre (não manda para Minha conta)', () => {
    expect(guardaDaCobranca({ ativo: true, carregando: false, erro: true, contrato: null }, ligadas)).toBe('abrir')
    // Mesmo durante a nova tentativa (a falha anterior vale até a resposta nova).
    expect(guardaDaCobranca({ ativo: true, carregando: true, erro: true, contrato: null }, ligadas)).toBe('abrir')
    // Tela de cobrança desligada para quem vê: continua saindo.
    expect(guardaDaCobranca({ ativo: true, carregando: false, erro: true, contrato: null }, { telaLigada: false, telaDoContratoLigada: false })).toBe('sair')
  })

  it('guarda: o resto como antes (espera a 1ª resposta; sem contrato sai; com contrato abre)', () => {
    expect(guardaDaCobranca({ ativo: true, carregando: true, erro: false, contrato: null }, ligadas)).toBe('esperar')
    expect(guardaDaCobranca({ ativo: true, carregando: false, erro: false, contrato: null }, ligadas)).toBe('sair')
    expect(guardaDaCobranca({ ativo: true, carregando: false, erro: false, contrato: CONTRATO }, { telaLigada: true, telaDoContratoLigada: true })).toBe('abrir')
    // Conta comum (hook inativo): só a regra de hoje.
    expect(guardaDaCobranca({ ativo: false, carregando: false, erro: false, contrato: null }, { telaLigada: true, telaDoContratoLigada: true })).toBe('abrir')
    expect(guardaDaCobranca({ ativo: false, carregando: false, erro: false, contrato: null }, { telaLigada: false, telaDoContratoLigada: true })).toBe('sair')
  })

  it('falhouSemContrato: só com o hook ativo, erro e nenhum contrato guardado', () => {
    expect(falhouSemContrato({ ativo: true, erro: true, contrato: null })).toBe(true)
    expect(falhouSemContrato({ ativo: true, erro: true, contrato: CONTRATO })).toBe(false)
    expect(falhouSemContrato({ ativo: false, erro: true, contrato: null })).toBe(false)
    expect(falhouSemContrato({ ativo: true, erro: false, contrato: null })).toBe(false)
  })

  it('BillingPlan: mostra o aviso do contrato (não a tela de créditos) e, na nova tentativa, troca pelo contrato', async () => {
    vi.useFakeTimers()
    try {
      let liberar: (u: UsoDoContrato) => void = () => {}
      getUso.mockRejectedValueOnce(new Error('fora do ar')).mockReturnValueOnce(new Promise<UsoDoContrato>((r) => { liberar = r }))
      conta(['FF_OCULTAR_COBRANCA'])
      render(<MemoryRouter><BillingPlan /></MemoryRouter>)
      await act(async () => { await Promise.resolve() })
      expect(screen.getByText(/Não foi possível carregar o uso do mês agora/)).toBeTruthy()
      expect(screen.queryByText('tela de créditos')).toBeNull()
      // Nova tentativa em voo: segue na tela do contrato (carregando), sem cair na de créditos.
      await act(async () => { vi.advanceTimersByTime(RETENTAR_APOS_ERRO_MS) })
      expect(getUso).toHaveBeenCalledTimes(2)
      expect(screen.getByText('Carregando o uso do mês…')).toBeTruthy()
      expect(screen.queryByText('tela de créditos')).toBeNull()
      await act(async () => { liberar(USO_MENSAGENS) })
      expect(screen.getByText('15.240 de 25.000')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })
})
