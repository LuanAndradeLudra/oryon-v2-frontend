import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { lerBlocoSse, type EventoDaTrilha } from './api'
import { CartaoAprovacao, ESPERA_PARA_APROVAR_MS } from './CartaoAprovacao'
import { CartaoPerguntas } from './CartaoPerguntas'
import { conversaParaRetomar } from './acesso'
import { aplicarEventos, estadoVazio, fontesDoTurno, separarResposta, trabalhando, type AprovacaoNaTela, type PerguntaNaTela } from './estado'
import type { EstadoDaPrevia } from './previas'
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

  it('a nota de continuidade, depois da resposta, não esconde a resposta (avaliação de 23/12, pedido 7)', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'Como é o posicionamento digital das maiores?', agente: 'avancado' }),
      ev('mensagem', { texto: 'Vou pesquisar os perfis públicos.' }),
      ev('ferramenta_propria', { id: 'u1', nome: 'pesquisar_na_web', rotulo: 'Pesquisou na internet', icone: 'web' }),
      ev('resultado', { usoId: 'u1', erro: false }),
      ev('mensagem', { texto: 'Só consegui ler parte do que você pediu.' }),
      ev('revisao', { etapa: 'continuidade', custoAntesCentavos: 65 }),
      ev('ferramenta_propria', { id: 'u2', nome: 'nota_de_continuidade', rotulo: 'Organizou a conversa para continuar', icone: 'guia', menor: true }),
      ev('resultado', { usoId: 'u2', erro: false }),
      ev('fim_turno', { motivo: 'end_turn' }),
    ])
    const { trilha, resposta } = separarResposta(e.turnos[0])
    expect(resposta.map((r) => r.texto)).toEqual(['Só consegui ler parte do que você pediu.'])
    expect(trilha.filter((x) => x.tipo === 'mensagem').map((x) => x.tipo === 'mensagem' && x.texto)).toEqual(['Vou pesquisar os perfis públicos.'])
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

  it('depois da avaliação do arquivo, só a mensagem que veio depois dela é a entrega; a de antes vai para a trilha (C1, 17/12)', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'Monte o relatório em PDF.' }),
      ev('ferramenta', { id: 'u1', nome: 'bash', rotulo: 'Gerou o arquivo', icone: 'arquivo' }),
      ev('resultado', { usoId: 'u1', erro: false }),
      ev('mensagem', { texto: 'Refiz o relatório. O que mudou: os destaques.' }),
      ev('revisao_da_entrega', { volta: 1, resultado: 'passou', pendencias: [] }),
      ev('mensagem', { texto: 'O relatório está pronto, com 4 páginas.' }),
    ])
    const { trilha, resposta } = separarResposta(e.turnos[0])
    expect(resposta.map((r) => r.texto)).toEqual(['O relatório está pronto, com 4 páginas.'])
    expect(trilha.filter((x) => x.tipo === 'mensagem')).toHaveLength(1)
    // Sem mensagem depois da avaliação, a resposta é a de antes dela.
    seq = 0
    const s = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'Monte o relatório em PDF.' }),
      ev('mensagem', { texto: 'O relatório está pronto.' }),
      ev('revisao_da_entrega', { volta: 1, resultado: 'passou', pendencias: [] }),
    ])
    expect(separarResposta(s.turnos[0]).resposta.map((r) => r.texto)).toEqual(['O relatório está pronto.'])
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
})

const aprovacao = (extra: Partial<AprovacaoNaTela> = {}): AprovacaoNaTela => ({
  acaoId: 'a1', seq: 1, nome: 'salvar_rascunho_de_campanha', entrada: { nome: 'Retorno de dezembro', mensagem: 'Volte até 20/12', segmento_id: '0f4c1a2b-1111-4222-8333-444455556666' },
  risco: 'medium', classe: 'comum', critica: false, contaminada: false, semOrigem: [], estado: 'aberta', automacoes: null, motivo: null, ...extra,
})

const previa: EstadoDaPrevia = {
  fase: 'pronta', hash: 'h1', atualizada: false,
  previas: [{ ferramenta: 'salvar_rascunho_de_campanha', titulo: 'Salvar o rascunho Retorno de dezembro', efeito: 'Nada é enviado.', alvo: null, campos: [{ rotulo: 'Público', valor: 'Ativos' }], mudancas: [], texto: 'Volte até 20/12', itens: null, semVolta: false, expiraEm: null }],
}

