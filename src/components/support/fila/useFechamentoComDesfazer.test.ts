// ORY-131 — o envio do desfecho: encerrar sem resposta (A e B) e o lote numa chamada só (E).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { showToast } from '@/hooks/useToast'
import { adminSupportApi } from '@/services/supportApi'
import { DESFECHOS, ENCERRAMENTOS, MOTIVOS_DA_OCO, desfechoDuplicado } from './textosPadrao'
import {
  ESPERA_DO_DESFAZER_MS, enviarDesfecho, enviarFechamento, textoDoAviso, useFechamentoComDesfazer, type AlvoDoFechamento,
} from './useFechamentoComDesfazer'

vi.mock('@/services/supportApi', () => ({
  adminSupportApi: { obter: vi.fn(), responder: vi.fn(), encerrar: vi.fn(), encerrarOcorrencia: vi.fn(), lote: vi.fn() },
}))
vi.mock('@/hooks/useToast', async (original) => ({ ...(await original<typeof import('@/hooks/useToast')>()), showToast: vi.fn() }))

const api = vi.mocked(adminSupportApi)
const sup = (id: string, numero: string, version = 7): AlvoDoFechamento => ({ id, numero, kind: 'sup', version })
const engano = ENCERRAMENTOS[0]
const duvida = DESFECHOS.find((d) => d.causa === 'usage_guidance')!
const erro = (message: string) => ({ isAxiosError: true, response: { status: 400, data: { message } } })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('enviarDesfecho (um chamado)', () => {
  it('encerrar sem resposta vai para a rota nova, com a versão do clique (nunca relida)', async () => {
    await enviarDesfecho(sup('c1', 'SUP-0001'), engano)
    expect(api.encerrar).toHaveBeenCalledWith('c1', { motivo: 'engano', version: 7 })
    expect(api.responder).not.toHaveBeenCalled()
    expect(api.obter).not.toHaveBeenCalled()
  })

  it('duplicado leva o principal', async () => {
    await enviarDesfecho(sup('c1', 'SUP-0001'), desfechoDuplicado({ id: 'p1', numero: 'SUP-0012' }))
    expect(api.encerrar).toHaveBeenCalledWith('c1', { motivo: 'duplicado', duplicadoDe: 'p1', version: 7 })
  })

  it('resolver pela causa continua pela resposta com o texto vazio', async () => {
    await enviarDesfecho(sup('c1', 'SUP-0001'), duvida)
    expect(api.responder).toHaveBeenCalledWith('c1', {
      resumo: '', dependeDaClinica: null, deixarComo: 'resolved', version: 7, causaRaiz: 'usage_guidance',
    })
  })

  it('ocorrência encerra com a versão do clique', async () => {
    await enviarDesfecho({ id: 'o1', numero: 'OCO-0001', kind: 'oco', version: 4 }, MOTIVOS_DA_OCO[0])
    expect(api.encerrarOcorrencia).toHaveBeenCalledWith('o1', MOTIVOS_DA_OCO[0].texto, 4)
    expect(api.obter).not.toHaveBeenCalled()
  })
})

describe('enviarFechamento', () => {
  it('um alvo: um colega mudou o chamado nos 6 s — o 409 volta como aviso, sem sobrescrever', async () => {
    api.responder.mockRejectedValue({ isAxiosError: true, response: { status: 409, data: { message: 'Alguém mudou este chamado agora há pouco. Recarregue antes de salvar.' } } })
    expect(await enviarFechamento([sup('c1', 'SUP-0001', 3)], duvida))
      .toEqual([{ numero: 'SUP-0001', erro: 'Alguém mudou este chamado agora há pouco. Recarregue antes de salvar.' }])
    expect(api.responder).toHaveBeenCalledWith('c1', expect.objectContaining({ version: 3 }))
  })

  it('um alvo: a rota dele; a falha volta com a mensagem do backend', async () => {
    api.encerrar.mockRejectedValue(erro('O chamado já foi resolvido ou encerrado.'))
    expect(await enviarFechamento([sup('c1', 'SUP-0001')], engano)).toEqual([{ numero: 'SUP-0001', erro: 'O chamado já foi resolvido ou encerrado.' }])
    expect(api.lote).not.toHaveBeenCalled()
  })

  it('vários alvos: UMA chamada de lote com a versão de cada um; devolve só os que falharam, pelo número', async () => {
    api.lote.mockResolvedValue({ resultados: [{ id: 'c1', ok: true }, { id: 'c2', ok: false, erro: 'O chamado principal é de outra empresa.' }] })
    const falhas = await enviarFechamento([sup('c1', 'SUP-0001', 5), sup('c2', 'SUP-0002', 9)], desfechoDuplicado({ id: 'p1', numero: 'SUP-0012' }))
    expect(api.lote).toHaveBeenCalledTimes(1)
    expect(api.lote).toHaveBeenCalledWith([{ id: 'c1', version: 5 }, { id: 'c2', version: 9 }], { tipo: 'encerrar', motivo: 'duplicado', duplicadoDe: 'p1' })
    expect(api.obter).not.toHaveBeenCalled()
    expect(falhas).toEqual([{ numero: 'SUP-0002', erro: 'O chamado principal é de outra empresa.' }])
  })

  it('lote: o que já estava resolvido volta marcado como pulado', async () => {
    api.lote.mockResolvedValue({ resultados: [{ id: 'c1', ok: false, pulado: true, erro: 'Já estava resolvido: ficou de fora do lote.' }, { id: 'c2', ok: true }] })
    expect(await enviarFechamento([sup('c1', 'SUP-0001'), sup('c2', 'SUP-0002')], duvida))
      .toEqual([{ numero: 'SUP-0001', erro: 'Já estava resolvido: ficou de fora do lote.', pulado: true }])
  })

  it('o lote inteiro falhou: cada chamado volta com o motivo', async () => {
    api.lote.mockRejectedValue(erro('ids must contain no more than 50 elements'))
    expect(await enviarFechamento([sup('c1', 'SUP-0001'), sup('c2', 'SUP-0002')], MOTIVOS_DA_OCO[0])).toHaveLength(2)
  })
})

