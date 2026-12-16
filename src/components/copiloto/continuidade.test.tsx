import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { EventoDaTrilha } from './api'
import { aplicarEventos, arquivosDaConversa, estadoVazio, type TurnoNaTela } from './estado'
import { resumoDoPonto } from './Continuidade'
import { Turno } from './Turno'

/** Onda 4, §10: o ponto da conversa, a entrega revisada, os arquivos com versões e os pontos a conferir. */

const EM = '2026-12-15T17:05:00Z'
/** Um evento ainda sem número: quem monta a trilha (`turno`, `conversa`) numera na ordem. */
type Def = readonly [tipo: string, dados: Record<string, unknown>]
const ev = (tipo: string, dados: Record<string, unknown> = {}): Def => [tipo, dados]
const trilha = (defs: Def[]): EventoDaTrilha[] => defs.map(([tipo, dados], i) => ({ seq: i + 1, tipo, em: EM, ...dados }))
const turno = (...meio: Def[]): TurnoNaTela => aplicarEventos(estadoVazio(), trilha([ev('turno', { pedido: 'Faça o relatório' }), ...meio])).turnos[0]
const acoes = { decidir: vi.fn(), responder: vi.fn(), avaliar: vi.fn(), repetir: vi.fn(), abrirArtefato: vi.fn(), versaoDoArtefato: () => 1 }
const mostrar = (t: TurnoNaTela, extra: Partial<Parameters<typeof Turno>[0]> = {}) => render(<MemoryRouter><Turno t={t} ultimo aoVivoDesde={999} avaliacoes={{}} acoes={acoes} {...extra} /></MemoryRouter>)
const texto = () => document.body.textContent ?? ''

