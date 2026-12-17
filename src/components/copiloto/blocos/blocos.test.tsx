import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AxiosError } from 'axios'
import { limparSessao } from '@/lib/limpezaDaSessao'
import { api } from '@/services/api'
import type { EventoDaTrilha } from '../api'
import { aplicarEventos, conversaEmMarkdown, estadoVazio, separarResposta } from '../estado'
import { Turno, type AcoesDoTurno } from '../Turno'
import { cercasDeBloco } from './cerca'
import { arranjar } from './ordemDoFluxo'
import { ler, lerCorpo, limparLeituras } from './ponte'
import { segmentosAoVivo, segmentosDaResposta } from './segmentos'
import { mensagemEmTexto, textoDoBloco, variacaoDe } from './texto'
import { lerBlocos, type BlocoDoChat, type BlocoGravado } from './tipos'

const CERCA = '```bloco\n{"tipo":"barras"}\n```'
const BARRAS: BlocoDoChat = {
  tipo: 'barras', titulo: 'Respostas por campanha', sub: 'respostas sobre entregues', fonte: 'F1', formato: 'percentual', destaque: 0,
  itens: [{ rotulo: 'Pesquisa', medida: { num: 41, den: 135 } }, { rotulo: 'Outubro Rosa', medida: { num: 42, den: 305 } }],
}
const PERIODO = { de: '2026-11-18', ate: '2026-12-17' }

/** A mensagem com uma cerca por bloco, como o gateway grava. */
function mensagem(blocos: Array<{ bloco?: BlocoDoChat; estado?: BlocoGravado['estado'] }>, depois = 'Depois.') {
  let texto = 'Antes.\n\n'
  const gravados = blocos.map(({ bloco, estado = 'ok' }) => {
    const inicio = texto.length
    texto += CERCA
    const fim = texto.length
    texto += '\n\n'
    return { inicio, fim, estado, ...(bloco ? { bloco } : {}) }
  })
  return { texto: texto + depois, blocos: gravados }
}

const acoes = (extra: Partial<AcoesDoTurno> = {}): AcoesDoTurno => ({
  decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1, ...extra,
})
const trilha = (...evs: Array<Record<string, unknown>>) =>
  aplicarEventos(estadoVazio(), [{ tipo: 'turno', pedido: 'Como foi?' }, ...evs].map((e, i) => ({ seq: i + 1, em: '2026-12-17T10:00:00Z', ...e })) as unknown as EventoDaTrilha[])
function mostrar(evs: Array<Record<string, unknown>>, a = acoes()) {
  const e = trilha(...evs)
  return render(<MemoryRouter><Turno t={e.turnos[0]} ultimo aoVivoDesde={0} avaliacoes={{}} acoes={a} /></MemoryRouter>)
}
const comBloco = (bloco: BlocoDoChat, estado: BlocoGravado['estado'] = 'ok', a?: AcoesDoTurno) => mostrar([{ tipo: 'mensagem', ...mensagem([{ bloco, estado }]) }, { tipo: 'fim_turno', motivo: 'end_turn' }], a)

