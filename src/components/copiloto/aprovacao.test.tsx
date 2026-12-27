import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { copilotoApi, type PreviaDaAcao } from './api'
import { CartaoAprovacao, ESPERA_PARA_APROVAR_MS, RevisaoEmLote } from './CartaoAprovacao'
import { Conversa } from './Conversa'
import { aplicarEventos, estadoVazio, type AprovacaoNaTela } from './estado'
import { gatewayFalso, type Resposta } from './gatewayFalso'
import { revisar, revisarQuandoDer } from './revisarNosTestes'
import { lerPreviaParaAprovar, RELEITURA_COM_CARTAO_ABERTO_MS, usePrevias, type EstadoDaPrevia } from './previas'

/**
 * FER-1 e FEC-2, contrato da onda 1, §4: o cartão mostra a prévia que o servidor montou, inteira. Sem
 * prévia completa não há botão de aprovar, aprovar leva o hash dela e o código interno nunca aparece.
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const CODIGO = 'ocf.k1.eyJ2IjoxLCJ0aWQiOiJ0In0.c2VncmVkbw'
const previa = (extra: Partial<PreviaDaAcao> = {}): PreviaDaAcao => ({
  ferramenta: 'preparar_envio_de_texto', titulo: 'Enviar mensagem para Ana F.', efeito: 'A mensagem sai agora pelo WhatsApp.', alvo: 'Ana F. · (24) 9****-1234',
  campos: [{ rotulo: 'Linha', valor: 'Petrópolis' }], mudancas: [], texto: null, itens: null, semVolta: false, expiraEm: null, ...extra,
})
const pronta = (previas: PreviaDaAcao[], extra: Partial<Extract<EstadoDaPrevia, { fase: 'pronta' }>> = {}): EstadoDaPrevia => ({ fase: 'pronta', previas, hash: 'h1', atualizada: false, ...extra })
const critica = (extra: Partial<AprovacaoNaTela> = {}): AprovacaoNaTela => ({
  acaoId: 'a1', seq: 2, nome: 'confirmar_acao', entrada: { acao: 'Enviar mensagem para Ana F.' }, risco: 'critical', classe: 'paciente', critica: true, contaminada: false, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null, ...extra,
})
const botao = (nome: string | RegExp) => screen.queryByRole('button', { name: nome })
/** O botão de aprovar só vale um instante depois de a prévia aparecer (com relógio falso). */
const armar = () => act(() => { vi.advanceTimersByTime(ESPERA_PARA_APROVAR_MS) })
/** Na conversa, com relógio de verdade: espera o botão ficar habilitado. */
const armado = async (nome: string) => {
  const b = await screen.findByRole('button', { name: nome }) as HTMLButtonElement
  await waitFor(() => expect(b.disabled).toBe(false), { timeout: 2_000 })
  return b
}

describe('o código interno de confirmação', () => {
  it('não entra no estado da tela, nem em conversa antiga que ainda o traz na trilha', () => {
    const e = aplicarEventos(estadoVazio(), [
      { seq: 1, tipo: 'turno', em: '', pedido: 'Responda a Ana' },
      { seq: 2, tipo: 'aprovacao', em: '', acaoId: 'a1', nome: 'confirmar_acao', critica: true, risco: 'critical', entrada: { token: CODIGO, acao: `Enviar (${CODIGO})`, outras: [{ token: CODIGO, acao: 'Enviar para Bia' }] } },
    ])
    expect(JSON.stringify(e)).not.toContain('ocf.')
    expect(e.turnos[0].aprovacoes[0].entrada.outras).toEqual([{ acao: 'Enviar para Bia' }])
  })
})