describe('o ponto da conversa', () => {
  const ponto = { motivo: 'tamanho', pedidos: 12, acoes: 3, recusas: 1, arquivos: 2, nota: true }

  it('uma linha discreta, e "Ver o que levei" abre as contagens do evento, sem palavras técnicas', () => {
    mostrar(turno(ev('ponto', ponto)))
    expect(texto()).toContain('Organizei a conversa para continuar')
    expect(texto()).not.toContain('Levei')
    fireEvent.click(screen.getByRole('button', { name: 'Ver o que levei' }))
    expect(texto()).toContain('Levei 12 pedidos seus, 3 ações, 1 recusa sua e 2 arquivos, mais uma nota minha do que eu estava fazendo.')
    expect(texto()).not.toMatch(/sessão|contexto|token/i)
    expect(screen.getByRole('button', { name: 'Ver o que levei' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('o resumo cuida do singular, do zero e da falta de tudo', () => {
    expect(resumoDoPonto({ motivo: 'x', pedidos: 1, acoes: 0, recusas: 0, arquivos: 1, nota: false })).toBe('Levei 1 pedido seu e 1 arquivo.')
    expect(resumoDoPonto({ motivo: 'x', pedidos: 0, acoes: 0, recusas: 0, arquivos: 0, nota: true })).toBe('Levei uma nota minha do que eu estava fazendo.')
    expect(resumoDoPonto({ motivo: 'x', pedidos: 0, acoes: 0, recusas: 0, arquivos: 0, nota: false })).toBe('Levei só o essencial da conversa.')
  })

  it('contagem torta vira zero, e evento sem formato nenhum não vira linha', () => {
    expect(turno(ev('ponto', { ...ponto, pedidos: -4, acoes: 'muitas', recusas: 1.5, arquivos: null })).ponto).toMatchObject({ pedidos: 0, acoes: 0, recusas: 0, arquivos: 0 })
    expect(turno(ev('ponto', { pedidos: 'x' })).ponto).toBeDefined()
    expect(turno(ev('ponto', {})).ponto).toBeDefined()
  })
})

describe('a entrega revisada', () => {
  it('refazer, com o pedido em andamento: "Revisando o arquivo (1 de 2)" e as pendências como dado isolado', () => {
    const { container } = mostrar(turno(ev('revisao_da_entrega', { volta: 1, resultado: 'refazer', pendencias: ['Falta a tabela de canais\u202E'] })))
    expect(texto()).toContain('Revisando o arquivo (1 de 2)')
    expect([...container.querySelectorAll('bdi')].map((b) => b.textContent)).toContain('Falta a tabela de canais\u202E')
  })

  it('M2: `revisando` mostra "Revisando o arquivo (N de 2)" desde o começo da avaliação', () => {
    mostrar(turno(ev('revisao_da_entrega', { volta: 2, resultado: 'revisando', pendencias: [] })))
    expect(texto()).toContain('Revisando o arquivo (2 de 2)')
    expect(turno(ev('revisao_da_entrega', { volta: 1, resultado: 'revisando' })).entrega).toMatchObject({ volta: 1, resultado: 'revisando' })
  })

  it('passou: diz que o arquivo foi revisado', () => {
    mostrar(turno(ev('revisao_da_entrega', { volta: 2, resultado: 'passou', pendencias: [] }), ev('fim_turno', { motivo: 'end_turn' })))
    expect(texto()).toContain('Revisei o arquivo antes de entregar: tudo certo.')
  })

  it('limite: mostra o que ficou pendente', () => {
    mostrar(turno(ev('revisao_da_entrega', { volta: 2, resultado: 'limite', pendencias: ['Gráfico cortado', 'Total sem fonte'] }), ev('fim_turno', { motivo: 'end_turn' })))
    expect(texto()).toContain('Revisei o arquivo duas vezes e ainda ficou pendente')
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(expect.arrayContaining(['Gráfico cortado', 'Total sem fonte']))
  })

  it('vale o último evento; volta fora de 1 e 2, resultado desconhecido e pendência torta são descartados', () => {
    expect(turno(ev('revisao_da_entrega', { volta: 1, resultado: 'refazer', pendencias: ['a'] }), ev('revisao_da_entrega', { volta: 2, resultado: 'passou', pendencias: [] })).entrega).toMatchObject({ volta: 2, resultado: 'passou' })
    expect(turno(ev('revisao_da_entrega', { volta: 3, resultado: 'passou', pendencias: [] })).entrega).toBeUndefined()
    expect(turno(ev('revisao_da_entrega', { volta: 1, resultado: 'talvez', pendencias: [] })).entrega).toBeUndefined()
    expect(turno(ev('revisao_da_entrega', { volta: 1, resultado: 'limite', pendencias: ['ok', 7, '', null, 'x'.repeat(900)] })).entrega?.pendencias).toEqual(['ok', `${'x'.repeat(300)}…`])
  })
})

describe('os arquivos da conversa com versões', () => {
  const arq = (id: string, nome: string, tamanho = 1000) => ev('arquivo', { id, nome, mime: 'application/pdf', tamanho })
  const conversa = (...turnos: Def[][]) => aplicarEventos(estadoVazio(), trilha(turnos.flatMap((meio, i) => [ev('turno', { pedido: `Pedido ${i + 1}` }), ...meio, ev('fim_turno', { motivo: 'end_turn' })])))

  it('o mesmo nome em pedidos diferentes vira versão 1, 2, 3; nomes diferentes não se misturam', () => {
    const e = conversa([arq('f1', 'relatorio.pdf')], [arq('f2', 'relatorio.pdf'), arq('f3', 'outro.pdf')], [arq('f4', 'relatorio.pdf')])
    const lista = arquivosDaConversa(e)
    expect(lista.map((a) => [a.id, a.versao, a.de])).toEqual([['f1', 1, 3], ['f2', 2, 3], ['f3', 1, 1], ['f4', 3, 3]])
  })

  it('cada linha de arquivo no pedido diz "versão 2 de 3"; arquivo sem outras versões não diz nada', () => {
    const e = conversa([arq('f1', 'relatorio.pdf')], [arq('f2', 'relatorio.pdf'), arq('f3', 'outro.pdf')])
    const versoes = Object.fromEntries(arquivosDaConversa(e).map((a) => [a.id, { versao: a.versao, de: a.de }]))
    mostrar(e.turnos[1], { versoesDosArquivos: versoes })
    expect(texto()).toContain('versão 2 de 2')
    expect(screen.getAllByText(/versão \d de \d/)).toHaveLength(1)
  })

  it('M4: usa `versao` do evento; sem ela, conta pelo nome', () => {
    const com = (...meio: Def[]) => aplicarEventos(estadoVazio(), trilha([ev('turno', { pedido: 'x' }), ...meio, ev('fim_turno', { motivo: 'end_turn' })]))
    const a = (id: string, dados: Record<string, unknown> = {}) => ev('arquivo', { id, nome: 'r.pdf', mime: 'application/pdf', tamanho: 1000, ...dados })
    expect(arquivosDaConversa(com(a('a', { versao: 4 }), a('b', { versao: 5 }))).map((x) => [x.versao, x.de])).toEqual([[4, 5], [5, 5]])
    expect(arquivosDaConversa(com(a('a'), a('b'))).map((x) => [x.versao, x.de])).toEqual([[1, 2], [2, 2]])
  })

  it('M4: `guardado: false` avisa abaixo de 10 MB; `guardado: true` não avisa acima; sem o campo vale o tamanho', () => {
    const a = (id: string, dados: Record<string, unknown>) => ev('arquivo', { id, nome: `${id}.pdf`, mime: 'application/pdf', tamanho: 1000, ...dados })
    const { unmount } = mostrar(turno(a('p', { guardado: false })))
    expect(screen.getAllByText(/não fica guardado/)).toHaveLength(1)
    unmount()
    mostrar(turno(a('q', { guardado: true, tamanho: 20 * 1024 * 1024 })))
    expect(screen.queryAllByText(/não fica guardado/)).toHaveLength(0)
  })

  it('arquivo acima de 10 MB avisa que não fica guardado', () => {
    mostrar(turno(arq('g1', 'grande.pdf', 11 * 1024 * 1024), arq('g2', 'pequeno.pdf', 2048)))
    expect(screen.getAllByText(/não fica guardado/)).toHaveLength(1)
  })
})

describe('I2: a revisão de continuidade não apaga a resposta', () => {
  it('mensagem, conferência, revisao { etapa: continuidade } e fim: a resposta e a origem dos números ficam', () => {
    const t = turno(
      ev('mensagem', { texto: 'Vendemos 10.' }),
      ev('conferencia', { estado: 'conferida', conferidos: 1, semFonte: [], fontes: [{ rotulo: 'Vendas', lidoEm: EM }] }),
      ev('revisao', { etapa: 'continuidade' }),
      ev('fim_turno', { motivo: 'end_turn' }),
    )
    expect(t.itens.some((x) => x.tipo === 'revisao')).toBe(false)
    expect(t.conferencia?.estado).toBe('conferida')
    mostrar(t)
    expect(texto()).toContain('Vendemos 10.')
  })
})

describe('pontos a conferir (segundo modelo)', () => {
  const sentido = [{ pergunta: 'causa', trecho: 'a queda veio da campanha' }, { pergunta: 'janela_24h', trecho: 'responda hoje a quem escreveu na semana passada' }]
  const com = (dados: Record<string, unknown>) => turno(ev('mensagem', { texto: 'Resposta.' }), ev('conferencia', { estado: 'com_ressalva', conferidos: 4, semFonte: [], fontes: [], ...dados }), ev('fim_turno', { motivo: 'end_turn' }))

  it('mostra "Pontos a conferir" com cada trecho isolado e a pergunta em português', () => {
    const { container } = mostrar(com({ sentido }))
    expect(texto()).toContain('Pontos a conferir')
    expect(texto()).toContain('A causa apontada não está nos dados que li')
    expect(texto()).toContain('Pode estar fora da janela de 24 horas do WhatsApp')
    expect([...container.querySelectorAll('.c5-pontos bdi')].map((b) => b.textContent)).toEqual(['a queda veio da campanha', 'responda hoje a quem escreveu na semana passada'])
  })

  it('só com pontos de sentido, não diz que os números ficaram sem origem', () => {
    mostrar(com({ sentido }))
    expect(texto()).not.toMatch(/sem origem|Não achei de onde/)
    expect(texto()).toContain('Confira antes de usar.')
  })

  it('com números sem origem e pontos, mostra os dois', () => {
    mostrar(com({ sentido, semFonte: ['R$ 9'] }))
    expect(texto()).toContain('Não achei de onde veio “R$ 9”.')
    expect(texto()).toContain('Pontos a conferir')
  })

  it('sem o campo (gateway antigo) ou torto, a Origem fica como era', () => {
    mostrar(com({}))
    expect(texto()).not.toContain('Pontos a conferir')
    expect(texto()).toContain('Parte dos números ficou sem origem')
    expect(com({ sentido: 'x' }).conferencia?.sentido).toEqual([])
    expect(com({ sentido: [{ pergunta: 'inventada', trecho: 'a' }, { pergunta: 'base', trecho: '' }, null, 7] }).conferencia?.sentido).toEqual([])
  })

  it('trecho muito longo é cortado', () => {
    expect(com({ sentido: [{ pergunta: 'base', trecho: 'y'.repeat(900) }] }).conferencia?.sentido[0].trecho).toBe(`${'y'.repeat(300)}…`)
  })
})
