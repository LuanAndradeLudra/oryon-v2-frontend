import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { aplicarEventos, estadoVazio } from './estado'
import { lerPendencia } from './propostasDaRotina'
import { PendenciaDaRotina, PendenciasDaRotina, SeloDaRotina } from './PendenciasDaRotina'
import { Turno } from './Turno'

/**
 * Onda 6, §2.4: as propostas da tarefa agendada, na conversa dela. A prévia antes de aprovar, o aviso do texto de
 * fora, "vale na hora", e o resultado por item depois de aprovar (que executa no backend).
 */

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn() }))
vi.mock('@/services/api', () => ({ api }))

beforeEach(() => { api.get.mockReset(); api.patch.mockReset(); api.post.mockReset() })
afterEach(() => { vi.useRealTimers() })

const ID = '22222222-2222-4222-8222-222222222222'
const previa = (extra: Record<string, unknown> = {}) => ({
  titulo: 'Etiquetar 3 contatos como "Retorno"', oQueAcontece: 'A etiqueta Retorno entra em 3 contatos. Nada é apagado.', campos: [{ rotulo: 'Etiqueta', valor: 'Retorno' }],
  texto: null, itens: { total: 3, lista: ['Ana F.', 'Bia S.', 'Caio M.'] }, semVolta: false, ...extra,
})
const pendencia = (extra: Record<string, unknown> = {}) => ({
  id: ID, modelo: 'revisao_semanal', titulo: 'Etiquetar contatos', acao: 'etiquetar_contatos', rotulo: 'Etiquetar contatos', alvo: {}, argumentos: {}, porque: '3 pacientes pediram retorno na semana.',
  estado: 'aberta', prazo: '2026-12-24T15:00:00.000Z', criadaEm: '2026-12-17T11:00:00.000Z', conversaId: null, resultado: null, previa: previa(), ...extra,
})
const aprovar = async () => {
  const b = await screen.findByRole('button', { name: /^Aprovar/ }) as HTMLButtonElement
  await waitFor(() => expect(b.disabled).toBe(false), { timeout: 2_000 })
  return b
}

describe('a leitura da Pendência', () => {
  it('não aceita prévia torta nem estado inventado', () => {
    expect(lerPendencia(pendencia())?.previa?.titulo).toContain('Etiquetar 3 contatos')
    expect(lerPendencia(pendencia({ estado: 'inventado' }))).toBeNull()
    expect(lerPendencia(pendencia({ previa: { titulo: 'x' } }))).toBeNull()
    expect(lerPendencia(pendencia({ id: '1' }))).toBeNull()
  })
})

