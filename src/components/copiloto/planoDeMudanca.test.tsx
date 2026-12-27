import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { PreviaDaAcao } from './api'
import { Turno } from './Turno'
import { CartaoAprovacao } from './CartaoAprovacao'
import { revisar } from './revisarNosTestes'
import { aplicarEventos, estadoVazio, type AprovacaoNaTela } from './estado'
import { AndamentoDoPlano, ListaDoPlano, PlanoParaAprovar, PreviaDoDesfazerNaTela, type ListaVista } from './PlanoDeMudanca'
import { lerPlano, lerPreviaDoDesfazer, lerRefDoPlano, limpo, nomeDoItem, origemDoValor, pedidoDeDesfazer } from './planos'
import { lerPreviaParaAprovar, type EstadoDaPrevia } from './previas'

/**
 * Onda 6, §3.5: o cartão do plano de mudança. A lista inteira (não a amostra), marcar e desmarcar com a versão, a
 * origem de cada valor, o andamento consultado a cada 2 s, o resultado por item e o Desfazer com a prévia.
 */

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn() }))
vi.mock('@/services/api', () => ({ api }))

beforeEach(() => { api.get.mockReset(); api.patch.mockReset(); api.post.mockReset() })
afterEach(() => { vi.useRealTimers(); localStorage.clear() })

const ID = '11111111-1111-4111-8111-111111111111'
const item = (n: number, extra: Record<string, unknown> = {}) => ({
  chave: `i-${String(n).padStart(3, '0')}`, tipo: 'etiqueta.criar', titulo: 'Criar etiqueta', alvo: null,
  valores: { nome: { valor: `Etiqueta ${n}`, origem: 'dito' }, cor: { valor: '#ff0000', origem: 'sugerido' } },
  dependeDe: [], marcado: true, validacao: { nivel: 'ok', mensagens: [] }, estado: 'pendente', resultado: { mensagem: null, objetoId: null, desfazer: null }, ...extra,
})
const plano = (extra: Record<string, unknown> = {}, quantos = 60) => ({
  id: ID, versao: 3, estado: 'rascunho', conversaId: null, criadoEm: '2026-12-17T12:00:00.000Z', executadoEm: null, desfazerAte: null,
  totais: { itens: quantos, marcados: quantos, erros: 0, avisos: 0, feitos: 0, falhas: 0, desfeitos: 0 }, itens: Array.from({ length: quantos }, (_, i) => item(i + 1)), ...extra,
})
const ITEM_1 = 'Incluir no plano: Criar etiqueta: Etiqueta 1'

describe('a leitura do plano', () => {
  it('não aceita plano torto (uma lista incompleta esconderia o que será feito)', () => {
    expect(lerPlano(plano())).not.toBeNull()
    expect(lerPlano({ ...plano(), estado: 'inventado' })).toBeNull()
    expect(lerPlano({ ...plano(), itens: [item(1), { chave: 'i-002' }] })).toBeNull()
    expect(lerPlano({ ...plano(), id: 'não-é-id' })).toBeNull()
  })

  it('tira caractere de controle e de direção do que veio de fora', () => {
    const p = lerPlano(plano({ itens: [item(1, { valores: { nome: { valor: 'Urgente\u202E ocupada\u0007', origem: 'externo', fonte: 'site:x.com\u200F' } } })] }, 1))!
    expect(p.itens[0].valores[0].valor).not.toMatch(/[\u202E\u0007]/)
    expect(p.itens[0].valores[0].fonte).toBe('site:x.com')
    expect(limpo('a\u200Bb')).toBe('a b')
    expect(nomeDoItem(p.itens[0])).toContain('Urgente')
  })

  it('lê a referência do plano e a prévia do desfazer só no formato do contrato', () => {
    expect(lerRefDoPlano({ id: ID, versao: 3, acao: 'executar' })).toEqual({ id: ID, versao: 3, acao: 'executar' })
    expect(lerRefDoPlano({ id: ID, versao: 3, acao: 'apagar' })).toBeNull()
    expect(lerPreviaDoDesfazer({ itens: [{ chave: 'i-001', titulo: 'Criar etiqueta', acao: 'fica', motivo: 'Em uso (3): fica.', usos: 3, conflito: false, cadastro: 'Urgente' }] })?.totais).toEqual({ sai: 0, volta: 0, fica: 1, conflitos: 0 })
    expect(lerPreviaDoDesfazer({ itens: [{ chave: 'i 001', titulo: 'x', acao: 'sai', usos: 0, conflito: false }] })).toBeNull()
    expect(origemDoValor('externo')).toMatch(/site, arquivo ou texto colado/)
    expect(pedidoDeDesfazer(ID, ['i-001', 'i-002'])).toContain('só os itens i-001, i-002')
  })
})