describe('o cartão de aprovação', () => {
  it('mostra título, efeito, alvo, campos, antes e depois, o texto inteiro e que não tem volta; confirma com o hash', () => {
    const mensagem = `${'Olá, Ana. '.repeat(120)}Fim da mensagem.`
    vi.useFakeTimers()
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={critica()} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} previa={pronta([previa({
      texto: mensagem, semVolta: true, expiraEm: '2026-12-06T17:30:00Z',
      mudancas: [{ rotulo: 'Etapa', antes: 'Contato', depois: 'Retorno' }, { rotulo: 'Responsável', antes: null, depois: 'Carla' }],
    })])} />)
    const cartao = screen.getByRole('region', { name: 'Confirmação: Enviar mensagem para Ana F.' })
    expect(within(cartao).getByRole('heading', { name: 'Enviar mensagem para Ana F.' })).toBeTruthy()
    for (const t of ['A mensagem sai agora pelo WhatsApp.', 'Vale até 14h30']) expect(cartao.textContent).toContain(t)
    // No cartão só se recusa ou se revisa: a mensagem que sai para o paciente nunca se aprova sem a folha.
    armar()
    expect(within(cartao).getAllByRole('button').map((b) => b.textContent)).toEqual(['Recusar', 'Revisar e enviar'])
    const folha = revisar()
    for (const t of ['A mensagem sai agora pelo WhatsApp.', 'Ana F. · (24) 9****-1234', 'Petrópolis', 'Contato', 'Retorno', 'vazio', 'Carla', 'Não dá para desfazer depois.', 'crítico']) expect(folha.textContent).toContain(t)
    expect(screen.getByText(/Fim da mensagem\./).textContent).toBe(mensagem)
    armar()
    fireEvent.click(within(folha).getByRole('button', { name: 'Enviar' }))
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h1' })
  })

  it('lote de 50: mostra as 50 ações, uma a uma, e o botão diz quantas', () => {
    const cinquenta = Array.from({ length: 50 }, (_, i) => previa({ titulo: `Enviar mensagem para Pessoa ${i + 1}`, alvo: `Pessoa ${i + 1}`, texto: `Texto só da pessoa ${i + 1}.` }))
    render(<CartaoAprovacao a={critica()} previa={pronta(cinquenta)} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '50 ações para confirmar' })).toBeTruthy()
    revisar()
    const itens = within(screen.getByRole('list', { name: 'Ações' })).getAllByRole('listitem')
    expect(itens).toHaveLength(50)
    expect(itens[49].textContent).toContain('Texto só da pessoa 50.')
    expect(botao('Confirmar as 50')).toBeTruthy()
  })

  it('rótulo longo (o nome do campo vem do modelo) vai em cima do valor, para o valor não sair do cartão', () => {
    const longo = 'Instrução importante para todos os atendimentos da clínica a partir de hoje '.repeat(3)
    render(<CartaoAprovacao a={critica({ critica: false })} previa={pronta([previa({ campos: [{ rotulo: longo, valor: 'Só Pix' }], mudancas: [{ rotulo: longo, antes: 'R$ 200', depois: 'R$ 20' }] })])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    revisar()
    const linhas = screen.getAllByText(longo.trim(), { normalizer: (t) => t.trim() }).map((dt) => dt.closest('.c5-det'))
    expect(linhas).toHaveLength(2)
    for (const l of linhas) expect(l?.classList.contains('c5-det-longo')).toBe(true)
    expect(screen.getByText('Em quem ou em quê').closest('.c5-det')?.classList.contains('c5-det-longo')).toBe(false)
  })

  it('cada valor do servidor fica isolado na direção do texto: um caractere invisível não inverte "antes → depois"', () => {
    const virado = 'R$ 200\u202E'
    render(<CartaoAprovacao a={critica({ critica: false })} previa={pronta([previa({
      titulo: 'Mudar o preço\u202E', mudancas: [{ rotulo: 'Preço\u202E', antes: virado, depois: 'R$ 20' }], itens: { total: 5, amostra: ['Ana\u202E', 'Bia'] },
    })])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    revisar()
    const isolados = [...document.body.querySelectorAll('bdi')].map((b) => b.textContent)
    for (const t of ['Mudar o preço\u202E', 'Preço\u202E', virado, 'R$ 20', 'Ana\u202E', 'Bia', 'Ana F. · (24) 9****-1234', 'Petrópolis']) expect(isolados).toContain(t)
  })

  it('texto longo: "Antes" e "Depois" ficam fora da moldura do valor, e um valor que imita o rótulo fica dentro dela', () => {
    const imita = 'Texto antigo\nDepois\nTexto inofensivo'
    render(<CartaoAprovacao a={critica({ critica: false })} previa={pronta([previa({ mudancas: [{ rotulo: 'Instruções', antes: imita, depois: 'Texto novo de verdade' }] })])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    revisar()
    const antes = screen.getByText((_, el) => el?.textContent === imita && el.tagName === 'BDI')
    expect(antes.classList.contains('c5-moldura')).toBe(true)
    const rotulos = screen.getAllByText(/^(Antes|Depois)$/, { selector: 'small' })
    expect(rotulos).toHaveLength(2)
    for (const r of rotulos) expect(r.closest('.c5-moldura')).toBeNull()
  })

  it('ação em vários: diz o total e quantos não aparecem na amostra', () => {
    render(<CartaoAprovacao a={critica({ critica: false, nome: 'etiquetar_varios' })} previa={pronta([previa({ itens: { total: 24, amostra: ['Ana F.', 'Bia S.'] } })])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    revisar()
    const t = document.body.textContent
    expect(t).toContain('24 ao todo')
    expect(t).toContain('Ana F., Bia S. e mais 22')
    expect(botao('Enviar para 24')).toBeTruthy()
  })

  it.each<[string, EstadoDaPrevia | undefined]>([
    ['ainda sem prévia', undefined],
    ['carregando', { fase: 'carregando' }],
    ['falhou', { fase: 'erro' }],
    ['vencida', { fase: 'incompleta', previas: [previa()], vencida: true }],
    ['incompleta', { fase: 'incompleta', previas: [], vencida: false }],
  ])('%s: não há botão de aprovar, e recusar continua possível', (_nome, p) => {
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={critica()} previa={p} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    expect(botao(/Confirmar|Aprovar|Enviar/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: false })
  })

  it('falhou ao buscar: explica e busca de novo', () => {
    const aoBuscarPrevia = vi.fn()
    render(<CartaoAprovacao a={critica()} previa={{ fase: 'erro' }} aoBuscarPrevia={aoBuscarPrevia} aoDecidir={vi.fn()} />)
    expect(screen.getByRole('alert').textContent).toContain('Não consegui buscar os detalhes desta ação')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(aoBuscarPrevia).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(screen.getByRole('region'))
  })

  it('o botão de aprovar só vale um instante depois de a prévia aparecer; prévia nova desliga de novo', () => {
    vi.useFakeTimers()
    const aoDecidir = vi.fn(async () => {})
    const { rerender } = render(<CartaoAprovacao a={critica()} previa={pronta([previa()])} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    // O tempo com o cartão à vista não conta: vale o da folha aberta.
    armar()
    revisar()
    const confirmar = () => screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement
    expect(confirmar().disabled).toBe(true)
    fireEvent.click(confirmar())
    expect(aoDecidir).not.toHaveBeenCalled()
    armar()
    expect(confirmar().disabled).toBe(false)
    // previa_necessaria: a prévia de agora chega com outro hash, no mesmo lugar do botão.
    rerender(<CartaoAprovacao a={critica()} previa={pronta([previa({ texto: 'Texto novo' })], { hash: 'h2', atualizada: true })} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    expect(confirmar().disabled).toBe(true)
    fireEvent.click(confirmar())
    expect(aoDecidir).not.toHaveBeenCalled()
    armar()
    fireEvent.click(confirmar())
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h2' })
  })

  it('vencida: pede para preparar de novo, que volta ao Copiloto como recusa com o motivo', () => {
    const aoDecidir = vi.fn<(d: { aprovar: boolean; motivo?: string }) => Promise<void>>(async () => {})
    render(<CartaoAprovacao a={critica()} previa={{ fase: 'incompleta', previas: [previa()], vencida: true }} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    expect(screen.getByRole('alert').textContent).toContain('O prazo desta ação venceu')
    fireEvent.click(screen.getByRole('button', { name: 'Preparar de novo' }))
    expect(aoDecidir.mock.calls[0][0]).toMatchObject({ aprovar: false, motivo: expect.stringMatching(/prepare a mesma ação de novo/i) })
  })

  it('depois de decidida: a linha abre a prévia que a pessoa viu', () => {
    render(<CartaoAprovacao a={critica({ estado: 'aprovada' })} previa={pronta([previa({ texto: 'Olá, Ana.' })])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(document.body.textContent).toContain('Aprovada · Enviar mensagem para Ana F.')
    fireEvent.click(screen.getByRole('button', { name: 'Ver' }))
    expect(screen.getByText('Olá, Ana.')).toBeTruthy()
    expect(botao(/Confirmar|Recusar/)).toBeNull()
  })

  it('decidida em conversa reaberta (a prévia não é gravada): mostra todas as ações registradas, sem cortar', () => {
    const longa = `Enviar ${'x'.repeat(600)} fim`
    render(<CartaoAprovacao a={critica({ estado: 'aprovada', entrada: { acao: longa, outras: Array.from({ length: 9 }, (_, i) => ({ acao: `Enviar para Pessoa ${i + 2}` })) } })} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(document.body.textContent).toContain('Aprovada · 10 ações')
    fireEvent.click(screen.getByRole('button', { name: 'Ver' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    expect(screen.getByText(longa)).toBeTruthy()
  })
})

describe('a mudança simples, no próprio cartão', () => {
  const simples = (extra: Partial<PreviaDaAcao> = {}) => previa({ ferramenta: 'salvar_etiqueta', titulo: 'Mudar a etiqueta Retorno', efeito: 'Vale para todos os contatos.', alvo: null, campos: [], mudancas: [{ rotulo: 'Cor', antes: 'Azul', depois: 'Verde' }], ...extra })
  const comum = (extra: Partial<AprovacaoNaTela> = {}) => critica({ critica: false, risco: 'low', classe: 'comum', nome: 'salvar_etiqueta', entrada: {}, ...extra })

  it('mostra o antes e o depois e aprova direto, depois da mesma espera', () => {
    vi.useFakeTimers()
    const aoDecidir = vi.fn(async () => {})
    render(<CartaoAprovacao a={comum()} previa={pronta([simples()])} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    const cartao = screen.getByRole('region')
    for (const t of ['Mudar a etiqueta Retorno', 'Vale para todos os contatos.', 'Azul', 'Verde']) expect(cartao.textContent).toContain(t)
    const aprovar = screen.getByRole('button', { name: 'Aprovar' }) as HTMLButtonElement
    expect(aprovar.disabled).toBe(true)
    armar()
    fireEvent.click(aprovar)
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h1' })
  })

  it.each<[string, Partial<AprovacaoNaTela>, Partial<PreviaDaAcao>]>([
    ['crítica', { critica: true }, {}],
    ['risco alto', { risco: 'high' }, {}],
    ['sem risco dito', { risco: '' }, {}],
    ['de paciente', { classe: 'paciente' }, {}],
    ['leu conteúdo de cliente', { contaminada: true }, {}],
    ['dado sem origem', { semOrigem: [{ tipo: 'data', bruto: '20/12', trecho: '' }] }, {}],
    ['devolvida', { devolvida: 'Decida de novo.' }, {}],
    ['pedida pela automação', { motivo: 'automacao' }, {}],
    ['automação só no evento', { automacoes: { conferidas: false, disparadas: [] } }, {}],
    ['dispara automação', {}, { automacoes: { conferidas: true, disparadas: [{ id: 'x', nome: 'X', fala: false, efeitos: [], emCascata: false }] } }],
    ['sem volta', {}, { semVolta: true }],
    ['com texto', {}, { texto: 'Olá' }],
    ['em vários', {}, { itens: { total: 2, amostra: ['Ana', 'Bia'] } }],
    ['com regra da empresa', {}, { regras: [{ texto: 'Respeita: sem sextas', respeitada: true }] }],
    ['valor longo', {}, { mudancas: [{ rotulo: 'Texto', antes: 'a', depois: 'b'.repeat(61) }] }],
    ['muitas linhas', {}, { campos: Array.from({ length: 5 }, (_, i) => ({ rotulo: `C${i}`, valor: 'v' })) }],
  ])('%s: só se aprova pela folha', (_nome, a, p) => {
    render(<CartaoAprovacao a={comum(a)} previa={pronta([simples(p)])} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(botao(/^(Aprovar|Confirmar)$/)).toBeNull()
    expect(botao(/^Revisar e /)).toBeTruthy()
  })
})

/** O lote com as escolhas guardadas fora dele, como a Conversa faz. */
function LoteComEscolhas(props: Omit<Parameters<typeof RevisaoEmLote>[0], 'escolhas' | 'aoEscolher'>) {
  const [escolhas, setEscolhas] = useState<Record<string, boolean>>({})
  return <RevisaoEmLote {...props} escolhas={escolhas} aoEscolher={(m) => setEscolhas((e) => ({ ...e, ...m }))} />
}

describe('a revisão em lote', () => {
  const tres = ['a1', 'a2', 'a3'].map((acaoId, i) => critica({ acaoId, seq: i + 2, critica: false, risco: 'medium', classe: 'comum', nome: 'mover_negocio', entrada: { negocio_id: '0f4c1a2b-1111-4222-8333-444455556666' } }))
  const de = (n: number) => pronta([previa({ titulo: `Mover o negócio ${n}`, alvo: `Negócio ${n}`, mudancas: [{ rotulo: 'Etapa', antes: 'Novo', depois: `Etapa ${n}` }] })], { hash: `h${n}` })
  const marcadas = () => screen.getAllByRole('checkbox').map((c) => c.getAttribute('aria-checked') === 'true')

  it('risco alto, classe acesso ou paciente e item sem classe entram desmarcados, dizendo o risco; o botão diz quantas', () => {
    vi.useFakeTimers()
    const abertas = [
      critica({ acaoId: 'b1', critica: false, risco: 'low', classe: 'comum', nome: 'etiquetar_contato' }),
      critica({ acaoId: 'b2', critica: false, risco: 'high', classe: 'paciente', nome: 'salvar_base_de_conhecimento' }),
      critica({ acaoId: 'b3', critica: false, risco: 'high', classe: 'acesso', nome: 'mudar_quem_ve_o_funil' }),
      critica({ acaoId: 'b4', critica: false, risco: 'medium', classe: '', nome: 'mover_negocio' }),
    ]
    render(<LoteComEscolhas abertas={abertas} previas={{ b1: de(1), b2: de(2), b3: de(3), b4: de(4) }} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    revisar()
    armar()
    expect(marcadas()).toEqual([true, false, false, false])
    const caixas = screen.getAllByRole('checkbox')
    expect(caixas[1].textContent).toContain('Risco alto')
    expect(caixas[1].textContent).toContain('pacientes')
    expect(caixas[2].textContent).toContain('quem vê')
    expect(caixas[3].textContent).toContain('Risco médio')
    expect(caixas[0].textContent).not.toContain('Risco')
    expect(botao('Aprovar 1 e recusar 3')).toBeTruthy()
    fireEvent.click(caixas[1])
    expect(botao('Aprovar 2 e recusar 2')).toBeTruthy()
  })

  it('o que a pessoa desmarcou continua desmarcado quando o lote volta, e item novo entra desmarcado', () => {
    vi.useFakeTimers()
    const escolhas: Record<string, boolean> = {}
    const lote = (abertas: AprovacaoNaTela[]) => <RevisaoEmLote abertas={abertas} previas={{ a1: de(1), a2: de(2), a3: de(3), a4: de(4) }} escolhas={escolhas} aoEscolher={(m) => Object.assign(escolhas, m)} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />
    const { rerender, unmount } = render(lote(tres))
    revisar()
    armar()
    fireEvent.click(screen.getAllByRole('checkbox')[1])
    rerender(lote(tres))
    expect(marcadas()).toEqual([true, false, true])
    // Uma crítica toma a doca; decidida, o lote volta (outro componente) com uma mudança nova.
    unmount()
    render(lote([...tres, critica({ acaoId: 'a4', critica: false, risco: 'low', classe: 'comum', nome: 'mover_negocio' })]))
    revisar()
    armar()
    expect(marcadas()).toEqual([true, false, true, false])
    expect(botao('Aprovar 2 e recusar 2')).toBeTruthy()
  })

  it('cada mudança mostra a sua prévia e vai com o seu hash; a desmarcada é recusada', async () => {
    const aoDecidir = vi.fn(async () => {})
    vi.useFakeTimers()
    render(<LoteComEscolhas abertas={tres} previas={{ a1: de(1), a2: de(2), a3: de(3) }} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    revisar()
    armar()
    vi.useRealTimers()
    for (const n of [1, 2, 3]) expect(document.body.textContent).toContain(`Etapa ${n}`)
    fireEvent.click(screen.getByRole('checkbox', { name: /Mover o negócio 2/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar 2 e recusar 1' }))
    await waitFor(() => expect(aoDecidir).toHaveBeenCalledTimes(3))
    expect(aoDecidir.mock.calls).toEqual([['a1', { aprovar: true, previa: 'h1' }], ['a2', { aprovar: false }], ['a3', { aprovar: true, previa: 'h3' }]])
  })

  it('enquanto uma prévia carrega, não dá para decidir o lote', () => {
    render(<LoteComEscolhas abertas={tres} previas={{ a1: de(1), a2: de(2) }} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    revisar()
    expect((screen.getByRole('button', { name: /Aprovar/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('a que ficou sem prévia completa não pode ser marcada; dá para buscar só ela de novo', async () => {
    const aoBuscarPrevia = vi.fn()
    const aoDecidir = vi.fn(async () => {})
    vi.useFakeTimers()
    render(<LoteComEscolhas abertas={tres} previas={{ a1: de(1), a2: { fase: 'erro' }, a3: de(3) }} aoBuscarPrevia={aoBuscarPrevia} aoDecidir={aoDecidir} />)
    revisar()
    armar()
    vi.useRealTimers()
    const sem = screen.getAllByRole('checkbox')[1] as HTMLButtonElement
    expect(sem.disabled).toBe(true)
    expect(sem.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }))
    expect(aoBuscarPrevia).toHaveBeenCalledWith('a2')
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar 2 e recusar 1' }))
    await waitFor(() => expect(aoDecidir).toHaveBeenCalledTimes(3))
    expect(aoDecidir.mock.calls[1]).toEqual(['a2', { aprovar: false }])
  })
})

describe('a resposta do gateway', () => {
  it('só vale como completa com `completa: true`, hash e ao menos uma prévia bem formada', () => {
    const boa = { previas: [previa()], completa: true, hash: 'h1' }
    expect(lerPreviaParaAprovar(boa)).toEqual({ fase: 'pronta', previas: [previa()], hash: 'h1', atualizada: false })
    const sem = (campo: keyof PreviaDaAcao) => { const p: Partial<PreviaDaAcao> = previa(); delete p[campo]; return { ...boa, previas: [p] } }
    for (const ruim of [
      null, {}, { ...boa, completa: 'true' }, { ...boa, completa: false }, { ...boa, hash: '' }, { ...boa, previas: [] }, { ...boa, previas: [previa(), { titulo: 'só título' }] }, { ...boa, previas: [{ ...previa(), campos: 'x' }] },
      // As mesmas regras do gateway: sem `semVolta` o aviso "Não dá para desfazer" sumiria.
      sem('semVolta'), sem('ferramenta'), { ...boa, previas: [previa({ titulo: '  ' })] }, { ...boa, previas: [previa({ efeito: '' })] },
    ]) {
      expect(lerPreviaParaAprovar(ruim).fase).toBe('incompleta')
    }
  })
})

describe('na conversa', () => {
  const abrir = (previas: Resposta[], decisoes: Resposta[] = []) => {
    const g = gatewayFalso((c) => {
      if (c.caminho.endsWith('/previa')) return previas.length > 1 ? previas.shift() : previas[0]
      if (c.metodo === 'POST' && c.caminho.includes('/acoes/')) return decisoes.shift() ?? { corpo: { estado: 'aprovada' } }
      if (c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
      return { corpo: { modo: 'perguntar', nivel: 'auto' } }
    })
    render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
    return g
  }
  const pedido = ['turno', { pedido: 'Responda a Ana' }] as [string, Record<string, unknown>]
  const aprovacao = (acaoId = 'a1', extra = {}) => ['aprovacao', { acaoId, nome: 'confirmar_acao', entrada: { token: CODIGO, acao: 'Enviar' }, risco: 'critical', critica: true, ...extra }] as [string, Record<string, unknown>]
  const boa = (hash: string, extra: Partial<PreviaDaAcao> = {}): Resposta => ({ corpo: { previas: [previa(extra)], completa: true, hash } })

  it('busca a prévia ao abrir o cartão, aprova com o hash e a linha decidida guarda o que foi visto', async () => {
    const g = abrir([boa('h1', { texto: 'Olá, Ana.' })])
    await g.emitir(pedido, aprovacao())
    await revisarQuandoDer()
    fireEvent.click(await armado('Enviar'))
    await waitFor(() => expect(g.de('POST', '/conversas/c1/acoes/a1')).toHaveLength(1))
    expect(g.de('POST', '/conversas/c1/acoes/a1')[0].corpo).toEqual({ aprovar: true, previa: 'h1' })
    expect(g.de('GET', '/conversas/c1/acoes/a1/previa')).toHaveLength(1)
    expect(document.body.innerHTML).not.toContain('ocf.')
    await g.emitir(['decidido', { acaoId: 'a1', aprovada: true }])
    fireEvent.click(await screen.findByRole('button', { name: 'Ver' }))
    expect(screen.getByText('Olá, Ana.')).toBeTruthy()
  })

  it('previa_necessaria: busca a prévia de novo, avisa que mudou e só aprova com outro clique, no hash novo', async () => {
    const g = abrir([boa('h1'), boa('h2', { texto: 'Texto novo' })], [{ status: 409, corpo: { error: 'x', codigo: 'previa_necessaria' } }])
    await g.emitir(pedido, aprovacao())
    await revisarQuandoDer()
    fireEvent.click(await armado('Enviar'))
    expect(await screen.findByText(/Confira de novo antes de confirmar/)).toBeTruthy()
    expect(screen.getByText('Texto novo')).toBeTruthy()
    expect(g.de('POST', '/acoes/a1')).toHaveLength(1)
    // O segundo clique no mesmo lugar, logo depois, não aprova a prévia nova sem ela ser vista.
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(g.de('POST', '/acoes/a1')).toHaveLength(1)
    fireEvent.click(await armado('Enviar'))
    await waitFor(() => expect(g.de('POST', '/acoes/a1')).toHaveLength(2))
    expect(g.de('POST', '/acoes/a1')[1].corpo).toEqual({ aprovar: true, previa: 'h2' })
  })

  it('previa_necessaria com a mesma prévia (o prazo do gateway passou): relê, avisa que foi conferida de novo e não mostra erro', async () => {
    const g = abrir([boa('h1')], [{ status: 409, corpo: { error: 'Confira a prévia.', codigo: 'previa_necessaria' } }])
    await g.emitir(pedido, aprovacao())
    await revisarQuandoDer()
    fireEvent.click(await armado('Enviar'))
    expect(await screen.findByText('Os detalhes foram conferidos de novo. Confira e confirme.')).toBeTruthy()
    expect(screen.queryByText(/atualizados agora/)).toBeNull()
    expect(screen.queryByText('Confira a prévia.')).toBeNull()
    expect(g.de('GET', '/acoes/a1/previa')).toHaveLength(2)
    fireEvent.click(await armado('Enviar'))
    await waitFor(() => expect(g.de('POST', '/acoes/a1')).toHaveLength(2))
    expect(g.de('POST', '/acoes/a1')[1].corpo).toEqual({ aprovar: true, previa: 'h1' })
  })

  it('muitos_pedidos ao aprovar: diz que a decisão continua esperando, sem mandar "enviar" de novo', async () => {
    const g = abrir([boa('h1')], [{ status: 429, corpo: { error: 'x', codigo: 'muitos_pedidos' } }])
    await g.emitir(pedido, aprovacao())
    await revisarQuandoDer()
    fireEvent.click(await armado('Enviar'))
    const aviso = await within(screen.getByRole('dialog')).findByText(/pedidos demais em andamento/)
    expect(aviso.textContent).toContain('A sua decisão continua esperando: aprove de novo em instantes.')
    expect(aviso.textContent).not.toMatch(/envie/i)
  })

  it('decidida a primeira, a segunda ação aparece do topo, com o foco nela e o botão ainda desligado', async () => {
    const g = abrir([boa('h1', { titulo: 'Enviar mensagem para Ana F.' }), boa('h2', { titulo: 'Enviar mensagem para Bia S.' })])
    await g.emitir(pedido, aprovacao('a1'), aprovacao('a2'))
    await revisarQuandoDer()
    fireEvent.click(await armado('Enviar'))
    await waitFor(() => expect(g.de('POST', '/acoes/a1')).toHaveLength(1))
    const doca = document.querySelector('.c5-doca') as HTMLElement
    doca.scrollTop = 786
    await g.emitir(['decidido', { acaoId: 'a1', aprovada: true }])
    const segunda = await screen.findByRole('region', { name: 'Confirmação: Enviar mensagem para Bia S.' })
    // A folha da primeira fechou com ela: a segunda começa do cartão.
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(doca.scrollTop).toBe(0)
    expect(document.activeElement).toBe(segunda)
    const confirmar = within(revisar()).getByRole('button', { name: 'Enviar' }) as HTMLButtonElement
    expect(confirmar.disabled).toBe(true)
    fireEvent.click(confirmar)
    expect(g.de('POST', '/acoes/a2')).toHaveLength(0)
    await waitFor(() => expect(confirmar.disabled).toBe(false), { timeout: 2_000 })
  })

  it('a aba volta a ficar visível: relê a prévia e avisa se ela mudou', async () => {
    const g = abrir([boa('h1'), boa('h2', { texto: 'Contagem de agora' })])
    await g.emitir(pedido, aprovacao())
    await revisarQuandoDer()
    await armado('Enviar')
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(await screen.findByText('Contagem de agora')).toBeTruthy()
    expect(screen.getByText(/Confira de novo antes de confirmar/)).toBeTruthy()
    expect(g.de('GET', '/acoes/a1/previa')).toHaveLength(2)
  })

  it('falhou ao buscar: "Tentar de novo" traz a prévia e o botão', async () => {
    const g = abrir(['rede', boa('h1')])
    await g.emitir(pedido, aprovacao())
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('button', { name: 'Revisar e enviar' })).toBeTruthy()
  })

  it('o prazo passou com o cartão aberto: pergunta ao gateway e tira o botão', async () => {
    const g = abrir([boa('h1', { expiraEm: new Date(Date.now() + 300).toISOString() }), { corpo: { previas: [previa({ expiraEm: new Date(Date.now() + 300).toISOString() })], completa: false, hash: 'h1' } }])
    await g.emitir(pedido, aprovacao())
    await revisarQuandoDer()
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Preparar de novo' }, { timeout: 4_000 })).toBeTruthy()
    expect(botao('Enviar')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('lote: a falha de uma decisão continua à vista depois que as outras saem', async () => {
    const g = abrir([boa('h1')], [{ status: 502, corpo: { error: 'Não deu para registrar a primeira.' } }])
    const direta = (id: string) => aprovacao(id, { critica: false, nome: 'mover_negocio', risco: 'medium', classe: 'comum', entrada: {} })
    await g.emitir(pedido, direta('a1'), direta('a2'), direta('a3'))
    await revisarQuandoDer()
    const aprovar = await armado('Aprovar as 3')
    fireEvent.click(aprovar)
    await waitFor(() => expect(g.de('POST', '/acoes/a3')).toHaveLength(1))
    await g.emitir(['decidido', { acaoId: 'a2', aprovada: true }], ['decidido', { acaoId: 'a3', aprovada: true }])
    expect(screen.getByText('Não deu para registrar a primeira.')).toBeTruthy()
    expect(botao('Revisar e enviar')).toBeTruthy()
  })

  it('lote: a revisão fica na tela até a última decisão, sem virar o cartão da próxima no meio', async () => {
    let soltar = () => {}
    const g = abrir([boa('h1')])
    const direta = (id: string) => aprovacao(id, { critica: false, nome: 'mover_negocio', risco: 'medium', classe: 'comum', entrada: {} })
    await g.emitir(pedido, direta('a1'), direta('a2'), direta('a3'))
    await revisarQuandoDer()
    const aprovar = await armado('Aprovar as 3')
    // Segura a segunda decisão no ar e entrega o "decidido" da primeira.
    const fetchReal = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/acoes/a2')) await new Promise<void>((r) => { soltar = r })
      return fetchReal(url, init)
    })
    fireEvent.click(aprovar)
    await waitFor(() => expect(g.de('POST', '/acoes/a1')).toHaveLength(1))
    await g.emitir(['decidido', { acaoId: 'a1', aprovada: true }])
    expect(screen.getByRole('region', { name: 'Revisão em lote' })).toBeTruthy()
    expect(botao('Revisar e enviar')).toBeNull()
    await act(async () => { soltar() })
    await waitFor(() => expect(g.de('POST', '/acoes/a3')).toHaveLength(1))
  })
})

describe('releitura em silêncio com o cartão aberto', () => {
  const corpo = (hash: string, texto: string | null = null) => ({ previas: [previa({ texto })], completa: true, hash })
  afterEach(() => vi.restoreAllMocks())

  it('a cada 5 minutos relê a prévia sem tirar a que está à vista; mesmo hash, nada muda; hash novo, avisa', async () => {
    vi.useFakeTimers()
    const ler = vi.spyOn(copilotoApi, 'previa').mockResolvedValue(corpo('h1'))
    const { result } = renderHook(() => usePrevias('c1', ['a1', 'a2']))
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(ler).toHaveBeenCalledTimes(2)
    const antes = result.current.previas.a1
    expect(antes).toMatchObject({ fase: 'pronta', hash: 'h1', atualizada: false })

    await act(async () => { await vi.advanceTimersByTimeAsync(RELEITURA_COM_CARTAO_ABERTO_MS) })
    expect(ler).toHaveBeenCalledTimes(4)
    expect(result.current.previas.a1).toBe(antes)

    // Uma releitura que falha não tira o botão de uma prévia boa.
    ler.mockRejectedValue(new Error('rede'))
    await act(async () => { await vi.advanceTimersByTimeAsync(RELEITURA_COM_CARTAO_ABERTO_MS) })
    expect(result.current.previas.a1).toBe(antes)

    ler.mockResolvedValue(corpo('h2', 'Texto novo'))
    await act(async () => { await vi.advanceTimersByTimeAsync(RELEITURA_COM_CARTAO_ABERTO_MS) })
    expect(result.current.previas.a1).toMatchObject({ fase: 'pronta', hash: 'h2', atualizada: true })
  })

  it('sem cartão aberto, não relê', async () => {
    vi.useFakeTimers()
    const ler = vi.spyOn(copilotoApi, 'previa').mockResolvedValue(corpo('h1'))
    renderHook(() => usePrevias('c1', []))
    await act(async () => { await vi.advanceTimersByTimeAsync(RELEITURA_COM_CARTAO_ABERTO_MS * 3) })
    expect(ler).not.toHaveBeenCalled()
  })
})
