// SCRUM-1384 — fila da Oryon. Critérios do card na tela: Resolvido só pela
// resposta à empresa (e nunca como padrão de um chamado aberto); nota interna
// pelo modo próprio; prioridade só com motivo; atalhos J/K/A/R; contadores que
// filtram; 409 recarrega o chamado. (O 403 da empresa e a nota que não vaza
// estão nos testes do backend e no roteiro da pilha.)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { showToast } from '@/hooks/useToast'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LayerProvider } from '@/contexts/LayerContext'
import { limparSessao } from '@/lib/limpezaDaSessao'
import { adminSupportApi } from '@/services/supportApi'
import type { ChamadoDaEquipe, ItemDaFila } from '@/types/support'
import { AdminSupportPage } from './AdminSupportPage'

vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }))
// `colunaCabe` (≥ 1280 px): a revisão de 01/12 testa a tela estreita.
const tela = vi.hoisted(() => ({ colunaCabe: true }))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => tela.colunaCabe }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'eu', role: 'oryon_support', firstName: 'Sueli' } }) }))
vi.mock('@/services/supportApi', () => ({
  adminSupportApi: {
    resumo: vi.fn(), listar: vi.fn(), obter: vi.fn(), atualizar: vi.fn(), anotar: vi.fn(), perguntar: vi.fn(), responder: vi.fn(),
    sugestoes: vi.fn(async () => ({ problemas: [], parecidos: [] })), evidencia: vi.fn(), baixarDossie: vi.fn(), baixarAnexo: vi.fn(),
    conversa: vi.fn(), liberarConversa: vi.fn(), abrirParaEmpresa: vi.fn(), encerrarOcorrencia: vi.fn(), calibracao: vi.fn(), definirConfiguracao: vi.fn(),
    encerrar: vi.fn(), lote: vi.fn(async (itens: Array<{ id: string }>) => ({ resultados: itens.map(({ id }) => ({ id, ok: true })) })),
    qualidade: vi.fn(async () => ({ periodo: '7d', nomeDoPeriodo: 'últimos 7 dias', fechado: false, avisoDaTaxaDeErro: '', periodos: [], empresas: [] })),
  },
}))
vi.mock('@/hooks/useToast', async (original) => ({ ...(await original<typeof import('@/hooks/useToast')>()), showToast: vi.fn() }))

const api = vi.mocked(adminSupportApi)

function item(id: string, numero: string, extra: Partial<ItemDaFila> = {}): ItemDaFila {
  return {
    id, numero, kind: 'sup', tenantId: 'ten-a', tenantNome: 'Clínica Serra', visivelParaEmpresa: true, origem: 'inbox', entrada: 'conversa',
    origemDoProblema: 'ia', origemNome: null, tipoDePedido: null, categoria: 'wrong_info', assunto: null, ondeAconteceu: null,
    descricao: 'A IA informou o valor errado.', status: 'triaged', prioridade: 'P1', prioridadeManual: false, responsavelId: null, responsavel: null,
    perguntaPendente: null, avaliacao: null, contatoNome: 'Maria', abertoPor: 'Ana', abertoEm: '2026-10-15T10:00:00Z',
    atualizadoEm: '2026-10-15T10:00:00Z', alteradoEm: '2026-10-15T10:00:00Z', primeiraRespostaEm: null, proximoPrazo: null, version: 3, ...extra,
  }
}
function chamado(i: ItemDaFila, extra: Partial<ChamadoDaEquipe> = {}): ChamadoDaEquipe {
  return {
    ...i, complemento: null, oQueSeriaCerto: null, camposExtras: [], fatos: { contatoViu: 'info_errada' }, conversasAfetadas: [],
    dadosDeTerceiros: false, desdeQuando: null, impacto: null, alcance: 'esta_conversa', resumoParaClinica: null, dependeDaClinica: null,
    contextoTecnico: null, conversationId: 'c1', mensagens: [], anexos: [], prioridadeDaRegra: 'P1', motivosDaPrioridade: ['Contato: recebeu a informação errada'],
    regraVersao: 'v3', relatores: 1, causaRaiz: null, problemaId: null, jiraRef: null, acessoAteEm: null,
    sla: {
      primeiraRespostaAte: null, triagemAte: null, contornoAte: null, solucaoAte: null, pausadoDesde: null, pausadoMinutos: 0,
      primeiraRespostaEm: null, triagemEm: null, contornoEm: null, solucaoEm: null, encerradoEm: null,
    },
    eventos: [{ id: 'e1', tipo: 'aberto', texto: 'Chamado aberto', corpo: null, autor: 'Ana', autorTipo: 'usuario', em: i.abertoEm, visivelParaEmpresa: true, dados: null }],
    ...extra,
  } as ChamadoDaEquipe
}