// A prévia, o lote e os estados sem prévia estão em aprovacao.test.tsx.
describe('cartão de aprovação', () => {
  it('mostra a ação e o risco em português, os campos legíveis (sem ids) e aprova', async () => {
    vi.useFakeTimers()
    const aoDecidir = vi.fn(async () => undefined)
    render(<CartaoAprovacao a={aprovacao()} previa={previa} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    act(() => { vi.advanceTimersByTime(ESPERA_PARA_APROVAR_MS) })
    vi.useRealTimers()
    expect(screen.getByText('Salvar o rascunho Retorno de dezembro')).toBeTruthy()
    expect(screen.getByText(/Precisa da sua aprovação · risco médio/)).toBeTruthy()
    expect(screen.getByText('Ativos')).toBeTruthy()
    expect(screen.queryByText('Segmento id')).toBeNull()
    expect(screen.getByText(/nada foi feito ainda/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }))
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: true, previa: 'h1' })
  })

  it('recusa (o motivo vai pela caixa de pedido); o alerta da conferência de origem aparece; a crítica pede "Confirmar"', () => {
    const aoDecidir = vi.fn(async () => undefined)
    const { unmount } = render(<CartaoAprovacao a={aprovacao({ semOrigem: [{ tipo: 'data', bruto: '20/12', trecho: '' }] })} previa={previa} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    expect(screen.getByText(/Não achei de onde veio “20\/12”/)).toBeTruthy()
    expect(screen.getByText('Ou diga na caixa o que fazer de diferente.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    expect(aoDecidir).toHaveBeenCalledWith({ aprovar: false })
    unmount()
    render(<CartaoAprovacao a={aprovacao({ nome: 'confirmar_acao', critica: true, risco: 'critical' })} previa={previa} aoBuscarPrevia={vi.fn()} aoDecidir={aoDecidir} />)
    expect(screen.getByText(/Ação crítica · precisa da sua confirmação/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeTruthy()
  })

  it('depois de decidida, não tem mais botões', () => {
    render(<CartaoAprovacao a={aprovacao({ estado: 'expirada' })} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
    expect(screen.getByText('Expirou')).toBeTruthy()
    expect(screen.getByText(/o trabalho parou antes da decisão/)).toBeTruthy()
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
    expect(screen.getByText('1 de 2')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Todos/ }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: /Só ativos/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }))
    expect(screen.getByRole('heading', { name: 'Por onde? (pode marcar mais de uma)' })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: /WhatsApp/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /E-mail/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Outra resposta/ }))
    fireEvent.change(screen.getByLabelText('Outra resposta'), { target: { value: 'e SMS' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar respostas' }))
    expect(aoResponder).toHaveBeenCalledWith({ acao: 'responder', respostas: [{ escolhas: [1] }, { escolhas: [0, 1], livre: 'e SMS' }] })
  })

  it('"Pode seguir" usa as recomendadas; a entrevista também oferece "Já dá, pode montar"', () => {
    const aoResponder = vi.fn(async () => undefined)
    render(<CartaoPerguntas p={pergunta({ entrevista: true, rodada: { n: 2, nome: 'público' } })} aoResponder={aoResponder} />)
    expect(screen.getByText(/Entrevista · rodada 2: público/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Já dá, pode montar' }))
    expect(aoResponder).toHaveBeenCalledWith({ acao: 'parar' })
  })

  it('o fecho ("O que entendi"): confirmar ou corrigir; respondida vira o resumo', () => {
    const aoResponder = vi.fn(async () => undefined)
    const { unmount } = render(<CartaoPerguntas p={pergunta({ perguntas: [], entendi: ['Campanha para os ativos', 'Só pelo WhatsApp'] })} aoResponder={aoResponder} />)
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir' }))
    fireEvent.change(screen.getByLabelText('O que corrigir'), { target: { value: 'Inclua o e-mail' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar correção' }))
    expect(aoResponder).toHaveBeenCalledWith({ acao: 'corrigir', texto: 'Inclua o e-mail' })
    unmount()
    render(<CartaoPerguntas p={pergunta({ respondida: { resumo: 'Público: Só ativos', acao: 'responder' } })} aoResponder={aoResponder} />)
    expect(screen.getByText('Respondido')).toBeTruthy()
    expect(screen.getByText(/Público: Só ativos/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

// Fase 3 da auditoria de UI: o recibo da atividade e o plano que não fica preso em "fazendo".
import { duracao } from './estado'
describe('atividade do turno', () => {
  it('duração legível', () => {
    expect(duracao(6_200)).toBe('6 s')
    expect(duracao(80_000)).toBe('1 min 20 s')
    expect(duracao(120_000)).toBe('2 min')
  })
  it('no fim do turno, o que não terminou vira "não feito"; guarda início e fim', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'Dispare', agente: 'avancado' }),
      ev('plano', { etapas: [{ texto: 'Ler', estado: 'feito' }, { texto: 'Comparar', estado: 'fazendo' }, { texto: 'Responder', estado: 'pendente' }] }),
      ev('fim_turno', { motivo: 'end_turn' }),
    ])
    const t = e.turnos[0]
    expect(t.plano.map((p) => p.estado)).toEqual(['feito', 'nao_feito', 'nao_feito'])
    expect(t.inicioEm).toBeTruthy()
    expect(t.fimEm).toBeTruthy()
  })
})

// Fase 2 da auditoria de UI (O4): com pergunta ou aprovação aberta, a vez é da pessoa.
import { esperandoVoce } from './estado'
describe('esperandoVoce', () => {
  it('pergunta aberta = vez da pessoa; respondida ou fim do turno = não', () => {
    seq = 0
    let e = aplicarEventos(estadoVazio(), [ev('turno', { pedido: 'Monte a campanha', agente: 'avancado' })])
    expect(esperandoVoce(e)).toBe(false)
    e = aplicarEventos(e, [ev('pergunta', { id: 'q1', rotulo: 'Público', perguntas: [{ rotulo: 'Público', pergunta: 'Para quem?', varias: false, opcoes: [] }] })])
    expect(esperandoVoce(e)).toBe(true)
    e = aplicarEventos(e, [ev('respondido', { id: 'q1', resumo: 'ok', acao: 'seguir' })])
    expect(esperandoVoce(e)).toBe(false)
    e = aplicarEventos(e, [ev('aprovacao', { acaoId: 'a1', nome: 'salvar_etiqueta', risco: 'low', entrada: {} })])
    expect(esperandoVoce(e)).toBe(true)
    e = aplicarEventos(e, [ev('fim_turno', { motivo: 'end_turn' })])
    expect(esperandoVoce(e)).toBe(false)
  })
})

// Fase 4 da auditoria de UI: rótulos humanos e recibos.
import { camposLegiveis } from './estado'
describe('cartões da fase 4', () => {
  it('registro da ação: rótulos com acento, listas e textos inteiros, id técnico como código e sem ids longos', () => {
    const longo = 'x'.repeat(900)
    expect(camposLegiveis({ destinatarios: 24, nomes: ['VIP', 'Retorno'], mensagem: longo, modelo: 'retorno_checkup', id: '0f4c1a2b-1111-4222-8333-444455556666' })).toEqual([
      { rotulo: 'Destinatários', valor: '24', codigo: false },
      { rotulo: 'Nomes', valor: 'VIP, Retorno', codigo: false },
      { rotulo: 'Mensagem', valor: longo, codigo: false },
      { rotulo: 'Modelo de mensagem', valor: 'retorno_checkup', codigo: true },
    ])
  })
  it('decidida vira recibo de uma linha que abre para ver o que foi', () => {
    render(<CartaoAprovacao a={aprovacao({ estado: 'aprovada' })} aoBuscarPrevia={vi.fn()} aoDecidir={vi.fn()} />)
    expect(screen.getByText('Aprovada')).toBeTruthy()
    const recibo = screen.getByRole('button', { expanded: false })
    fireEvent.click(recibo)
    expect(screen.getByRole('button', { expanded: true })).toBeTruthy()
  })
})

// Fase 5 da auditoria de UI: a lista de conversas por data.
import { agruparPorData } from './acesso'
describe('agruparPorData', () => {
  it('Hoje, Últimos 7 dias e Mais antigas; grupo vazio some', () => {
    const agora = new Date('2026-12-02T15:00:00').getTime()
    const c = (id: string, em: string) => ({ id, nivel: 'auto' as const, estado: 'livre' as const, titulo: id, atualizadaEm: new Date(em).toISOString() })
    const g = agruparPorData([c('a', '2026-12-02T09:00:00'), c('b', '2026-11-28T10:00:00'), c('c', '2026-10-01T10:00:00')], agora)
    expect(g.map((x) => [x.nome, x.itens.map((i) => i.id)])).toEqual([['Hoje', ['a']], ['Últimos 7 dias', ['b']], ['Mais antigas', ['c']]])
    expect(agruparPorData([c('a', '2026-12-02T09:00:00')], agora).map((x) => x.nome)).toEqual(['Hoje'])
  })
})

import { MemoryRouter } from 'react-router-dom'
import { Turno } from './Turno'
describe('fase 6: polimento', () => {
  it('tabela sem grade: números (com negrito, %, R$) à direita; texto e coluna mista à esquerda', () => {
    render(<TextoRico texto={'| Canal | Atendimentos | Taxa | Valor | Obs |\n|---|---|---|---|---|\n| IA | **293** | 72,5% | R$ 1.200,00 | ok |\n| Equipe | 109 | 27,5% | R$ 90,00 | 3 dias |'} />)
    const alinhamento = screen.getAllByRole('columnheader').map((h) => h.className.includes('text-right'))
    expect(alinhamento).toEqual([false, true, true, true, false])
    expect(screen.getByText('109').className).toContain('tabular-nums')
  })

  it('o alinhamento do separador manda (---: direita, :---: não)', () => {
    render(<TextoRico texto={'| A | B |\n|:-:|--:|\n| 1 | x |'} />)
    expect(screen.getAllByRole('columnheader').map((h) => h.className.includes('text-right'))).toEqual([false, true])
  })

  it('ações da resposta em ícones: copiar, útil e não útil; a nota da trilha fica marcada e pode mudar', async () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [ev('turno', { pedido: 'Oi' }), ev('mensagem', { texto: 'Olá!' }), ev('fim_turno', { motivo: 'end_turn' })])
    const writeText = vi.fn(async () => {})
    Object.assign(navigator, { clipboard: { writeText } })
    const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }
    const { rerender } = render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    expect(document.body.textContent).not.toMatch(/👍|👎/)
    fireEvent.click(screen.getByRole('button', { name: 'Copiar resposta' }))
    expect(writeText).toHaveBeenCalledWith('Olá!')
    await vi.waitFor(() => expect(lerAvisos().some((a) => a.texto === 'Copiado')).toBe(true))
    const [{ seq: seqDaResposta }] = separarResposta(e.turnos[0]).resposta
    rerender(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{ [seqDaResposta]: 'boa' }} acoes={acoes} /></MemoryRouter>)
    const util = screen.getByRole('button', { name: 'Resposta útil' }) as HTMLButtonElement
    expect(util.getAttribute('aria-pressed')).toBe('true')
    expect(util.disabled).toBe(false)
  })
})

import { Cabecalho } from './Cabecalho'
import { lerAvisos } from './avisos'
import { conversaEmMarkdown } from './estado'
describe('fase 7: estrutura v3', () => {
  it('exporta a conversa em Markdown: título, cada pedido e a resposta final (sem a trilha)', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'Como foi o mês?' }),
      ev('ferramenta', { id: 'u1', nome: 'consultar_metricas', rotulo: 'Consultou as métricas', icone: 'dados' }),
      ev('resultado', { usoId: 'u1', erro: false }),
      ev('mensagem', { texto: 'Foram **402** atendimentos.' }),
      ev('fim_turno', { motivo: 'end_turn' }),
    ])
    const md = conversaEmMarkdown(e, 'Atendimento de novembro', new Date('2026-12-02T12:00:00'))
    expect(md).toContain('# Atendimento de novembro')
    expect(md).toContain('## Como foi o mês?')
    expect(md).toContain('Foram **402** atendimentos.')
    expect(md).toContain('02/12/2026')
    expect(md).not.toContain('Consultou as métricas')
  })

  it('o título abre as Recentes e troca de conversa', () => {
    const aoEscolher = vi.fn()
    const aoAbrirRecentes = vi.fn()
    const recentes = [
      { id: 'a', nivel: 'auto' as const, estado: 'livre' as const, titulo: 'Atendimento de novembro', atualizadaEm: '2026-12-02T10:00:00Z' },
      { id: 'b', nivel: 'auto' as const, estado: 'trabalhando' as const, titulo: 'Campanha de retorno', atualizadaEm: '2026-12-02T09:00:00Z' },
    ]
    render(<MemoryRouter><Cabecalho cab={{ recentes, aoEscolher, aoNova: vi.fn(), aoAbrirRecentes }} conversaId="a" titulo="Atendimento de novembro" agente="avancado" aoExportar={vi.fn()} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Atendimento de novembro/ }))
    expect(aoAbrirRecentes).toHaveBeenCalled()
    expect(screen.getByText('Recentes')).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: /Exportar \(\.md\)/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Campanha de retorno/ }))
    expect(aoEscolher).toHaveBeenCalledWith('b')
  })
})

