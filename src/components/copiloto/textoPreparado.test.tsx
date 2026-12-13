import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { CopilotProvider, useCopilotContext } from '@/contexts/CopilotContext'
import { CopilotoPagina } from './CopilotoPagina'

/** Outra tela abre o Copiloto com um texto pronto: ele fica na caixa, mesmo antes de a lista de conversas chegar. */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { firstName: 'João', role: 'business_admin' } }) }))
vi.mock('@/hooks/useAccountState', () => ({ useModuleAccess: () => () => true }))
vi.mock('@/services/api', async (original) => ({ ...(await original<object>()), homeApi: { getStats: async () => ({ data: {} }) } }))

afterEach(() => vi.unstubAllGlobals())

function App() {
  const { open } = useCopilotContext()
  const ir = useNavigate()
  const { search } = useLocation()
  return (
    <>
      <button type="button" onClick={() => { open('Resuma novembro'); ir('/copilot') }}>Pedir ao Copiloto</button>
      <output>{search}</output>
      <Routes><Route path="/home" element={<p>Home</p>} /><Route path="/copilot" element={<CopilotoPagina />} /></Routes>
    </>
  )
}

/** A lista de conversas só chega quando o teste entrega; o resto do gateway não responde. */
function abrirEm(rota: string) {
  let entregar: (r: Response) => void = () => {}
  const lista = new Promise<Response>((r) => { entregar = r })
  vi.stubGlobal('fetch', vi.fn((url: string) => (String(url).includes('/copiloto/conversas?') ? lista.then((r) => r.clone()) : new Promise(() => {}))))
  render(<MemoryRouter initialEntries={[rota]}><CopilotProvider><App /></CopilotProvider></MemoryRouter>)
  const recente = { id: 'recente', nivel: 'auto', estado: 'livre', titulo: 'Conversa de agora há pouco', atualizadaEm: new Date().toISOString() }
  return { chegarLista: () => act(async () => { entregar(new Response(JSON.stringify({ conversas: [recente] }))); await new Promise((r) => setTimeout(r, 20)) }) }
}
const pedirAoCopiloto = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Pedir ao Copiloto' })) })
const caixa = () => screen.queryByRole('combobox') as HTMLTextAreaElement | null
const endereco = () => document.querySelector('output')?.textContent

describe('abrir o Copiloto com um texto pronto', () => {
  for (const [de, rota] of [['vindo de outra tela', '/home'], ['com a página já aberta', '/copilot']]) {
    it(`${de}: o texto fica na caixa, e a lista que chega depois não troca de conversa`, async () => {
      const { chegarLista } = abrirEm(rota)
      await pedirAoCopiloto()
      expect(caixa()?.value).toBe('Resuma novembro')
      await chegarLista()
      expect(screen.getByText('Conversa de agora há pouco')).toBeTruthy()
      expect(caixa()?.value).toBe('Resuma novembro')
      expect(endereco()).toBe('')
    })
  }

  it('sem texto: espera a lista e retoma a última conversa', async () => {
    const { chegarLista } = abrirEm('/copilot')
    expect(screen.getByRole('status', { name: 'Carregando o Copiloto' })).toBeTruthy()
    expect(caixa()).toBeNull()
    await chegarLista()
    await waitFor(() => expect(endereco()).toBe('?conversa=recente'))
    expect(caixa()?.value).toBe('')
  })
})
