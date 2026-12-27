import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { AutomacoesDaEscrita, PreviaDaAcao } from './api'
import { CartaoAprovacao, RevisaoEmLote } from './CartaoAprovacao'
import { aplicarEventos, estadoVazio, type AprovacaoNaTela } from './estado'
import { revisar } from './revisarNosTestes'
import { lerPreviaParaAprovar, type EstadoDaPrevia } from './previas'

/**
 * Contrato da onda 2, §3: a escrita que dispara automação mostra no cartão o que dispara ("Isto dispara: <nome>"),
 * e diz por que pedimos a pessoa quando foi a automação que a trouxe.
 */

afterEach(() => { vi.useRealTimers() })

const automacao = (nome: string, fala: boolean, efeitos: string[] = []) => ({ id: nome, nome, fala, efeitos, emCascata: false })
const previa = (extra: Partial<PreviaDaAcao> = {}): PreviaDaAcao => ({
  ferramenta: 'criar_contato', titulo: 'Criar o contato Ana F.', efeito: 'O contato entra na lista.', alvo: null,
  campos: [], mudancas: [], texto: null, itens: null, semVolta: false, expiraEm: null, ...extra,
})
const pronta = (previas: PreviaDaAcao[]): EstadoDaPrevia => ({ fase: 'pronta', previas, hash: 'h1', atualizada: false })
const aprovacao = (extra: Partial<AprovacaoNaTela> = {}): AprovacaoNaTela => ({
  acaoId: 'a1', seq: 2, nome: 'criar_contato', entrada: { nome: 'Ana' }, risco: 'low', classe: 'comum', critica: false, contaminada: false, semOrigem: [],
  estado: 'aberta', automacoes: null, motivo: null, ...extra,
})
const cartao = (a: AprovacaoNaTela, p: EstadoDaPrevia) => { render(<CartaoAprovacao a={a} previa={p} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} />); return screen.queryByRole('button', { name: /^Revisar/ }) && revisar() }
const linhas = () => screen.getAllByRole('listitem').map((li) => li.textContent)

