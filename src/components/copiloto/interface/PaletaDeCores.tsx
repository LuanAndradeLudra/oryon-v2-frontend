// As cores de um site ou de uma marca. É a única peça em que a cor vem de fora da casa: ela é o dado. Só o código conferido
// entra no estilo; o resto da resposta continua na paleta do app. Com `fontes`, mostra também as letras: na própria letra só
// quando o aparelho a tem, para a amostra nunca ser de outra fonte.

import { useState } from 'react'
import { contraste } from '@/components/settings/sections/contrasteDoRelatorio'
import { avisar } from '../avisos'
import { Comando, Comandos, Detalhe } from './Comuns'
import { fmt, num } from './contexto'
import { Dobra } from './movimento'
import { corDe, css, objetos, str, type Props } from './valores'

// Duas casas: 4,46 arredondado viraria 4,5, que é o limite.
const RAZAO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const NOME_DE_FONTE = /^[\p{L}\d][\p{L}\d .'-]{0,39}$/u
/** A fonte existe neste aparelho? Na frente de duas genéricas, o texto muda de largura em pelo menos uma. */
function temFonte(nome: string): boolean {
  try {
    const c = document.createElement('canvas').getContext('2d')
    if (!c) return false
    const largura = (f: string): number => { c.font = `72px ${f}`; return c.measureText('Aa Mgjw 0123').width }
    return ['serif', 'monospace'].some((g) => largura(`"${nome}", ${g}`) !== largura(g))
  } catch { return false }
}
function Letra({ nome, uso }: { nome: string; uso: string }) {
  const [tem] = useState(() => NOME_DE_FONTE.test(nome) && temFonte(nome))
  return (
    <li>
      {tem && <span aria-hidden="true" style={{ fontFamily: `"${nome}", sans-serif` }}>Aa</span>}
      <b><bdi>{nome}</bdi></b>
      {uso && <small>{uso}</small>}
    </li>
  )
}

const serve = (k: number): string => (k >= 4.5 ? 'serve para qualquer texto' : k >= 3 ? 'só para título grande' : 'não serve para texto')

export function PaletaDeCores({ p }: { p: Props }) {
  const [aberta, setAberta] = useState<number | null>(null)
  const d = objetos(p.dados).flatMap((x) => { const cor = corDe(x.cor); return cor ? [{ cor, nome: str(x.nome), uso: str(x.uso), parte: num(x.parte), pedido: x.pedido }] : [] })
  const fontes = objetos(p.fontes).flatMap((q) => { const nome = str(q.nome).trim(); return nome ? [{ nome, uso: str(q.uso) }] : [] }).slice(0, 4)
  if (!d.length && !fontes.length) return null
  const x = aberta === null ? undefined : d[aberta]
  // A faixa só aparece quando há o que comparar: duas ou mais cores com a parte da tela medida.
  const partes = d.filter((q) => q.parte !== null && q.parte > 0)
  const copiar = (cor: string) => void navigator.clipboard?.writeText(cor).then(() => avisar('Copiado'), () => {})
  return (
    <div className="c5-ui-grafico">
      {partes.length > 1 && <div className="c5-ui-faixa-de-cores" role="img" aria-label={partes.map((q) => `${q.nome || q.cor}: ${fmt(q.parte, 'porcento')}`).join('; ')}>{partes.map((q, i) => <i key={i} style={css({ '--p': String(q.parte), '--amostra': q.cor })} />)}</div>}
      {d.length > 0 && <ul className="c5-ui-cores">{d.map((q, i) => (
        <li key={i}>
          <button type="button" className="c5-ui-celula" aria-expanded={aberta === i} onClick={() => setAberta(aberta === i ? null : i)}>
            <i aria-hidden="true" style={css({ '--amostra': q.cor })} />
            {q.nome && <b><bdi>{q.nome}</bdi></b>}
            <code className="c5-num">{q.cor}</code>
            {(q.uso || q.parte !== null) && <small>{[q.uso, q.parte !== null && `${fmt(q.parte, 'porcento')} da tela`].filter(Boolean).join(', ')}</small>}
          </button>
        </li>
      ))}</ul>}
      {fontes.length > 0 && <ul className="c5-ui-letras" aria-label="Fontes">{fontes.map((f, i) => <Letra key={i} nome={f.nome} uso={f.uso} />)}</ul>}
      <Dobra>{x && (
        <Detalhe titulo={x.nome ? `${x.nome}: ${x.cor}` : x.cor} texto={[x.uso, x.parte !== null && `${fmt(x.parte, 'porcento')} da tela`].filter(Boolean).join(', ') || undefined} pedido={x.pedido}>
          <div className="c5-ui-contraste" aria-hidden="true">{['#ffffff', '#000000'].map((t) => <span key={t} style={{ ...css({ '--amostra': x.cor }), color: t }}>Texto</span>)}</div>
          <p>{(['#ffffff', '#000000'] as const).map((t, i) => { const k = contraste(x.cor, t); return `${i ? 'Preto' : 'Branco'} em cima: ${RAZAO.format(k)} para 1, ${serve(k)}` }).join('. ')}.</p>
          <Comandos><Comando aoClicar={() => copiar(x.cor)}>Copiar código</Comando></Comandos>
        </Detalhe>
      )}</Dobra>
    </div>
  )
}