describe('uma proposta que espera a pessoa', () => {
  it('mostra o que vai acontecer (a prévia, a razão, quem entra) e só deixa aprovar depois dela', async () => {
    api.get.mockResolvedValue({ data: pendencia() })
    render(<PendenciaDaRotina id={ID} />)
    const cartao = await screen.findByRole('region', { name: 'Proposta: Etiquetar 3 contatos como "Retorno"' })
    expect(cartao.textContent).toContain('A etiqueta Retorno entra em 3 contatos. Nada é apagado.')
    expect(cartao.textContent).toContain('Por quê: 3 pacientes pediram retorno na semana.')
    expect(cartao.textContent).toContain('Nada foi feito ainda.')
    expect(cartao.textContent).toContain('Vale até 24/12')
    expect(cartao.textContent).toContain('3 ao todo')
    expect(cartao.textContent).not.toContain('depois de ler texto de fora')
    expect((screen.getByRole('button', { name: 'Aprovar' }) as HTMLButtonElement).disabled).toBe(true)
    await aprovar()
  })

  it('feita depois de ler texto de fora: avisa antes de aprovar', async () => {
    api.get.mockResolvedValue({ data: pendencia({ contaminada: true }) })
    render(<PendenciaDaRotina id={ID} />)
    expect((await screen.findByText('Esta proposta foi feita depois de ler texto de fora: confira antes de aprovar.')).closest('[role="alert"]')).toBeTruthy()
  })

  it('o que a tarefa escreveu fica isolado e sem caractere de direção', async () => {
    api.get.mockResolvedValue({ data: pendencia({ porque: 'Pedido\u202E de retorno', previa: previa({ itens: { total: 1, lista: ['Ana\u202E F.'] } }) }) })
    render(<PendenciaDaRotina id={ID} />)
    const cartao = await screen.findByRole('region', { name: /Proposta:/ })
    expect(cartao.textContent).not.toContain('\u202E')
    expect([...cartao.querySelectorAll('bdi')].some((b) => b.textContent === 'Pedido de retorno')).toBe(true)
  })

  it('"vale na hora": avisa que não dá para desfazer e o botão diz que faz agora', async () => {
    api.get.mockResolvedValue({ data: pendencia({ previa: previa({ semVolta: true }) }) })
    render(<PendenciaDaRotina id={ID} />)
    expect((await screen.findByText('Vale na hora: não dá para desfazer depois.')).closest('[role="alert"]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Aprovar e fazer agora' })).toBeTruthy()
  })

  it('aprovar executa e mostra o resultado por item', async () => {
    api.get.mockResolvedValue({ data: pendencia() })
    api.post.mockResolvedValue({ data: { estado: 'executada', resultado: { desfecho: 'feito', mensagem: '3 contatos etiquetados.', itens: [{ id: 'a', estado: 'feito', motivo: null }, { id: 'b', estado: 'feito', motivo: null }, { id: 'c', estado: 'nao_feito', motivo: 'o contato não existe mais' }] } } })
    render(<PendenciaDaRotina id={ID} />)
    fireEvent.click(await aprovar())
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(`/copiloto/pendencias/${ID}/aprovar`, {}))
    const lista = await screen.findByRole('list', { name: 'Resultado de cada item' })
    const itens = within(lista).getAllByRole('listitem')
    expect(itens).toHaveLength(3)
    expect(itens[0].textContent).toBe('Feito · Ana F.')
    expect(itens[2].textContent).toBe('Não feito: o contato não existe mais · Caio M.')
    expect(screen.getByText('Aprovada')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
  })

  it('falhou: diz que não foi feito, com o motivo', async () => {
    api.get.mockResolvedValue({ data: pendencia({ previa: previa({ itens: null }) }) })
    api.post.mockResolvedValue({ data: { estado: 'falhou', resultado: { desfecho: 'falhou', mensagem: 'Não foi feito: o seu acesso não permite esta ação agora.', itens: [{ id: null, estado: 'nao_feito', motivo: 'sem acesso' }] } } })
    render(<PendenciaDaRotina id={ID} />)
    fireEvent.click(await aprovar())
    expect(await screen.findByText('Não foi feito')).toBeTruthy()
    expect(screen.getByText('Aprovada, mas não foi feita')).toBeTruthy()
    expect(screen.getByText('Não foi feito: o seu acesso não permite esta ação agora.')).toBeTruthy()
  })

  it('já decidida em outra aba: mostra o que o servidor disse e lê o estado de agora', async () => {
    api.get.mockResolvedValueOnce({ data: pendencia() }).mockResolvedValueOnce({ data: pendencia({ estado: 'recusada' }) })
    api.post.mockRejectedValue({ response: { status: 409, data: { message: 'Esta proposta já foi decidida.' } } })
    render(<PendenciaDaRotina id={ID} />)
    fireEvent.click(await aprovar())
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Recusada')).toBeTruthy()
  })

  it('recusar não executa nada', async () => {
    api.get.mockResolvedValue({ data: pendencia() })
    api.post.mockResolvedValue({ data: { estado: 'recusada' } })
    render(<PendenciaDaRotina id={ID} />)
    await aprovar()
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(`/copiloto/pendencias/${ID}/recusar`, {}))
    expect(await screen.findByText('Recusada')).toBeTruthy()
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  it('a leitura falhou: não vira "nada", mostra o erro e deixa tentar de novo', async () => {
    api.get.mockRejectedValueOnce({ response: { status: 500, data: {} } }).mockResolvedValueOnce({ data: pendencia() })
    render(<PendenciaDaRotina id={ID} />)
    expect((await screen.findByRole('alert')).textContent).toContain('Não consegui abrir esta proposta agora.')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await screen.findByRole('region', { name: /Proposta:/ })
  })
})

