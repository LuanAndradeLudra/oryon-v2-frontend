import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { lerAvisos } from './avisos'
import { Conversa } from './Conversa'
import { gatewayFalso, type Chamada, type Resposta } from './gatewayFalso'

/**
 * Onda 6, §4 (QUA-9): o documento em blocos na conversa. O cartão no turno, a folha com os blocos e os selos, editar um
 * trecho com a versão (409: abre a versão nova sem perder o texto), pedir mudança com o trecho, o histórico pelo número
 * e a planilha (.csv) por tabela. O PDF tem teste à parte (`documentoPdf.test.tsx`).
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'João' } }) }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => vi.unstubAllGlobals())

const DOC = '11111111-1111-4111-8111-111111111111'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const TITULO = id(1)
const TEXTO = id(2)
const NUMERO = id(3)
const BARRAS = id(4)
const TABELA = id(5)
const RECOMENDACAO = id(6)

const blocos = (texto = 'Os atendimentos subiram na semana.', selo: string | undefined = 'conferido') => [
  { id: TITULO, tipo: 'titulo', texto: 'Resumo da semana', nivel: 1 },
  { id: TEXTO, tipo: 'paragrafo', texto, ...(selo ? { selo } : {}) },
  { id: NUMERO, tipo: 'numero', titulo: 'Atendimentos', valor: 402, anterior: 365, formato: 'numero', selo: 'conferido' },
  { id: BARRAS, tipo: 'barras', titulo: 'Por canal', formato: 'numero', itens: [{ rotulo: 'WhatsApp', valor: 300 }, { rotulo: 'Instagram', valor: null }, { rotulo: 'Site', valor: 12 }] },
  { id: TABELA, tipo: 'tabela', titulo: 'Por dia', colunas: ['Dia', 'Valor (R$)'], linhas: [['seg', 1234.5], ['=ter', null]] },
  { id: RECOMENDACAO, tipo: 'recomendacao', acao: 'Reforçar o atendimento do Instagram', responsavel: 'Marina', prazo: 'até sexta' },
]
const documento = (extra: Record<string, unknown> = {}, lista: unknown[] = blocos()) => ({
  documentoId: DOC, versao: 1, baseVersao: null, autor: 'copiloto', titulo: 'Resumo da semana', blocos: lista, deFora: false, ...extra,
})

/** O gateway de mentira: o resto responde o mínimo; `outras` trata as rotas do documento. */
const comDocumento = (outras: (c: Chamada) => Resposta) => gatewayFalso((c) => {
  if (c.metodo === 'GET' && c.caminho.endsWith('/versoes')) return { corpo: { versoes: [] } }
  if (c.caminho.includes('/documentos/') || c.caminho.endsWith('/pedidos')) return outras(c)
  return { corpo: { modo: 'perguntar', nivel: 'auto' } }
})

async function abrir(g: ReturnType<typeof gatewayFalso>, doc: Record<string, unknown> = documento()) {
  render(<MemoryRouter><Conversa conversaId="c1" aoMudarConversa={vi.fn()} /></MemoryRouter>)
  await g.emitir(['turno', { pedido: 'Faça o resumo da semana' }], ['documento', doc], ['fim_turno', { motivo: 'end_turn' }])
  fireEvent.click(await screen.findByRole('button', { name: /Resumo da semana/ }))
  // A primeira abertura carrega os gráficos (recharts) numa importação à parte: pode passar de 1 s.
  return screen.findByRole('region', { name: /Documento: Resumo da semana/ }, { timeout: 15_000 })
}

