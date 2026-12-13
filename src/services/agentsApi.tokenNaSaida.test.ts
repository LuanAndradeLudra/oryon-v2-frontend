import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Segurança da Tela do Copiloto, onda 1, M6: o token curto do agent-server ficava 25 s no cache do módulo depois
 * do logout. Quem entrava logo em seguida (outra pessoa ou outra empresa, no mesmo navegador) falava com o Copiloto
 * com o token de quem saiu. Sair, ou entrar com outra conta, esquece o token.
 */

const pedidos = vi.hoisted(() => ({ n: 0, segurar: null as null | Promise<void> }))
vi.mock('axios', () => ({
  default: {
    get: vi.fn(async () => {
      pedidos.n += 1
      const n = pedidos.n
      if (pedidos.segurar) await pedidos.segurar
      return { data: { token: `token-${n}` } }
    }),
  },
}))
vi.mock('@/services/appLogger', () => ({ appLogger: { logActivity: vi.fn() } }))

import { limparSessao } from '@/lib/limpezaDaSessao'
import { esquecerTokenDoAgente, getAgentToken } from './agentsApi'

afterEach(() => { esquecerTokenDoAgente(); pedidos.n = 0; pedidos.segurar = null })

describe('o token do agent-server na saída da sessão', () => {
  it('dentro dos 25 s, o mesmo token serve', async () => {
    expect(await getAgentToken()).toBe('token-1')
    expect(await getAgentToken()).toBe('token-1')
    expect(pedidos.n).toBe(1)
  })

  it('sair da sessão esquece o token: a próxima chamada pede um novo', async () => {
    expect(await getAgentToken()).toBe('token-1')
    limparSessao()
    expect(await getAgentToken()).toBe('token-2')
  })

  it('entrar com outra conta esquece o token', async () => {
    expect(await getAgentToken()).toBe('token-1')
    esquecerTokenDoAgente()
    expect(await getAgentToken()).toBe('token-2')
  })

  it('o token pedido antes da saída e que chega depois dela não entra no cache', async () => {
    let soltar!: () => void
    pedidos.segurar = new Promise((r) => { soltar = r })
    const emVoo = getAgentToken()
    limparSessao()
    soltar()
    expect(await emVoo).toBe('token-1')
    pedidos.segurar = null
    expect(await getAgentToken()).toBe('token-2')
  })
})