describe('uma proposta que já foi decidida ou ainda executa', () => {
  it.each([
    ['expirada', 'Venceu sem decisão. Nada foi feito.'],
    ['substituida', 'Trocada por uma proposta mais nova. Nada foi feito.'],
    ['recusada', 'Recusada'],
  ])('%s', async (estado, texto) => {
    api.get.mockResolvedValue({ data: pendencia({ estado }) })
    render(<PendenciaDaRotina id={ID} />)
    expect(await screen.findByText(texto)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Aprovar/ })).toBeNull()
  })

  it('executando: consulta a cada 2 s até acabar e mostra o resultado', async () => {
    vi.useFakeTimers()
    api.get
      .mockResolvedValueOnce({ data: pendencia({ estado: 'executando' }) })
      .mockResolvedValue({ data: pendencia({ estado: 'executada', resultado: { desfecho: 'feito', mensagem: '3 contatos etiquetados.', itens: [{ id: 'a', estado: 'feito', motivo: null }] } }) })
    render(<PendenciaDaRotina id={ID} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('status').textContent).toContain('Fazendo agora')
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(screen.getByText('3 contatos etiquetados.')).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(api.get).toHaveBeenCalledTimes(2)
  })
})

describe('na conversa da tarefa agendada', () => {
  const trilha = [
    { seq: 1, tipo: 'turno', em: '2026-12-17T11:00:00.000Z', pedido: 'Analise a semana', rotina: true },
    { seq: 2, tipo: 'proposta_de_acao', em: '', acao: 'etiquetar_contatos', pendenciaId: ID, usoId: 'u1' },
    { seq: 3, tipo: 'proposta_de_acao', em: '', acao: 'etiquetar_contatos', pendenciaId: ID, usoId: 'u1' },
    { seq: 4, tipo: 'proposta_de_acao', em: '', acao: 'atribuir_conversa', pendenciaId: 'não-é-id', usoId: 'u2' },
  ]

  it('o turno guarda o selo e as propostas (sem repetir nem aceitar id torto)', () => {
    const t = aplicarEventos(estadoVazio(), trilha).turnos[0]
    expect(t.rotina).toBe(true)
    expect(t.pendencias).toEqual([{ seq: 2, id: ID, acao: 'etiquetar_contatos' }])
    expect(aplicarEventos(estadoVazio(), [{ seq: 1, tipo: 'turno', em: '', pedido: 'oi' }]).turnos[0].rotina).toBeUndefined()
  })

  it('mostra o selo "Feito por uma tarefa agendada" e as propostas dela, só no turno da tarefa', async () => {
    api.get.mockResolvedValue({ data: pendencia() })
    const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }
    const { unmount } = render(<Turno t={aplicarEventos(estadoVazio(), trilha).turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes} />)
    expect(screen.getByText('Feito por uma tarefa agendada')).toBeTruthy()
    expect(await screen.findByRole('region', { name: /Proposta:/ })).toBeTruthy()
    unmount()
    render(<Turno t={aplicarEventos(estadoVazio(), [{ seq: 1, tipo: 'turno', em: '', pedido: 'Oi' }]).turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={acoes} />)
    expect(screen.queryByText('Feito por uma tarefa agendada')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Propostas desta tarefa agendada' })).toBeNull()
  })

  it('sem propostas, nada aparece; o selo sozinho tem o texto certo', () => {
    const { container } = render(<PendenciasDaRotina ids={[]} />)
    expect(container.textContent).toBe('')
    render(<SeloDaRotina />)
    expect(screen.getByRole('note').textContent).toBe('Feito por uma tarefa agendada')
  })
})
