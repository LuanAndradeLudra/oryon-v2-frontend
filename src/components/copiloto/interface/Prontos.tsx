// Os componentes que cuidam do próprio arranjo e da interação: quem escreve a resposta diz o conteúdo, e a posição, a largura e
// o que acontece ao tocar são daqui. Nada é posicionado à mão, então nada fica por cima de nada.

import { useContext, useId, useState, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { emLinha } from '../markdown'
import { Comando, Comandos, Detalhe, Numero } from './Comuns'
import { DaInterface, F1, fmt, num, Vindo } from './contexto'
import { paradoDaEtapa, quedasDasEtapas } from './palavras'
import { CONTRATOS } from './contrato'
import { Icone } from './Icones'
import { useDeslizar } from './medir'
import { Dobra, Espera, NumeroQueVem } from './movimento'
import { comUnidade } from './normalizar'
import { css, funcao, horasDe, jaDito, lista, minutosDe, objetos, rotuloDoPedido, str, tom, type Props } from './valores'

/** A frase da diferença, e se ela é boa. Porcentagem muda em pontos; o resto, em porcentagem, menos com valor negativo: de -3 para -19 são 16 a menos, e não "533%". */
function diferenca(v: number, de: number, formato: unknown, menorMelhor: boolean): { texto: string; tom: string; sobe: boolean } | null {
  if (v === de) return { texto: 'igual', tom: 'fraco', sobe: true }
  const d = v - de
  const texto = formato === 'porcento' ? `${F1.format(Math.abs(d))} ${Math.abs(d) === 1 ? 'ponto' : 'pontos'}` : de <= 0 || v < 0 ? fmt(Math.abs(d), formato) : `${F1.format(Math.abs(d / de) * 100)}%`
  return { texto, tom: d > 0 === !menorMelhor ? 'bom' : 'ruim', sobe: d > 0 }
}

/** "outubro", "o mês passado", "02/10 a 31/10": outra data do mesmo dado. O resto ("com lembrete") é outro grupo. */
const OUTRA_DATA = /\b(?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?![\p{L}])|\b(?:m[eê]s|meses|semanas?|dias?|anos?|per[ií]odo|trimestre|semestre|quinzena|ontem|antes|anterior(?:es)?|passad[oa]s?|[uú]ltim[oa]s?)(?![\p{L}])|\d{1,2}\/\d{1,2}|\b20\d{2}\b/iu
/** Os números: o primeiro é o principal, e os outros ficam ao lado, menores. A diferença e a meta são calculadas aqui. */
export function Numeros({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const vem = useContext(Vindo)
  const [aberto, setAberto] = useState<number | null>(null)
  if (!d.length) return null
  const quem = str(p.comparado)
  // Só entre datas do mesmo dado existe subir, cair, melhorar e piorar. Entre grupos, ou sem dizer com o quê, a diferença é só diferença.
  const noTempo = OUTRA_DATA.test(quem)
  // Num grupo, o "contra outubro" é dito uma vez só, embaixo. Depende de quantos números há, e não de quantos comparam: o que
  // chega depois não tira a legenda que já estava.
  const umaVez = noTempo && d.length > 1 && d.some((q) => num(q.antes) !== null)
  const x = aberto === null ? null : d[aberto]
  const um = (q: Props, i: number) => {
    const v = num(q.valor)
    const antes = num(q.antes)
    const meta = num(q.meta)
    const menor = q.melhor === 'menor'
    const dif = v !== null && antes !== null ? diferenca(v, antes, q.formato, menor) : null
    const bate = v !== null && meta !== null ? (menor ? v <= meta : v >= meta) : null
    const classe = cn('c5-ui-numero', i === 0 && 'c5-ui-principal')
    const dentro = (
      <>
        <bdi className="c5-ui-rotulo">{str(q.rotulo)}</bdi>
        {vem && q.valor === undefined ? <NumeroQueVem h={i === 0 ? 32 : 20} /> : <Numero v={q.valor} formato={q.formato} className={tom(q.tom)} />}
        {dif && (noTempo
          ? <span className={cn('c5-ui-dif', q.melhor !== undefined || bate !== null ? tom(dif.tom) : undefined)}>{dif.texto !== 'igual' && <Icone nome={dif.sobe ? 'arrow-up' : 'arrow-down'} tamanho={12} />}{dif.texto}{!umaVez && <span>{dif.texto === 'igual' ? `a ${quem}` : `contra ${quem}`}</span>}</span>
          : <span className="c5-ui-dif"><span>{dif.texto === 'igual' ? 'igual' : `${dif.texto} ${dif.sobe ? 'acima' : 'abaixo'}`}{quem ? `; ${quem}: ` : ' de '}{fmt(antes, q.formato)}</span></span>)}
        {meta !== null && <span className={cn('c5-ui-dif', tom(bate ? 'bom' : 'ruim'))}><Icone nome={bate ? 'check' : 'flag'} tamanho={12} />{bate ? 'Na meta' : 'Fora da meta'} <span>de {fmt(meta, q.formato)}</span></span>}
        {str(q.nota) && <span className="c5-ui-dif"><span>{str(q.nota)}</span></span>}
      </>
    )
    return str(q.detalhe) || str(q.pedido)
      ? <button key={i} type="button" className={classe} aria-expanded={aberto === i} onClick={() => setAberto(aberto === i ? null : i)}>{dentro}</button>
      : <div key={i} className={classe}>{dentro}</div>
  }
  return (
    <div className="c5-ui-grafico">
      <div className="c5-ui-numeros">{um(d[0], 0)}{d.length > 1 && <div className="c5-ui-faixa">{d.slice(1).map((q, i) => um(q, i + 1))}</div>}</div>
      {umaVez && <p className="c5-ui-legenda">Variação contra {quem}</p>}
      <Dobra>{x && <Detalhe titulo={str(x.rotulo)} texto={str(x.detalhe)} pedido={x.pedido} />}</Dobra>
    </div>
  )
}

/** Os lugares ainda vazios de uma peça em colunas: quem chega ocupa um deles, e ninguém muda de lugar. */
const lugares = (n: number, depois: number, De: 'li' | 'section' = 'li') => Array.from({ length: n }, (_, i) => <De key={`v${depois + i}`} className="c5-ui-vaga" aria-hidden="true"><i className="c5-ui-osso c5-ui-lugar" /></De>)

const FIM: Record<string, { nome: string; icone: string }> = { ganho: { nome: 'Ganho', icone: 'check' }, perda: { nome: 'Perda', icone: 'x' } }
/** O funil de etapas, como na tela de Funis: as abertas em ordem, o ganho e a perda à parte. */
export function Etapas({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const rever = d.findIndex((x) => x.estado === 'rever')
  const vem = useContext(Vindo)
  // Até a pessoa tocar, a que pede revisão fica aberta; e só quando todas chegaram, para não abrir no meio.
  const [tocada, setAberta] = useState<number | null>()
  const aberta = tocada !== undefined ? tocada : !vem && rever >= 0 ? rever : null
  if (!d.length) return null
  // Ganho e perda são o fim do caminho: só valem nas últimas etapas. Marcadas no meio ("montaram a cesta: ganho"), a etapa
  // fica no lugar dela, e o funil não perde a ordem.
  // Enquanto chega, a última de agora pode não ser a última: separar o fim antes da lista acabar faria a etapa descer e subir
  // de novo (a peça encolhia 132 px no portão de 22/12).
  let corte = d.length
  while (!vem && corte > 0 && Object.hasOwn(FIM, str(d[corte - 1].estado))) corte -= 1
  const fimDe = (i: number) => (i >= corte ? FIM[str(d[i].estado)] : undefined)
  const abertas = d.map((x, i) => i).filter((i) => i < corte)
  const fechadas = d.map((x, i) => i).filter((i) => i >= corte)
  const x = aberta === null ? null : d[Math.min(aberta, d.length - 1)]
  // A queda é conta da tela, e `parado` só aparece quando é tempo (`palavras.ts`, o mesmo texto do Copiar e do histórico).
  const quedas = quedasDasEtapas(p.dados)
  // As etapas ficam uma embaixo da outra, e a barra dá a forma do funil: o tamanho de cada uma perto da maior. Lado a lado, só
  // em cartões, o portão de 22/12 leu "cartões de número, sem forma de funil". Uma forma só, desde a primeira etapa: decidir
  // pela queda enquanto a lista chega trocava a forma no meio (a peça recuava 349 px).
  const valores = d.map((q) => num(q.valor))
  const maior = Math.max(0, ...valores.filter((n): n is number => n !== null))
  // O teal é do que importa: com uma etapa a rever, ela fica em teal e as outras em cinza.
  const barra = (i: number, k: number) => {
    const n = valores[i]
    if (n === null || maior <= 0 || n < 0) return null
    return <span className="c5-ui-trilho" aria-hidden="true"><i className={rever >= 0 && d[i].estado !== 'rever' ? 'c5-ui-resto' : undefined} style={css({ '--de': '0%', '--p': `${Math.max(0.5, (n / maior) * 100)}%`, '--a': `${k * 60}ms` })} /></span>
  }
  const etapa = (i: number, ordem?: number) => {
    const q = d[i]
    const fim = fimDe(i)
    return (
      <li key={i} data-estado={fim || q.estado === 'rever' ? str(q.estado) : undefined}>
        <button type="button" className="c5-ui-celula" aria-pressed={aberta === i} onClick={() => setAberta(aberta === i ? null : i)}>
          <span className="c5-ui-etq">{fim ? <Icone nome={fim.icone} tamanho={13} /> : ordem}{q.estado === 'rever' && <em>rever</em>}{fim && <em>{fim.nome}</em>}</span>
          <span className="c5-ui-etapa-nome"><bdi>{str(q.nome)}</bdi></span>
          {q.valor !== undefined ? <b className="c5-num">{fmt(q.valor)}</b> : vem && <NumeroQueVem />}
          {quedas[i] && <small>{fmt(quedas[i]!.menos)} a menos ({quedas[i]!.porcento}%)</small>}
          {paradoDaEtapa(q) && <small>parado {paradoDaEtapa(q)}</small>}
          {barra(i, ordem ?? i)}
        </button>
      </li>
    )
  }
  return (
    <div className="c5-ui-grafico">
      <div className="c5-ui-funil-de-etapas">
        <ol>{abertas.map((i, k) => etapa(i, k + 1))}</ol>
        {fechadas.length > 0 && <ul aria-label="Como termina">{fechadas.map((i) => etapa(i))}</ul>}
      </div>
      {!vem && !x && d.some((q) => str(q.significa)) && <p className="c5-ui-legenda">Toque numa etapa para ver o que ela significa.</p>}
      <Dobra>{x && <Detalhe titulo={str(x.nome)} texto={str(x.significa)} pedido={x.pedido} rotulo={str(x.acao) || undefined}>{str(x.fazer) && <p><strong>O que fazer:</strong> {emLinha(str(x.fazer), 'f')}</p>}</Detalhe>}</Dobra>
    </div>
  )
}

/**
 * O fluxo de cima para baixo, com cada desvio ao lado do passo dele. Com `testar`, a pessoa responde as perguntas, e o
 * caminho se acende até o fim.
 */
export function Fluxo({ p }: { p: Props }) {
  const escritos = objetos(p.dados)
  const vem = useContext(Vindo)
  // Quem escreve às vezes termina numa pergunta: sem um fim, a última resposta não levaria a lugar nenhum.
  const d: Props[] = !vem && escritos.at(-1)?.desvio ? [...escritos, { titulo: 'Nenhum destes casos', detalhe: 'Segue o caminho normal' }] : escritos
  const desvio = (i: number) => { const x = d[i]?.desvio; return x && typeof x === 'object' && !Array.isArray(x) ? (x as Props) : null }
  const perguntas = d.map((_, i) => i).filter((i) => desvio(i))
  const [respostas, setRespostas] = useState<readonly boolean[]>([])
  if (!d.length) return null
  const testar = perguntas.length > 0 && p.testar !== false
  // Verdadeiro: seguiu para baixo. O primeiro "desviou" encerra.
  const parou = respostas.indexOf(false)
  const comecou = respostas.length > 0
  const naVez = parou >= 0 ? -1 : perguntas[respostas.length] ?? -1
  const ate = parou >= 0 ? perguntas[parou] : naVez >= 0 ? naVez : d.length - 1
  const fim = parou >= 0 ? desvio(perguntas[parou])! : comecou && naVez < 0 ? d[d.length - 1] : null
  const quando = (i: number) => str(desvio(i)?.quando) || 'sim'
  const segue = (i: number) => str(d[i].segue) || (/^sim$/i.test(quando(i)) ? 'não' : /^n[ãa]o$/i.test(quando(i)) ? 'sim' : 'senão')
  const DO_TOM: Record<string, string> = { bom: 'check', atencao: 'users', ruim: 'alert-triangle' }
  /** O nome do desvio que não cabe na linha vai dentro do cartão dele. */
  const cabeNaLinha = (i: number) => quando(i).length <= 9
  const no = (x: Props, classe: string, caso = '') => (
    <div className={cn('c5-ui-no', classe)} data-tom={str(x.tom) || undefined}>
      {(str(x.icone) || DO_TOM[str(x.tom)]) && <Icone nome={str(x.icone) || DO_TOM[str(x.tom)]} tamanho={17} />}
      <span>{caso && <small>{caso}</small>}<b><bdi>{str(x.titulo)}</bdi></b>{str(x.detalhe) && <small>{emLinha(str(x.detalhe), 'n')}</small>}</span>
    </div>
  )
  return (
    <div className="c5-ui-grafico">
      <ol className="c5-ui-fluxo" data-testando={comecou || undefined} data-desvios={perguntas.length > 0 || (vem && p.testar !== false) || undefined}>{d.map((x, i) => {
        const lado = desvio(i)
        const q = perguntas.indexOf(i)
        const aceso = comecou && i <= ate
        return (
          <li key={i} data-aceso={aceso || undefined}>
            <div className="c5-ui-passo">{no(x, i === d.length - 1 && !/^(ruim|atencao)$/.test(str(x.tom)) ? 'c5-ui-fim' : '')}</div>
            {lado && <div className="c5-ui-desvio" data-aceso={(parou >= 0 && perguntas[parou] === i) || undefined}>{cabeNaLinha(i) && <em>{quando(i)}</em>}{no(lado, 'c5-ui-saida', cabeNaLinha(i) ? '' : `Se ${quando(i).replace(/^se\s+/i, '').replace(/^(\p{Lu})(?=\p{Ll}|\s)/u, (l) => l.toLowerCase())}`)}</div>}
            {testar && naVez === i && (
              <span className="c5-ui-responder" role="group" aria-label={str(x.titulo)}>
                <button type="button" onClick={() => setRespostas([...respostas.slice(0, q), false])}>{quando(i)}</button>
                <button type="button" onClick={() => setRespostas([...respostas.slice(0, q), true])}>{segue(i)}</button>
              </span>
            )}
            {i < d.length - 1 && <span className="c5-ui-desce" data-aceso={(comecou && i < ate) || undefined}>{lado ? <em>{segue(i)}</em> : str(x.segue) && <em>{str(x.segue)}</em>}</span>}
          </li>
        )
      })}</ol>
      {testar && !vem && (fim
        ? <Detalhe titulo={`Resultado: ${str(fim.titulo)}`} texto={str(fim.detalhe)} pedido={fim.pedido}><Comandos><Comando aoClicar={() => setRespostas([])}>Testar outro caso</Comando></Comandos></Detalhe>
        : <p className="c5-ui-legenda">Pense em um caso e responda a pergunta: o caminho se acende.</p>)}
    </div>
  )
}

/** Os acontecimentos em ordem, com o tempo entre um e outro. */
export function LinhaDoTempo({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const [aberto, setAberto] = useState<number | null>(null)
  const ref = useDeslizar<HTMLOListElement>()
  const espaco = (i: number): string => {
    // Um intervalo ("09:30–09:45") não tem um instante só: a conta sairia errada.
    const intervalo = /\d\s*(?:–|-|às|até)\s*\d/
    const [a, b] = [minutosDe(d[i]?.quando), minutosDe(d[i + 1]?.quando)]
    if (intervalo.test(str(d[i]?.quando)) || a === null || b === null || b - a < 10) return ''
    const m = b - a
    return m < 60 ? `${m} min depois` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''} depois`
  }
  return (
    <ol ref={ref} className="c5-ui-tempo">{d.map((x, i) => {
      const mais = str(x.explica)
      const dentro = (
        <>
          <b><bdi>{str(x.titulo)}</bdi></b>
          {((x.valor !== undefined && !jaDito(x.valor, x.formato, x.titulo, x.detalhe)) || str(x.detalhe)) && <small>{x.valor !== undefined && !jaDito(x.valor, x.formato, x.titulo, x.detalhe) && <strong className="c5-num">{fmt(x.valor, x.formato)} </strong>}{emLinha(str(x.detalhe), 't')}</small>}
          {aberto === i && <small className="c5-ui-mais-texto">{emLinha(mais, 'm')}</small>}
        </>
      )
      return (
        <li key={i} data-tom={str(x.tom) || undefined}>
          <span className="c5-num c5-ui-quando">{str(x.quando)}</span>
          <i aria-hidden="true" />
          {mais ? <button type="button" aria-expanded={aberto === i} onClick={() => setAberto(aberto === i ? null : i)}>{dentro}</button> : <div>{dentro}</div>}
          {espaco(i) && <em>{espaco(i)}</em>}
        </li>
      )
    })}</ol>
  )
}

/** A escala por dia. Tocar num nome acende os turnos dele; as horas de cada pessoa são somadas aqui. */
export function Escala({ p }: { p: Props }) {
  const d = objetos(p.dados)
  const [quem, setQuem] = useState<string | null>(null)
  const vem = useContext(Vindo)
  const ref = useDeslizar<HTMLUListElement>()
  if (!d.length) return null
  const vagas = vem ? Math.max(0, CONTRATOS.schedule.colunas! - d.length) : 0
  const pessoas = new Map<string, { turnos: number; horas: number | null }>()
  const nomesDe = (t: Props) => (Array.isArray(t.quem) ? t.quem : [t.quem]).map(str).filter(Boolean)
  d.forEach((x) => objetos(x.turnos).forEach((t) => nomesDe(t).forEach((n) => {
    const a = pessoas.get(n) ?? { turnos: 0, horas: 0 }
    const h = horasDe(t.hora)
    pessoas.set(n, { turnos: a.turnos + 1, horas: a.horas === null || h === null ? null : a.horas + h })
  })))
  return (
    <div className="c5-ui-grafico">
      <Comandos>{[...pessoas].map(([n, s]) => <Comando key={n} ativo={quem === n} aoClicar={() => setQuem(quem === n ? null : n)}>{n} <span className="c5-num">{s.horas === null ? `${s.turnos} ${s.turnos === 1 ? 'turno' : 'turnos'}` : `${F1.format(s.horas)} h`}</span></Comando>)}</Comandos>
      <ul ref={ref} className="c5-ui-escala" style={{ '--n': String(d.length + vagas) } as CSSProperties}>{d.map((x, i) => {
        return (
        <li key={i} data-pico={x.pico === true || undefined}>
          <b><bdi>{str(x.dia)}</bdi>{x.pico === true && <em>pico</em>}</b>
          {objetos(x.turnos).map((t, k) => {
            const nomes = nomesDe(t)
            return (
              <div key={k} className="c5-ui-celula c5-ui-turno" data-vazio={!nomes.length || undefined} data-apagado={(quem !== null && !nomes.includes(quem)) || undefined} data-aceso={(quem !== null && nomes.includes(quem)) || undefined}>
                <small className="c5-num">{str(t.hora)}</small>
                {nomes.length ? nomes.map((n) => <span key={n} data-quem={quem === n || undefined}><bdi>{n}</bdi></span>) : <span>{str(t.nota) || 'sem turno'}</span>}
                {nomes.length > 0 && str(t.nota) && <small>{emLinha(str(t.nota), 'n')}</small>}
              </div>
            )
          })}
        </li>
        )
      })}{lugares(vagas, d.length)}</ul>
    </div>
  )
}

/** Opções lado a lado, da mesma altura, com um lado escolhido. */
export function Comparar({ p }: { p: Props }) {
  const d = objetos(p.opcoes)
  const escolhida = num(p.escolhida)
  const vem = useContext(Vindo)
  const ref = useDeslizar<HTMLDivElement>()
  const vagas = vem ? Math.max(0, CONTRATOS.compare.colunas! - d.length) : 0
  const { pedir } = useContext(DaInterface)
  const id = useId()
  const itens = (v: unknown, icone: string, t: string) => lista(v).map(str).filter(Boolean).map((x, i) => <li key={`${icone}${i}`}><span className={tom(t)}><Icone nome={icone} tamanho={15} /></span><span>{emLinha(x, String(i))}</span></li>)
  return (
    <div ref={ref} className="c5-ui-comparar" data-n={Math.min(3, d.length + vagas)}>{d.map((x, i) => {
      const n = x.numero && typeof x.numero === 'object' ? (x.numero as Props) : null
      return (
        <section key={i} className="c5-ui-celula" data-escolhida={i === escolhida || undefined} aria-labelledby={`${id}${i}`}>
          <header><h5 id={`${id}${i}`}><bdi>{str(x.titulo)}</bdi></h5>{i === escolhida && <em>Recomendo</em>}</header>
          {n && <p className="c5-ui-comparar-n"><b className="c5-num">{fmt(n.valor, n.formato)}</b> {str(n.rotulo)}</p>}
          {str(x.resumo) && <p>{emLinha(str(x.resumo), 'r')}</p>}
          <ul>{itens(x.pros, 'check', 'bom')}{itens(x.contras, 'x', 'ruim')}</ul>
          {typeof x.pedido === 'string' && x.pedido && <button type="button" className="c5-ui-acao" disabled={!pedir} title={x.pedido} onClick={() => pedir?.(x.pedido as string)}>{str(x.acao) || rotuloDoPedido(x.pedido as string)}</button>}
        </section>
      )
    })}{lugares(vagas, d.length, 'section')}</div>
  )
}

/** O "e se": a pessoa mexe, a conta que a resposta escreveu refaz o resultado, e a meta diz o que falta. */
export function Simulador({ p }: { p: Props }) {
  const vem = useContext(Vindo)
  const todos = objetos(p.campos)
  const campos = todos.filter((x) => num(x.valor) !== null)
  // O controle que ainda chega mostra o nome, e o valor tem o lugar dele.
  const vindo = vem ? todos.find((x) => num(x.valor) === null && str(x.rotulo)) : undefined
  const inicio = Object.fromEntries(campos.map((x) => [str(x.id), num(x.valor)!]))
  const [mexidos, setMexidos] = useState<Record<string, number>>({})
  const conta = funcao(p.conta) as ((v: unknown) => unknown) | undefined
  // A conta é a última a chegar: os controles já ficam no lugar deles.
  if (!campos.length && !vindo) return vem ? <Espera planta="cartao" /> : null
  if (!conta && !vem) return null
  const v = { ...inicio, ...mexidos }
  const r = conta ? num(conta(v)) : null
  const antes = conta ? num(conta(inicio)) : null
  const meta = num(p.meta)
  const mudou = campos.some((x) => v[str(x.id)] !== inicio[str(x.id)])
  const arred = (n: number) => (p.formato === undefined ? Math.round(n) : n)
  const teto = Math.max(r ?? 0, antes ?? 0, meta ?? 0) * 1.12 || 1
  const parte = (n: number) => css({ '--p': `${Math.max(0, Math.min(100, (n / teto) * 100))}%` })
  const falta = r !== null && meta !== null ? arred(meta) - arred(r) : null
  return (
    <div className="c5-ui-simulador">
      <div className="c5-ui-resultado" aria-live="polite">
        <span className="c5-ui-rotulo">{str(p.rotulo) || 'Resultado'}</span>
        <strong className="c5-num">{r === null ? '–' : fmt(arred(r), p.formato)}</strong>
        <span className={cn('c5-ui-dif', falta !== null && tom(falta > 0 ? 'ruim' : 'bom'))}>
          {falta !== null ? (falta > 0 ? `Faltam ${fmt(falta, p.formato)} para a meta` : falta === 0 ? 'Bate a meta' : `Passa da meta em ${fmt(-falta, p.formato)}`) : mudou && antes !== null && r !== null ? `Hoje: ${fmt(arred(antes), p.formato)}` : ''}
        </span>
      </div>
      {(r !== null || vem) && <div className="c5-ui-regua" aria-hidden="true"><i style={parte(r ?? 0)} />{antes !== null && mudou && <s style={parte(antes)} />}{meta !== null && <u style={parte(meta)}><span className="c5-num" data-fim={meta / teto > 0.7 || undefined}>meta {fmt(meta, p.formato)}</span></u>}</div>}
      {campos.map((x) => {
        const id = str(x.id)
        const min = num(x.min) ?? 0
        const max = Math.max(num(x.max) ?? inicio[id] * 2, min + 0.0001, inicio[id])
        const agora = Math.min(max, Math.max(min, v[id]))
        const escrito = comUnidade((q) => fmt(agora, q), x.formato, x.sufixo)
        return (
          <label key={id} className="c5-ui-deslizar">
            <span><span>{str(x.rotulo)}{x.suposto === true && <em>suposição</em>}</span><b className="c5-num">{escrito}</b></span>
            <input type="range" value={agora} min={min} max={max} step={num(x.passo) || 1} aria-valuetext={escrito} style={css({ '--p': `${((agora - min) / (max - min)) * 100}%` })} onChange={(e) => setMexidos({ ...mexidos, [id]: Number(e.target.value) })} />
          </label>
        )
      })}
      {vindo && <div className="c5-ui-deslizar"><span><span>{str(vindo.rotulo)}</span><NumeroQueVem h={14} /></span><i className="c5-ui-osso" style={{ height: 4, marginBlock: 12 }} /></div>}
      <Comandos>
        {objetos(p.atalhos).map((a, i) => {
          const novo = Object.fromEntries(Object.entries((a.valores ?? {}) as Props).flatMap(([k, y]) => (num(y) !== null && k in inicio ? [[k, num(y)!]] : [])))
          return <Comando key={i} ativo={Object.keys(novo).length > 0 && campos.every((x) => v[str(x.id)] === (novo[str(x.id)] ?? inicio[str(x.id)]))} aoClicar={() => setMexidos(novo)}>{str(a.rotulo)}</Comando>
        })}
        {mudou && <Comando aoClicar={() => setMexidos({})}>Voltar ao de hoje</Comando>}
      </Comandos>
    </div>
  )
}
