import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PilulaDoModo } from './Controles'
import { gatewayFalso } from './gatewayFalso'

/**
 * Onda 1, 2.3: o que cada modo faz sozinho vem do gateway (GET /copiloto/modos), do mesmo mapa e da mesma
 * regra que ele usa. O texto fixo prometia "etiquetas e etapas" sem perguntar quando as duas esperavam a pessoa.
 */

vi.mock('@/services/agentsApi', () => ({ getAgentToken: async () => 'token-de-teste' }))

afterEach(() => vi.unstubAllGlobals())

const abrirMenu = () => {
  render(<PilulaDoModo modo="perguntar" aoAjustar={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /^Autonomia:/ }))
}
const opcao = (nome: RegExp) => screen.getByRole('menuitemradio', { name: nome })

describe('o texto de cada modo', () => {
  it('sem resposta do gateway: um texto que não promete nada por assunto', async () => {
    gatewayFalso(() => ({ status: 503, corpo: { error: 'x' } }))
    abrirMenu()
    await new Promise((r) => setTimeout(r, 20))
    expect(opcao(/^Baixo risco sozinho/).textContent).not.toMatch(/etiqueta|etapa/i)
  })

  it('o menu mostra o que o gateway diz de cada modo', async () => {
    const g = gatewayFalso((c) => (c.caminho === '/modos' ? { corpo: { modos: [
      { modo: 'planejar', texto: 'Não mudo nada: consulto o que precisar e mostro o plano.', sozinho: [], esperam: ['etiquetas'] },
      { modo: 'perguntar', texto: 'Toda mudança espera você.', sozinho: [], esperam: ['etiquetas'] },
      { modo: 'auto_baixo', texto: 'Faço sem perguntar: respostas prontas. O resto espera você.', sozinho: ['respostas prontas'], esperam: ['etiquetas'] },
      { modo: 'auto', texto: 'Faço as mudanças e conto depois. Sempre esperam você: etiquetas.', sozinho: ['respostas prontas'], esperam: ['etiquetas'] },
    ] } } : undefined))
    abrirMenu()
    await vi.waitFor(() => expect(opcao(/^Baixo risco sozinho/).textContent).toContain('Faço sem perguntar: respostas prontas. O resto espera você.'))
    expect(opcao(/^Automático/).textContent).toContain('Sempre esperam você: etiquetas.')
    expect(opcao(/^Baixo risco sozinho/).getAttribute('title')).toBe('Faço sem perguntar: respostas prontas. O resto espera você.')
    expect(g.de('GET', '/modos')).toHaveLength(1)
  })
})