describe('o cartão e a folha do documento', () => {
  it('o cartão diz a versão e abre a folha com os blocos e os selos', async () => {
    const g = comDocumento(() => ({ corpo: {} }))
    const folha = await abrir(g)
    expect(folha.textContent).toContain('Documento · versão 1')
    expect(within(folha).getByRole('heading', { name: 'Resumo da semana' })).toBeTruthy()
    expect(within(folha).getByText('Os atendimentos subiram na semana.')).toBeTruthy()
    // O número com o valor de antes e a variação; o selo de cada bloco conferido.
    expect(folha.textContent).toContain('402')
    expect(folha.textContent).toContain('Antes: 365')
    expect(folha.textContent).toContain('+10,1%')
    expect(within(folha).getAllByText('Conferido').length).toBe(2)
    expect(within(folha).getByText('Reforçar o atendimento do Instagram')).toBeTruthy()
  })

  it('dado parcial mostra o que há, conta o que falta e o "sem dado" não vira zero', async () => {
    const g = comDocumento(() => ({ corpo: {} }))
    const folha = await abrir(g)
    expect(folha.textContent).toContain('1 item sem dado de 3')
    const numeros = within(folha).getAllByText('Ver os números')[0].closest('details')!
    expect(numeros.textContent).toContain('Instagram')
    expect(numeros.textContent).toContain('Sem dado')
    // A tabela: reais pela coluna, travessão sem dado.
    expect(folha.textContent).toContain('R$ 1.234,50')
  })

  it('gráfico sem nenhum dado e bloco fora do contrato mostram o estado, não somem', async () => {
    const g = comDocumento(() => ({ corpo: {} }))
    const lista = [
      { id: TITULO, tipo: 'titulo', texto: 'Resumo da semana', nivel: 1 },
      { id: BARRAS, tipo: 'barras', titulo: 'Por canal', formato: 'numero', itens: [{ rotulo: 'WhatsApp', valor: null }] },
      { id: id(9), tipo: 'inventado' },
    ]
    const folha = await abrir(g, documento({}, lista))
    expect(within(folha).getByText('Sem dados para mostrar neste período.')).toBeTruthy()
    expect(within(folha).getByRole('alert').textContent).toContain('Não consegui mostrar este trecho')
  })

  it('texto de fora vai num <bdi> e sem caractere de direção; o aviso de texto de fora aparece', async () => {
    const g = comDocumento(() => ({ corpo: {} }))
    const folha = await abrir(g, documento({ deFora: true }, [
      { id: TITULO, tipo: 'titulo', texto: 'Resumo da semana', nivel: 1 },
      { id: TEXTO, tipo: 'paragrafo', texto: 'Paciente disse: ocupada‮olá' },
    ]))
    const par = [...folha.querySelectorAll('bdi')].find((b) => b.textContent?.includes('Paciente disse'))
    expect(par).toBeTruthy()
    expect(folha.textContent).not.toMatch(/[‪-‮⁦-⁩]/)
    expect(folha.textContent).toContain('trechos de mensagens ou páginas de fora')
  })

  it('um documento de 200 blocos abre sem travar', async () => {
    const g = comDocumento(() => ({ corpo: {} }))
    const muitos = Array.from({ length: 200 }, (_, i) => ({ id: id(100 + i), tipo: i % 5 === 0 ? 'titulo' : 'paragrafo', texto: `Trecho ${i}`, nivel: 2 }))
    const t0 = performance.now()
    const folha = await abrir(g, documento({}, muitos))
    expect(folha.querySelectorAll('[data-bloco]')).toHaveLength(200)
    expect(performance.now() - t0).toBeLessThan(8_000)
  })
})