import { FolhaDoArtefato, Indicadores } from './Artefatos'
import { artefatosDaConversa, csvDaTabela, lerArtefato, segmentosDaMensagem, tabelasDoMarkdown, textoLegivel } from './leitorDeArtefatos'
const BLOCO_REL = [
  'Novembro fechou bem.',
  '',
  '```artefato',
  'tipo: relatorio',
  'titulo: Relatório · novembro',
  'descricao: comparado com outubro',
  'indicadores: Atendimentos = 1.284 (↑ 9%); IA resolveu = 71%',
  'abrir: /dashboard?x=1',
  '---',
  '| Unidade | Atendimentos |',
  '|---|---|',
  '| Petrópolis | 512 |',
  '| Friburgo; centro | 398 |',
  '```',
  '',
  'Quer que eu distribua?',
].join('\n')

describe('fase 9: artefatos', () => {
  it('separa texto e artefato; lê cabeçalho, indicadores e a rota permitida', () => {
    const s = segmentosDaMensagem(BLOCO_REL, 7)
    expect(s.map((x) => x.tipo)).toEqual(['texto', 'artefato', 'texto'])
    const a = (s[1] as { artefato: NonNullable<ReturnType<typeof lerArtefato>> }).artefato
    expect(a.tipo).toBe('relatorio')
    expect(a.titulo).toBe('Relatório · novembro')
    expect(a.indicadores).toEqual([{ rotulo: 'Atendimentos', valor: '1.284', variacao: '↑ 9%' }, { rotulo: 'IA resolveu', valor: '71%', variacao: null }])
    expect(a.abrir).toBe('/dashboard')
    expect(a.seq).toBe(7)
  })

  it('rota fora da lista não vira link; sem título não é artefato; bloco ainda chegando vira "montando"', () => {
    expect(lerArtefato('titulo: X\nabrir: https://site.mal\n---\nok', 1)?.abrir).toBeNull()
    expect(lerArtefato('tipo: tabela\n---\nsem título', 1)).toBeNull()
    expect(segmentosDaMensagem('Olha só:\n```artefato\ntipo: relatorio\ntitulo: X', 1).map((x) => x.tipo)).toEqual(['texto', 'montando'])
  })

  it('mesmo título em pedidos diferentes vira versões; copiar e exportar levam título + conteúdo', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [
      ev('turno', { pedido: 'relatório' }), ev('mensagem', { texto: BLOCO_REL }), ev('fim_turno', { motivo: 'end_turn' }),
      ev('turno', { pedido: 'corrija' }), ev('mensagem', { texto: BLOCO_REL.replace('512', '513') }), ev('fim_turno', { motivo: 'end_turn' }),
    ])
    const g = artefatosDaConversa(e, (t) => separarResposta(t).resposta)
    expect(g).toHaveLength(1)
    expect(g[0].versoes.map((v) => v.corpo.includes('513'))).toEqual([false, true])
    expect(textoLegivel(BLOCO_REL)).toContain('### Relatório · novembro')
    expect(textoLegivel(BLOCO_REL)).not.toContain('```')
  })

  it('CSV para o Excel em português: ponto e vírgula, aspas e BOM; sem negrito', () => {
    const [t] = tabelasDoMarkdown('| A | B |\n|---|---|\n| **x** | 1 |\n| y; z | 2 |')
    expect(t).toEqual([['A', 'B'], ['x', '1'], ['y; z', '2']])
    expect(csvDaTabela(t)).toBe('\uFEFFA;B\r\nx;1\r\n"y; z";2\r\n')
  })

  it('a folha mostra título, indicadores, tabela, versões e o atalho para a tela do app', () => {
    const v1 = lerArtefato('tipo: relatorio\ntitulo: R\nindicadores: A = 1\nabrir: /dashboard\n---\n| X | Y |\n|---|---|\n| a | 1 |', 3)!
    const v2 = { ...v1, seq: 9 }
    const aoTrocarVersao = vi.fn()
    render(<MemoryRouter><FolhaDoArtefato versoes={[v1, v2]} indice={1} aoTrocarVersao={aoTrocarVersao} aoFechar={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'R', level: 2 })).toBeTruthy()
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Abrir em Dashboard/ }).getAttribute('href')).toBe('/dashboard')
    fireEvent.click(screen.getByRole('button', { name: 'Versão anterior' }))
    expect(aoTrocarVersao).toHaveBeenCalledWith(0)
  })

  it('indicadores em cartões', () => {
    render(<Indicadores itens={[{ rotulo: 'Atendimentos', valor: '40', variacao: '↑ 9%' }]} />)
    expect(screen.getByRole('list', { name: 'Números-chave' }).textContent).toContain('40')
  })
})