describe('textoDoAviso', () => {
  it('resolvido, encerrado (sem resposta) e encerradas (ocorrências)', () => {
    expect(textoDoAviso([sup('c1', 'SUP-0001')], duvida)).toBe('SUP-0001 resolvido · Dúvida esclarecida')
    expect(textoDoAviso([sup('c1', 'SUP-0001'), sup('c2', 'SUP-0002')], engano)).toBe('2 chamados encerrados · Aberto por engano')
    expect(textoDoAviso([sup('c1', 'SUP-0001')], desfechoDuplicado({ id: 'p1', numero: 'SUP-0012' }))).toBe('SUP-0001 encerrado · Duplicado de SUP-0012')
    const oco = (id: string): AlvoDoFechamento => ({ id, numero: id, kind: 'oco', version: 1 })
    expect(textoDoAviso([oco('OCO-0001'), oco('OCO-0002')], MOTIVOS_DA_OCO[1])).toBe('2 ocorrências encerradas · Feriado ou fim de semana')
  })
})

describe('useFechamentoComDesfazer', () => {
  beforeEach(() => { vi.useFakeTimers() })

  it('o lote espera o "Desfazer" (6 s), vai numa chamada só e avisa cada chamado que falhou', async () => {
    api.lote.mockResolvedValue({ resultados: [{ id: 'c1', ok: false, erro: 'Alguém mudou este chamado agora há pouco.' }, { id: 'c2', ok: true }] })
    const onEnviado = vi.fn()
    const { result } = renderHook(() => useFechamentoComDesfazer({ onEnviado }))
    act(() => { result.current.aplicar([sup('c1', 'SUP-0001'), sup('c2', 'SUP-0002')], engano) })
    expect(result.current.pendentes).toEqual(new Set(['c1', 'c2']))
    expect(api.lote).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_DO_DESFAZER_MS) })
    expect(api.lote).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith('SUP-0001: Alguém mudou este chamado agora há pouco.', 'error')
    expect(onEnviado).toHaveBeenCalled()
    expect(result.current.pendentes.size).toBe(0)
    vi.useRealTimers()
  })

  it('o chamado que já estava resolvido vira aviso (não erro)', async () => {
    api.lote.mockResolvedValue({ resultados: [{ id: 'c1', ok: false, pulado: true, erro: 'Já estava resolvido: ficou de fora do lote.' }, { id: 'c2', ok: true }] })
    const { result } = renderHook(() => useFechamentoComDesfazer({ onEnviado: vi.fn() }))
    act(() => { result.current.aplicar([sup('c1', 'SUP-0001'), sup('c2', 'SUP-0002')], duvida) })
    await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_DO_DESFAZER_MS) })
    expect(showToast).toHaveBeenCalledWith('SUP-0001: Já estava resolvido: ficou de fora do lote.', 'warning')
    vi.useRealTimers()
  })

  it('"Desfazer" cancela: nada é enviado', async () => {
    const { result } = renderHook(() => useFechamentoComDesfazer({ onEnviado: vi.fn() }))
    act(() => { result.current.aplicar([sup('c1', 'SUP-0001')], engano) })
    const acao = vi.mocked(showToast).mock.calls[0][2]!
    act(() => { acao.onClick() })
    await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_DO_DESFAZER_MS) })
    expect(api.encerrar).not.toHaveBeenCalled()
    expect(result.current.pendentes.size).toBe(0)
    vi.useRealTimers()
  })
})