describe('editar um trecho', () => {
  it('salva com a versão que a pessoa viu; o trecho ganha "Editado por você" e perde o "Conferido"', async () => {
    const g = comDocumento((c) => {
      if (c.metodo === 'PUT') return { corpo: { documento: documento({ versao: 2, baseVersao: 1, autor: 'pessoa' }, blocos('Subiram 10%, por causa da campanha.', 'editado')) } }
      return { corpo: {} }
    })
    const folha = await abrir(g)
    fireEvent.click(within(folha).getAllByRole('button', { name: /^Editar/ })[1])
    const campo = within(folha).getByLabelText('Texto') as HTMLTextAreaElement
    expect(campo.value).toBe('Os atendimentos subiram na semana.')
    fireEvent.change(campo, { target: { value: 'Subiram 10%, por causa da campanha.' } })
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(within(folha).getByText('Editado por você')).toBeTruthy())
    const put = g.de('PUT', `/documentos/${DOC}/blocos/${TEXTO}`)[0]
    expect(put.corpo).toEqual({ conteudo: { tipo: 'paragrafo', texto: 'Subiram 10%, por causa da campanha.' }, versao: 1 })
    expect(within(folha).getByText('Subiram 10%, por causa da campanha.')).toBeTruthy()
    // O Conferido do bloco editado sumiu; o do número continua.
    expect(within(folha).getAllByText('Conferido')).toHaveLength(1)
    expect(folha.textContent).toContain('Documento · versão 2')
  })

  it('409: abre a versão nova e o texto digitado continua no formulário; salvar de novo leva a versão nova', async () => {
    let puts = 0
    const g = comDocumento((c) => {
      if (c.metodo === 'PUT') {
        puts += 1
        if (puts === 1) return { status: 409, corpo: { error: 'O documento mudou enquanto você editava.', codigo: 'versao_mudou', versao: 2 } }
        return { corpo: { documento: documento({ versao: 3, baseVersao: 2, autor: 'pessoa' }, blocos('Meu texto.', 'editado')) } }
      }
      if (c.metodo === 'GET') return { corpo: { documento: documento({ versao: 2, baseVersao: 1 }, blocos('O Copiloto reescreveu isto.')), versoes: [] } }
      return { corpo: {} }
    })
    const folha = await abrir(g)
    fireEvent.click(within(folha).getAllByRole('button', { name: /^Editar/ })[1])
    fireEvent.change(within(folha).getByLabelText('Texto'), { target: { value: 'Meu texto.' } })
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }))
    const aviso = await within(folha).findByText(/O documento mudou enquanto você editava e já está na versão 2/)
    expect(aviso).toBeTruthy()
    // O que a pessoa digitou continua lá.
    expect((within(folha).getByLabelText('Texto') as HTMLTextAreaElement).value).toBe('Meu texto.')
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(g.de('PUT', `/documentos/${DOC}/blocos/${TEXTO}`)).toHaveLength(2))
    expect(g.de('PUT', `/documentos/${DOC}/blocos/${TEXTO}`)[1].corpo).toMatchObject({ versao: 2 })
    await waitFor(() => expect(within(folha).getByText('Meu texto.')).toBeTruthy())
    expect(folha.textContent).toContain('versão 3')
  })

  it('trocar para a aba das versões e voltar não perde o que foi digitado, e abrir outra versão com o formulário aberto é recusado', async () => {
    const g = comDocumento((c) => (c.metodo === 'GET' ? { corpo: { documento: documento({ versao: 2, baseVersao: 1 }), versoes: [{ versao: 2, baseVersao: 1, autor: 'copiloto', criadoEm: '' }, { versao: 1, baseVersao: null, autor: 'copiloto', criadoEm: '' }] } } : { corpo: {} }))
    const folha = await abrir(g, documento({ versao: 2, baseVersao: 1 }))
    fireEvent.click(within(folha).getAllByRole('button', { name: /^Editar/ })[1])
    fireEvent.change(within(folha).getByLabelText('Texto'), { target: { value: 'Rascunho meu' } })
    fireEvent.click(within(folha).getByRole('tab', { name: 'Versões' }))
    fireEvent.click(await within(folha).findByRole('button', { name: /Versão 1/ }))
    await waitFor(() => expect(lerAvisos().map((a) => a.texto).join(' ')).toMatch(/Salve ou cancele o trecho que está aberto antes de abrir outra versão/))
    fireEvent.click(within(folha).getByRole('tab', { name: 'Documento' }))
    expect((within(folha).getByLabelText('Texto') as HTMLTextAreaElement).value).toBe('Rascunho meu')
    expect(g.de('GET', `/documentos/${DOC}`).filter((c) => c.consulta.versao)).toHaveLength(0)
  })

  it('número que não é número volta com o motivo e não sai da tela', async () => {
    const g = comDocumento(() => ({ corpo: {} }))
    const folha = await abrir(g)
    fireEvent.click(within(folha).getAllByRole('button', { name: /^Editar/ })[2])
    fireEvent.change(within(folha).getByLabelText(/^Valor \(vazio/), { target: { value: 'muito' } })
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }))
    expect((await within(folha).findByRole('alert')).textContent).toContain('“muito” não é um número')
    expect(g.de('PUT', `/blocos/${NUMERO}`)).toHaveLength(0)
  })
})

