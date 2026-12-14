import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRef } from 'react'
import { usePaineis } from '../armazenamento'
import { FONTES_FIXAS } from './fontesDoPainel'
import type { CacheDeLeituras, LeituraDoBloco } from './leituras'
import { MINIMO_DO_PASSO, usePedidoNoPainel } from './usePedidoNoPainel'
import { aplicarOperacoes, blocosDe, montarBloco, novoPainel, type TelaSpec } from '../tela'

// A IA fora do ar: o pedido cai nas regras (a política está em interpretadorComIA.test.ts).
vi.mock('@/components/copiloto/api', () => ({ copilotoApi: { interpretarTela: vi.fn(async () => { throw Object.assign(new Error('fora'), { status: 0 }) }) } }))

const fila = montarBloco(FONTES_FIXAS.find((f) => f.id === 'fila')!, { id: 'b-fila' })!
const inicial = aplicarOperacoes(novoPainel('p1', 'Meu dia', 'u1'), [{ op: 'adicionar', bloco: fila }]).spec!
const leitura = (passo: string): LeituraDoBloco => ({ estado: 'ok', frase: 'f', fonte: 'x', passo })

function montar() {
  const pendentes = new Map<string, (l: LeituraDoBloco) => void>()
  const lidos = new Set<string>()
  const ler = vi.fn((b: { fonte: string; visual: string }) => {
    const chave = `${b.fonte}|${b.visual}`
    if (lidos.has(chave) || b.fonte === 'fila') return Promise.resolve(leitura(`Li ${chave}.`))
    return new Promise<LeituraDoBloco>((r) => pendentes.set(chave, (l) => { lidos.add(chave); r(l) }))
  })
  const cache = { ler } as unknown as CacheDeLeituras
  const hook = renderHook(() => {
    const store = usePaineis('u1')
    const vivos = useRef<TelaSpec[]>(store.paineis)
    vivos.current = store.paineis
    const pedido = usePedidoNoPainel({
      store, cache, dono: 'u1',
      catalogo: async () => [],
      painelAberto: () => vivos.current.find((p) => p.painel === 'p1') ?? null,
      vivo: (id) => vivos.current.find((p) => p.painel === id) ?? null,
      guardar: (s, o) => { vivos.current = vivos.current.map((p) => (p.painel === s.painel ? s : p)); store.salvar(s, o) },
      selecionado: () => null,
      abrir: () => undefined,
      novoIdDePainel: () => 'p-novo',
    })
    return { store, pedido }
  })
  return { hook, pendentes, ler }
}

describe('o pedido no painel: planta primeiro, no ritmo real', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('oryon.genui.paineis.v3:u1', JSON.stringify({ versao: 3, paineis: [inicial], historico: {}, pontos: [] }))
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('o bloco só se preenche quando o dado chega; cada passo fica à vista pelo menos o mínimo', async () => {
    const { hook, pendentes } = montar()
    act(() => { void hook.result.current.pedido.pedir('Acrescente o mapa de calor das mensagens') })
    // Lendo o pedido: ainda nada mudou.
    await act(async () => { await vi.advanceTimersByTimeAsync(MINIMO_DO_PASSO - 100) })
    expect(hook.result.current.pedido.fase).toBe('lendo')
    // A planta: o painel final em contorno, com o bloco novo ainda não revelado.
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(hook.result.current.pedido.planta?.final && blocosDe(hook.result.current.pedido.planta.final).map((b) => b.fonte)).toEqual(['fila', 'mensagens'])
    expect(hook.result.current.pedido.planta?.reveladas).toEqual(['b-fila'])
    // A IA não respondeu: o passo de leitura diz, numa linha, que foram as regras.
    expect(hook.result.current.pedido.passos[0].rodape).toBe('Entendido pelas regras desta tela: a IA não respondeu agora.')
    // A operação foi aplicada, mas o dado não chegou: o passo espera (não há temporizador que o conclua).
    await act(async () => { await vi.advanceTimersByTimeAsync(MINIMO_DO_PASSO * 4) })
    expect(hook.result.current.pedido.fase).toBe('montando')
    expect(blocosDe(hook.result.current.store.paineis[0])).toHaveLength(2)
    expect(hook.result.current.pedido.passos.at(-1)?.feito).toBeNull()
    // O dado chega: o passo conclui com o que foi lido.
    await act(async () => { pendentes.get('mensagens|mapa')!(leitura('Cruzei 120 mensagens por dia e hora.')); await vi.advanceTimersByTimeAsync(10) })
    expect(hook.result.current.pedido.fase).toBe('parado')
    expect(hook.result.current.pedido.passos.at(-1)?.feito).toBe('Cruzei 120 mensagens por dia e hora.')
    expect(hook.result.current.store.historico('p1')[0].descricao).toBe('Copiloto: “Acrescente o mapa de calor das mensagens”')
    // Um ponto "antes do pedido" e um passo só de Desfazer.
    expect(hook.result.current.store.pontos('p1')[0]).toMatchObject({ pedido: 'Acrescente o mapa de calor das mensagens' })
    act(() => { hook.result.current.store.desfazer() })
    expect(blocosDe(hook.result.current.store.paineis[0])).toHaveLength(1)
  })

  it('Pular aplica o resto sem esperar; pedido não entendido não muda nada e responde', async () => {
    const { hook } = montar()
    act(() => { void hook.result.current.pedido.pedir('Acrescente o mapa de calor das mensagens e o funil') })
    await act(async () => { await vi.advanceTimersByTimeAsync(MINIMO_DO_PASSO * 2 + 50) })
    act(() => hook.result.current.pedido.pular())
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(hook.result.current.pedido.fase).toBe('parado')
    expect(blocosDe(hook.result.current.store.paineis[0]).map((b) => b.fonte)).toEqual(['fila', 'mensagens', 'funil'])

    act(() => { void hook.result.current.pedido.pedir('Faça um bolo') })
    await act(async () => { await vi.advanceTimersByTimeAsync(MINIMO_DO_PASSO + 10) })
    expect(hook.result.current.pedido.resposta).toMatchObject({ tom: 'aviso', texto: expect.stringMatching(/Não entendi/) })
    expect(blocosDe(hook.result.current.store.paineis[0])).toHaveLength(3)
  })
})