beforeEach(() => {
  limparLeituras()
  // O setup simula um observador que nunca avisa: aqui, o bloco já está na tela.
  vi.stubGlobal('IntersectionObserver', class { cb: (v: unknown[]) => void; constructor(cb: (v: unknown[]) => void) { this.cb = cb } observe() { this.cb([{ isIntersecting: true }]) } disconnect() {} unobserve() {} })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('a cerca na mensagem', () => {
  it('a gravada troca cada cerca pelo bloco que o gateway mandou; o texto em volta fica', () => {
    const m = mensagem([{ bloco: BARRAS }, { estado: 'invalido' }, { bloco: BARRAS, estado: 'texto' }])
    expect(segmentosDaResposta(m.texto, 1, lerBlocos(m.blocos, m.texto.length)).map((s) => (s.tipo === 'bloco' ? `bloco:${s.conferir}` : s.tipo))).toEqual(['texto', 'bloco:false', 'bloco:nao_bateu', 'texto'])
  })
  it('a cerca que o gateway não conferiu nunca aparece, nem como código', () => {
    expect(segmentosDaResposta(`Oi.\n${CERCA}\nFim.`, 1)).toEqual([{ tipo: 'texto', texto: 'Oi.\n\nFim.' }])
  })
  it('o artefato continua com o leitor dele, ao lado do bloco', () => {
    const artefato = '```artefato\ntipo: tabela\ntitulo: Contatos\n---\n| A |\n|---|\n| 1 |\n```'
    expect(segmentosDaResposta(`${artefato}\n\n${CERCA}`, 1, [{ inicio: artefato.length + 2, fim: artefato.length + 2 + CERCA.length, estado: 'ok', bloco: BARRAS }]).map((s) => s.tipo)).toEqual(['artefato', 'bloco'])
  })
  it('um bloco dentro do artefato sai sem partir o artefato, gravado e ao vivo', () => {
    const texto = `\`\`\`artefato\ntipo: documento\ntitulo: Plano\n---\nAntes\n${CERCA}\nDepois\n\`\`\`\nFim.`
    const inicio = texto.indexOf(CERCA)
    for (const s of [segmentosDaResposta(texto, 1, [{ inicio, fim: inicio + CERCA.length, estado: 'invalido' }]), segmentosDaResposta(texto, 1), segmentosAoVivo(texto)]) {
      expect(s.map((x) => x.tipo)).toEqual(['artefato', 'texto'])
      expect(s[0]).toMatchObject({ artefato: { corpo: 'Antes\n\nDepois' } })
    }
  })
  it('ao vivo, a cerca vira a planta do tipo certo, aberta ou já fechada; a abertura pela metade não pisca', () => {
    expect(segmentosAoVivo('Vou mostrar.\n```bloco\n{"tipo":"numeros","it')).toEqual([{ tipo: 'texto', texto: 'Vou mostrar.' }, { tipo: 'montando_bloco', visual: 'numeros' }])
    expect(segmentosAoVivo(`${CERCA}\nE então`).map((s) => s.tipo)).toEqual(['montando_bloco', 'texto'])
    expect(segmentosAoVivo('Texto.\n```blo')).toEqual([{ tipo: 'texto', texto: 'Texto.' }])
  })
  it('posição fora do texto, fora de ordem ou de um tipo que esta tela não conhece não desenha', () => {
    expect(lerBlocos([{ inicio: 0, fim: 999, estado: 'ok', bloco: BARRAS }], 10)).toEqual([])
    expect(lerBlocos([{ inicio: 5, fim: 8, estado: 'ok', bloco: BARRAS }, { inicio: 2, fim: 4, estado: 'ok', bloco: BARRAS }], 10)).toHaveLength(1)
    expect(lerBlocos([{ inicio: 0, fim: 5, estado: 'ok', bloco: { tipo: 'holograma' } }], 10)).toEqual([{ inicio: 0, fim: 5, estado: 'invalido' }])
    expect(lerBlocos('x', 10)).toEqual([])
  })
  it('a trilha de andamento mostra só o texto da mensagem', () => {
    const e = trilha({ tipo: 'mensagem', texto: `Vou olhar.\n${CERCA}` }, { tipo: 'ferramenta', id: 'a', nome: 'x', rotulo: 'Consultou' }, { tipo: 'mensagem', texto: 'Pronto.' })
    expect(separarResposta(e.turnos[0]).trilha.find((x) => x.tipo === 'mensagem')).toMatchObject({ texto: 'Vou olhar.\n' })
  })
  it('muitas cercas abertas no texto ao vivo não travam a tela', () => {
    const t = performance.now()
    cercasDeBloco('```bloco\n{}\n'.repeat(20_000))
    segmentosAoVivo('a\n'.repeat(50_000) + '```bloco\n{')
    expect(performance.now() - t).toBeLessThan(800)
  })
})

describe('em palavras', () => {
  it('copiar e exportar levam os números, sem cerca nem JSON', () => {
    const m = mensagem([{ bloco: BARRAS }])
    const esperado = 'Antes.\n\nRespostas por campanha (respostas sobre entregues):\n- Pesquisa: 30% (41 de 135)\n- Outubro Rosa: 14% (42 de 305)\n\nDepois.'
    expect(mensagemEmTexto(m)).toBe(esperado)
    expect(conversaEmMarkdown(trilha({ tipo: 'mensagem', ...m }), 'Teste')).toContain(esperado)
  })
  it('a variação da taxa é em pontos; a do resto, em porcentagem; antes zero não tem', () => {
    expect([variacaoDe(74, 58, true)?.texto, variacaoDe(50, 100, false)?.texto, variacaoDe(0, 5, false), variacaoDe(10, 10, false)?.texto]).toEqual(['−16 p.p.', '+100%', null, '0%'])
  })
})

describe('os blocos desenhados', () => {
  it('barras: o nome acessível traz os números, a base aparece e só o destaque muda de cor', () => {
    comBloco(BARRAS)
    const f = screen.getByRole('figure', { name: /Pesquisa: 30% \(41 de 135\)/ })
    const itens = within(f).getAllByRole('listitem')
    expect(itens.map((i) => i.textContent)).toEqual(['Pesquisa30%41 de 135', 'Outubro Rosa14%42 de 305'])
    expect(itens.map((i) => i.className)).toEqual(['c5-bl-dest', ''])
    expect(screen.getByText('Antes.')).toBeInTheDocument()
    expect(screen.queryByText(/"tipo"/)).toBeNull()
  })
  it('o número que não bateu sai em texto, com o aviso, e não como gráfico', () => {
    comBloco(BARRAS, 'texto')
    expect(screen.getByRole('note')).toHaveTextContent('Confira antes de usar')
    expect(screen.getByRole('note')).toHaveTextContent('Outubro Rosa: 14% (42 de 305)')
    expect(screen.queryByRole('figure')).toBeNull()
  })
  it('sem como comparar, o aviso diz isso, e não que o número está errado', () => {
    const m = mensagem([{ bloco: BARRAS, estado: 'texto' }])
    mostrar([{ tipo: 'mensagem', texto: m.texto, blocos: [{ ...m.blocos[0], motivos: ['sem_fonte'] }] }])
    expect(screen.getByRole('note')).toHaveTextContent('Não consegui conferir os números daqui')
  })
  it('o alerta com número que a conversa não leu fica na tela, com a ressalva', () => {
    comBloco({ tipo: 'alerta', nivel: 'grave', titulo: 'Fila', frase: 'São 312 sem resposta.', semFonte: true })
    expect(screen.getByRole('region', { name: /Fila/ })).toHaveTextContent('confira antes de usar')
  })
  it('números: zero é zero, sem dado é traço com o motivo, e a cor da variação segue o lado que melhora', () => {
    comBloco({ tipo: 'numeros', titulo: 'Dezembro', itens: [
      { rotulo: 'Campanhas', formato: 'numero', medida: { valor: 0 } },
      { rotulo: 'Atendimentos', formato: 'numero', medida: null, detalhe: 'sem registro desde 24/11' },
      { rotulo: '1ª resposta', formato: 'minutos', medida: { valor: 18 }, anterior: { valor: 24 }, melhor: 'desce' },
    ] })
    const [zero, sem, espera] = [...document.querySelectorAll('.c5-bl-n')]
    expect(zero.querySelector('.c5-bl-val')).toHaveTextContent('0')
    expect(sem).toHaveTextContent('sem dado')
    expect(sem).toHaveTextContent('sem registro desde 24/11')
    expect(espera.querySelector('.c5-bl-var-ok')).toHaveTextContent('−25%')
  })
  it('comparativo, plano, alerta e fluxo com a estrutura certa', () => {
    mostrar([{ tipo: 'mensagem', ...mensagem([
      { bloco: { tipo: 'comparativo', titulo: 'Semana', colunas: ['Antes', 'Agora'], pares: [{ rotulo: 'Passaram', formato: 'numero', antes: { valor: 50 }, depois: { valor: 100 }, melhor: 'desce' }] } },
      { bloco: { tipo: 'plano', titulo: 'Plano', etapas: [{ quando: '17/12', titulo: 'Encher', agora: true, estimativa: { de: 110, ate: 180, unidade: 'respostas', conferida: false } }, { quando: '26/12', titulo: 'Abrir' }] } },
      { bloco: { tipo: 'alerta', nivel: 'grave', titulo: 'Linha parada', frase: 'Sem mensagem.', abrir: '/settings/numbers' } },
      { bloco: { tipo: 'fluxo', titulo: 'Preço', nos: [{ id: 'a', rotulo: 'Fala de preço?', forma: 'decisao' }, { id: 'b', rotulo: 'Segue', forma: 'fim' }, { id: 'c', rotulo: 'Transfere', forma: 'fim' }], ligacoes: [{ de: 'a', para: 'b', rotulo: 'não' }, { de: 'a', para: 'c', rotulo: 'sim' }] } },
    ]) }])
    expect(screen.getByRole('row', { name: /Passaram 50 100 \+100%/ }).querySelector('.c5-bl-var-grave')).not.toBeNull()
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('110 a 180 respostas · confira antes de usar')
    expect(screen.getByRole('link', { name: 'Abrir as linhas de WhatsApp' })).toHaveAttribute('href', '/settings/numbers')
    expect(screen.getByText(/Alerta grave/)).toBeInTheDocument()
    const passos = within(screen.getByRole('figure', { name: /Preço/ })).getByRole('list')
    expect(passos).toHaveTextContent('Se não, vá para o passo 2')
    expect(passos).toHaveTextContent('Se sim, vá para o passo 3')
  })
  it('as ações mandam o pedido inteiro, e a dica mostra o que vai ser pedido', () => {
    const pedirDoBloco = vi.fn()
    comBloco({ tipo: 'acoes', itens: [{ rotulo: 'Etiquetar', pedido: 'Etiquete os 31 que responderam.' }] }, 'ok', acoes({ pedirDoBloco }))
    const b = screen.getByRole('button', { name: 'Etiquetar' })
    expect(b).toHaveAttribute('title', 'Vai pedir: “Etiquete os 31 que responderam.”')
    fireEvent.click(b)
    expect(pedirDoBloco).toHaveBeenCalledWith('Etiquete os 31 que responderam.')
  })
  it('"⋯" abre a tela da fonte e copia o bloco em texto', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    mostrar([
      { tipo: 'mensagem', ...mensagem([{ bloco: BARRAS }]) },
      { tipo: 'conferencia', estado: 'nao_se_aplica', conferidos: 0, semFonte: [], fontes: [{ codigo: 'F1', rotulo: 'Campanhas', tela: '/campaigns', filtros: {}, periodo: null, lidoEm: '2026-12-17T10:00:00Z' }] },
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Mais ações: Respostas por campanha' }))
    expect(screen.getByRole('menuitem', { name: 'Ver os dados' })).toHaveAttribute('href', '/campaigns')
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Copiar' })) })
    expect(writeText).toHaveBeenCalledWith(textoDoBloco(BARRAS))
  })
  it('um bloco que quebra ao desenhar não leva a resposta junto', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    comBloco({ tipo: 'comparativo', titulo: 'X' } as unknown as BlocoDoChat)
    expect(screen.getByText('Depois.')).toBeInTheDocument()
  })
})

describe('a métrica pela ponte', () => {
  const NUMEROS: BlocoDoChat = { tipo: 'numeros', titulo: 'Últimos 30 dias', itens: [{ rotulo: 'Atendimentos', formato: 'numero', melhor: 'sobe', leitura: { metrica: 'attendances', periodo: PERIODO, comparar: true } }] }
  it('busca com o período fechado, mostra o valor e a variação, e entra no nome acessível', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { itens: [{ metrica: 'attendances', unidade: 'count', valor: 1199, anterior: 1070 }], fonte: 'Oryon' } })
    comBloco(NUMEROS)
    expect(await screen.findByText('1.199')).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/telas/dados/valores', { params: { metricas: 'attendances', de: '2026-11-18', ate: '2026-12-17', comparar: 'anterior' } })
    expect(document.querySelector('.c5-bl-var-ok')).toHaveTextContent('+12%')
    expect(screen.getByRole('figure', { name: /Atendimentos: 1\.199 \(antes: 1\.070\) · 18\/11 a 17\/12/ })).toBeInTheDocument()
  })
  it('o número de agora diz a hora da leitura, e não o período do pedido; o nome da métrica aparece quando o rótulo é outro', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { itens: [{ metrica: 'conversations_open', nome: 'Conversas em aberto', unidade: 'count', valor: 31, anterior: null }], fonte: 'Oryon: números do painel · Centro · agora', lidoEm: '2026-12-17T17:05:00Z' } })
    comBloco({ tipo: 'numeros', titulo: 'Fila', itens: [{ rotulo: 'Esperando', formato: 'numero', leitura: { metrica: 'conversations_open', periodo: PERIODO } }] })
    expect(await screen.findByText('Conversas em aberto · agora (17/12 às 14h05)')).toBeInTheDocument()
    expect(screen.queryByText(/18\/11 a 17\/12/)).toBeNull()
  })
  it('sair da conta esquece as leituras: a próxima pessoa lê as dela', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { itens: [], fonte: '' } })
    const pedido = { chamada: 'valores', metrica: 'attendances', periodo: PERIODO } as const
    await ler(pedido)
    await ler(pedido)
    expect(get).toHaveBeenCalledTimes(1)
    limparSessao()
    await ler(pedido)
    expect(get).toHaveBeenCalledTimes(2)
  })
  it('a mesma leitura em dois blocos sai uma vez só', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { itens: [{ metrica: 'attendances', unidade: 'count', valor: 7, anterior: null }], fonte: '' } })
    mostrar([{ tipo: 'mensagem', ...mensagem([{ bloco: NUMEROS }, { bloco: NUMEROS }]) }])
    await waitFor(() => expect(screen.getAllByText('7')).toHaveLength(2))
    expect(get).toHaveBeenCalledTimes(1)
  })
  it('sem permissão diz isso; a falha de rede deixa tentar de novo', async () => {
    const get = vi.spyOn(api, 'get').mockRejectedValueOnce(new AxiosError('x', undefined, undefined, undefined, { status: 403, data: { erro: { codigo: 'sem_permissao', mensagem: 'interno' } } } as never))
    const { unmount } = comBloco(NUMEROS)
    expect(await screen.findByText(/O seu papel não mostra este número/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
    unmount()
    get.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce({ data: { itens: [{ metrica: 'attendances', unidade: 'count', valor: 5 }], fonte: '' } })
    comBloco(NUMEROS)
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('5')).toBeInTheDocument()
  })
  it('a série e a distribuição viram pontos; segundos viram minutos; o que vem fora do formato é falha', () => {
    expect(lerCorpo('serie', { unidade: 'seconds', nome: '1ª resposta', fonte: 'Oryon · 01/12/2026', pontos: [{ x: '2026-12-01', y: 1080 }, { x: '2026-12-02', y: null }], anterior: [{ x: '2026-11-01', y: 600 }] }))
      .toEqual({ formato: 'minutos', nome: '1ª resposta', pontos: [{ rotulo: '01/12', valor: 18, anterior: 10 }, { rotulo: '02/12', valor: null, anterior: null }] })
    expect(lerCorpo('distribuicao', { unidade: 'currency', itens: [{ rotulo: 'Centro', valor: 12.34 }] })).toEqual({ formato: 'reais', pontos: [{ rotulo: 'Centro', valor: 12.34 }] })
    expect([lerCorpo('valores', {}), lerCorpo('serie', null), lerCorpo('distribuicao', { itens: 'x' })]).toEqual([null, null, null])
  })
  it('a linha desenha o gráfico com o que a ponte trouxe', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { unidade: 'count', fonte: '', pontos: [{ x: '2026-12-01', y: 4 }, { x: '2026-12-02', y: 9 }], anterior: [{ x: '2026-11-01', y: 3 }, { x: '2026-11-02', y: 5 }] } })
    comBloco({ tipo: 'linha', titulo: 'Por dia', formato: 'numero', leitura: { metrica: 'attendances', periodo: PERIODO, por: 'dia', comparar: true } })
    expect(await screen.findByRole('figure', { name: /01\/12: 4\n- 02\/12: 9/ })).toBeInTheDocument()
    expect(screen.getByText('Período anterior')).toBeInTheDocument()
  })
})

describe('o arranjo do fluxo', () => {
  const no = (id: string) => ({ id, rotulo: id, forma: 'passo' as const })
  const lig = (...pares: string[]) => pares.map((p) => ({ de: p[0], para: p[1] }))
  it('cada passo fica depois de todos os que levam a ele', () => {
    expect(arranjar({ nos: [no('a'), no('b'), no('c'), no('d')], ligacoes: lig('ab', 'bc', 'ad', 'cd') }).niveis?.map((n) => n.map((x) => x.id))).toEqual([['a'], ['b'], ['c'], ['d']])
  })
  it('com volta, ou com passos demais lado a lado, vale a lista', () => {
    expect(arranjar({ nos: [no('a'), no('b')], ligacoes: lig('ab', 'ba') })).toEqual({ niveis: null, lista: [no('a'), no('b')] })
    expect(arranjar({ nos: ['a', 'b', 'c', 'd', 'e'].map(no), ligacoes: lig('ab', 'ac', 'ad', 'ae') }).niveis).toBeNull()
  })
})
