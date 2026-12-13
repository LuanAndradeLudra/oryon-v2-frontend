// ─── Uma conversa do Copiloto na tela (ORY-198) ──────────────────────────────

import { useCallback, useEffect, useRef, useState } from 'react'
import { acompanharTrilha, copilotoApi, ErroDoCopiloto, type EsperaDaConversa, type ModoDaConversa, type NivelDaConversa } from './api'
import { aplicarEvento, estadoVazio, trabalhando, type EstadoDaConversa } from './estado'

export interface ConversaNaTela {
  estado: EstadoDaConversa
  conectado: boolean
  /** A conexão caiu depois de ter funcionado (só então a tela diz "Reconectando"). */
  caiu: boolean
  modo: ModoDaConversa
  nivel: NivelDaConversa
  /** A espera lida ao abrir (onda 3, §2.1): o prazo dos cartões de antes, que vieram sem `venceEm`. */
  espera: EsperaDaConversa | null
  trabalhando: boolean
  erro: ErroDoCopiloto | null
  /** Seq a partir do qual o que chega é "ao vivo" (entra com uma transição curta); o anterior aparece pronto. */
  aoVivoDesde: number
  parar: () => Promise<void>
  ajustar: (campos: { modo?: ModoDaConversa; nivel?: NivelDaConversa }) => Promise<void>
  limparErro: () => void
}

export function useConversa(conversaId: string | null): ConversaNaTela {
  const [estado, setEstado] = useState<EstadoDaConversa>(estadoVazio)
  const [conectado, setConectado] = useState(false)
  const [caiu, setCaiu] = useState(false)
  const jaConectou = useRef(false)
  const [modo, setModo] = useState<ModoDaConversa>('perguntar')
  const [nivel, setNivel] = useState<NivelDaConversa>('auto')
  const [espera, setEspera] = useState<EsperaDaConversa | null>(null)
  const [erro, setErro] = useState<ErroDoCopiloto | null>(null)
  const [aoVivoDesde, setAoVivoDesde] = useState(Number.MAX_SAFE_INTEGER)
  const abertoEm = useRef(0)

  useEffect(() => {
    // Quem usa recria o componente por conversa (key): o estado começa vazio a cada uma.
    if (!conversaId) return
    abertoEm.current = Date.now()
    let ativo = true
    copilotoApi.estado(conversaId).then((e) => {
      if (!ativo) return
      setModo(e.modo)
      setNivel(e.nivel)
      setEspera(e.espera ?? null)
    }).catch((e: unknown) => { if (ativo && e instanceof ErroDoCopiloto) setErro(e) })
    const parar = acompanharTrilha(conversaId, 0, (ev) => {
      if (!ativo) return
      // O que foi gravado antes de abrir a tela aparece pronto; o que chega depois, com a transição.
      if (new Date(ev.em).getTime() >= abertoEm.current - 1_500) setAoVivoDesde((d) => Math.min(d, ev.seq))
      setEstado((e) => aplicarEvento(e, ev))
    }, (c) => {
      if (!ativo) return
      setConectado(c)
      if (c) jaConectou.current = true
      setCaiu(!c && jaConectou.current)
    })
    return () => {
      ativo = false
      parar()
    }
  }, [conversaId])

  const parar = useCallback(async () => {
    if (!conversaId) return
    // Na espera, o Cancelar pode falhar (o gateway responde 503 quando não renova o acesso): a pessoa precisa saber.
    await copilotoApi.parar(conversaId).catch((e: unknown) => { if (e instanceof ErroDoCopiloto) setErro(e) })
  }, [conversaId])

  const ajustar = useCallback(async (campos: { modo?: ModoDaConversa; nivel?: NivelDaConversa }) => {
    if (!conversaId) return
    try {
      const r = await copilotoApi.ajustar(conversaId, campos)
      setModo(r.modo)
      setNivel(r.nivel)
    } catch (e) {
      if (e instanceof ErroDoCopiloto) setErro(e)
    }
  }, [conversaId])

  return { estado, conectado, caiu, modo, nivel, espera, trabalhando: trabalhando(estado), erro, aoVivoDesde, parar, ajustar, limparErro: () => setErro(null) }
}
