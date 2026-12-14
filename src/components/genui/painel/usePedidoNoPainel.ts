// O pedido ao Copiloto no painel, com a coreografia "planta primeiro" no RITMO REAL (§16; G4, G5, G7):
//
//   1. Lendo o pedido: o plano sai do interpretador (ajuste simples pelas regras; o resto pelo Copiloto
//      Rápido, com as regras de reserva). O passo diz, numa linha discreta, quem entendeu.
//   2. A planta: o painel final aparece de uma vez, em contornos no lugar e no tamanho finais; as leituras
//      de todos os blocos já começam.
//   3. Cada operação é aplicada à descrição de verdade, e o bloco dela só se preenche quando o SEU dado
//      chegou. Cada passo fica à vista pelo menos ~0,8 s para dar para ler — sem temporizador encenado:
//      se o dado demora, o passo espera o dado.
//   4. Pronto: uma versão no histórico, um ponto "antes do pedido" e um passo só de Desfazer.
// Parar (pausa, com Continuar ou Encerrar aqui) e Pular (aplica o resto de uma vez).

import { useCallback, useRef, useState } from 'react'
import type { Paineis } from '../armazenamento'
import { interpretarPedido, type Plano } from '../interpretador'
import type { MetricaDoCatalogo } from './fontesDoPainel'
import type { CacheDeLeituras } from './leituras'
import {
  DIAS_DO_PERIODO, MAX_PAINEIS, aplicarOperacao, aplicarOperacoes, blocoDaOperacao, blocosDe, descreverFeito, narrar,
  type Operacao, type TelaSpec,
} from '../tela'

/** O tempo mínimo de um passo à vista (legível), em ms. */
export const MINIMO_DO_PASSO = 800

/** `rodape`: a linha discreta sob o passo (no de leitura, quem entendeu o pedido: a IA ou as regras). */
export interface PassoDoPedido { id: string; fazendo: string; feito: string | null; blocoId: string | null; rodape?: string }
export type FaseDoPedido = 'parado' | 'lendo' | 'montando' | 'pausado'
export interface PlantaDoPedido { painel: string; final: TelaSpec; reveladas: string[]; daVez: string | null }
export interface UltimoPedido { painel: string; pedido: string; antes: TelaSpec | null; depois: TelaSpec }
export interface RespostaDoCopiloto { texto: string; tom: 'ok' | 'aviso' }

interface Controle {
  id: number
  ativo: boolean
  pausado: boolean
  pular: boolean
  encerrar: boolean
  acordar: Set<() => void>
}

const novoControle = (id: number): Controle => ({ id, ativo: false, pausado: false, pular: false, encerrar: false, acordar: new Set() })

/** Quais blocos da planta já aparecem preenchidos: os que o pedido não mexe na leitura. */
export function blocosJaProntos(antes: TelaSpec | null, final: TelaSpec, ops: Operacao[]): string[] {
  if (!antes) return []
  const mexidos = new Set(ops.filter((o) => o.op === 'adicionar' || o.op === 'trocar_visual').map(blocoDaOperacao))
  const doAntes = new Map(blocosDe(antes).map((b) => [b.id, b]))
  const mudouPeriodo = ops.some((o) => o.op === 'periodo')
  return blocosDe(final).filter((b) => !mexidos.has(b.id) && doAntes.get(b.id)?.visual === b.visual && !mudouPeriodo).map((b) => b.id)
}

