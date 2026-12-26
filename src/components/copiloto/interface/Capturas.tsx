// O antes e depois de um arquivo da conversa (a página que mudou), ou dois arquivos lado a lado. A peça não traz imagem: ela
// aponta o arquivo, e a tela desenha a capa dele a partir do próprio arquivo, como no cartão da entrega. Sem `versao`, os
// itens do mesmo arquivo são as últimas versões até a deste turno, em ordem.

import { useContext } from 'react'
import type { ArquivoDoCopiloto } from '../arquivosGerados'
import { CapaDaEntrega } from '../Entregas'
import { ArquivosDaConversa, ArquivosDoTurno } from '../NomeDeArquivo'
import { num } from './contexto'
import { css, objetos, str, type Props } from './valores'

const ALTURA = 240
const MAX_LADO_A_LADO = 3

interface Pedida { nome: string; versao: number | null; legenda: string; detalhe: string }
interface Mostrada extends Pedida { a: ArquivoDoCopiloto | null; vindo: boolean; de: number }

export function Capturas({ p }: { p: Props }) {
  const { versoes, porNome, obter, abrir } = useContext(ArquivosDaConversa)
  const { arquivos: doTurno, fechado } = useContext(ArquivosDoTurno)
  const todas = (nome: string): readonly ArquivoDoCopiloto[] => { const k = nome.toLowerCase(); const uma = porNome.get(k); return versoes?.get(k) ?? (uma ? [uma] : []) }
  const daPeca = str(p.arquivo).trim()
  const escritos = objetos(p.dados).map((x): Pedida => ({ nome: str(x.arquivo).trim() || daPeca, versao: num(x.versao), legenda: str(x.legenda), detalhe: str(x.detalhe) })).filter((x) => x.nome)
  // Só o nome do arquivo: a versão anterior e a nova.
  const atalho = escritos.length === 0 && daPeca !== ''
  const pedidas: Pedida[] = atalho ? [{ nome: daPeca, versao: null, legenda: 'Antes', detalhe: '' }, { nome: daPeca, versao: null, legenda: 'Depois', detalhe: '' }] : escritos
  const quantas = new Map<string, number>()
  for (const q of pedidas) if (q.versao === null) quantas.set(q.nome.toLowerCase(), (quantas.get(q.nome.toLowerCase()) ?? 0) + 1)
  const vez = new Map<string, number>()
  const mostradas = pedidas.flatMap((q): Mostrada[] => {
    const k = q.nome.toLowerCase()
    const lista = todas(q.nome)
    // O arquivo que a conversa não tem: fica o lugar dele, com a legenda. Enquanto o turno trabalha, ele ainda pode chegar.
    if (!lista.length) return [{ ...q, a: null, vindo: !fechado, de: 0 }]
    if (q.versao !== null) return [{ ...q, a: lista.find((x, i) => (x.versao ?? i + 1) === q.versao) ?? null, vindo: false, de: lista.length }]
    const i = vez.get(k) ?? 0
    vez.set(k, i + 1)
    const atual = [...doTurno].reverse().find((x) => x.nome.toLowerCase() === k)
    // Com o turno aberto e sem o arquivo dele, a versão nova ainda vem: a última que existe é o "antes".
    const ate = atual ? lista.findIndex((x) => x.id === atual.id) : fechado ? lista.length - 1 : lista.length
    const lugar = ate - ((quantas.get(k) ?? 1) - 1) + i
    if (lugar < 0) return []
    if (lugar >= lista.length) return fechado ? [] : [{ ...q, a: null, vindo: true, de: lista.length }]
    return [{ ...q, a: lista[lugar], vindo: false, de: lista.length }]
  }).slice(0, MAX_LADO_A_LADO)
  if (!mostradas.length) return null
  // Só o nome do arquivo e uma versão só (medição de 26/12: o Copiloto usou a peça num arquivo novo): não há antes, e o
  // cartão da entrega, no topo, já mostra o arquivo deste turno. O arquivo novo que ainda não chegou também não guarda lugar.
  const unica = atalho && mostradas.length === 1 ? mostradas[0] : null
  if (unica && (unica.a ? doTurno.some((x) => x.id === unica.a!.id) : unica.vindo && unica.de === 0)) return null
  const itens = unica ? [{ ...unica, legenda: 'Agora' }] : mostradas
  return (
    <div className="c5-ui-capturas" style={css({ '--n': String(itens.length) })}>
      {itens.map((x, i) => {
        const versao = x.a && x.de > 1 ? x.a.versao ?? null : null
        return (
          <figure key={i}>
            <figcaption>{x.legenda && <b>{x.legenda}</b>}{versao !== null && <span>versão {versao}</span>}</figcaption>
            {x.a
              ? <button type="button" className="c5-ui-captura" disabled={!abrir} onClick={() => abrir?.(x.a!)} aria-label={`Abrir ${x.a.nome}${versao !== null ? `, versão ${versao}` : ''}`}>{obter && <CapaDaEntrega key={x.a.id} a={x.a} obter={obter} altura={ALTURA} />}</button>
              : <span className="c5-ui-captura" data-vazia="">{x.vindo ? <span className="c5-entrega-molde" /> : <small><bdi>{x.nome}</bdi> não está nesta conversa</small>}</span>}
            {x.detalhe && <p className="c5-ui-sub">{x.detalhe}</p>}
          </figure>
        )
      })}
    </div>
  )
}
