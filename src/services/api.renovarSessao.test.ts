/**
 * O servidor troca a chave de renovação a cada uso: duas renovações em
 * paralelo fazem a segunda chegar com a chave já trocada, ser recusada e
 * deslogar a pessoa. A checagem da sessão ao abrir o app e o websocket
 * chamavam a renovação por fora da fila do interceptor (29/09).
 */
import { describe, it, expect, afterEach } from 'vitest'
import axios, { type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { renovarSessao } from './api'

describe('renovarSessao · fila única', () => {
  const original = axios.defaults.adapter
  afterEach(() => { axios.defaults.adapter = original })

  it('pedidos simultâneos viram UMA chamada de /auth/refresh', async () => {
    let chamadas = 0
    let liberar: () => void = () => {}
    const segura = new Promise<void>((r) => { liberar = r })
    const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
      if ((config.url ?? '').includes('/auth/refresh')) chamadas++
      await segura
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
    }
    axios.defaults.adapter = adapter

    const a = renovarSessao()
    const b = renovarSessao()
    const c = renovarSessao()
    liberar()
    expect(await Promise.all([a, b, c])).toEqual([true, true, true])
    expect(chamadas).toBe(1)
  })

  it('depois que uma termina, a próxima renovação chama de novo', async () => {
    let chamadas = 0
    axios.defaults.adapter = async (config) => {
      chamadas++
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
    }
    await renovarSessao()
    await renovarSessao()
    expect(chamadas).toBe(2)
  })
})

describe('renovarSessao · duas abas abertas', () => {
  const original = axios.defaults.adapter
  afterEach(() => { axios.defaults.adapter = original; localStorage.removeItem('oryon:sessao-renovada') })

  /** /auth/refresh e /auth/me respondem o status pedido; conta as chamadas de cada um. */
  function servidor(refresh: number, me: number) {
    const chamadas = { refresh: 0, me: 0 }
    axios.defaults.adapter = async (config) => {
      const url = config.url ?? ''
      const status = url.includes('/auth/refresh') ? (chamadas.refresh++, refresh) : url.includes('/auth/me') ? (chamadas.me++, me) : 200
      if (status >= 400) throw Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: {}, headers: {}, config }, config })
      return { data: {}, status, statusText: 'OK', headers: {}, config }
    }
    return chamadas
  }

  it('a outra aba trocou a chave primeiro: o 401 da renovação não desloga, porque a sessão segue viva', async () => {
    const chamadas = servidor(401, 200)
    expect(await renovarSessao()).toBe(true)
    expect(chamadas).toEqual({ refresh: 1, me: 1 })
  })

  it('a outra aba acabou de renovar: esta não renova de novo, só confere a sessão', async () => {
    localStorage.setItem('oryon:sessao-renovada', JSON.stringify({ aba: 'outra', em: Date.now() }))
    const chamadas = servidor(200, 200)
    expect(await renovarSessao()).toBe(true)
    expect(chamadas).toEqual({ refresh: 0, me: 1 })
  })

  it('renovação recusada e sessão morta de fato: aí sim volta falso (vai para o login)', async () => {
    const chamadas = servidor(401, 401)
    expect(await renovarSessao()).toBe(false)
    expect(chamadas).toEqual({ refresh: 1, me: 1 })
  })
})
