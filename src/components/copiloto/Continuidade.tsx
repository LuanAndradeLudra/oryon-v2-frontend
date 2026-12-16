// ─── O que a conversa contínua mostra (onda 4, §10) ──────────────────────────
//
// O ponto ("Organizei a conversa para continuar"), a entrega revisada ("Revisando o arquivo (1 de 2)") e o
// pedido que não chegou a começar. Textos do gateway que vieram de fora (as pendências) entram como dado, isolados.

import { useId, useState } from 'react'
import type { EntregaRevisada, NaoComecou, PontoDaConversa as Ponto } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** "12 pedidos, 3 ações, 1 recusa e 2 arquivos": o que foi levado, sem o que for zero. */
export function resumoDoPonto(p: Ponto): string {
  const itens = [
    p.pedidos > 0 && plural(p.pedidos, 'pedido seu', 'pedidos seus'),
    p.acoes > 0 && plural(p.acoes, 'ação', 'ações'),
    p.recusas > 0 && plural(p.recusas, 'recusa sua', 'recusas suas'),
    p.arquivos > 0 && plural(p.arquivos, 'arquivo', 'arquivos'),
  ].filter((x): x is string => Boolean(x))
  const lista = itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}` : itens[0] ?? ''
  const nota = p.nota ? 'uma nota minha do que eu estava fazendo' : ''
  if (lista && nota) return `Levei ${lista}, mais ${nota}.`
  if (lista) return `Levei ${lista}.`
  return nota ? `Levei ${nota}.` : 'Levei só o essencial da conversa.'
}

/** Uma linha discreta, no começo do pedido que continuou a conversa. */
export function PontoDaConversa({ p }: { p: Ponto }) {
  const [aberto, setAberto] = useState(false)
  const id = useId()
  return (
    <div className="c5-ponto">
      <div className="c5-fim-turno">
        <IconeC5 nome="conversas" tamanho={14} />
        <span>Organizei a conversa para continuar</span>
        <button type="button" className="c5-lnk" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto((a) => !a)}>Ver o que levei</button>
      </div>
      {aberto && <p id={id} className="c5-ponto-lev">{resumoDoPonto(p)}</p>}
    </div>
  )
}

/** A revisão do arquivo antes de entregar (o gateway revisa até 2 vezes). */
export function EntregaRevisadaNaTela({ e, emAndamento }: { e: EntregaRevisada; emAndamento: boolean }) {
  const pendencias = e.pendencias.length > 0 && (
    <ul className="c5-pendencias">{e.pendencias.map((p, i) => <li key={i}><bdi>{p}</bdi></li>)}</ul>
  )
  if (e.resultado === 'revisando') {
    // O começo da avaliação (30 a 90 s): ainda sem pendências. Se o pedido fechou no meio, a revisão não terminou.
    return (
      <div className="c5-entrega">
        <div className="c5-fim-turno">
          {emAndamento ? <Marca estado="vivo" tamanho={14} /> : <IconeC5 nome="espera" tamanho={14} />}
          <span>{emAndamento ? `Revisando o arquivo (${e.volta} de 2)` : `A revisão do arquivo (${e.volta} de 2) não chegou ao fim.`}</span>
        </div>
      </div>
    )
  }
  if (e.resultado === 'passou') {
    return <div className="c5-entrega"><div className="c5-fim-turno"><IconeC5 nome="conferido" tamanho={14} /><span>Revisei o arquivo antes de entregar: tudo certo.</span></div></div>
  }
  if (e.resultado === 'limite') {
    return (
      <div className="c5-entrega">
        <div className="c5-fim-turno"><IconeC5 nome="espera" tamanho={14} /><span>Revisei o arquivo duas vezes e ainda ficou pendente:</span></div>
        {pendencias}
      </div>
    )
  }
  // `refazer`: com o pedido em andamento, o arquivo está sendo refeito; depois do fim, a revisão não terminou.
  return (
    <div className="c5-entrega">
      <div className="c5-fim-turno">
        {emAndamento ? <Marca estado="vivo" tamanho={14} /> : <IconeC5 nome="espera" tamanho={14} />}
        <span>{emAndamento ? `Revisando o arquivo (${e.volta} de 2): vou ajustar o que encontrei.` : `Revisei o arquivo (${e.volta} de 2) e encontrei o que ajustar.`}</span>
      </div>
      {pendencias}
    </div>
  )
}

/** O pedido não chegou a começar: o texto vem pronto do gateway, e o mesmo pedido pode ser enviado de novo. */
export function FaixaNaoComecou({ n, podeTentar, aoTentar }: { n: NaoComecou; podeTentar: boolean; aoTentar: () => void }) {
  return (
    <div role="status" className="c5-faixa c5-erro-f">
      <IconeC5 nome="fechar" tamanho={16} />
      <span>{n.texto}</span>
      {podeTentar && (
        <button type="button" className="c5-bt-sec c5-acao" onClick={aoTentar}>Tentar de novo</button>
      )}
    </div>
  )
}