describe('pedir mudança neste trecho', () => {
  it('é um pedido normal com o trecho (documentoId e blocoId) nas opções', async () => {
    const g = comDocumento((c) => (c.metodo === 'POST' ? { status: 202, corpo: {} } : { corpo: {} }))
    const folha = await abrir(g)
    fireEvent.click(within(folha).getAllByRole('button', { name: /^Pedir mudança neste trecho/ })[3])
    fireEvent.change(within(folha).getByLabelText('O que você quer mudar neste trecho?'), { target: { value: 'Mostre só os 2 maiores' } })
    fireEvent.click(within(folha).getByRole('button', { name: 'Enviar pedido' }))
    await waitFor(() => expect(g.de('POST', '/pedidos')).toHaveLength(1))
    const p = g.de('POST', '/pedidos')[0].corpo
    expect(p.texto).toBe('Mostre só os 2 maiores')
    expect(p.trecho).toEqual({ documentoId: DOC, blocoId: BARRAS })
    expect(typeof p.chave).toBe('string')
  })

  it('o pedido que falha mostra o motivo e o texto fica', async () => {
    const g = comDocumento((c) => (c.metodo === 'POST' ? { status: 402, corpo: { error: 'A franquia do Copiloto deste mês acabou.', codigo: 'franquia_esgotada' } } : { corpo: {} }))
    const folha = await abrir(g)
    fireEvent.click(within(folha).getAllByRole('button', { name: /^Pedir mudança neste trecho/ })[0])
    fireEvent.change(within(folha).getByLabelText('O que você quer mudar neste trecho?'), { target: { value: 'Mude o título' } })
    fireEvent.click(within(folha).getByRole('button', { name: 'Enviar pedido' }))
    expect((await within(folha).findByRole('alert')).textContent).toContain('franquia')
    expect((within(folha).getByLabelText('O que você quer mudar neste trecho?') as HTMLTextAreaElement).value).toBe('Mude o título')
  })
})

describe('o histórico de versões', () => {
  it('lista pelo número, abre uma antiga só para ler e volta para a mais nova', async () => {
    const g = comDocumento((c) => {
      if (c.metodo !== 'GET') return { corpo: {} }
      const versoes = [
        { versao: 2, baseVersao: 1, autor: 'pessoa', criadoEm: '2026-12-17T15:30:00Z' },
        { versao: 1, baseVersao: null, autor: 'copiloto', criadoEm: '2026-12-17T15:00:00Z' },
      ]
      if (c.consulta.versao === '1') return { corpo: { documento: documento({ versao: 1 }, blocos('Texto da versão 1.')), versoes } }
      return { corpo: { documento: documento({ versao: 2, baseVersao: 1, autor: 'pessoa' }, blocos('Texto da versão 2.', 'editado')), versoes } }
    })
    const folha = await abrir(g, documento({ versao: 2, baseVersao: 1, autor: 'pessoa' }, blocos('Texto da versão 2.', 'editado')))
    fireEvent.click(within(folha).getByRole('tab', { name: 'Versões' }))
    const v1 = await within(folha).findByRole('button', { name: /Versão 1/ })
    expect(within(folha).getByRole('button', { name: /Versão 2 · a mais nova/ }).textContent).toContain('Você editou')
    fireEvent.click(v1)
    await within(folha).findByText('Texto da versão 1.')
    expect(folha.textContent).toContain('Você está vendo a versão 1')
    // Na versão antiga não há como editar nem pedir mudança.
    expect(within(folha).queryAllByRole('button', { name: /^Editar/ })).toHaveLength(0)
    fireEvent.click(within(folha).getByRole('button', { name: 'Voltar para a versão 2' }))
    expect(await within(folha).findByText('Texto da versão 2.')).toBeTruthy()
  })
})

describe('a planilha', () => {
  it('uma planilha por tabela: ponto e vírgula, BOM, vírgula decimal e o texto de fora sem virar fórmula', async () => {
    const criadas: Blob[] = []
    Object.assign(URL, { createObjectURL: (b: Blob) => { criadas.push(b); return 'blob:oryon/1' }, revokeObjectURL: vi.fn() })
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const g = comDocumento(() => ({ corpo: {} }))
    const folha = await abrir(g)
    fireEvent.click(within(folha).getByRole('button', { name: 'Baixar' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Planilha \(\.csv\): Por dia/ }))
    expect(criadas).toHaveLength(1)
    // O BOM fica nos bytes (readAsText o tiraria): confere os bytes e depois o texto com o BOM mantido.
    const bytes = await new Promise<ArrayBuffer>((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result as ArrayBuffer); r.readAsArrayBuffer(criadas[0]) })
    expect([...new Uint8Array(bytes).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const texto = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
    expect(texto).toBe('﻿Dia;Valor (R$)\r\nseg;1234,5\r\n\'=ter;\r\n')
    expect(clique).toHaveBeenCalled()
    clique.mockRestore()
  })
})
