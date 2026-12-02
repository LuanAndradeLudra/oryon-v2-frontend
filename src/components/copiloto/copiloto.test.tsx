import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { lerBlocoSse, type EventoDaTrilha } from './api'
import { CartaoAprovacao, RevisaoEmLote } from './CartaoAprovacao'
import { CartaoPerguntas } from './CartaoPerguntas'
import { conversaParaRetomar } from './acesso'
import { aplicarEventos, estadoVazio, fontesDoTurno, separarResposta, trabalhando, type AprovacaoNaTela, type PerguntaNaTela } from './estado'
import { fecharMarcacao } from './markdown'
import { TextoRico } from './TextoRico'

/** ORY-198 (H6): a tela do Copiloto a partir da trilha gravada no gateway. */

let seq = 0
const ev = (tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ seq: ++seq, tipo, em: new Date().toISOString(), ...dados })

describe('a conversa a partir da trilha', () => {
  it('monta o turno: plano, trilha (andamento + ferramentas), resposta e fontes; evento repetido não muda nada', () => {
    seq = 0
    const evs = [
      ev('turno', { pedido: 'Como foi o mês?', agente: 'avancado' }),
      ev('plano', { etapas: [{ texto: 'Ler as métricas', estado: 'feito' }, { texto: 'Comparar', estado: 'fazendo' }] }),
      ev('mensagem', { texto: 'Vou olhar as métricas do mês.' }),
      ev('ferramenta', { id: 'u1', nome: 'consultar_metricas', rotulo: 'Consultou as métricas', icone: 'dados', fonte: 'métricas' }),
      ev('resultado', { usoId: 'u1', erro: false }),
      ev('mensagem', { texto: 'Foram **402** atendimentos.' }),
    ]
    const e = aplicarEventos(estadoVazio(), [...evs, evs[3]])
    expect(trabalhando(e)).toBe(true)
    const t = e.turnos[0]
    expect(t.plano.map((x) => x.estado)).toEqual(['feito', 'fazendo'])
    const { trilha, resposta } = separarResposta(t)
    expect(trilha.map((x) => x.tipo)).toEqual(['mensagem', 'etapa'])
    expect(resposta.map((r) => r.texto)).toEqual(['Foram **402** atendimentos.'])
    expect(fontesDoTurno(t)).toEqual(['métricas'])
    expect(trabalhando(aplicarEventos(e, [ev('fim_turno', { motivo: 'end_turn' })]))).toBe(false)
  })

  it('depois da revisão (conferência de origem), a resposta antiga sai da tela', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'Quanto faturou?' }),
      ev('mensagem', { texto: 'Faturou R$ 12.345.' }),
      ev('revisao', { motivo: 'origem' }),
      ev('mensagem', { texto: 'O faturamento não está nos dados que consultei.' }),
    ])
    expect(separarResposta(e.turnos[0]).resposta.map((r) => r.texto)).toEqual(['O faturamento não está nos dados que consultei.'])
  })

  it('aprovação: aberta, decidida e, no fim do turno, a que ficou sem decisão expira', () => {
    seq = 0
    const aprov = (acaoId: string) => ev('aprovacao', { acaoId, nome: 'salvar_etiqueta', entrada: { nome: 'VIP' }, risco: 'low', critica: false, contaminada: false, semOrigem: [] })
    const e = aplicarEventos(estadoVazio(), [ev('turno', { pedido: 'x' }), aprov('a1'), aprov('a2'), ev('decidido', { acaoId: 'a1', aprovada: true }), ev('fim_turno', { motivo: 'interrupted' })])
    expect(e.turnos[0].aprovacoes.map((a) => a.estado)).toEqual(['aprovada', 'expirada'])
  })

  it('lê o bloco SSE do gateway', () => {
    expect(lerBlocoSse('id: 3\nevent: mensagem\ndata: {"seq":3,"em":"2026-12-01T12:00:00Z","texto":"oi"}')).toEqual({ seq: 3, em: '2026-12-01T12:00:00Z', texto: 'oi', tipo: 'mensagem' })
    expect(lerBlocoSse(': pulso')).toBeNull()
  })

  it('ao abrir sem conversa, retoma a recente (trabalhando, ou de menos de 4 horas)', () => {
    const agora = Date.parse('2026-12-01T15:00:00Z')
    const c = (id: string, estado: 'livre' | 'trabalhando' | 'encerrada', horas: number) => ({ id, nivel: 'auto' as const, estado, titulo: null, atualizadaEm: new Date(agora - horas * 3_600_000).toISOString() })
    expect(conversaParaRetomar([c('a', 'livre', 1)], agora)).toBe('a')
    expect(conversaParaRetomar([c('a', 'livre', 6)], agora)).toBeNull()
    expect(conversaParaRetomar([c('a', 'trabalhando', 9)], agora)).toBe('a')
    expect(conversaParaRetomar([c('x', 'encerrada', 0), c('a', 'livre', 1)], agora)).toBe('a')
  })
})

