// O painel de ambiente (v1, 23/12, refeito depois do teste): junta o que já existe sobre a conversa, muda o raciocínio
// e a autonomia ali mesmo, abre a memória e o que espera você na própria linha, e cada link leva ao lugar certo.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EstadoDaConversa, TurnoNaTela } from './estado'
import { PainelDeAmbiente } from './PainelDeAmbiente'

const api = vi.hoisted(() => ({ memoria: vi.fn(), preferencias: vi.fn(), esperando: vi.fn(), modos: vi.fn(), icone: vi.fn(async () => null) }))
const regras = vi.hoisted(() => ({ ler: vi.fn() }))
vi.mock('./api', async (real) => ({ ...(await real<typeof import('./api')>()), copilotoApi: api }))
vi.mock('./regrasDaEmpresa', async (real) => ({ ...(await real<typeof import('./regrasDaEmpresa')>()), regrasDaEmpresaApi: regras }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const item = (id: string, escopo: 'empresa' | 'pessoa', estado = 'ativa') => ({ id, escopo, tipo: 'regra', titulo: `Item ${id}`, conteudo: '', estado, versao: 1 })
const turno = (extra: Partial<TurnoNaTela>): TurnoNaTela => ({
  seq: 1, pedido: 'x', agente: 'avancado', rebaixado: null, plano: [], itens: [], aprovacoes: [], perguntas: [], propostas: [], conferencia: null,
  fim: { motivo: 'end_turn', aviso: null }, inicioEm: '2026-12-23T12:00:00Z', fimEm: null, anexos: [], arquivos: [], ...extra,
}) as TurnoNaTela
const estado = (turnos: TurnoNaTela[], extra: Partial<EstadoDaConversa> = {}): EstadoDaConversa =>
  ({ ultimoSeq: 9, turnos, contaminada: false, encerrada: false, avaliacoes: {}, fila: [], ...extra }) as EstadoDaConversa
const secao = (nome: string) => screen.getByRole('region', { name: nome })

describe('o painel de ambiente', () => {
  it('mostra o que vale, muda o raciocínio e a autonomia ali mesmo, e cada linha leva ao lugar certo', async () => {
    api.modos.mockRejectedValue(new Error('sem modos'))
    api.memoria.mockResolvedValue({ empresa: [item('a', 'empresa'), item('b', 'empresa'), item('c', 'empresa', 'arquivada')], pessoa: [item('d', 'pessoa')], podeEditarEmpresa: true, uso: { tokens: 1, teto: 2 }, foraDoBloco: ['b'], instrucoesCortadas: false, instrucoesLidas: true })
    api.preferencias.mockResolvedValue({ tamanho: 'curtas', visual: 'simples', sobre: 'Sou gestor da clínica' })
    api.esperando.mockResolvedValue([{ id: 'c9', titulo: 'Campanha de retorno', nivel: 'auto', estado: 'livre', esperando: true }])
    regras.ler.mockResolvedValue({ semDisparo: [{ dias: [0], de: '00:00', ate: '23:59' }], descontoMaximoPct: 10 })
    const config = vi.fn()
    const atividade = vi.fn()
    const ajustar = vi.fn()
    const conversa = vi.fn()
    const t = turno({
      seq: 3,
      itens: [{ tipo: 'etapa', seq: 4, id: 'g', texto: 'Leu o guia de análise', icone: 'guia', menor: true, fonte: null, erro: false }],
      memorias: [{ seq: 5, id: 'm1', acao: 'proposta', escopo: 'empresa', tipo: 'regra', titulo: 'Horário de atendimento', conteudo: '', validaAte: null }] as never,
      anexos: [{ id: 'x', nome: 'a.pdf', tamanho: 1 }],
      arquivos: [{ id: 'y', nome: 'r.pdf', tipo: 'application/pdf', tamanho: 1 }],
      web: { ultimoSeq: 6, etapas: [{ tipo: 'mapa', id: 'w', dominio: 'oryon.com', lidas: 2, de: 2, fim: true, paginas: [{ url: 'https://oryon.com/a', titulo: 'A', dominio: 'oryon.com', lida: true }, { url: 'https://oryon.com/b', titulo: 'B', dominio: 'oryon.com', lida: true }] }] },
    })
    render(<div className="c5"><PainelDeAmbiente estado={estado([t], { contaminada: true })} nivel="auto" modo="perguntar" franquia={{ mes: '2026-12', usadoPct: 0.4, projecao: '', renova: '', esgotada: false }} paraVoce={1}
      aoAjustar={ajustar} aoAbrirConfiguracoes={config} aoAbrirAtividade={atividade} aoAbrirConversa={conversa} aoFechar={() => undefined} /></div>)

    // O que espera você fica no topo; com uma conversa só, a faixa leva direto a ela.
    fireEvent.click(await screen.findByRole('button', { name: /1 conversa espera você/ }))
    expect(conversa).toHaveBeenCalledWith('c9')

    // Raciocínio num segmentado e autonomia numa régua: as opções à vista, sem menu.
    const raciocinio = screen.getByRole('radiogroup', { name: 'Raciocínio' })
    expect(within(raciocinio).getByRole('radio', { name: 'Equilibrado' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Escolho pelo pedido · o último pedido usou o Avançado')).toBeTruthy()
    fireEvent.click(within(raciocinio).getByRole('radio', { name: 'Rápido' }))
    expect(ajustar).toHaveBeenLastCalledWith({ nivel: 'rapido' })
    const autonomia = screen.getByRole('radiogroup', { name: 'Autonomia' })
    expect(within(autonomia).getAllByRole('radio').map((b) => b.getAttribute('aria-label'))).toEqual(['Planejar', 'Perguntar', 'Baixo risco', 'Automático'])
    fireEvent.click(within(autonomia).getByRole('radio', { name: 'Planejar' }))
    expect(ajustar).toHaveBeenLastCalledWith({ modo: 'planejar' })
    expect(screen.getByText(/Leu texto de fora da sua equipe/)).toBeTruthy()
    expect(screen.getByText('0,4%')).toBeTruthy()

    // Memória: os itens à vista, com o selo de quem não coube; a arquivada não entra.
    const memoria = await screen.findByRole('region', { name: 'Memória da empresa' })
    expect(within(memoria).getByText('Item a')).toBeTruthy()
    expect(within(memoria).getByText('Item b').closest('li')?.textContent).toContain('não coube')
    expect(within(memoria).queryByText('Item c')).toBeNull()
    expect(within(memoria).getByText('Item d')).toBeTruthy()
    expect(within(memoria).getByText('Propôs: Horário de atendimento')).toBeTruthy()
    fireEvent.click(within(memoria).getByRole('button', { name: 'Ver tudo' }))
    expect(config).toHaveBeenLastCalledWith('memoria')

    // Sobre você: o texto e o resumo das instruções.
    const sobre = await screen.findByRole('region', { name: 'Sobre você' })
    expect(within(sobre).getByText('Sou gestor da clínica')).toBeTruthy()
    expect(await within(sobre).findByText('Respostas curtas, visual simples · 1 trava da empresa · guias: guia de análise'.replace('1 trava', '2 travas'))).toBeTruthy()
    fireEvent.click(within(sobre).getByRole('button', { name: 'Editar' }))
    expect(config).toHaveBeenLastCalledWith('personalizacao')

    // Fontes: o site leva à atividade do pedido; os arquivos em chips.
    const fontes = screen.getByRole('region', { name: 'Fontes desta conversa' })
    expect(within(fontes).getByText('2 páginas')).toBeTruthy()
    fireEvent.click(within(fontes).getByRole('button', { name: 'oryon.com: ver na atividade' }))
    expect(atividade).toHaveBeenCalledWith(3)
    expect(within(fontes).getByText('r.pdf')).toBeTruthy()
    expect(within(fontes).getByText('a.pdf')).toBeTruthy()
  })

  it('seção vazia some; resposta torta ou que falhou só deixa a linha de fora', async () => {
    api.modos.mockRejectedValue(new Error('sem modos'))
    api.memoria.mockResolvedValue({ modo: 'perguntar' })
    api.preferencias.mockResolvedValue({ tamanho: 'equilibradas', visual: 'completo', sobre: '' })
    regras.ler.mockRejectedValue(new Error('500'))
    render(<div className="c5"><PainelDeAmbiente estado={estado([turno({})], { encerrada: true })} nivel="rapido" modo="auto" franquia={null} aoFechar={() => undefined} /></div>)
    expect(await screen.findByText('Respostas equilibradas, visual completo')).toBeTruthy()
    // Sem quem mude (conversa encerrada), as opções ficam à vista, mas paradas.
    expect((screen.getByRole('radio', { name: 'Rápido' }) as HTMLButtonElement).disabled).toBe(true)
    for (const nome of ['Memória da empresa', 'Fontes desta conversa', 'Franquia do mês']) expect(screen.queryByRole('region', { name: nome })).toBeNull()
    expect(screen.queryByText(/conversas? esperam? você/)).toBeNull()
    expect(screen.getByText('Conte o que o Copiloto deve saber sobre você.')).toBeTruthy()
  })
})
