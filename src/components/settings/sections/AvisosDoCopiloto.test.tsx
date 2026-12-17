import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { AvisosDoCopiloto } from './AvisosDoCopiloto'
import { custoTipicoLegivel, EXEMPLOS, quandoCurto, resumoDosLigados, type AvisosDaPessoa } from './textosDosAvisos'

const { get, put } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/services/api', () => ({ api: { get, put } }))

const BASE: AvisosDaPessoa = {
  horario: { texto: 'seg a sáb, das 7h às 19h (Brasília)', provisorio: true },
  limitePorDia: 6,
  avisos: [
    {
      tipo: 'fila_sla',
      titulo: 'Fila acima da meta',
      quando: 'Nos horários escolhidos, de segunda a sábado.',
      ativa: false,
      parametros: { horarios: ['10:00', '14:00', '16:00'], acimaDaMeta: 5, semDono: 10 },
      proximaEm: null,
    },
    {
      tipo: 'higiene',
      titulo: 'Higiene da conta',
      quando: 'Todo dia 5, às 9h.',
      ativa: true,
      parametros: { itensMinimos: 5 },
      proximaEm: '2026-12-07T12:00:00.000Z',
    },
  ],
}

describe('Avisos do Copiloto (ORY-199)', () => {
  beforeEach(() => {
    get.mockReset()
    put.mockReset()
  })

  it('mostra como funciona, o horário provisório e o resumo do que está ligado', async () => {
    get.mockResolvedValue({ data: BASE })
    render(<AvisosDoCopiloto />)
    expect(await screen.findByText('Como funciona')).toBeTruthy()
    expect(screen.getByText(/Esse horário é provisório/)).toBeTruthy()
    expect(screen.getByTestId('resumo-dos-avisos').textContent).toBe('Ligados agora: Higiene da conta.')
    expect(screen.getByText(/Próxima conferência: seg, 07\/12 às 09:00/)).toBeTruthy()
  })

  it('ligar um aviso salva na hora; o erro do servidor aparece em português', async () => {
    get.mockResolvedValue({ data: BASE })
    put.mockResolvedValueOnce({
      data: { ...BASE, avisos: [{ ...BASE.avisos[0], ativa: true }, BASE.avisos[1]] },
    })
    render(<AvisosDoCopiloto />)
    fireEvent.click(await screen.findByLabelText('Ligar o aviso Fila acima da meta'))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/copiloto/avisos/fila_sla', { ativa: true }))
    expect(await screen.findByLabelText('Conversas acima da meta')).toBeTruthy()

    put.mockRejectedValueOnce({ response: { data: { message: 'O limite de conversas acima da meta vai de 1 a 200.' } } })
    fireEvent.change(screen.getByLabelText('Conversas acima da meta'), { target: { value: '500' } })
    fireEvent.click(screen.getByText('Salvar'))
    expect(await screen.findByText('O limite de conversas acima da meta vai de 1 a 200.')).toBeTruthy()
  })

  it('textos auxiliares', () => {
    expect(resumoDosLigados([])).toMatch(/Nenhum aviso ligado/)
    expect(resumoDosLigados([{ ...BASE.avisos[0], ativa: true }])).toBe('Ligados agora: Fila acima da meta (10h, 14h, 16h).')
    expect(quandoCurto('2026-12-02T17:00:00.000Z')).toBe('qua, 02/12 às 14:00')
  })
})

describe('Avisos "terminei" e "preciso de você" (onda 5, §3.3)', () => {
  it('a tela diz quando eles chegam, com o exemplo, e manda ligar em Notificações', async () => {
    get.mockResolvedValue({ data: BASE })
    render(<AvisosDoCopiloto />)
    const bloco = await screen.findByTestId('avisos-da-conversa')
    expect(bloco.textContent).toContain('O Copiloto terminou')
    expect(bloco.textContent).toContain('O Copiloto espera sua decisão')
    expect(bloco.textContent).toContain('você não está com a conversa aberta')
    expect(screen.getByText(/Ligue ou desligue em Notificações/)).toBeTruthy()
  })
})