// Ids de verdade: a URL só aceita UUID em `?chamado=`.
const T1 = '13840000-0000-4000-8000-000000000001'
const T2 = '13840000-0000-4000-8000-000000000002'
const A = item(T1, 'SUP-0001')
const B = item(T2, 'SUP-0002', { tenantNome: 'Clínica Rio', prioridade: 'P2' })

function Tela({ rota = '/admin/support' }: { rota?: string }) {
  return (
    <MemoryRouter initialEntries={[rota]}>
      <LayerProvider><AdminSupportPage /></LayerProvider>
    </MemoryRouter>
  )
}

const detalhe = () => screen.getByRole('region', { name: /^Chamado (SUP|OCO)-/ })

beforeEach(() => {
  vi.clearAllMocks()
  tela.colunaCabe = true
  limparSessao() // rascunhos do campo único (módulo, por sessão)
  // jsdom não implementa scrollIntoView (o menu do campo rola até ele ao abrir).
  Element.prototype.scrollIntoView = vi.fn()
  api.resumo.mockResolvedValue({ contadores: { urgentes: 1, semResposta: 2, comCliente: 0, minha: 0, semDono: 2, todos: 2 }, empresas: [] })
  api.listar.mockResolvedValue({ itens: [A, B], proximoCursor: null })
  api.obter.mockImplementation(async (id: string) => chamado(id === T1 ? A : B))
})