describe('leitor de texto', () => {
  it('tabela, negrito e listas aparecem formatados (não como marcação)', () => {
    render(<TextoRico texto={'Resumo de **novembro**:\n\n| Canal | Atendimentos |\n|---|---|\n| IA | **293** |\n| Equipe | 109 |\n\n1. Primeiro\n2. Segundo'} />)
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Canal', 'Atendimentos'])
    expect(screen.getAllByRole('row')).toHaveLength(3)
    expect(screen.getByText('novembro').tagName).toBe('STRONG')
    expect(screen.getByText('293').tagName).toBe('STRONG')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(document.body.textContent).not.toContain('**')
  })

  it('o pedaço em escrita não mostra marcação pela metade', () => {
    expect(fecharMarcacao('Foram **402')).toBe('Foram **402**')
    expect(fecharMarcacao('| A | B |\n| 1 | 2')).toBe('| A | B |')
  })
})

const aprovacao = (extra: Partial<AprovacaoNaTela> = {}): AprovacaoNaTela => ({
  acaoId: 'a1', seq: 1, nome: 'salvar_rascunho_de_campanha', entrada: { nome: 'Retorno de dezembro', mensagem: 'Volte até 20/12', segmento_id: '0f4c1a2b-1111-4222-8333-444455556666' },
  risco: 'medium', critica: false, contaminada: false, semOrigem: [], estado: 'aberta', ...extra,
})