describe('antes de aprovar: a lista inteira do plano', () => {
  it('mostra os 60 itens, não uma amostra, com a validação e a origem de cada valor', async () => {
    api.get.mockResolvedValue({ data: plano({ itens: [...Array.from({ length: 58 }, (_, i) => item(i + 1)), item(59, { validacao: { nivel: 'aviso', mensagens: ['Já existe uma etiqueta com nome parecido.'] } }), item(60, { valores: { nome: { valor: 'Do site', origem: 'externo', fonte: 'site:clinica.com.br/servicos' } } })] }) })
    render(<PlanoParaAprovar id={ID} versaoDaPrevia={3} aoVer={vi.fn()} />)
    const lista = await screen.findByRole('list', { name: 'Todos os itens do plano' })
    // Só os itens do plano (as mensagens de validação são uma lista dentro do item).
    const linhas = [...lista.children] as HTMLElement[]
    expect(linhas).toHaveLength(60)
    expect(linhas[58].textContent).toContain('Atenção')
    expect(linhas[58].textContent).toContain('Já existe uma etiqueta com nome parecido.')
    expect(linhas[0].textContent).toContain('Origem: você disse')
    expect(linhas[0].textContent).toContain('Origem: sugestão do Copiloto')
    expect(linhas[59].textContent).toContain('Origem: veio de um site, arquivo ou texto colado · site:clinica.com.br/servicos')
    expect(screen.getByRole('status').textContent).toContain('60 de 60 itens marcados')
  })

  it('o nome que vem de fora fica isolado num <bdi>', async () => {
    api.get.mockResolvedValue({ data: plano({ itens: [item(1, { valores: { nome: { valor: 'ocupada\u202Eolá', origem: 'externo' } } })] }, 1) })
    render(<PlanoParaAprovar id={ID} versaoDaPrevia={3} aoVer={vi.fn()} />)
    const lista = await screen.findByRole('list', { name: 'Todos os itens do plano' })
    expect([...lista.querySelectorAll('bdi')].some((b) => b.textContent?.includes('ocupada'))).toBe(true)
    expect(lista.textContent).not.toContain('\u202E')
  })

  it('desmarcar grava com a versão que a pessoa viu e tira o botão da prévia velha ("mudou")', async () => {
    api.get.mockResolvedValue({ data: plano() })
    api.patch.mockResolvedValue({ data: plano({ versao: 4, itens: [item(1, { marcado: false }), ...Array.from({ length: 59 }, (_, i) => item(i + 2))] }) })
    const aoVer = vi.fn<(v: ListaVista) => void>()
    render(<PlanoParaAprovar id={ID} versaoDaPrevia={3} aoVer={aoVer} />)
    await screen.findByRole('list', { name: 'Todos os itens do plano' })
    await waitFor(() => expect(aoVer).toHaveBeenLastCalledWith('pronto'))
    fireEvent.click(screen.getByRole('checkbox', { name: ITEM_1 }))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith(`/copiloto/planos/${ID}`, { versao: 3, desmarcar: ['i-001'] }))
    expect(await screen.findByText('59 de 60 itens marcados')).toBeTruthy()
    expect(screen.getByText('Fora do plano: não vai acontecer.')).toBeTruthy()
    expect(screen.getByText(/Você mudou o plano depois da prévia/)).toBeTruthy()
    expect(aoVer).toHaveBeenLastCalledWith('mudou')
  })

  it('o plano mudou por fora (409): recarrega a lista e avisa, sem perder a tela', async () => {
    api.get.mockResolvedValueOnce({ data: plano() }).mockResolvedValueOnce({ data: plano({ versao: 5, itens: [item(1, { marcado: false })] }) })
    api.patch.mockRejectedValue({ response: { status: 409, data: { message: 'O plano mudou desde que você o viu. Abra a versão nova.' } } })
    render(<PlanoParaAprovar id={ID} versaoDaPrevia={3} aoVer={vi.fn()} />)
    await screen.findByRole('list', { name: 'Todos os itens do plano' })
    fireEvent.click(screen.getByRole('checkbox', { name: ITEM_1 }))
    expect(await screen.findByText(/O plano mudou desde que você o viu\. Atualizei a lista/)).toBeTruthy()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('0 de 1 item marcados')).toBeTruthy()
  })

  it('item marcado com erro pede para desmarcar antes de confirmar', async () => {
    api.get.mockResolvedValue({ data: plano({ itens: [item(1, { validacao: { nivel: 'erro', mensagens: ['O nome é obrigatório.'] } }), item(2)] }, 2) })
    render(<PlanoParaAprovar id={ID} versaoDaPrevia={3} aoVer={vi.fn()} />)
    expect((await screen.findAllByRole('alert'))[0].textContent).toContain('Um item marcado tem erro')
    expect(screen.getByText('O nome é obrigatório.')).toBeTruthy()
  })
})