describe('Fila da Oryon (SCRUM-1384)', () => {
  it('abre no primeiro da fila; as abas filtram a lista (ORY-137)', async () => {
    render(<Tela />)
    expect(await screen.findByRole('region', { name: 'Chamado SUP-0001' })).toBeInTheDocument()
    expect(api.listar).toHaveBeenCalledWith(expect.objectContaining({ fila: 'todos', situacao: 'abertos', limite: 30 }))
    fireEvent.click(screen.getByRole('tab', { name: /Urgentes/ }))
    await waitFor(() => expect(api.listar).toHaveBeenLastCalledWith(expect.objectContaining({ fila: 'todos', atalho: 'urgentes' })))
    fireEvent.click(screen.getByRole('tab', { name: 'Aguardando' }))
    await waitFor(() => expect(api.listar).toHaveBeenLastCalledWith(expect.objectContaining({ atalho: 'com_cliente' })))
    fireEvent.click(screen.getByRole('tab', { name: /Sem dono/ }))
    await waitFor(() => expect(api.listar).toHaveBeenLastCalledWith(expect.objectContaining({ fila: 'sem_dono' })))
  })

  it('o número do chamado acha em qualquer aba, situação, contador ou filtro; texto livre respeita os filtros', async () => {
    render(<Tela rota={`/admin/support?fila=minha&atalho=com_cliente&empresa=${T2}&sinais=1`} />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    const campo = screen.getByPlaceholderText('Buscar em todos os clientes')
    fireEvent.change(campo, { target: { value: 'SUP-0336' } })
    await waitFor(() => expect(api.listar).toHaveBeenLastCalledWith({ fila: 'todos', situacao: 'todos', soSinais: false, busca: 'SUP-0336', limite: 30 }))
    fireEvent.change(campo, { target: { value: 'sábado' } })
    await waitFor(() => expect(api.listar).toHaveBeenLastCalledWith(expect.objectContaining({
      fila: 'minha', atalho: 'com_cliente', situacao: 'abertos', empresa: T2, soSinais: true, busca: 'sábado',
    })))
  })

  it('compositor (ORY-141): responder resolve com a causa; sem causa, o menu de causas abre; manter aberto é a outra saída', async () => {
    api.responder.mockImplementation(async (_id, dto) => chamado(A, { status: dto.deixarComo }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    const campo = within(detalhe()).getByLabelText('Resposta à empresa')
    fireEvent.click(campo)
    fireEvent.change(campo, { target: { value: 'Corrigimos o cadastro do agente.' } })
    // Sem causa: "Enviar e resolver" abre o menu de causas em vez de enviar.
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Enviar e resolver' }))
    expect(api.responder).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Cadastro ou configuração do cliente' }))
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Enviar e resolver' }))
    await waitFor(() => expect(api.responder).toHaveBeenCalledWith(T1, expect.objectContaining({
      resumo: 'Corrigimos o cadastro do agente.', deixarComo: 'resolved', causaRaiz: 'config_or_data', version: 3,
    })))
    // Manter aberto: o chamado fica como está (triado não é status de resposta → investigando).
    const campo2 = within(detalhe()).getByLabelText('Resposta à empresa')
    fireEvent.click(campo2)
    fireEvent.change(campo2, { target: { value: 'Achamos a causa e seguimos investigando.' } })
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Outras formas de enviar' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Enviar e manter aberto/ }))
    await waitFor(() => expect(api.responder).toHaveBeenLastCalledWith(T1, expect.objectContaining({ deixarComo: 'investigating' })))
  })

  it('compositor (ORY-141): abre no clique, não no mousedown; Ctrl+Enter sem causa abre as causas; Esc recolhe e guarda o rascunho', async () => {
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    const campo = within(detalhe()).getByLabelText('Resposta à empresa')
    // O mousedown (e o foco que vem com ele) não muda o layout: nada surge embaixo do mouse.
    fireEvent.mouseDown(campo)
    fireEvent.focus(campo)
    expect(within(detalhe()).queryByRole('button', { name: /^Causa da resolução/ })).toBeNull()
    fireEvent.click(campo)
    expect(within(detalhe()).getByRole('button', { name: /^Causa da resolução/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Defeito técnico' })).toBeNull()
    fireEvent.change(campo, { target: { value: 'Ajustamos a regra do agente.' } })
    fireEvent.keyDown(campo, { key: 'Enter', ctrlKey: true })
    expect(await screen.findByRole('menuitem', { name: 'Defeito técnico' })).toBeInTheDocument()
    expect(api.responder).not.toHaveBeenCalled()
    fireEvent.keyDown(campo, { key: 'Escape' })
    await waitFor(() => expect(within(detalhe()).queryByRole('button', { name: 'Enviar e resolver' })).toBeNull())
    expect(within(detalhe()).getByLabelText('Resposta à empresa')).toHaveValue('Ajustamos a regra do agente.')
  })

  it('nota interna pelo modo próprio; a ocorrência interna tem Encerrar, Chamado para a empresa e Nota', async () => {
    api.anotar.mockResolvedValue(chamado(A))
    const { unmount } = render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Nota interna' }))
    fireEvent.change(screen.getByLabelText('Texto da nota interna'), { target: { value: 'Hipótese: cadastro desatualizado.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar nota' }))
    await waitFor(() => expect(api.anotar).toHaveBeenCalledWith(T1, 'Hipótese: cadastro desatualizado.'))
    unmount()
    api.obter.mockResolvedValue(chamado({ ...A, kind: 'oco', visivelParaEmpresa: false }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    expect(within(detalhe()).queryByRole('button', { name: 'Responder à empresa' })).toBeNull()
    expect(within(detalhe()).queryByRole('button', { name: 'Perguntar' })).toBeNull()
    expect(within(detalhe()).getByRole('button', { name: 'Encerrar ocorrência' })).toBeInTheDocument()
    expect(within(detalhe()).getByRole('button', { name: 'Abrir chamado para a empresa' })).toBeInTheDocument()
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Nota interna' }))
    expect(screen.getByLabelText('Texto da nota interna')).toBeInTheDocument()
  })

  it('pergunta esperando a empresa: não deixa mandar outra', async () => {
    api.obter.mockResolvedValue(chamado({ ...A, status: 'awaiting_client', perguntaPendente: 'Em que horário?' }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Perguntar' }))
    expect(screen.getByText(/Já existe uma pergunta esperando a empresa/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar pergunta' })).toBeNull()
  })

  it('prioridade só com motivo (5+ letras); vai com a versão da tela', async () => {
    api.atualizar.mockResolvedValue(chamado({ ...A, prioridade: 'P0', version: 4 }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(screen.getByRole('button', { name: 'Prioridade: P1 · Alta' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /P0 · Crítica/ }))
    const salvar = screen.getByRole('button', { name: 'Salvar' })
    expect(salvar).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motivo da mudança de prioridade'), { target: { value: 'Afeta a rede toda' } })
    fireEvent.click(salvar)
    await waitFor(() => expect(api.atualizar).toHaveBeenCalledWith(T1, 3, { prioridade: 'P0', motivo: 'Afeta a rede toda' }))
  })

  it('409 (alguém mexeu antes): recarrega o chamado', async () => {
    api.atualizar.mockRejectedValue({ response: { status: 409, data: { message: 'Alguém mudou este chamado agora há pouco.' } } })
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    const antes = api.obter.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Assumir (A)' }))
    await waitFor(() => expect(api.obter.mock.calls.length).toBeGreaterThan(antes))
  })

  it('conversa do cliente (1385): sem acesso pede motivo; aberta, mostra a conversa com as marcadas destacadas', async () => {
    api.conversa.mockRejectedValueOnce({ response: { status: 403 } })
    api.liberarConversa.mockResolvedValue(chamado(A, { acessoAteEm: '2026-10-16T10:00:00Z' }))
    api.conversa.mockResolvedValueOnce({
      conversationId: 'c1', contatoNome: 'Maria', ate: '2026-10-16T10:00:00Z',
      mensagens: [
        { id: 'm1', autor: 'contato', autorNome: null, texto: 'Quanto custa?', enviadaEm: '2026-10-15T10:00:00Z', tipo: 'text', marcada: false },
        { id: 'm2', autor: 'ia', autorNome: null, texto: 'R$ 50', enviadaEm: '2026-10-15T10:01:00Z', tipo: 'text', marcada: true },
      ],
    })
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(screen.getByRole('tab', { name: /Conversa do cliente/ }))
    const abrir = await screen.findByRole('button', { name: /Abrir conversa por 24 h/ })
    expect(abrir).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Conferir o contexto das respostas marcadas' } })
    fireEvent.click(abrir)
    await waitFor(() => expect(api.liberarConversa).toHaveBeenCalledWith(T1, 'Conferir o contexto das respostas marcadas'))
    expect(await screen.findByText(/Acesso de suporte ativo até/)).toBeInTheDocument()
    expect(screen.getByText('marcada no chamado')).toBeInTheDocument()
    expect(screen.getByText('Quanto custa?')).toBeInTheDocument()
  })

  it('atalhos: J/K navegam, A assume; dentro de um campo de texto não valem', async () => {
    api.atualizar.mockResolvedValue(chamado({ ...A, responsavelId: 'eu', responsavel: 'Sueli', version: 4 }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    act(() => { fireEvent.keyDown(window, { key: 'j' }) })
    expect(await screen.findByRole('region', { name: 'Chamado SUP-0002' })).toBeInTheDocument()
    act(() => { fireEvent.keyDown(window, { key: 'k' }) })
    expect(await screen.findByRole('region', { name: 'Chamado SUP-0001' })).toBeInTheDocument()
    fireEvent.click(within(detalhe()).getByLabelText('Resposta à empresa'))
    fireEvent.keyDown(screen.getByLabelText('Resposta à empresa'), { key: 'a' })
    expect(api.atualizar).not.toHaveBeenCalled()
    act(() => { fireEvent.keyDown(window, { key: 'a' }) })
    await waitFor(() => expect(api.atualizar).toHaveBeenCalledWith(T1, 3, { assumir: true }))
  })

  it('revisão do Portão 3: o que foi escrito durante o envio não se perde', async () => {
    let soltar: (c: ChamadoDaEquipe) => void = () => {}
    api.anotar.mockImplementation(() => new Promise((r) => { soltar = r }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Nota interna' }))
    const campo = screen.getByLabelText('Texto da nota interna')
    fireEvent.change(campo, { target: { value: 'Primeira hipótese.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar nota' }))
    // Enquanto a nota vai, a pessoa continua escrevendo.
    fireEvent.change(campo, { target: { value: 'Primeira hipótese. E mais um detalhe.' } })
    await act(async () => { soltar(chamado(A, { version: 4 })) })
    expect(screen.getByLabelText('Texto da nota interna')).toHaveValue('Primeira hipótese. E mais um detalhe.')
  })

  it('revisão do Portão 3: duas mudanças seguidas saem uma de cada vez, cada uma com a versão da anterior', async () => {
    api.atualizar
      .mockResolvedValueOnce(chamado({ ...A, version: 4 }, { jiraRef: 'SCRUM-9' }))
      .mockResolvedValueOnce(chamado({ ...A, version: 5 }, { jiraRef: 'SCRUM-9', responsavelId: 'eu', responsavel: 'Sueli' }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    const jira = screen.getByLabelText('Card no Jira')
    fireEvent.change(jira, { target: { value: 'SCRUM-9' } })
    fireEvent.blur(jira)
    fireEvent.change(screen.getByLabelText('Card no Jira'), { target: { value: 'SCRUM-9' } })
    // A segunda mudança é disparada antes de a primeira voltar.
    fireEvent.click(screen.getByRole('button', { name: 'Assumir (A)' }))
    await waitFor(() => expect(api.atualizar).toHaveBeenCalledTimes(2))
    expect(api.atualizar.mock.calls[0]).toEqual([T1, 3, { jiraRef: 'SCRUM-9' }])
    expect(api.atualizar.mock.calls[1]).toEqual([T1, 4, { assumir: true }])
  })
  it('ocorrência interna (1389): abrir o chamado da empresa pelo compositor leva a ele', async () => {
    const OCO = item(T1, 'OCO-0007', { kind: 'oco', visivelParaEmpresa: false })
    const SUP = '13890000-0000-4000-8000-000000000099'
    api.listar.mockResolvedValue({ itens: [OCO], proximoCursor: null })
    api.obter.mockImplementation(async (id: string) => (id === SUP
      ? chamado(item(SUP, 'SUP-0042'), { ocorrencia: { id: T1, numero: 'OCO-0007' } })
      : chamado(OCO, { chamadoDaEmpresa: null })))
    api.abrirParaEmpresa.mockResolvedValue(chamado(item(SUP, 'SUP-0042'), { ocorrencia: { id: T1, numero: 'OCO-0007' } }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado OCO-0007' })
    expect(screen.getByText('a empresa não vê')).toBeInTheDocument()
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Abrir chamado para a empresa' }))
    const abrir = screen.getByRole('button', { name: 'Abrir chamado' })
    expect(abrir).toBeDisabled()
    fireEvent.change(screen.getByLabelText('O que a empresa vai ler'), { target: { value: 'Notamos respostas erradas da IA; já estamos corrigindo.' } })
    fireEvent.click(abrir)
    await waitFor(() => expect(api.abrirParaEmpresa).toHaveBeenCalledWith(T1, 'Notamos respostas erradas da IA; já estamos corrigindo.', 3))
    // Vai para o chamado novo, que mostra de onde veio.
    expect(await screen.findByRole('region', { name: 'Chamado SUP-0042' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'OCO-0007' })).toBeInTheDocument()
  })

  it('ocorrência interna (1389): encerrar pelo compositor, com motivo', async () => {
    const OCO = item(T1, 'OCO-0008', { kind: 'oco', visivelParaEmpresa: false })
    api.listar.mockResolvedValue({ itens: [OCO], proximoCursor: null })
    api.obter.mockResolvedValue(chamado(OCO, { chamadoDaEmpresa: null }))
    api.encerrarOcorrencia.mockResolvedValue(chamado({ ...OCO, status: 'closed', version: 4 }, { chamadoDaEmpresa: null }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado OCO-0008' })
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Encerrar ocorrência' }))
    fireEvent.change(screen.getByLabelText('Motivo do encerramento'), { target: { value: 'Falso positivo' } })
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Encerrar com este motivo' }))
    await waitFor(() => expect(api.encerrarOcorrencia).toHaveBeenCalledWith(T1, 'Falso positivo', 3))
    await waitFor(() => expect(within(detalhe()).queryByRole('button', { name: 'Encerrar ocorrência' })).toBeNull())
  })
})

describe('Problema na fila (SCRUM-1387)', () => {
  it('chamado num problema: causa e Jira são os do problema (os do chamado saem de cena); sem problema, os do chamado', async () => {
    const P = {
      id: 'p7', numero: 'PRB-0007', titulo: 'Valor sem confirmação', status: 'investigando' as const, nomeDoStatus: 'Investigando',
      causaRaiz: 'generative_residual' as const, jiraRef: 'SCRUM-1400', chamados: 3, empresas: 2, temFixture: false,
    }
    api.obter.mockImplementation(async (id: string) => (id === T1 ? chamado(A, { problemaId: 'p7', problema: P }) : chamado(B)))
    render(<Tela rota={`/admin/support?chamado=${T1}`} />)
    const problema = await screen.findByRole('region', { name: 'Problema PRB-0007' })
    expect(problema).toHaveTextContent('3 chamados em 2 empresas')
    expect(within(problema).getByRole('button', { name: 'Causa do problema: Erro residual da IA' })).toBeInTheDocument()
    expect(within(problema).getByLabelText('Card do Jira do problema')).toHaveValue('SCRUM-1400')
    expect(screen.queryByLabelText('Card no Jira')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Causa: / })).toBeNull()
  })
})

describe('Calibração na fila (SCRUM-1392)', () => {
  it('as propriedades do chamado mostram quanto o relato da empresa se confirma (só a equipe)', async () => {
    api.obter.mockImplementation(async (id: string) => (id === T1
      ? chamado(A, { calibracao: { triados: 10, confirmados: 3, taxa: 30, situacao: 'inflado', janelaDias: 90, ajusteLigado: false } })
      : chamado(B)))
    render(<Tela rota={`/admin/support?chamado=${T1}`} />)
    expect(await screen.findByText(/30% confirmados \(3 de 10 · 90 dias\) · relato inflado/)).toBeInTheDocument()
  })
})

describe('Fila enxuta (ORY-132): lote, Resolver ▾, Desfazer e avanço', () => {
  const OCO1 = '13840000-0000-4000-8000-000000000011'
  const OCO2 = '13840000-0000-4000-8000-000000000012'
  const OCO3 = '13840000-0000-4000-8000-000000000013'
  const oco = (id: string, numero: string) => item(id, numero, { kind: 'oco', visivelParaEmpresa: false, origem: 'sinal_automatico', entrada: null, prioridade: 'P2' })
  const acaoDoAviso = () => {
    const chamadas = vi.mocked(showToast).mock.calls
    return chamadas[chamadas.length - 1][2]!
  }
  const lista = () => screen.getByRole('complementary', { name: 'Fila' })
  const barra = () => screen.getByRole('toolbar', { name: 'Ações em lote' })

  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
  afterEach(() => { vi.useRealTimers() })

  it('o tipo aparece na lista sem abrir: a OCO tem o ícone "Interno"', async () => {
    api.listar.mockResolvedValue({ itens: [A, oco(OCO1, 'OCO-0001')], proximoCursor: null })
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    expect(within(lista()).getAllByText('Interno')).toHaveLength(1)
    expect(within(lista()).getAllByText('Conversa')).toHaveLength(1)
  })

  it('resolve pela causa: some na hora, avança, e só envia depois de 6 s, com o texto vazio', async () => {
    api.responder.mockImplementation(async (id) => chamado(id === T1 ? A : B, { status: 'resolved' }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar SUP-0001' }))
    expect(barra()).toHaveTextContent('1 selecionado')
    fireEvent.click(within(barra()).getByRole('button', { name: /Resolver/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Corrigido/ }))
    await waitFor(() => expect(within(lista()).queryByText('SUP-0001')).not.toBeInTheDocument())
    expect(await screen.findByRole('region', { name: 'Chamado SUP-0002' })).toBeInTheDocument()
    expect(api.responder).not.toHaveBeenCalled()
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith('SUP-0001 resolvido · Corrigido', 'success', expect.objectContaining({ label: 'Desfazer' }), 6000)
    await vi.advanceTimersByTimeAsync(6000)
    await waitFor(() => expect(api.responder).toHaveBeenCalledWith(T1, {
      resumo: '', dependeDaClinica: null, deixarComo: 'resolved', version: 3, causaRaiz: 'technical_defect',
    }))
  })

  it('"Desfazer" dentro de 6 s cancela o envio e o chamado volta para a fila', async () => {
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar SUP-0002' }))
    fireEvent.click(within(barra()).getByRole('button', { name: /Resolver/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Não reproduzido/ }))
    await waitFor(() => expect(within(lista()).queryByText('SUP-0002')).not.toBeInTheDocument())
    act(() => acaoDoAviso().onClick())
    expect(await within(lista()).findByText('SUP-0002')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(7000)
    expect(api.responder).not.toHaveBeenCalled()
  })

  it('3 OCOs se encerram num lote só (uma chamada, ORY-131 E), com o motivo pronto; tipos misturados não fecham juntos', async () => {
    api.listar.mockResolvedValue({ itens: [A, oco(OCO1, 'OCO-0001'), oco(OCO2, 'OCO-0002'), oco(OCO3, 'OCO-0003')], proximoCursor: null })
    api.obter.mockImplementation(async (id: string) => (id === T1 ? chamado(A) : chamado(oco(id, 'OCO'))))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar SUP-0001' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar OCO-0001' }))
    expect(barra()).toHaveTextContent('tipos misturados')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar SUP-0001' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar OCO-0002' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar OCO-0003' }))
    fireEvent.click(within(barra()).getByRole('button', { name: /Encerrar/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Feriado ou fim de semana/ }))
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith('3 ocorrências encerradas · Feriado ou fim de semana', 'success', expect.anything(), 6000)
    await vi.advanceTimersByTimeAsync(6000)
    await waitFor(() => expect(api.lote).toHaveBeenCalledTimes(1))
    // Cada item leva a versão que estava na fila no clique (revisão de 01/12).
    expect(api.lote).toHaveBeenCalledWith(
      [{ id: OCO1, version: 3 }, { id: OCO2, version: 3 }, { id: OCO3, version: 3 }],
      { tipo: 'encerrar_ocorrencia', motivo: expect.stringContaining('feriado ou fim de semana') },
    )
    expect(api.encerrarOcorrencia).not.toHaveBeenCalled()
  })

  it('resolver o último aberto mostra "Fila limpa"', async () => {
    api.listar.mockResolvedValue({ itens: [A], proximoCursor: null })
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar SUP-0001' }))
    fireEvent.click(within(barra()).getByRole('button', { name: /Resolver/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Corrigido/ }))
    expect((await screen.findAllByText('Fila limpa')).length).toBeGreaterThan(0)
  })

  it('assumir em lote assume cada um com a versão do item da fila (sem reler) e limpa a seleção', async () => {
    api.listar.mockResolvedValue({ itens: [A, { ...B, version: 8 }], proximoCursor: null })
    api.atualizar.mockImplementation(async (id) => chamado(id === T1 ? A : B, { responsavelId: 'eu' }))
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar SUP-0001' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar SUP-0002' }))
    const leituras = api.obter.mock.calls.length
    fireEvent.click(within(barra()).getByRole('button', { name: 'Assumir' }))
    await waitFor(() => expect(api.atualizar).toHaveBeenCalledTimes(2))
    expect(api.atualizar).toHaveBeenCalledWith(T1, 3, { assumir: true })
    expect(api.atualizar).toHaveBeenCalledWith(T2, 8, { assumir: true })
    expect(api.obter.mock.calls.slice(leituras).filter(([id]) => id === T2)).toEqual([])
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Ações em lote' })).not.toBeInTheDocument())
  })
})

describe('Tela do chamado (ORY-133)', () => {
  it('o histórico começa pelo cartão de abertura rotulado; automáticos agrupados em "+N"', async () => {
    api.obter.mockImplementation(async (id: string) => chamado(id === T1 ? A : B, {
      oQueSeriaCerto: 'Informar R$ 50.', complemento: 'Aconteceu duas vezes hoje.', desdeQuando: 'hoje',
      eventos: [
        { id: 'e1', tipo: 'aberto', texto: 'Chamado aberto', corpo: null, autor: 'Ana', autorTipo: 'usuario', em: A.abertoEm, visivelParaEmpresa: true, dados: null },
        { id: 'e2', tipo: 'evidencia', texto: 'Evidência coletada', corpo: null, autor: 'Sistema', autorTipo: 'sistema', em: A.abertoEm, visivelParaEmpresa: false, dados: null },
        { id: 'e3', tipo: 'acesso', texto: 'Acesso à evidência', corpo: null, autor: 'Sueli', autorTipo: 'equipe', em: A.abertoEm, visivelParaEmpresa: false, dados: null },
        { id: 'e4', tipo: 'nota', texto: 'Nota interna', corpo: 'Hipótese: cadastro.', autor: 'Sueli', autorTipo: 'equipe', em: A.abertoEm, visivelParaEmpresa: false, dados: null },
      ],
    }))
    render(<Tela />)
    const abertura = await screen.findByRole('article', { name: 'Abertura do chamado' })
    expect(within(abertura).getByRole('region', { name: 'Relato do cliente' })).toHaveTextContent('A IA informou o valor errado.')
    expect(within(abertura).getByRole('region', { name: 'Relato do cliente' })).toHaveTextContent('Mais detalhes: Aconteceu duas vezes hoje.')
    expect(within(abertura).getByRole('region', { name: 'O que deveria acontecer' })).toHaveTextContent('Informar R$ 50.')
    const impacto = within(abertura).getByRole('region', { name: 'Impacto informado pelo cliente' })
    expect(impacto).toHaveTextContent('O que o contato viu')
    expect(impacto).toHaveTextContent('Recebeu a informação errada')
    expect(impacto).toHaveTextContent('Desde quando')
    expect(within(abertura).getByRole('region', { name: 'Classificação' })).toHaveTextContent('Origem:Agente IA')
    // O que alguém escreveu aparece; os 2 automáticos ficam em "+2".
    expect(screen.getByText('Hipótese: cadastro.')).toBeInTheDocument()
    expect(screen.queryByText(/evidência coletada/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '+2 eventos automáticos' }))
    expect(screen.getByText(/evidência coletada/)).toBeInTheDocument()
  })

  it('o painel tem o bloco de estado com Assumir e Resolver ▾; resolver pelo painel avança para o próximo', async () => {
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    const estado = screen.getByRole('group', { name: 'Estado do chamado' })
    expect(within(estado).getByRole('button', { name: 'Assumir (A)' })).toBeInTheDocument()
    fireEvent.click(within(estado).getByRole('button', { name: /Resolver/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Erro pontual da IA/ }))
    expect(await screen.findByRole('region', { name: 'Chamado SUP-0002' })).toBeInTheDocument()
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith('SUP-0001 resolvido · Erro pontual da IA', 'success', expect.anything(), 6000)
  })

  it('"Escrever a resposta…" do Resolver ▾ abre o compositor em Responder', async () => {
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(within(screen.getByRole('group', { name: 'Estado do chamado' })).getByRole('button', { name: /Resolver/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Escrever a resposta…' }))
    expect(await within(detalhe()).findByRole('button', { name: 'Enviar e resolver' })).toBeInTheDocument()
  })

  it('esconder o painel leva a situação, P0/P1 e o prazo para a barra', async () => {
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    expect(screen.getByRole('complementary', { name: 'Propriedades do chamado' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Esconder as propriedades' }))
    expect(screen.queryByRole('complementary', { name: 'Propriedades do chamado' })).toBeNull()
    const barra = within(detalhe()).getByRole('banner')
    expect(barra).toHaveTextContent('Triado')
    expect(barra).toHaveTextContent('P1')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar as propriedades' }))
  })

  // Revisão de 01/12: abaixo de 1280 px o painel de 272 px esmagava a conversa (no celular sobravam ~100 px).
  it('estreito (< 1280 px): as propriedades abrem numa gaveta por cima, nunca numa coluna ao lado; Esc fecha', async () => {
    tela.colunaCabe = false
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    expect(screen.queryByRole('complementary', { name: 'Propriedades do chamado' })).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Propriedades do chamado' })).toBeNull()
    const mostrar = screen.getByRole('button', { name: 'Mostrar as propriedades' })
    expect(mostrar).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(mostrar)
    const gaveta = await screen.findByRole('dialog', { name: 'Propriedades do chamado' })
    expect(within(detalhe()).queryByRole('dialog')).toBeNull() // por cima (portal), fora da coluna do chamado
    expect(screen.queryByRole('complementary', { name: 'Propriedades do chamado' })).toBeNull()
    // A ação continua ao alcance: Assumir e Resolver ▾ na gaveta.
    const estado = within(gaveta).getByRole('group', { name: 'Estado do chamado' })
    expect(within(estado).getByRole('button', { name: 'Assumir (A)' })).toBeInTheDocument()
    await waitFor(() => expect(within(gaveta).getByRole('button', { name: 'Fechar as propriedades' })).toHaveFocus())
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Propriedades do chamado' })).toBeNull())
  })

  it('estreito: resolver pela gaveta fecha a gaveta e avança para o próximo', async () => {
    tela.colunaCabe = false
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar as propriedades' }))
    const gaveta = await screen.findByRole('dialog', { name: 'Propriedades do chamado' })
    fireEvent.click(within(within(gaveta).getByRole('group', { name: 'Estado do chamado' })).getByRole('button', { name: /Resolver/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Erro pontual da IA/ }))
    expect(await screen.findByRole('region', { name: 'Chamado SUP-0002' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Propriedades do chamado' })).toBeNull())
  })

  // Revisão de 01/12: abrir a OCO gravava "viu a evidência" sem ninguém pedir.
  it('abrir uma ocorrência de pico não lê a evidência; só o clique em "Ver os motivos do pico" lê, uma vez', async () => {
    const OCO = item(T1, 'OCO-0009', { kind: 'oco', visivelParaEmpresa: false, origem: 'sinal_automatico', entrada: null })
    api.listar.mockResolvedValue({ itens: [OCO], proximoCursor: null })
    api.obter.mockResolvedValue(chamado(OCO, { conversationId: null, motivosDaPrioridade: ['padrão automático: pico da IA acima da média dos 7 dias anteriores'] }))
    api.evidencia.mockResolvedValue({ chamado: { id: T1 }, replayHabilitado: false, evidencias: [] } as never)
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado OCO-0009' })
    expect(api.evidencia).not.toHaveBeenCalled()
    fireEvent.click(within(detalhe()).getByRole('button', { name: 'Ver os motivos do pico' }))
    expect(await within(detalhe()).findByText(/não traz os motivos agrupados/)).toBeInTheDocument()
    expect(api.evidencia).toHaveBeenCalledTimes(1)
  })
})

describe('Páginas do suporte (ORY-136)', () => {
  it('Fila · Qualidade · Calibração são páginas no topo, não janelas; o atalho da empresa leva à Qualidade', async () => {
    render(<Tela />)
    await screen.findByRole('region', { name: 'Chamado SUP-0001' })
    const nav = screen.getByRole('navigation', { name: 'Páginas do suporte' })
    expect(within(nav).getByRole('button', { name: 'Fila' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Propriedades do chamado' })).getByRole('button', { name: 'Qualidade de Clínica Serra' }))
    expect(await screen.findByRole('heading', { name: 'Qualidade por empresa' })).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: 'Qualidade' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('dialog')).toBeNull()
    // Na Qualidade, os atalhos da fila não valem.
    act(() => { fireEvent.keyDown(window, { key: 'j' }) })
    fireEvent.click(within(nav).getByRole('button', { name: 'Fila' }))
    expect(await screen.findByRole('region', { name: 'Chamado SUP-0001' })).toBeVisible()
  })
})
