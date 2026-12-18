// ─── O que o leitor de tela ouve da conversa (auditoria de UX de 17/12, achado 6) ───
//
// Antes, cada etapa da lista de tarefas era anunciada (dezenas por pedido) e a resposta pronta, não: quem não enxerga a
// tela não sabia que o Copiloto tinha terminado. Agora há UMA região de avisos para a conversa inteira, com o que os
// guias de 2026 recomendam: "trabalhando" no começo, um lembrete a cada 10 s com a etapa de agora, o aviso de que o
// Copiloto espera a pessoa, e a resposta inteira só quando ela termina (nunca em pedaços, enquanto chega).

import { useEffect, useRef, useState } from 'react'
import { esperandoVoce, separarResposta, type EstadoDaConversa } from './estado'
import { mensagemEmTexto } from './blocos/texto'

export const LEMBRETE_MS = 10_000
/** O suficiente para entender a resposta; o resto a pessoa lê navegando pelo texto. */
const MAX_DO_ANUNCIO = 600

const limpo = (t: string) => t.replace(/[*_#`>|]+/g, ' ').replace(/\s+/g, ' ').trim()
const cortar = (t: string) => (t.length > MAX_DO_ANUNCIO ? `${t.slice(0, MAX_DO_ANUNCIO).replace(/\s+\S*$/, '')}…` : t)

export function AnunciosDaConversa({ estado, aoVivoDesde }: { estado: EstadoDaConversa; aoVivoDesde: number }) {
  const [texto, setTexto] = useState('')
  const t = estado.turnos[estado.turnos.length - 1]
  // Só o que acontece com a tela aberta: abrir uma conversa antiga não lê nada sozinho.
  const aoVivo = Boolean(t && t.seq >= aoVivoDesde)
  const emAndamento = Boolean(aoVivo && t && !t.fim && !estado.encerrada)
  const espera = aoVivo && esperandoVoce(estado)
  const etapa = t?.plano.find((e) => e.estado === 'fazendo')?.texto ?? null
  const etapaAgora = useRef(etapa)
  useEffect(() => { etapaAgora.current = etapa }, [etapa])

  // Começou: avisa uma vez e lembra a cada 10 s com a etapa de agora (sem o lembrete, parece que travou).
  useEffect(() => {
    if (!emAndamento || espera) return
    setTexto('Copiloto trabalhando no pedido.')
    let vez = 0
    const id = window.setInterval(() => {
      // O mesmo texto não muda a região, e o leitor de tela não repete: um espaço invisível alternado força o aviso.
      vez++
      setTexto(`${etapaAgora.current ? `Ainda trabalhando: ${etapaAgora.current}.` : 'Ainda trabalhando.'}${vez % 2 ? '\u00A0' : ''}`)
    }, LEMBRETE_MS)
    return () => window.clearInterval(id)
  }, [emAndamento, espera, t?.seq])

  useEffect(() => {
    if (espera) setTexto('O Copiloto espera você: há uma pergunta ou uma aprovação aberta.')
  }, [espera])

  // Terminou: a resposta inteira, de uma vez.
  const fim = aoVivo && t?.fim ? t.seq : null
  useEffect(() => {
    if (fim === null || !t) return
    const resposta = separarResposta(t).resposta.map((m) => mensagemEmTexto(m)).join(' ')
    setTexto(resposta.trim() ? `Resposta pronta. ${cortar(limpo(resposta))}` : 'O Copiloto terminou.')
    // Só na troca de turno terminado; reescritas do mesmo turno não repetem o aviso.
  }, [fim]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{texto}</div>
}