describe('"Isto dispara" no cartão de aprovação', () => {
  it('uma linha por automação, com os efeitos; a que fala com o paciente vem primeiro; acima de 3, "e mais N"', () => {
    const automacoes: AutomacoesDaEscrita = {
      conferidas: true,
      disparadas: [automacao('Etiquetar lead', false, ['Põe a etiqueta Lead']), automacao('Avisar a recepção', false), automacao('Mover no funil', false, ['Muda a etapa']), automacao('Boas-vindas', true, ['Manda o modelo Boas-vindas'])],
    }
    cartao(aprovacao(), pronta([previa({ automacoes })]))
    const lista = screen.getByRole('list', { name: 'Automações que isto dispara' })
    expect(lista).toBeTruthy()
    expect(linhas()).toEqual(['Isto dispara: Boas-vindasManda o modelo Boas-vindasfala com o paciente ou chama um sistema de fora', 'Isto dispara: Etiquetar leadPõe a etiqueta Lead', 'Isto dispara: Avisar a recepção', 'e mais 1'])
  })

  it('sem conferir: diz que não deu para conferir e por isso pede a aprovação', () => {
    cartao(aprovacao(), pronta([previa({ automacoes: { conferidas: false, disparadas: [] } })]))
    expect(screen.getByText('Não deu para conferir as automações da empresa agora. Por isso pedimos a sua aprovação.')).toBeTruthy()
  })

  it('no Automático, pedida pela automação: diz por quê; sem automações na prévia (conversa antiga), usa as do evento', () => {
    const doEvento: AutomacoesDaEscrita = { conferidas: true, disparadas: [automacao('Boas-vindas', true, ['Manda o modelo Boas-vindas'])] }
    cartao(aprovacao({ motivo: 'automacao', automacoes: doEvento }), pronta([previa()]))
    expect(screen.getByText('Pedimos você porque isto dispara uma automação que fala com o paciente.')).toBeTruthy()
    expect(linhas()).toEqual(['Isto dispara: Boas-vindasManda o modelo Boas-vindasfala com o paciente ou chama um sistema de fora'])
  })

  it('sem `motivo` (Perguntar sempre): a automação que fala, mesmo em cascata ou desconhecida, diz que fala com o paciente', () => {
    const automacoes: AutomacoesDaEscrita = {
      conferidas: true,
      disparadas: [
        { id: 'p', nome: 'Mover no funil', fala: true, efeitos: ['Muda a etapa'], emCascata: false },
        { id: 'x', nome: 'Faz uma ação que a Oryon não sabe descrever', fala: true, efeitos: [], emCascata: true },
        automacao('Etiquetar lead', false, ['Põe a etiqueta Lead']),
      ],
    }
    cartao(aprovacao({ motivo: null }), pronta([previa({ automacoes })]))
    const texto = linhas()
    expect(texto[0]).toContain('Mover no funil')
    expect(texto[0]).toContain('fala com o paciente')
    expect(texto[1]).toContain('fala com o paciente')
    expect(texto[2]).not.toContain('fala com o paciente')
  })

  it('o "e mais N" avisa quando alguma das cortadas fala', () => {
    const automacoes: AutomacoesDaEscrita = { conferidas: true, disparadas: ['a', 'b', 'c', 'd'].map((n) => automacao(n, true)) }
    cartao(aprovacao(), pronta([previa({ automacoes })]))
    expect(linhas()[3]).toBe('e mais 1 (fala com o paciente)')
  })

  it('a prévia manda: se ela diz que nada dispara, o que o evento dizia não aparece', () => {
    const doEvento: AutomacoesDaEscrita = { conferidas: true, disparadas: [automacao('Boas-vindas', true)] }
    cartao(aprovacao({ automacoes: doEvento }), pronta([previa({ automacoes: null })]))
    expect(screen.queryByText(/Isto dispara/)).toBeNull()
  })

  it('sem prévia ainda (carregando), não há o que aprovar nem revisar', () => {
    render(<CartaoAprovacao a={aprovacao({ automacoes: { conferidas: false, disparadas: [] } })} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} />)
    expect((screen.getByRole('button', { name: 'Revisar' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('o formato das automações', () => {
  const corpo = (p: unknown) => ({ previas: [p], completa: true, hash: 'h1' })

  it('a prévia sem o campo (gateway antigo) ou com null vale; torta não vale para aprovar', () => {
    expect(lerPreviaParaAprovar(corpo(previa())).fase).toBe('pronta')
    expect(lerPreviaParaAprovar(corpo(previa({ automacoes: null }))).fase).toBe('pronta')
    expect(lerPreviaParaAprovar(corpo(previa({ automacoes: { conferidas: true, disparadas: [automacao('X', true)] } }))).fase).toBe('pronta')
    expect(lerPreviaParaAprovar(corpo({ ...previa(), automacoes: { conferidas: 'sim', disparadas: [] } })).fase).toBe('incompleta')
    expect(lerPreviaParaAprovar(corpo({ ...previa(), automacoes: { conferidas: true, disparadas: [{ id: 'x', nome: 'X' }] } })).fase).toBe('incompleta')
  })

  it('o evento `aprovacao` leva as automações e o motivo; torto vira nulo', () => {
    const e = aplicarEventos(estadoVazio(), [
      { seq: 1, tipo: 'turno', em: '', pedido: 'Cadastre a Ana' },
      { seq: 2, tipo: 'aprovacao', em: '', acaoId: 'a1', nome: 'criar_contato', automacoes: { conferidas: true, disparadas: [automacao('Boas-vindas', true)] }, motivo: 'automacao' },
      { seq: 3, tipo: 'aprovacao', em: '', acaoId: 'a2', nome: 'criar_contato', automacoes: { conferidas: true, disparadas: 'todas' }, motivo: 'outro' },
    ])
    const [a1, a2] = e.turnos[0].aprovacoes
    expect(a1.automacoes?.disparadas[0].nome).toBe('Boas-vindas')
    expect(a1.motivo).toBe('automacao')
    expect(a2.automacoes).toBeNull()
    expect(a2.motivo).toBeNull()
  })
})

describe('no lote', () => {
  it('a mudança pedida pela automação entra desmarcada, com o porquê', () => {
    const abertas = [aprovacao(), aprovacao({ acaoId: 'a2', motivo: 'automacao' }), aprovacao({ acaoId: 'a3', motivo: 'automacao_nao_conferida' })]
    const aoEscolher = vi.fn()
    const prontas = { a1: pronta([previa()]), a2: pronta([previa()]), a3: pronta([previa()]) }
    render(<RevisaoEmLote abertas={abertas} previas={prontas} escolhas={{}} aoEscolher={aoEscolher} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} />)
    expect(aoEscolher).toHaveBeenCalledWith({ a1: true, a2: false, a3: false })
    revisar()
    expect(screen.getAllByText(/Dispara uma automação/)).toHaveLength(2)
  })

  it('Perguntar sempre: prévia pronta que fala (ou não conferida) entra desmarcada; a que não dispara, marcada', () => {
    const abertas = [aprovacao(), aprovacao({ acaoId: 'a2' }), aprovacao({ acaoId: 'a3' })]
    const aoEscolher = vi.fn()
    const previas = {
      a1: pronta([previa()]),
      a2: pronta([previa({ automacoes: { conferidas: true, disparadas: [automacao('Boas-vindas', true, ['Manda o modelo Boas-vindas'])] } })]),
      a3: pronta([previa({ automacoes: { conferidas: false, disparadas: [] } })]),
    }
    render(<RevisaoEmLote abertas={abertas} previas={previas} escolhas={{}} aoEscolher={aoEscolher} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} />)
    expect(aoEscolher).toHaveBeenCalledWith({ a1: true, a2: false, a3: false })
  })

  it('a escolha padrão só é gravada quando a prévia chega', () => {
    const abertas = [aprovacao(), aprovacao({ acaoId: 'a2' })]
    const aoEscolher = vi.fn()
    render(<RevisaoEmLote abertas={abertas} previas={{ a1: pronta([previa()]) }} escolhas={{}} aoEscolher={aoEscolher} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} />)
    expect(aoEscolher).toHaveBeenCalledTimes(1)
    expect(aoEscolher).toHaveBeenCalledWith({ a1: true })
  })

  it('a que chega depois, com as outras já escolhidas, entra desmarcada', () => {
    const abertas = [aprovacao(), aprovacao({ acaoId: 'a2' })]
    const aoEscolher = vi.fn()
    render(<RevisaoEmLote abertas={abertas} previas={{ a1: pronta([previa()]), a2: pronta([previa()]) }} escolhas={{ a1: true }} aoEscolher={aoEscolher} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn(async () => {})} />)
    expect(aoEscolher).toHaveBeenCalledWith({ a2: false })
  })
})
