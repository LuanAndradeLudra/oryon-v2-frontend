import { describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { criarContexto, resolverVisao, validarVisao } from './motor'
import { Visao } from './Visao'
import type { Consulta, OryonView, ResultadoDoBloco } from './tipos'

const prov = { fonte: 'GET /teste', lidoEm: Date.parse('2026-12-14T17:05:00Z'), conferido: true }

const visao = (blocos: OryonView['blocos']): OryonView => ({ id: 'v1', titulo: 'Teste', receita: 'teste', layout: 'grade', parametros: {}, blocos, versao: 1 })

describe('motor da OryonView', () => {
  it('descarta bloco fora do catálogo, leitura desconhecida e id repetido', () => {
    const consultas: Record<string, Consulta> = { 'a.b': async () => ({ estado: 'vazio', mensagem: '', proveniencia: prov }) }
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { visao: v, descartados } = validarVisao(visao([
      { id: 'ok', tipo: 'metrica', titulo: 'Ok', dados: { consulta: 'a.b' } },
      { id: 'html', tipo: 'html_livre' as never, titulo: 'X', dados: { consulta: 'a.b' } },
      { id: 'sem', tipo: 'lista', titulo: 'Y', dados: { consulta: 'nao.existe' } },
      { id: 'ok', tipo: 'lista', titulo: 'Z', dados: { consulta: 'a.b' } },
    ]), consultas)
    expect(v.blocos.map((b) => b.id)).toEqual(['ok'])
    expect(descartados.map((d) => d.id)).toEqual(['html', 'sem', 'ok'])
    aviso.mockRestore()
  })

  it('resolve em paralelo, avisa bloco a bloco e traduz 403 e falha', async () => {
    let soltar!: () => void
    const lenta = new Promise<void>((r) => { soltar = r })
    const consultas: Record<string, Consulta> = {
      lenta: async () => { await lenta; return { estado: 'vazio', mensagem: 'nada', proveniencia: prov } },
      rapida: async () => ({ estado: 'ok', props: {}, proveniencia: prov }),
      proibida: async () => { throw { response: { status: 403 } } },
      quebrada: async () => { throw new Error('x') },
    }
    const ordem: Array<[string, ResultadoDoBloco['estado']]> = []
    const fim = resolverVisao(visao([
      { id: 'l', tipo: 'lista', titulo: 'L', dados: { consulta: 'lenta' } },
      { id: 'r', tipo: 'lista', titulo: 'R', dados: { consulta: 'rapida' } },
      { id: 'p', tipo: 'lista', titulo: 'P', dados: { consulta: 'proibida' } },
      { id: 'q', tipo: 'lista', titulo: 'Q', dados: { consulta: 'quebrada' } },
    ]), consultas, (id, r) => ordem.push([id, r.estado]))
    await Promise.resolve(); await Promise.resolve()
    expect(ordem.map(([id]) => id)).not.toContain('l')
    soltar()
    await fim
    expect(ordem[ordem.length - 1]).toEqual(['l', 'vazio'])
    expect(Object.fromEntries(ordem)).toMatchObject({ r: 'ok', p: 'sem_permissao', q: 'erro' })
  })

  it('a mesma leitura pedida por vários blocos vai à rede uma vez', async () => {
    const ctx = criarContexto()
    const ler = vi.fn(async () => 42)
    expect(await Promise.all([ctx.umaVez('k', ler), ctx.umaVez('k', ler)])).toEqual([42, 42])
    expect(ler).toHaveBeenCalledTimes(1)
  })
})

describe('renderer: cada bloco aparece quando o dado chega', () => {
  it('mostra o esqueleto, depois o bloco que chegou, enquanto o outro ainda carrega', async () => {
    let soltar!: (r: ResultadoDoBloco) => void
    const consultas: Record<string, Consulta> = {
      fila: async () => ({ estado: 'ok', props: { itens: [{ rotulo: 'Esperando resposta', valor: 7 }] }, proveniencia: prov }),
      parados: () => new Promise((r) => { soltar = r }),
    }
    const v = visao([
      { id: 'fila', tipo: 'metrica', titulo: 'Fila agora', dados: { consulta: 'fila' } },
      { id: 'parados', tipo: 'lista', titulo: 'Negócios parados', dados: { consulta: 'parados' } },
    ])
    const { container } = render(<MemoryRouter><Visao visao={v} consultas={consultas} /></MemoryRouter>)
    await waitFor(() => expect(container.querySelector('[data-bloco="fila"]')?.getAttribute('data-estado')).toBe('ok'))
    expect(screen.getByText('Esperando resposta')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument() // o valor final já está para o leitor de tela
    expect(screen.getByText('Conferido')).toBeInTheDocument()
    expect(container.querySelector('[data-bloco="parados"]')?.getAttribute('aria-busy')).toBe('true')
    await act(async () => { soltar({ estado: 'sem_dado', mensagem: 'A empresa ainda não tem funil.' }) })
    expect(screen.getByText('[sem dado nesta prévia]')).toBeInTheDocument()
    expect(screen.getByText('A empresa ainda não tem funil.')).toBeInTheDocument()
  })
})