describe('cartão de aprovação', () => {
  it('mostra a ação e o risco em português, os campos legíveis (sem ids) e aprova', async () => {
    const aoDecidir = vi.fn(async () => undefined)
    render(<CartaoAprovacao a={aprovacao()} aoDecidir={aoDecidir} />)
    expect(screen.getByText('Salvar o rascunho de uma campanha')).toBeTruthy()
    expect(screen.getByText('risco médio')).toBeTruthy()
    expect(screen.getByText('Retorno de dezembro')).toBeTruthy()
    expect(screen.queryByText('Segmento id')).toBeNull()
    expect(screen.getByText('Nada foi feito ainda.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }))
    expect(aoDecidir).toHaveBeenCalledWith(true, undefined)
  })

  it('recusa com o motivo; o alerta da conferência de origem aparece; a crítica pede "Confirmar"', () => {
    const aoDecidir = vi.fn(async () => undefined)
    const { unmount } = render(<CartaoAprovacao a={aprovacao({ semOrigem: [{ tipo: 'data', bruto: '20/12', trecho: '' }] })} aoDecidir={aoDecidir} />)
    expect(screen.getByText(/"20\/12" não aparece em nenhum dado da conta/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    fireEvent.change(screen.getByLabelText('O que ajustar? (opcional)'), { target: { value: 'Use dezembro inteiro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    expect(aoDecidir).toHaveBeenCalledWith(false, 'Use dezembro inteiro')
    unmount()
    render(<CartaoAprovacao a={aprovacao({ nome: 'confirmar_acao', critica: true, risco: 'critical' })} aoDecidir={aoDecidir} />)
    expect(screen.getByText('Precisa da sua confirmação')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeTruthy()
  })

  it('depois de decidida, não tem mais botões', () => {
    render(<CartaoAprovacao a={aprovacao({ estado: 'expirada' })} aoDecidir={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
    expect(screen.getByText('Não foi decidida (o trabalho parou)')).toBeTruthy()
  })

  it('em lote: desmarcar uma aprova as outras e recusa ela', async () => {
    const aoDecidir = vi.fn(async () => undefined)
    render(<RevisaoEmLote abertas={[aprovacao({ acaoId: 'a1' }), aprovacao({ acaoId: 'a2', nome: 'salvar_etiqueta' }), aprovacao({ acaoId: 'a3', nome: 'etiquetar_contato' })]} aoDecidir={aoDecidir} />)
    fireEvent.click(screen.getAllByRole('checkbox')[1])
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar 2 e recusar o resto' }))
    await vi.waitFor(() => expect(aoDecidir).toHaveBeenCalledTimes(3))
    expect(aoDecidir.mock.calls).toEqual([['a1', true], ['a2', false], ['a3', true]])
  })
})

const pergunta = (extra: Partial<PerguntaNaTela> = {}): PerguntaNaTela => ({
  id: 'p1', seq: 1, rotulo: 'Perguntou', motivo: 'Muda o público da campanha', entrevista: false, rodada: null,
  perguntas: [
    { rotulo: 'Público', pergunta: 'Para quem?', opcoes: [{ texto: 'Todos', detalhe: '' }, { texto: 'Só ativos', detalhe: 'Conversaram nos últimos 90 dias' }], varias: false },
    { rotulo: 'Canais', pergunta: 'Por onde?', opcoes: [{ texto: 'WhatsApp', detalhe: '' }, { texto: 'E-mail', detalhe: '' }], varias: true },
  ],
  entendi: [], respondida: null, ...extra,
})

describe('cartão de perguntas', () => {
  it('uma por vez: a escolha única avança; revisa e envia as escolhas e o texto livre', () => {
    const aoResponder = vi.fn(async () => undefined)
    render(<CartaoPerguntas p={pergunta()} aoResponder={aoResponder} />)
    expect(screen.getByText('Para quem?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Só ativos/ }))
    expect(screen.getByText('Por onde? (pode marcar mais de uma)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /WhatsApp/ }))
    fireEvent.click(screen.getByRole('button', { name: /E-mail/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Outra resposta' }))
    fireEvent.change(screen.getByLabelText('Outra resposta'), { target: { value: 'e SMS' } })
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }))
    expect(screen.getByText('Só ativos')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar respostas' }))
    expect(aoResponder).toHaveBeenCalledWith({ acao: 'responder', respostas: [{ escolhas: [1] }, { escolhas: [0, 1], livre: 'e SMS' }] })
  })

  it('"Pode seguir" usa as recomendadas; a entrevista também oferece "Já dá, pode montar"', () => {
    const aoResponder = vi.fn(async () => undefined)
    render(<CartaoPerguntas p={pergunta({ entrevista: true, rodada: { n: 2, nome: 'público' } })} aoResponder={aoResponder} />)
    expect(screen.getByText('Entrevista · rodada 2: público')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Já dá, pode montar' }))
    expect(aoResponder).toHaveBeenCalledWith({ acao: 'parar' })
  })

  it('o fecho ("O que entendi"): confirmar ou corrigir; respondida vira o resumo', () => {
    const aoResponder = vi.fn(async () => undefined)
    const { unmount } = render(<CartaoPerguntas p={pergunta({ perguntas: [], entendi: ['Campanha para os ativos', 'Só pelo WhatsApp'] })} aoResponder={aoResponder} />)
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir' }))
    fireEvent.change(screen.getByLabelText('O que corrigir?'), { target: { value: 'Inclua o e-mail' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar correção' }))
    expect(aoResponder).toHaveBeenCalledWith({ acao: 'corrigir', texto: 'Inclua o e-mail' })
    unmount()
    render(<CartaoPerguntas p={pergunta({ respondida: { resumo: 'Público: Só ativos', acao: 'responder' } })} aoResponder={aoResponder} />)
    expect(screen.getByText('Público: Só ativos')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