export function usePedidoNoPainel(o: {
  store: Paineis
  cache: CacheDeLeituras
  dono: string | null
  catalogo: () => Promise<MetricaDoCatalogo[]>
  /** O painel aberto agora (a descrição viva). */
  painelAberto: () => TelaSpec | null
  vivo: (painel: string) => TelaSpec | null
  guardar: (s: TelaSpec, opcoes?: { versao?: string; desfazer?: boolean }) => void
  selecionado: () => string | null
  abrir: (painel: string) => void
  novoIdDePainel: () => string
}) {
  const ops = useRef(o)
  ops.current = o
  const ctl = useRef<Controle>(novoControle(0))
  const [fase, setFase] = useState<FaseDoPedido>('parado')
  const [texto, setTexto] = useState<string | null>(null)
  const [passos, setPassos] = useState<PassoDoPedido[]>([])
  const [atual, setAtual] = useState(0)
  const [resposta, setResposta] = useState<RespostaDoCopiloto | null>(null)
  const [planta, setPlanta] = useState<PlantaDoPedido | null>(null)
  const [ultimo, setUltimo] = useState<UltimoPedido | null>(null)

  const acordar = (c: Controle) => { for (const f of c.acordar) f(); c.acordar.clear() }
  /** Dorme `ms` (ou até a pessoa pular). */
  const dormir = (c: Controle, ms: number) => new Promise<void>((r) => {
    if (c.pular || ms <= 0) { r(); return }
    const t = setTimeout(() => { c.acordar.delete(fim); r() }, ms)
    const fim = () => { clearTimeout(t); r() }
    c.acordar.add(fim)
  })
  const minimo = (c: Controle, desde: number) => dormir(c, MINIMO_DO_PASSO - (Date.now() - desde))
  /** Espera a leitura, a não ser que a pessoa pule (aí o bloco se preenche quando o dado chegar). */
  const ouPular = <T,>(c: Controle, p: Promise<T>): Promise<T | undefined> =>
    c.pular ? Promise.resolve(undefined) : Promise.race([p, new Promise<undefined>((r) => c.acordar.add(() => r(undefined)))])
  /** Espera enquanto a pessoa deixou em pausa. */
  const seguir = async (c: Controle) => {
    while (c.pausado && !c.encerrar) await new Promise<void>((r) => c.acordar.add(r))
  }
  const concluirPasso = (i: number, feito: string) => setPassos((ps) => ps.map((p, k) => (k === i ? { ...p, feito } : p)))

  const terminar = (c: Controle, r: RespostaDoCopiloto) => {
    c.ativo = false
    setFase('parado')
    setPlanta(null)
    setResposta(r)
  }

  const pedir = useCallback(async (pedido: string) => {
    if (ctl.current.ativo) return
    const c = novoControle(ctl.current.id + 1)
    c.ativo = true
    ctl.current = c
    const o = ops.current
    setResposta(null)
    setTexto(pedido)
    setFase('lendo')
    setPassos([{ id: 'ler', fazendo: 'Lendo o pedido…', feito: null, blocoId: null }])
    setAtual(0)
    const t0 = Date.now()
    const antes = o.painelAberto()
    const selecionado = o.selecionado()
    let plano: Plano
    try {
      plano = await interpretarPedido(pedido, {
        tela: 'dashboard', spec: antes, selecionado, catalogo: await o.catalogo(),
        titulosDosPaineis: o.store.paineis.map((p) => p.titulo), novoIdDePainel: o.novoIdDePainel,
      })
    } catch {
      plano = { tipo: 'nada', resposta: 'Não consegui ler o pedido agora. Tente de novo em instantes.', entendeu: false }
    }
    await minimo(c, t0)
    const rodape = plano.origem?.linha
    if (rodape) setPassos((ps) => ps.map((p, k) => (k === 0 ? { ...p, rodape } : p)))

    const contexto = selecionado && antes ? blocosDe(antes).find((b) => b.id === selecionado) : null
    const usei = contexto ? ` Usei “${contexto.titulo}” como contexto.` : ''

    // Nada a fazer: a resposta diz por quê (nunca silêncio).
    if (plano.tipo === 'nada' || plano.tipo === 'campanha' || (plano.tipo === 'painel' && !plano.operacoes.length)) {
      concluirPasso(0, plano.entendeu ? 'Entendi, mas nada precisou mudar.' : 'Não consegui transformar o pedido em mudança.')
      setAtual(1)
      terminar(c, { texto: plano.tipo === 'campanha' ? 'Campanhas se montam na tela de Campanhas.' : plano.resposta, tom: 'aviso' })
      return
    }
    if (plano.tipo === 'comando') {
      let feito = plano.resposta
      if (plano.comando === 'desfazer') { if (!o.store.desfazer()) feito = 'Não há o que desfazer.' }
      else if (plano.comando === 'refazer') { if (!o.store.refazer()) feito = 'Não há o que refazer.' }
      else {
        const ponto = antes ? o.store.pontos(antes.painel)[0] : undefined
        if (!ponto) feito = 'Este painel ainda não tem pedido ao Copiloto para voltar.'
        else o.store.voltarAoPonto(ponto.id)
      }
      concluirPasso(0, feito)
      setAtual(1)
      terminar(c, { texto: feito, tom: feito === plano.resposta ? 'ok' : 'aviso' })
      return
    }

    // ── Um plano de painel ──
    const criar = plano.operacoes[0]?.op === 'criar_painel' ? plano.operacoes[0] as Extract<Operacao, { op: 'criar_painel' }> : null
    if (criar && o.store.paineis.length >= MAX_PAINEIS) {
      concluirPasso(0, 'Entendi, mas não há espaço para outro painel.')
      setAtual(1)
      terminar(c, { texto: `Você já tem ${MAX_PAINEIS} painéis. Exclua um para eu montar outro.`, tom: 'aviso' })
      return
    }
    const base = criar ? null : antes
    const resto = plano.operacoes.filter((x) => x.op !== 'criar_painel')
    const { spec: final } = aplicarOperacoes(base, plano.operacoes, { dono: o.dono })
    if (!final) { terminar(c, { texto: plano.resposta, tom: 'aviso' }); return }
    const dias = DIAS_DO_PERIODO[final.parametros.periodo]
    const grupos = new Set(blocosDe(final).map((b) => b.grupo)).size
    concluirPasso(0, `Entendi o pedido: ${resto.length} ${resto.length === 1 ? 'mudança' : 'mudanças'}.${usei}`)
    setPassos((ps) => [
      ...ps,
      { id: 'planta', fazendo: 'Desenhando a planta do painel…', feito: null, blocoId: null },
      ...resto.map((op, i) => ({ id: `op-${i}`, fazendo: narrar(op, op.op === 'remover' ? base : final), feito: null, blocoId: blocoDaOperacao(op) })),
    ])
    setFase('montando')

    // 2. A planta (e um passo só de Desfazer para o pedido inteiro, mais o ponto "antes do pedido").
    setAtual(1)
    const tPlanta = Date.now()
    o.store.marcarPasso()
    let vivo: TelaSpec
    if (criar) {
      const r = aplicarOperacao(null, criar, { dono: o.dono })
      if (!r.ok) { terminar(c, { texto: `Não deu: ${r.motivo}.`, tom: 'aviso' }); return }
      vivo = r.spec
      o.guardar(vivo, { versao: 'Painel criado pelo Copiloto' })
      o.abrir(vivo.painel)
    } else vivo = antes!
    o.store.marcarPonto({ painel: final.painel, pedido, antes: base })
    setPlanta({ painel: final.painel, final, reveladas: blocosJaProntos(base, final, resto), daVez: null })
    for (const b of blocosDe(final)) void o.cache.ler(b, dias)
    await minimo(c, tPlanta)
    concluirPasso(1, `Planta pronta: ${blocosDe(final).length} ${blocosDe(final).length === 1 ? 'bloco' : 'blocos'} em ${grupos} ${grupos === 1 ? 'grupo' : 'grupos'}. O app decide lugar e tamanho: números em cima, gráficos no meio, listas embaixo.`)

    // 3. Cada operação, no ritmo do dado.
    const avisos: string[] = []
    let feitos = 0
    for (let i = 0; i < resto.length; i++) {
      await seguir(c)
      if (c.encerrar || ctl.current !== c) break
      const op = resto[i]
      const passo = i + 2
      setAtual(passo)
      const t = Date.now()
      const r = aplicarOperacao(vivo, op, { dono: o.dono })
      if (!r.ok) {
        avisos.push(`Não deu: ${r.motivo}.`)
        concluirPasso(passo, `Não deu: ${r.motivo}.`)
        continue
      }
      vivo = r.spec
      o.guardar(vivo)
      const bid = blocoDaOperacao(op)
      setPlanta((p) => (p ? { ...p, daVez: bid, reveladas: bid && !p.reveladas.includes(bid) ? [...p.reveladas, bid] : p.reveladas } : p))
      const bloco = bid ? blocosDe(vivo).find((b) => b.id === bid) : undefined
      let feito = descreverFeito(op, vivo)
      if (!c.pular) {
        if ((op.op === 'adicionar' || op.op === 'trocar_visual') && bloco) feito = (await ouPular(c, o.cache.ler(bloco, DIAS_DO_PERIODO[vivo.parametros.periodo])))?.passo ?? feito
        else if (op.op === 'periodo') await ouPular(c, Promise.all(blocosDe(vivo).map((b) => o.cache.ler(b, DIAS_DO_PERIODO[op.periodo]))))
        await minimo(c, t)
      }
      concluirPasso(passo, feito)
      feitos++
    }

    // 4. Pronto.
    const encerrado = c.encerrar && feitos < resto.length
    o.guardar(vivo, { versao: `${encerrado ? 'Copiloto (parado no meio)' : 'Copiloto'}: “${pedido}”` })
    if (encerrado) setPassos((ps) => ps.filter((p) => p.feito !== null))
    setAtual(Number.MAX_SAFE_INTEGER)
    setUltimo({ painel: vivo.painel, pedido, antes: base, depois: vivo })
    terminar(c, encerrado
      ? { texto: `Parei aqui: ${feitos} de ${resto.length} mudanças entraram. O que já entrou fica; “Antes do pedido” ou Desfazer volta tudo.`, tom: 'aviso' }
      : { texto: [plano.resposta, ...avisos].join(' '), tom: avisos.length ? 'aviso' : 'ok' })
  }, [])

  const pausar = useCallback(() => { const c = ctl.current; if (!c.ativo || c.pular) return; c.pausado = true; setFase('pausado') }, [])
  const continuar = useCallback(() => { const c = ctl.current; if (!c.pausado) return; c.pausado = false; acordar(c); setFase('montando') }, [])
  const pular = useCallback(() => { const c = ctl.current; if (!c.ativo) return; c.pular = true; c.pausado = false; acordar(c); setFase('montando'); setPlanta(null) }, [])
  const encerrar = useCallback(() => { const c = ctl.current; if (!c.ativo) return; c.encerrar = true; c.pausado = false; acordar(c) }, [])
  const esquecerUltimo = useCallback(() => setUltimo(null), [])

  return {
    fase, texto, passos, atual, resposta, planta, ultimo, ocupado: fase !== 'parado',
    pedir, pausar, continuar, pular, encerrar, esquecerUltimo, fecharResposta: () => setResposta(null),
  }
}