describe('Tarefas agendadas com IA (onda 6, §2.4)', () => {
  const tarefa = (tipo: 'revisao_semanal' | 'fechamento_mes' | 'saude_agente', titulo: string, extra: Partial<AvisosDaPessoa['avisos'][number]> = {}) => ({
    tipo,
    titulo,
    quando: 'Roda no dia e na hora escolhidos, só se houver novidade.',
    ativa: false,
    parametros: tipo === 'fechamento_mes' ? { hora: '08:00' } : { diaDaSemana: tipo === 'saude_agente' ? 4 : 1, hora: '08:00' },
    proximaEm: null,
    modo: 'm3' as const,
    custoTipicoCentavos: tipo === 'fechamento_mes' ? { min: 56, max: 63 } : { min: 9, max: 30 },
    ...extra,
  })
  const COM_TAREFAS: AvisosDaPessoa = {
    ...BASE,
    avisos: [...BASE.avisos, tarefa('revisao_semanal', 'Revisão semanal'), tarefa('fechamento_mes', 'Fechamento do mês'), tarefa('saude_agente', 'Saúde do agente de IA')],
  }

  beforeEach(() => {
    get.mockReset()
    put.mockReset()
  })

  it('mostra os três modelos num grupo à parte, com o custo típico em % da franquia (nunca em dinheiro)', async () => {
    get.mockResolvedValue({ data: COM_TAREFAS })
    render(<AvisosDoCopiloto />)
    const grupo = await screen.findByTestId('tarefas-agendadas')
    for (const nome of ['Revisão semanal', 'Fechamento do mês', 'Saúde do agente de IA']) expect(within(grupo).getByText(nome)).toBeTruthy()
    expect(within(grupo).getByText(/Ele só lê\. O que ele propõe mudar espera a sua aprovação/)).toBeTruthy()
    expect(screen.getByTestId('custo-revisao_semanal').textContent).toBe('Cada execução com novidade usa 0,5% a 1,5% da franquia do mês. Sem novidade, não usa nada.')
    expect(screen.getByTestId('custo-fechamento_mes').textContent).toContain('2,8% a 3,2% da franquia do mês')
    expect(grupo.textContent).not.toMatch(/US\$|R\$|centavo/i)
    // Os avisos sem IA seguem fora do grupo.
    expect(within(grupo).queryByText('Higiene da conta')).toBeNull()
    expect(screen.getByText('Higiene da conta')).toBeTruthy()
  })

  it('o backend pode mandar o custo já em %; vale o dele', async () => {
    get.mockResolvedValue({ data: { ...COM_TAREFAS, avisos: [tarefa('revisao_semanal', 'Revisão semanal', { custoTipicoPct: { min: 0.8, max: 2 } })] } })
    render(<AvisosDoCopiloto />)
    expect((await screen.findByTestId('custo-revisao_semanal')).textContent).toContain('0,8% a 2% da franquia do mês')
  })

  it('ligar salva na hora; ligada, deixa escolher o dia e a hora de Brasília, e salva os dois', async () => {
    get.mockResolvedValue({ data: COM_TAREFAS })
    const ligada = { ...COM_TAREFAS, avisos: COM_TAREFAS.avisos.map((a) => (a.tipo === 'revisao_semanal' ? { ...a, ativa: true, proximaEm: '2026-12-21T11:00:00.000Z' } : a)) }
    put.mockResolvedValueOnce({ data: ligada })
    render(<AvisosDoCopiloto />)
    fireEvent.click(await screen.findByLabelText('Ligar o aviso Revisão semanal'))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/copiloto/avisos/revisao_semanal', { ativa: true }))
    expect(await screen.findByText('Próxima execução: seg, 21/12 às 08:00.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Dia da semana'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Hora (horário de Brasília)'), { target: { value: '09:30' } })
    put.mockResolvedValueOnce({ data: ligada })
    fireEvent.click(screen.getByText('Salvar'))
    await waitFor(() => expect(put).toHaveBeenLastCalledWith('/copiloto/avisos/revisao_semanal', { parametros: { diaDaSemana: 3, hora: '09:30' } }))
  })

  it('hora fora das 07:00 às 20:59 não salva e avisa', async () => {
    get.mockResolvedValue({ data: { ...COM_TAREFAS, avisos: [tarefa('saude_agente', 'Saúde do agente de IA', { ativa: true })] } })
    render(<AvisosDoCopiloto />)
    fireEvent.change(await screen.findByLabelText('Hora (horário de Brasília)'), { target: { value: '06:30' } })
    expect((screen.getByText('A hora vai das 07:00 às 20:59.')).getAttribute('role')).toBe('alert')
    expect((screen.getByText('Salvar').closest('button') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Hora (horário de Brasília)'), { target: { value: '20:59' } })
    expect((screen.getByText('Salvar').closest('button') as HTMLButtonElement).disabled).toBe(false)
  })

  it('o fechamento do mês roda no dia 1: sem escolha de dia da semana', async () => {
    get.mockResolvedValue({ data: { ...COM_TAREFAS, avisos: [tarefa('fechamento_mes', 'Fechamento do mês', { ativa: true })] } })
    render(<AvisosDoCopiloto />)
    expect(await screen.findByText('Roda no dia 1 de cada mês (ou no primeiro dia útil).')).toBeTruthy()
    expect(screen.queryByLabelText('Dia da semana')).toBeNull()
  })

  it('a Saúde do agente de IA só fala das transferências para a equipe (decisão D3), no exemplo e na tela', async () => {
    expect(EXEMPLOS.saude_agente).toContain('foram para a equipe')
    expect(EXEMPLOS.saude_agente).not.toMatch(/pergunta/i)
    get.mockResolvedValue({ data: { ...COM_TAREFAS, avisos: [tarefa('saude_agente', 'Saúde do agente de IA', { ativa: true })] } })
    render(<AvisosDoCopiloto />)
    await screen.findByLabelText('Hora (horário de Brasília)')
    expect(document.body.textContent).not.toMatch(/perguntas sem resposta/i)
  })

  it('o custo em % que o backend manda vale mesmo com o custo em centavos junto; só os centavos usam a franquia padrão', () => {
    expect(custoTipicoLegivel({ custoTipicoPct: { min: 0.8, max: 2 }, custoTipicoCentavos: { min: 9, max: 30 } })).toBe('0,8% a 2% da franquia do mês')
    expect(custoTipicoLegivel({ custoTipicoCentavos: { min: 20, max: 40 } })).toBe('1% a 2% da franquia do mês')
  })

  it('textos', () => {
    expect(custoTipicoLegivel({ custoTipicoCentavos: { min: 0, max: 20 } })).toBe('até 1% da franquia do mês')
    expect(custoTipicoLegivel({ custoTipicoCentavos: { min: 20, max: 20 } })).toBe('cerca de 1% da franquia do mês')
    expect(custoTipicoLegivel({ custoTipicoCentavos: null })).toBeNull()
  })
})
