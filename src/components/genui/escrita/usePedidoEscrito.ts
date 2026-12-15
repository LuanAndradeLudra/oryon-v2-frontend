// O pedido num painel escrito: lê o catálogo da conta (pela ponte), manda ao gerador o pedido, o
// catálogo e — num ajuste — o código atual; mostra o código chegando (as seções que já apareceram) e,
// no fim, aplica a versão nova com o resumo e os alertas. Falha de qualquer tipo é UMA linha e a
// versão anterior continua na tela. Cancelar também mantém a anterior.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { PainelEscrito, VersaoEscrita } from './armazenamento'
import { MAX_PEDIDO, VERSAO_DA_GERACAO, catalogoParaOGateway, type CorpoDaGeracao, type EventoDaGeracao, type Gerador } from './gerar'
import { lerNaPonte, type LeitorDaPonte } from './ponte'
import { secoesDoCodigo } from './progresso'

/** O gateway desiste em 180 s (as duas tentativas); aqui, um pouco mais, para a recusa dele chegar antes do nosso corte. */
export const PRAZO_DA_GERACAO_MS = 190_000

export interface RespostaDoPedido { texto: string; tom: 'ok' | 'aviso'; alertas: string[] }

interface Opcoes {
  /** O painel na hora do pedido (o mais recente). */
  painel: () => PainelEscrito | null
  gerador: Gerador
  leitor: LeitorDaPonte
  origem: VersaoEscrita['origem']
  aplicar: (painel: string, v: VersaoEscrita) => boolean
}

export interface PedidoEscrito {
  fase: 'parado' | 'escrevendo'
  pedido: string | null
  /** O código que já chegou deste pedido. */
  parcial: string
  secoes: string[]
  resposta: RespostaDoPedido | null
  /** Como terminou o último pedido (null: em curso ou nenhum). */
  desfecho: 'aplicada' | 'nao_aplicada' | null
  pedir: (texto: string) => Promise<void>
  cancelar: () => void
  fecharResposta: () => void
}

const idDaVersao = () => `v-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function usePedidoEscrito(o: Opcoes): PedidoEscrito {
  const [fase, setFase] = useState<PedidoEscrito['fase']>('parado')
  const [pedido, setPedido] = useState<string | null>(null)
  const [parcial, setParcial] = useState('')
  const [resposta, setResposta] = useState<RespostaDoPedido | null>(null)
  const [desfecho, setDesfecho] = useState<PedidoEscrito['desfecho']>(null)
  const opcoes = useRef(o)
  opcoes.current = o
  const emCurso = useRef<AbortController | null>(null)
  useEffect(() => () => emCurso.current?.abort(), [])

  const pedir = useCallback(async (bruto: string) => {
    const texto = bruto.replace(/\s+/g, ' ').trim().slice(0, MAX_PEDIDO)
    const p = opcoes.current.painel()
    if (!texto || !p || emCurso.current) return
    const ctrl = new AbortController()
    emCurso.current = ctrl
    setFase('escrevendo')
    setPedido(texto)
    setParcial('')
    setResposta(null)
    setDesfecho(null)
    const falhou = (mensagem: string) => {
      setDesfecho('nao_aplicada')
      setResposta({ texto: `Não deu para escrever a tela: ${mensagem.replace(/\.$/, '')}. A versão anterior continua.`, tom: 'aviso', alertas: [] })
    }
    let terminou = false
    let codigo = ''
    let tentativa = 1
    const prazo = setTimeout(() => {
      if (terminou) return
      terminou = true
      ctrl.abort()
      falhou('o Copiloto demorou demais')
    }, PRAZO_DA_GERACAO_MS)
    try {
      // O catálogo da conta pela ponte, no formato do gateway. Sem ele o Copiloto escreveria às cegas:
      // se a leitura falhou, nem chama o gateway.
      const lido = await lerNaPonte(opcoes.current.leitor, 'catalogo', {})
      if (ctrl.signal.aborted) return
      if (!lido.ok) {
        terminou = true
        falhou(lido.erro.codigo === 'sem_permissao'
          ? 'o seu papel não permite ler as métricas da empresa'
          : 'não consegui ler as métricas da conta agora. Tente de novo em instantes')
        return
      }
      const catalogo = catalogoParaOGateway(lido.dados)
      const corpo: CorpoDaGeracao = { versao: VERSAO_DA_GERACAO, pedido: texto, ...(p.codigo ? { codigoAtual: p.codigo } : {}), catalogo }
      const aoEvento = (ev: EventoDaGeracao) => {
        if (terminou || ctrl.signal.aborted) return
        if (ev.tipo === 'parcial') {
          // O gateway recomeçou (a primeira tentativa não passou na conferência): o progresso volta do zero.
          if (ev.tentativa !== tentativa) { tentativa = ev.tentativa; codigo = '' }
          codigo += ev.trecho
          setParcial(codigo)
          return
        }
        terminou = true
        if (ev.tipo === 'erro') { falhou(ev.mensagem); return }
        const versao: VersaoEscrita = { id: idDaVersao(), em: Date.now(), pedido: texto, codigo: ev.codigo, resumo: ev.resumo, alertas: ev.alertas, origem: opcoes.current.origem }
        const guardou = opcoes.current.aplicar(p.painel, versao)
        const resumo = ev.resumo || 'A tela foi escrita.'
        setParcial(ev.codigo)
        setDesfecho('aplicada')
        setResposta({
          texto: guardou ? resumo : `${resumo} (Não coube no armazenamento do navegador: vale só nesta aba.)`,
          tom: ev.alertas.length || !guardou ? 'aviso' : 'ok',
          alertas: ev.alertas,
        })
      }
      await opcoes.current.gerador(corpo, aoEvento, ctrl.signal)
      if (!terminou && !ctrl.signal.aborted) { terminou = true; falhou('a resposta do Copiloto veio incompleta') }
    } catch {
      if (!terminou && !ctrl.signal.aborted) { terminou = true; falhou('algo deu errado no caminho') }
    } finally {
      clearTimeout(prazo)
      if (emCurso.current === ctrl) emCurso.current = null
      setFase('parado')
    }
  }, [])

  const cancelar = useCallback(() => {
    const ctrl = emCurso.current
    if (!ctrl) return
    ctrl.abort()
    emCurso.current = null
    setFase('parado')
    setDesfecho('nao_aplicada')
    setResposta({ texto: 'Pedido cancelado. A versão anterior continua.', tom: 'aviso', alertas: [] })
  }, [])

  const fecharResposta = useCallback(() => setResposta(null), [])

  return { fase, pedido, parcial, secoes: secoesDoCodigo(parcial), resposta, desfecho, pedir, cancelar, fecharResposta }
}