import { useState as useEstado } from 'react'
import { CaixaDePedido, type ModosDoPedido } from './CaixaDePedido'
import { filtrarTarefas, gatilhoDoTexto, primeiroEspaco } from './comandos'
describe('fase 10: "/", "@" e "+"', () => {
  it('gatilhos: "/" só no começo; "@" no fim do que vem antes do cursor', () => {
    expect(gatilhoDoTexto('/rel', 4)).toEqual({ tipo: 'comando', busca: 'rel' })
    expect(gatilhoDoTexto('olá /rel', 8)).toBeNull()
    expect(gatilhoDoTexto('compare @Reto', 13)).toEqual({ tipo: 'mencao', busca: 'reto', inicio: 8 })
    expect(gatilhoDoTexto('email@site', 10)).toBeNull()
    expect(filtrarTarefas('camp').map((t) => t.comando)).toEqual(['campanha'])
    expect(primeiroEspaco('Analise o funil [nome do funil]: x')).toEqual([16, 31])
  })

  function Caixa({ aoEnviar = vi.fn() }: { aoEnviar?: () => void }) {
    const [texto, setTexto] = useEstado('')
    const [modos, setModos] = useEstado<ModosDoPedido>({ entrevista: false, profunda: false })
    return (
      <CaixaDePedido texto={texto} aoMudar={setTexto} aoEnviar={aoEnviar} aoParar={vi.fn()} ocupado={false} podeParar placeholder="Peça" fila={[]} aoTirarDaFila={vi.fn()} modos={modos} aoMudarModos={setModos} />
    )
  }

  it('"/" abre as tarefas prontas; ↓ e Enter escolhem e põem o texto (sem enviar)', () => {
    const aoEnviar = vi.fn()
    render(<Caixa aoEnviar={aoEnviar} />)
    const caixa = screen.getByRole('combobox')
    fireEvent.change(caixa, { target: { value: '/', selectionStart: 1 } })
    expect(screen.getByRole('listbox', { name: 'Tarefas prontas' })).toBeTruthy()
    expect(screen.getAllByRole('option').length).toBeGreaterThan(4)
    fireEvent.keyDown(caixa, { key: 'ArrowDown' })
    fireEvent.keyDown(caixa, { key: 'Enter' })
    expect((caixa as HTMLTextAreaElement).value).toMatch(/^Monte o relatório de atendimento de \[mês\]/)
    expect(aoEnviar).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('Esc fecha a paleta e o Enter seguinte envia', () => {
    const aoEnviar = vi.fn()
    render(<Caixa aoEnviar={aoEnviar} />)
    const caixa = screen.getByRole('combobox')
    fireEvent.change(caixa, { target: { value: '/fila', selectionStart: 5 } })
    fireEvent.keyDown(caixa, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.keyDown(caixa, { key: 'Enter' })
    expect(aoEnviar).toHaveBeenCalled()
  })

  it('o "+" liga "Análise aprofundada", que aparece como pílula e desliga no ×', () => {
    render(<Caixa />)
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções do pedido' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Análise aprofundada/ }))
    expect(screen.getByRole('button', { name: 'Desligar Análise aprofundada' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Desligar Análise aprofundada' }))
    expect(screen.queryByRole('button', { name: 'Desligar Análise aprofundada' })).toBeNull()
  })
})

import { waitFor } from '@testing-library/react'
import { copilotoApi } from './api'
import { ApagarConversa } from './ApagarConversa'
import { useAcoesDaConversa } from './useAcoesDaConversa'
describe('fase 8: renomear, fixar e apagar', () => {
  const recentes = [{ id: 'a', nivel: 'auto' as const, estado: 'livre' as const, titulo: 'Atendimento de novembro', atualizadaEm: '2026-12-02T10:00:00Z', fixada: false }]
  const acoesFalsas = () => ({ renomear: vi.fn(async () => {}), fixar: vi.fn(async () => {}), pedirApagar: vi.fn() })

  it('Renomear troca o título por um campo; Enter salva o nome novo', () => {
    const acoes = acoesFalsas()
    render(<MemoryRouter><Cabecalho cab={{ recentes, aoEscolher: vi.fn(), aoNova: vi.fn(), acoes }} conversaId="a" titulo="Atendimento de novembro" agente={null} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Atendimento de novembro/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Renomear' }))
    const campo = screen.getByRole('textbox', { name: 'Nome da conversa' })
    fireEvent.change(campo, { target: { value: 'Novembro: IA x equipe' } })
    fireEvent.keyDown(campo, { key: 'Enter' })
    expect(acoes.renomear).toHaveBeenCalledWith('a', 'Novembro: IA x equipe')
  })

  it('Esc desiste de renomear; Fixar e Apagar chamam as ações da conversa aberta', () => {
    const acoes = acoesFalsas()
    render(<MemoryRouter><Cabecalho cab={{ recentes, aoEscolher: vi.fn(), aoNova: vi.fn(), acoes }} conversaId="a" titulo="Atendimento de novembro" agente={null} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Atendimento de novembro/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Renomear' }))
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Nome da conversa' }), { key: 'Escape' })
    expect(acoes.renomear).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Atendimento de novembro/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Fixar' }))
    expect(acoes.fixar).toHaveBeenCalledWith('a', true)
    fireEvent.click(screen.getByRole('button', { name: /Atendimento de novembro/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Apagar conversa' }))
    expect(acoes.pedirApagar).toHaveBeenCalledWith('a', 'Atendimento de novembro', 1, undefined)
  })

  it('apagar pede confirmação; confirmado, chama o gateway e avisa quem usa', async () => {
    const apagar = vi.spyOn(copilotoApi, 'apagar').mockResolvedValue({})
    const aoApagada = vi.fn()
    const aoMudar = vi.fn()
    function Tela() {
      const { acoes, dialogo } = useAcoesDaConversa(aoMudar, aoApagada)
      return (<><button type="button" onClick={() => acoes.pedirApagar('a', 'Atendimento de novembro')}>apagar</button><ApagarConversa dialogo={dialogo} /></>)
    }
    render(<Tela />)
    fireEvent.click(screen.getByRole('button', { name: 'apagar' }))
    expect(screen.getByRole('heading', { name: 'Apagar a conversa?' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Apagar' }))
    await waitFor(() => expect(aoApagada).toHaveBeenCalledWith('a'))
    expect(apagar).toHaveBeenCalledWith('a')
    expect(aoMudar).toHaveBeenCalled()
    apagar.mockRestore()
  })
})

import { problemaDoArquivo } from './anexosNaCaixa'
describe('fase 11: anexos', () => {
  it('regras da tela: tipos aceitos, vazio e 10 MB', () => {
    expect(problemaDoArquivo('pacientes.xlsx', 2000)).toBeNull()
    expect(problemaDoArquivo('foto.HEIC', 2000)).toMatch(/Tipo não aceito/)
    expect(problemaDoArquivo('a.pdf', 0)).toBe('Arquivo vazio')
    expect(problemaDoArquivo('a.pdf', 11 * 1024 * 1024)).toBe('Passa de 10 MB')
  })

  it('chips com o estado, o aviso de dados de pacientes e o enviar esperando o arquivo subir', () => {
    const aoEnviar = vi.fn()
    const aoTirarAnexo = vi.fn()
    render(
      <CaixaDePedido texto="Resuma a planilha" aoMudar={vi.fn()} aoEnviar={aoEnviar} aoParar={vi.fn()} ocupado={false} podeParar placeholder="" fila={[]} aoTirarDaFila={vi.fn()}
        anexos={[{ chave: 'a1', nome: 'pacientes.xlsx', tamanho: 214 * 1024, estado: 'subindo' }, { chave: 'a2', nome: 'x.exe', tamanho: 10, estado: 'erro', erro: 'Tipo não aceito' }]}
        aoAnexar={vi.fn()} aoTirarAnexo={aoTirarAnexo} />,
    )
    expect(screen.getByText('Enviando…')).toBeTruthy()
    expect(screen.getByText(/Tipo não aceito/)).toBeTruthy()
    expect(screen.getByText(/pode ter dados de pacientes/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
    expect(aoEnviar).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Tirar o anexo x.exe' }))
    expect(aoTirarAnexo).toHaveBeenCalledWith('a2')
  })

  it('soltar arquivo na caixa anexa', () => {
    const aoAnexar = vi.fn()
    render(<CaixaDePedido texto="" aoMudar={vi.fn()} aoEnviar={vi.fn()} aoParar={vi.fn()} ocupado={false} podeParar placeholder="" fila={[]} aoTirarDaFila={vi.fn()} aoAnexar={aoAnexar} />)
    const arquivo = new File(['a;b'], 'lista.csv', { type: 'text/csv' })
    const alvo = screen.getByRole('combobox').closest('div.c5-caixa') as HTMLElement
    fireEvent.drop(alvo, { dataTransfer: { files: [arquivo], types: ['Files'] } })
    expect(aoAnexar).toHaveBeenCalledWith([arquivo])
  })

  it('o pedido mostra os arquivos que foram junto', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [ev('turno', { pedido: 'Resuma', anexos: [{ id: 'x1', nome: 'precos.pdf', tipo: 'application/pdf', tamanho: 3 * 1024 * 1024 }] }), ev('fim_turno', { motivo: 'end_turn' })])
    expect(e.turnos[0].anexos).toEqual([{ id: 'x1', nome: 'precos.pdf', tamanho: 3 * 1024 * 1024 }])
    const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }
    render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    // 26/12: o anexo é uma miniatura; sem a prévia (a tela foi recarregada), a ficha do tipo, com o nome e o selo.
    const ficha = screen.getByRole('listitem', { name: 'precos.pdf, 3,0 MB' })
    expect(screen.getByRole('list', { name: 'Arquivos anexados ao pedido' }).contains(ficha)).toBe(true)
    expect(ficha.getAttribute('title')).toBe('precos.pdf · 3,0 MB')
    expect(ficha.textContent).toContain('precos')
    expect(ficha.textContent).toContain('PDF')
  })
})

import { ConfiguracoesDoCopiloto } from './ConfiguracoesDoCopiloto'
import { lerPadroes } from './padroes'
describe('fase 12: arquivos gerados e Configurações', () => {
  it('o arquivo gerado aparece no turno, uma vez, com "Baixar"', async () => {
    seq = 0
    const arq = { id: 'g1', nome: 'atendimento-novembro.xlsx', mime: 'application/vnd.ms-excel', tamanho: 9 * 1024 }
    const e = aplicarEventos(estadoVazio(), [ev('turno', { pedido: 'Me manda em planilha' }), ev('arquivo', arq), ev('arquivo', arq), ev('mensagem', { texto: 'Pronto.' }), ev('fim_turno', { motivo: 'end_turn' })])
    expect(e.turnos[0].arquivos).toHaveLength(1)
    const baixarArquivo = vi.fn(async () => {})
    const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, baixarArquivo }
    render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} /></MemoryRouter>)
    expect(screen.getByRole('list', { name: 'Arquivos para baixar' }).textContent).toContain('atendimento-novembro.xlsx')
    fireEvent.click(screen.getByRole('button', { name: /Baixar/ }))
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalledWith('g1', 'atendimento-novembro.xlsx'))
  })

  it('Geral: o nível e o modo padrão ficam para a próxima conversa', () => {
    localStorage.removeItem('copiloto:padroes')
    render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('radio', { name: 'Avançado' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Planejar' }))
    expect(lerPadroes()).toEqual({ nivel: 'avancado', modo: 'planejar' })
  })

  it('Personalização: lê do gateway e salva o que a pessoa escolheu', async () => {
    const ler = vi.spyOn(copilotoApi, 'preferencias').mockResolvedValue({ tamanho: 'equilibradas', visual: 'completo', sobre: '' })
    const salvar = vi.spyOn(copilotoApi, 'salvarPreferencias').mockImplementation(async (p) => p)
    render(<MemoryRouter><ConfiguracoesDoCopiloto aberta aoFechar={vi.fn()} inicial="personalizacao" /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('radio', { name: 'Curtas' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Simples' }))
    fireEvent.change(screen.getByRole('textbox', { name: /devo saber sobre você/ }), { target: { value: 'Cuido de Petrópolis.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith({ tamanho: 'curtas', visual: 'simples', sobre: 'Cuido de Petrópolis.' }))
    await vi.waitFor(() => expect(lerAvisos().some((a) => a.texto === 'Preferências salvas')).toBe(true))
    ler.mockRestore(); salvar.mockRestore()
  })
})

describe('visual v5: versões do pedido', () => {
  it('editar abre o campo e manda o texto novo; ‹ 1/2 › troca de versão', () => {
    seq = 0
    const e = aplicarEventos(estadoVazio(), [ev('turno', { pedido: 'Como foi novembro?' }), ev('mensagem', { texto: 'Bem.' }), ev('fim_turno', { motivo: 'end_turn' })])
    const editar = vi.fn()
    const aoIr = vi.fn()
    const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, editar }
    render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} versoes={{ atual: 0, total: 2, aoIr }} /></MemoryRouter>)
    expect(screen.getByText('1/2')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Versão anterior' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Próxima versão' }))
    expect(aoIr).toHaveBeenCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Editar e reenviar' }))
    const campo = screen.getByRole('textbox', { name: 'Editar o pedido' })
    fireEvent.change(campo, { target: { value: 'Como foi novembro em Petrópolis?' } })
    fireEvent.keyDown(campo, { key: 'Enter' })
    expect(editar).toHaveBeenCalledWith(e.turnos[0].seq, 'Como foi novembro em Petrópolis?')
  })
})

import { agruparTrilha, Atividade } from './Atividade'
import { mesPorExtenso, tituloDaAprovacao } from './estado'
describe('bateria na homologação (04/12)', () => {
  const etapa = (seq: number, texto: string, erro = false) => ({ tipo: 'etapa' as const, seq, id: `e${seq}`, texto, icone: 'dados', menor: false, fonte: 'conversas', erro })

  it('a trilha junta linhas iguais seguidas com a contagem', () => {
    const linhas = agruparTrilha([etapa(1, 'Consultou as conversas'), etapa(2, 'Consultou as conversas'), etapa(3, 'Leu mensagens'), etapa(4, 'Consultou as conversas')])
    expect(linhas.map((l) => l.vezes)).toEqual([2, 1, 1])
  })

  it('recusa da pessoa não aparece como falha', () => {
    render(<Atividade plano={[]} trilha={[etapa(1, 'Consultou as etiquetas'), etapa(2, 'Pediu para: salvar etiqueta', true)]} emAndamento={false} suaVez={false} inicioEm="2026-12-04T04:00:00Z" fimEm="2026-12-04T04:00:20Z" motivoDoFim="end_turn" aoVivo={false} recusadas={1} />)
    expect(screen.queryByText(/falha/)).toBeNull()
    expect(screen.getByText(/você recusou 1 mudança/)).toBeTruthy()
  })

  it('o cartão diz o objeto e a franquia diz o mês por extenso', () => {
    expect(tituloDaAprovacao({ nome: 'salvar_etiqueta', entrada: { nome: 'Teste de interface', cor: '#3b82f6' }, critica: false }).titulo).toBe('Criar a etiqueta Teste de interface')
    expect(tituloDaAprovacao({ nome: 'salvar_etiqueta', entrada: { id: 'x', nome: 'VIP' }, critica: false }).titulo).toBe('Mudar a etiqueta VIP')
    expect(mesPorExtenso('2026-12')).toBe('dezembro de 2026')
  })
})