describe('o cartão de aprovação do plano', () => {
  const previa = (extra: Partial<PreviaDaAcao> = {}): PreviaDaAcao => ({
    ferramenta: 'preparar_execucao_do_plano', titulo: 'Executar o plano de mudança', efeito: '60 mudanças na configuração. Dá para desfazer por 30 dias.', alvo: 'Configuração da empresa',
    campos: [], mudancas: [], texto: null, itens: { total: 60, amostra: ['Criar etiqueta: Etiqueta 1'] }, semVolta: false, expiraEm: null, plano: { id: ID, versao: 3, acao: 'executar' }, ...extra,
  })
  const pronta = (previas: PreviaDaAcao[]): EstadoDaPrevia => ({ fase: 'pronta', previas, hash: 'h1', atualizada: false })
  const aprovacao = (extra: Partial<AprovacaoNaTela> = {}): AprovacaoNaTela => ({
    acaoId: 'a1', seq: 2, nome: 'confirmar_acao', entrada: { acao: `executar o plano ${ID.slice(0, 8)}` }, risco: 'high', classe: 'comum', critica: true, contaminada: false, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null, ...extra,
  })
  const confirmar = async () => {
    const b = await screen.findByRole('button', { name: 'Confirmar' }) as HTMLButtonElement
    await waitFor(() => expect(b.disabled).toBe(false), { timeout: 2_000 })
    return b
  }

  it('só se confirma com a lista inteira à vista, e confirma com o hash da prévia', async () => {
    api.get.mockResolvedValue({ data: plano() })
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={aprovacao()} previa={pronta([previa()])} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    revisar()
    expect((await screen.findByRole('button', { name: 'Confirmar' }) as HTMLButtonElement).disabled).toBe(true)
    await screen.findByRole('list', { name: 'Todos os itens do plano' })
    fireEvent.click(await confirmar())
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h1' })
  })

  it('a lista não abriu: não dá para confirmar, e dá para tentar de novo', async () => {
    api.get.mockRejectedValue({ response: { status: 500, data: {} } })
    render(<CartaoAprovacao a={aprovacao()} previa={pronta([previa()])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    revisar()
    expect((await screen.findByRole('alert')).textContent).toContain('Sem a lista inteira, não dá para decidir.')
    expect((screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement).disabled).toBe(true)
    api.get.mockResolvedValue({ data: plano() })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await screen.findByRole('list', { name: 'Todos os itens do plano' })
  })

  it('a prévia sem a referência do plano (backend de antes) não deixa confirmar pela amostra', async () => {
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={aprovacao()} previa={pronta([previa({ plano: undefined })])} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    expect(screen.getByRole('alert').textContent).toContain('Não consegui abrir a lista inteira do plano')
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Preparar de novo' }))
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: false, motivo: expect.stringContaining('Prepare a mesma ação de novo') })
  })

  it('plano que veio depois de outra ação no mesmo lote: a lista inteira abre e só com ela se confirma', async () => {
    api.get.mockResolvedValue({ data: plano() })
    const campanha = previa({ ferramenta: 'preparar_disparo_de_campanha', titulo: 'Disparar a campanha', efeito: 'Envia a 80 contatos.', plano: undefined, itens: { total: 80, amostra: ['Ana'] } })
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={aprovacao()} previa={pronta([campanha, previa()])} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    revisar()
    expect((await screen.findByRole('button', { name: 'Confirmar as 2' }) as HTMLButtonElement).disabled).toBe(true)
    await screen.findByRole('list', { name: 'Todos os itens do plano' })
    const b = screen.getByRole('button', { name: 'Confirmar as 2' }) as HTMLButtonElement
    await waitFor(() => expect(b.disabled).toBe(false), { timeout: 2_000 })
    fireEvent.click(b)
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h1' })
  })

  it('plano num lote sem a referência da lista: não confirma pela amostra', () => {
    const campanha = previa({ ferramenta: 'preparar_disparo_de_campanha', titulo: 'Disparar a campanha', plano: undefined })
    render(<CartaoAprovacao a={aprovacao()} previa={pronta([campanha, previa({ plano: undefined })])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(screen.getByRole('alert').textContent).toContain('Não consegui abrir a lista inteira do plano')
    expect(screen.queryByRole('button', { name: /^Confirmar/ })).toBeNull()
  })

  it('mudou o plano depois da prévia: troca "Confirmar" por "Preparar de novo" e manda o motivo ao Copiloto', async () => {
    api.get.mockResolvedValue({ data: plano() })
    api.patch.mockResolvedValue({ data: plano({ versao: 4, itens: [item(1, { marcado: false })] }) })
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={aprovacao()} previa={pronta([previa()])} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    revisar()
    await screen.findByRole('list', { name: 'Todos os itens do plano' })
    fireEvent.click(screen.getByRole('checkbox', { name: ITEM_1 }))
    fireEvent.click(await screen.findByRole('button', { name: 'Preparar de novo' }))
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: false, motivo: expect.stringContaining('versão atual do plano') })
  })

  it('o plano aprovado vira andamento e resultado, também depois de reabrir a conversa (referência guardada)', async () => {
    api.get.mockResolvedValue({ data: plano({ estado: 'executado', itens: [item(1, { estado: 'feito' })] }, 1) })
    const { unmount } = render(<CartaoAprovacao a={aprovacao()} previa={pronta([previa()])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    revisar()
    await screen.findByRole('list', { name: 'Todos os itens do plano' })
    unmount()
    // Reaberta: sem a prévia (ela não é gravada), a linha decidida acha o plano pelo que o navegador guardou.
    render(<CartaoAprovacao a={aprovacao({ estado: 'aprovada' })} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} aoPedir={vi.fn()} />)
    expect(await screen.findByRole('region', { name: 'Resultado do plano de mudança' })).toBeTruthy()
    expect(screen.getByText('Tudo feito')).toBeTruthy()
  })
})

describe('depois de aprovar: andamento e resultado por item', () => {
  it('consulta a cada 2 s até terminar e mostra o que cada item fez', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T15:00:00Z'))
    const itens = (estados: string[]) => estados.map((e, i) => item(i + 1, { estado: e }))
    api.get
      .mockResolvedValueOnce({ data: plano({ estado: 'executando', itens: itens(['feito', 'executando', 'pendente', 'pendente']) }, 4) })
      .mockResolvedValueOnce({ data: plano({ estado: 'executando', itens: itens(['feito', 'feito', 'feito', 'executando']) }, 4) })
      .mockResolvedValue({ data: plano({ estado: 'executado_com_falhas', desfazerAte: '2027-01-16T15:00:00Z', itens: [item(1, { estado: 'feito' }), item(2, { estado: 'feito' }), item(3, { estado: 'feito' }), item(4, { estado: 'falhou', resultado: { mensagem: 'Já existe uma etiqueta com esse nome.', objetoId: null, desfazer: null } })] }, 4) })
    render(<AndamentoDoPlano id={ID} aoPedir={vi.fn()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Fazendo as mudanças')).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Andamento do plano' }).getAttribute('aria-valuenow')).toBe('1')
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('3')
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    expect(api.get).toHaveBeenCalledTimes(3)
    expect(screen.getByText('Feito, com falhas')).toBeTruthy()
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.getByText('3 feitos, 1 não feito')).toBeTruthy()
    expect(screen.getByText('Já existe uma etiqueta com esse nome.')).toBeTruthy()
    // Terminou: não consulta mais.
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(api.get).toHaveBeenCalledTimes(3)
  })

  it('três falhas seguidas param a consulta e mostram o erro, com "Tentar de novo"', async () => {
    vi.useFakeTimers()
    api.get.mockRejectedValue({ response: { status: 500, data: {} } })
    render(<AndamentoDoPlano id={ID} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000) })
    expect(api.get).toHaveBeenCalledTimes(3)
    expect(screen.getByRole('alert').textContent).toContain('Não consegui abrir o plano agora.')
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(api.get).toHaveBeenCalledTimes(3)
  })

  it('"Desfazer": o plano inteiro ou só os itens escolhidos, até o fim do prazo de 30 dias', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T15:00:00Z'))
    api.get.mockResolvedValue({ data: plano({ estado: 'executado', desfazerAte: '2027-01-16T15:00:00Z', itens: [item(1, { estado: 'feito' }), item(2, { estado: 'feito' })] }, 2) })
    const aoPedir = vi.fn()
    render(<AndamentoDoPlano id={ID} aoPedir={aoPedir} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByText(/Dá para desfazer até 16\/01 às 12h00\. Nada é apagado\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Desfazer só este: Criar etiqueta: Etiqueta 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer 1 item' }))
    expect(aoPedir).toHaveBeenCalledWith(pedidoDeDesfazer(ID, ['i-002']))
    expect((screen.getByRole('button', { name: 'Desfazer 1 item' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/A prévia do que sai, fica e volta aparece na conversa/)).toBeTruthy()
  })

  it('"Desfazer o plano" fica desligado enquanto há outro cartão aberto, e diz por quê', async () => {
    api.get.mockResolvedValue({ data: plano({ estado: 'executado', desfazerAte: '2027-01-16T15:00:00Z', itens: [item(1, { estado: 'feito' })] }, 1) })
    const aoPedir = vi.fn()
    render(<AndamentoDoPlano id={ID} aoPedir={aoPedir} bloqueado />)
    const botao = await screen.findByRole('button', { name: 'Desfazer o plano' }) as HTMLButtonElement
    expect(botao.disabled).toBe(true)
    expect(screen.getByText(/Decida o cartão aberto antes de pedir para desfazer/)).toBeTruthy()
    fireEvent.click(botao)
    expect(aoPedir).not.toHaveBeenCalled()
  })

  it('passou dos 30 dias: não oferece desfazer e diz até quando valia', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-02-01T15:00:00Z'))
    api.get.mockResolvedValue({ data: plano({ estado: 'executado', desfazerAte: '2027-01-16T15:00:00Z', itens: [item(1, { estado: 'feito' })] }, 1) })
    render(<AndamentoDoPlano id={ID} aoPedir={vi.fn()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.queryByRole('button', { name: /Desfazer/ })).toBeNull()
    expect(screen.getByText('O prazo para desfazer terminou em 16/01 às 12h00.')).toBeTruthy()
  })

  it('o resultado do desfazer: o que ficou por estar em uso, com o número de usos, e o que foi desfeito', async () => {
    api.get.mockResolvedValue({ data: plano({ estado: 'parcialmente_desfeito', itens: [
      item(1, { estado: 'desfeito', resultado: { mensagem: null, objetoId: null, desfazer: { estado: 'desfeito' } } }),
      item(2, { estado: 'feito', resultado: { mensagem: null, objetoId: null, desfazer: { estado: 'ficou', motivo: 'Em uso (3): fica.', usos: 3 } } }),
    ] }, 2) })
    render(<AndamentoDoPlano id={ID} />)
    await screen.findByText('Desfeito em parte')
    expect(screen.getByText(/Ficou como está/).textContent).toContain('Em uso (3): fica. · em uso (3)')
    expect(screen.getByText('1 feito, 1 desfeito')).toBeTruthy()
  })
})

describe('a prévia do desfazer', () => {
  const desfazer = lerPreviaDoDesfazer({
    itens: [
      { chave: 'i-001', titulo: 'Criar etiqueta', acao: 'sai', motivo: null, usos: 0, conflito: false, cadastro: 'Urgente' },
      { chave: 'i-002', titulo: 'Editar etiqueta', acao: 'volta', motivo: null, usos: 0, conflito: false, cadastro: 'Retorno' },
      { chave: 'i-003', titulo: 'Criar etiqueta', acao: 'fica', motivo: 'Em uso (12): fica.', usos: 12, conflito: false, cadastro: 'VIP' },
      { chave: 'i-004', titulo: 'Criar produto', acao: 'fica', motivo: 'Mudou depois do plano (outra pessoa ou outra ação): fica como está, a não ser que você escolha desfazer mesmo assim.', usos: 0, conflito: true, cadastro: 'Consulta' },
    ],
  })!

  it('separa o que sai, o que volta e o que fica (com os usos), e deixa escolher o "mesmo assim" dos conflitos', () => {
    const aoPreparar = vi.fn()
    render(<PreviaDoDesfazerNaTela d={desfazer} aoPreparar={aoPreparar} />)
    expect(screen.getByRole('heading', { name: /Sai de uso/ })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Volta ao que era/ })).toBeTruthy()
    expect(within(screen.getByRole('list', { name: 'Fica como está' })).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('Em uso (12): fica.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Preparar de novo/ })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Desfazer mesmo assim: Criar produto: Consulta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preparar de novo com este item' }))
    expect(aoPreparar).toHaveBeenCalledWith(['i-004'])
  })

  it('no cartão: "desfazer mesmo assim" pede ao Copiloto o preparo novo, com a chave do item', async () => {
    const aoDecidir = vi.fn(async () => {})
    const p: PreviaDaAcao = { ferramenta: 'preparar_desfazer_plano', titulo: 'Desfazer o plano de mudança', efeito: '1 cadastro criado sai de uso.', alvo: 'Configuração da empresa', campos: [], mudancas: [], texto: null, itens: { total: 4, amostra: [] }, semVolta: false, expiraEm: null, plano: { id: ID, versao: 3, acao: 'desfazer' }, desfazer: { itens: desfazer.itens } }
    render(<CartaoAprovacao a={{ acaoId: 'a2', seq: 3, nome: 'confirmar_acao', entrada: {}, risco: 'high', classe: 'comum', critica: true, contaminada: false, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null }} previa={{ fase: 'pronta', previas: [p], hash: 'h2', atualizada: false }} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    revisar()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Desfazer mesmo assim: Criar produto: Consulta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preparar de novo com este item' }))
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: false, motivo: expect.stringContaining(`itens i-004 do plano ${ID}`) })
  })
})

describe('o corpo da prévia como o backend o manda (plano e desfazer inteiros)', () => {
  const critica: AprovacaoNaTela = { acaoId: 'a9', seq: 4, nome: 'confirmar_acao', entrada: {}, risco: 'high', classe: 'comum', critica: true, contaminada: false, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null }
  const base = { titulo: 'Plano de mudança', efeito: 'Mudanças na configuração. Dá para desfazer por 30 dias.', alvo: 'Configuração da empresa', campos: [], mudancas: [], texto: null, semVolta: false, expiraEm: null }
  const corpo = (previa: Record<string, unknown>) => ({ previas: [{ ...base, ...previa }], completa: true, hash: 'h-do-backend' })
  const armado = async (nome: string) => {
    const b = await screen.findByRole('button', { name: nome }) as HTMLButtonElement
    await waitFor(() => expect(b.disabled).toBe(false), { timeout: 2_000 })
    return b
  }

  it('executar: o `plano {id, versao, acao}` atravessa a leitura, a lista inteira abre e a aprovação leva o hash', async () => {
    api.get.mockResolvedValue({ data: plano() })
    const previa = lerPreviaParaAprovar(corpo({ ferramenta: 'preparar_execucao_do_plano', itens: { total: 60, amostra: ['Criar etiqueta: Etiqueta 1'] }, plano: { id: ID, versao: 3, acao: 'executar' } }))
    expect(previa.fase).toBe('pronta')
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={critica} previa={previa} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    revisar()
    const lista = await screen.findByRole('list', { name: 'Todos os itens do plano' })
    expect(within(lista).getAllByRole('listitem')).toHaveLength(60)
    expect(api.get).toHaveBeenCalledWith(`/copiloto/planos/${ID}`)
    fireEvent.click(await armado('Confirmar'))
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h-do-backend' })
  })

  it('desfazer: o `desfazer {itens}` do backend (sem totais) chega ao cartão e a aprovação leva o hash', async () => {
    const previa = lerPreviaParaAprovar(corpo({
      ferramenta: 'preparar_desfazer_plano', itens: { total: 2, amostra: [] }, plano: { id: ID, versao: 3, acao: 'desfazer' },
      desfazer: { itens: [
        { chave: 'i-001', titulo: 'Criar etiqueta', acao: 'sai', motivo: null, usos: 0, conflito: false, cadastro: 'Urgente' },
        { chave: 'i-002', titulo: 'Editar etiqueta', acao: 'volta', motivo: null, usos: 0, conflito: false, cadastro: 'Retorno' },
      ] },
    }))
    expect(previa.fase).toBe('pronta')
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={critica} previa={previa} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    revisar()
    expect(within(screen.getByRole('list', { name: 'Sai de uso' })).getAllByRole('listitem')).toHaveLength(1)
    expect(within(screen.getByRole('list', { name: 'Volta ao que era' })).getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(await armado('Confirmar'))
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h-do-backend' })
  })

  it('executar sem `plano` na prévia (formato antigo): não confirma pela amostra', () => {
    const previa = lerPreviaParaAprovar(corpo({ ferramenta: 'preparar_execucao_do_plano', itens: { total: 60, amostra: ['Criar etiqueta: Etiqueta 1'] } }))
    render(<CartaoAprovacao a={critica} previa={previa} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
  })
})

describe('a trilha da conversa', () => {
  it('a aprovação leva o plano quando o gateway o sabe; evento torto não leva', () => {
    const e = aplicarEventos(estadoVazio(), [
      { seq: 1, tipo: 'turno', em: '', pedido: 'Crie as etiquetas' },
      { seq: 2, tipo: 'aprovacao', em: '', acaoId: 'a1', nome: 'confirmar_acao', critica: true, risco: 'high', entrada: {}, plano: { id: ID, versao: 3, acao: 'executar' } },
      { seq: 3, tipo: 'aprovacao', em: '', acaoId: 'a2', nome: 'confirmar_acao', critica: true, risco: 'high', entrada: {}, plano: { id: 'x', versao: 3, acao: 'executar' } },
    ])
    expect(e.turnos[0].aprovacoes[0].plano).toEqual({ id: ID, versao: 3, acao: 'executar' })
    expect(e.turnos[0].aprovacoes[1].plano).toBeUndefined()
  })
})

describe('o Desfazer na conversa', () => {
  const evs = (...extra: Array<Record<string, unknown>>) => aplicarEventos(estadoVazio(), [
    { seq: 1, tipo: 'turno', em: '', pedido: 'Crie as etiquetas' },
    { seq: 2, tipo: 'aprovacao', em: '', acaoId: 'a1', nome: 'confirmar_acao', critica: true, risco: 'high', entrada: {}, plano: { id: ID, versao: 3, acao: 'executar' } },
    { seq: 3, tipo: 'decidido', em: '', acaoId: 'a1', aprovada: true },
    ...extra.map((x, i) => ({ seq: 4 + i, em: '', ...x })),
  ] as never)
  const acoes = (extra: Record<string, unknown> = {}) => ({ decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, ...extra })
  beforeEach(() => { api.get.mockResolvedValue({ data: plano({ estado: 'executado', desfazerAte: '2099-01-16T15:00:00Z', itens: [item(1, { estado: 'feito' })] }, 1) }) })
  const botao = async () => {
    return await screen.findByRole('button', { name: 'Desfazer o plano' }) as HTMLButtonElement
  }

  it('o pedido vai ao Avançado (análise aprofundada), que tem a ferramenta de desfazer', async () => {
    const a = acoes()
    render(<MemoryRouter><Turno t={evs().turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={a} /></MemoryRouter>)
    fireEvent.click(await botao())
    expect(a.repetir).toHaveBeenCalledWith(pedidoDeDesfazer(ID, []), undefined, { avancado: true })
  })

  it('com outro cartão aberto na conversa, o botão fica desligado', async () => {
    render(<MemoryRouter><Turno t={evs().turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes({ cartaoAberto: true })} /></MemoryRouter>)
    expect((await botao()).disabled).toBe(true)
  })
})

describe('a lista sem edição', () => {
  it('no resultado, o item que não estava marcado diz isso', () => {
    const p = lerPlano(plano({ estado: 'executado', itens: [item(1, { marcado: false })] }, 1))!
    render(<ListaDoPlano plano={p} modo="resultado" />)
    expect(screen.getByText('Não estava marcado')).toBeTruthy()
  })
})
