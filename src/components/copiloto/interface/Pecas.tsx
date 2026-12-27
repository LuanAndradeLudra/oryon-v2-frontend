// Os componentes da resposta em interface (docs/ui-generativa/ARQUITETURA-OPENAI.md). Cada um fica bom sem nenhuma
// propriedade opcional e aguenta dado faltando: quem escreve é o modelo, de uma vez só, e a pessoa vê enquanto ele escreve.
//
// A cor segue a regra da casa: teal na série principal, a segunda cor só no destaque, e verde, âmbar e vermelho só para estado.

import { createContext, Fragment, lazy, Suspense, useContext, useId, useRef, useState, type ReactNode } from 'react'
import { useInRouterContext, useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { PreviaDoWhatsApp } from '../Artefatos'
import { avisar } from '../avisos'
import { ModalC5 } from '../Camada'
import { Contem } from '../desenhoSeguro'
import { emLinha } from '../markdown'
import { destinoDaFonte } from '../fontes'
import { FontesDoTurno, SeloDeFonte } from '../SeloDeFonte'
import { TextoRico } from '../TextoRico'
import { emFundoCheio, estiloDaCaixa, estiloDoTexto, lugarDe, temAparencia, tinta } from './aparencia'
import { MONTANDO } from './compilador'
import { Cabe } from './Cabe'
import { CONTRATOS, tipoDoBotao } from './contrato'
import { MenuDaPeca } from './MenuDaPeca'
import { Espera } from './movimento'
import { Numero } from './Comuns'
import { DaInterface, fmt, num, Vindo } from './contexto'
import { comUnidade } from './normalizar'
import { Desenho } from './Desenho'
import { Barras, Funil, Linha, Rosca, Tabela } from './Graficos'
import { Icone, temIcone } from './Icones'
import { useDeslizar, useLargura } from './medir'
import { SEM_CONTA, type Peca } from './motor'
import { Capturas } from './Capturas'
import { PaletaDeCores } from './PaletaDeCores'
import { Comparar, Escala, Etapas, Fluxo, LinhaDoTempo, Numeros, Simulador } from './Prontos'
import { abrirTela, cor, css, funcao, lista, objetos, resumo, rotuloDaFonte, rotuloDoPedido, str, telaDe, tom, type Props } from './valores'

/** O desenho livre carrega a caixa da tela escrita (o kit inteiro): só quando a resposta tem um. */
const DesenhoLivre = lazy(() => import('./DesenhoLivre'))

/** Sozinho, o número tem a própria moldura: o título e o período já estão nela. */
const Dado = ({ p }: { p: Props }) => <Numeros p={{ dados: [doNumeroSolto({ ...p, titulo: undefined, sub: undefined })] }} />

/** A meta: o nome e o valor em cima, a régua, e embaixo o que falta. Nada fica solto por cima da régua. */
function Meta({ p }: { p: Props }) {
  const v = num(p.valor) ?? 0
  const meta = num(p.meta)
  const base = num(p.base)
  const teto = Math.max(v, meta ?? 0, base ?? 0) * 1.08 || 1
  const parte = (x: number) => css({ '--p': `${Math.max(0, Math.min(100, (x / teto) * 100))}%` })
  const rotulo = str(p.rotulo) || 'Meta'
  const escrita = fmt(meta, p.formato)
  return (
    <div className="c5-ui-meta">
      <p><span><bdi>{rotulo}</bdi></span><b className="c5-num">{fmt(v, p.formato)}</b></p>
      <div className="c5-ui-regua" role="img" aria-label={`${fmt(v, p.formato)}${meta === null ? '' : `; ${rotulo}: ${escrita}`}`}>
        <i style={parte(v)} />
        {base !== null && <s style={parte(base)} />}
        {meta !== null && <u style={parte(meta)} />}
      </div>
      {(meta !== null || base !== null) && <p className="c5-ui-legenda c5-num">{[meta !== null && `meta ${escrita}`, base !== null && `hoje ${fmt(base, p.formato)}`].filter(Boolean).join(' · ')}</p>}
    </div>
  )
}

function Calor({ p }: { p: Props }) {
  const [ref, w] = useLargura<HTMLDivElement>()
  const linhas = lista(p.linhas)
  // As horas sem nada nas pontas (a madrugada) só apertam as outras.
  const cheia = (j: number) => lista(p.valores).some((l) => (num(lista(l)[j]) ?? 0) !== 0)
  const todas = lista(p.colunas)
  const de = todas.length > 12 ? Math.max(0, todas.findIndex((_, j) => cheia(j))) : 0
  const ate = todas.length > 12 ? todas.length - Math.max(0, [...todas.keys()].reverse().findIndex(cheia)) : todas.length
  const colunas = todas.slice(de, ate)
  const valores = lista(p.valores).map((l) => lista(l).slice(de, ate))
  const em = (i: number, j: number) => lista(valores[i])[j]
  const maior = Math.max(...linhas.flatMap((_, i) => colunas.map((__, j) => num(em(i, j)) ?? 0)), 0) || 1
  const cada = Math.max(1, Math.ceil(28 / Math.max(1, (w - 70) / (colunas.length || 1))))
  return (
    <div ref={ref}><table className="c5-ui-calor">
      <thead><tr><td />{colunas.map((c, j) => <th key={j} scope="col">{j % cada === 0 ? str(c) : <span className="sr-only">{str(c)}</span>}</th>)}</tr></thead>
      <tbody>{linhas.map((l, i) => (
        <tr key={i}><th scope="row">{w < 480 ? str(l).slice(0, 3) : str(l).replace(/-feira$/, '')}</th>{colunas.map((c, j) => {
          const v = fmt(em(i, j), p.formato)
          return <td key={j} title={`${str(l)}, ${str(c)}: ${v}`}><i style={css({ '--q': `${Math.round(((num(em(i, j)) ?? 0) / maior) * 100)}%`, '--a': `${(i + j) * 22}ms` })} /><span className="sr-only">{v}</span></td>
        })}</tr>
      ))}</tbody>
    </table></div>
  )
}

function Criterios({ p }: { p: Props }) {
  const opcoes = lista(p.opcoes).map(str)
  return (
    <div className="c5-ui-tabela"><table className="c5-ui-criterios">
      <thead><tr><td />{opcoes.map((o, k) => <th key={k} scope="col" className={k === p.recomendada ? 'c5-ui-rec' : undefined}>{o}{k === p.recomendada && <span className="c5-ui-recomendo">Recomendo</span>}</th>)}</tr></thead>
      <tbody>{objetos(p.linhas).map((l, i) => (
        <tr key={i}><th scope="row">{str(l.rotulo)}</th>{opcoes.map((_, k) => {
          const v = lista(l.valores)[k]
          const par = Array.isArray(v) ? v : [v]
          const nota = num(par.find((q) => num(q) !== null))
          const palavra = par.filter((q) => num(q) === null).map(str).filter(Boolean).join(', ')
          return (
            <td key={k} className={k === p.recomendada ? 'c5-ui-rec' : undefined}>
              {nota !== null && <span className="c5-ui-nota" role="img" aria-label={`${nota} de 3`}>{[1, 2, 3].map((q) => <i key={q} className={q <= nota ? 'c5-ui-cheia' : undefined} />)}</span>}
              {palavra}
            </td>
          )
        })}</tr>
      ))}</tbody>
    </table></div>
  )
}

/** Os passos. Com `marcar`, viram lista de tarefas: o que a pessoa marca continua marcado quando ela volta. */
/**
 * "1) Ligue… 2) Confirme… 3) Anote…" num parágrafo só (bateria de 25/12, no celular): vira uma ação por linha. Só com a
 * numeração começando em 1 e seguida, para não cortar um "2) " que é parte da frase.
 */
function acoesDoDetalhe(texto: string): string[] | null {
  const marcas = [...texto.matchAll(/(?:^|\s)(\d{1,2})[).]\s+/g)]
  if (marcas.length < 2 || marcas.some((m, i) => Number(m[1]) !== i + 1)) return null
  const partes = marcas.map((m, i) => texto.slice(m.index! + m[0].length, marcas[i + 1]?.index ?? texto.length).trim().replace(/[;,]$/, ''))
  const antes = texto.slice(0, marcas[0].index).trim()
  return partes.every(Boolean) ? (antes ? [antes, ...partes] : partes) : null
}

function Passos({ p }: { p: Props }) {
  const { pedir, marcas, marcar } = useContext(DaInterface)
  const ref = useDeslizar<HTMLOListElement>()
  const d = objetos(p.dados)
  const chave = (x: Props, i: number) => `p${i}-${resumo(str(x.titulo))}`
  // Com `estado` nos itens, a peça diz o que já está feito e o que falta. Com `marcar` junto, o estado é só a marca inicial.
  const comEstado = d.some((x) => x.estado === 'feito' || x.estado === 'pendente')
  const feitoEm = (x: Props, i: number): boolean => (p.marcar === true ? (marcas as Record<string, boolean | undefined>)[chave(x, i)] ?? x.estado === 'feito' : x.estado === 'feito')
  const feitos = d.filter(feitoEm).length
  // O primeiro que falta é o próximo passo: só ele leva o botão cheio.
  const proximo = comEstado ? d.findIndex((x, i) => !feitoEm(x, i)) : -1
  const soEstado = comEstado && p.marcar !== true
  return (
    <div className="c5-ui-grafico">
      {(p.marcar === true || comEstado) && <div className="c5-ui-andamento"><span className="c5-num">{feitos} de {d.length} feitos</span><div className="c5-ui-regua" aria-hidden="true"><i style={css({ '--p': `${(feitos / (d.length || 1)) * 100}%` })} /></div></div>}
      <ol ref={ref} className="c5-ui-passos" data-estado={soEstado || undefined}>{d.map((x, i) => {
        const feito = (p.marcar === true || comEstado) && feitoEm(x, i)
        const falta = soEstado && !feito
        const acoes = acoesDoDetalhe(str(x.detalhe))
        return (
          <li key={i} data-feito={feito || undefined} data-falta={falta || undefined}>
            {p.marcar === true
              ? <button type="button" role="checkbox" aria-checked={feito} aria-label={str(x.titulo)} className="c5-ui-marca" onClick={() => marcar(chave(x, i), !feito)}>{feito ? <Icone nome="check" tamanho={14} /> : i + 1}</button>
              : soEstado ? <span className="c5-num c5-ui-estado" aria-hidden="true">{feito ? <Icone nome="check" tamanho={14} /> : i + 1}</span>
                : <span className="c5-num c5-ui-ordem" aria-hidden="true">{i + 1}</span>}
            <div>
              {soEstado && (falta ? <span className="c5-ui-rot c5-ui-falta">Falta</span> : <span className="sr-only">Feito: </span>)}
              {x.quando !== undefined && <span className="c5-ui-rot">{str(x.quando)}</span>}
              <b>{str(x.titulo)}</b>
              {acoes ? <ul className="c5-ui-sub c5-ui-acoes">{acoes.map((a, j) => <li key={j}>{emLinha(a, `d${j}`)}</li>)}</ul>
                : str(x.detalhe) && <p className="c5-ui-sub">{emLinha(str(x.detalhe), 'd')}</p>}
              {str(x.ganho) && <p className="c5-ui-sub c5-ui-bom">{str(x.ganho)}</p>}
              {/* Embaixo do passo, dizendo a ação: na coluna da direita, o rótulo inteiro espremeria o texto. */}
              {/* O passo já feito não pede mais nada. */}
              {soEstado && feito ? null : telaDe(x.abrir) ? <Abrir rota={telaDe(x.abrir)!} className="c5-ui-acao">{abrirTela(x.abrir)}</Abrir>
                : typeof x.pedido === 'string' && x.pedido && pedir && <button type="button" className={cn('c5-ui-acao', i === proximo && 'c5-ui-acao-cheia')} title={x.pedido} onClick={() => pedir(x.pedido as string)}>{rotuloDoPedido(x.pedido)}</button>}
            </div>
          </li>
        )
      })}</ol>
    </div>
  )
}

/** Abre uma tela do app. Fora do app (uma prévia sem rotas), o botão não aparece. `dica`: o que a tela vai mostrar. */
function Abrir({ rota, className, dica, children }: { rota: string; className: string; dica?: string; children: ReactNode }) {
  return useInRouterContext() ? <AbrirNoApp rota={rota} className={className} dica={dica}>{children}</AbrirNoApp> : null
}
function AbrirNoApp({ rota, className, dica, children }: { rota: string; className: string; dica?: string; children: ReactNode }) {
  const ir = useNavigate()
  return <button type="button" className={className} title={dica} onClick={() => ir(rota)}>{children}<Icone nome="arrow-right" tamanho={14} /></button>
}

/** A cor de fundo que aguenta letra branca. */
const cheia = (i: number) => `var(--ui-f${(Math.max(0, i) % 5) + 1})`
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
function Calendario({ p }: { p: Props }) {
  const m = /^(\d{4})-(\d{2})/.exec(str(p.mes))
  const mes = m ? Number(m[2]) : 0
  if (!m || mes < 1 || mes > 12) return null
  const primeiro = new Date(Date.UTC(Number(m[1]), mes - 1, 1))
  const total = new Date(Date.UTC(Number(m[1]), mes, 0)).getUTCDate()
  const dias = new Map<number, string>()
  objetos(p.dados).forEach((x) => { const d = num(x.dia); if (d && d <= total) dias.set(d, dias.has(d) ? `${dias.get(d)}; ${str(x.rotulo)}` : str(x.rotulo)) })
  const nomes = [...new Set(dias.values())]
  return (
    <div className="c5-ui-calendario">
      <div className="c5-ui-mes" aria-hidden="true">
        <b>{primeiro.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b>
        {DIAS.map((d) => <span key={d}>{d}</span>)}
        {Array.from({ length: primeiro.getUTCDay() }, (_, i) => <div key={`v${i}`} />)}
        {Array.from({ length: total }, (_, i) => {
          const r = dias.get(i + 1)
          return <div key={i} className={cn('c5-num', r && 'c5-ui-marcado')} title={r} style={r ? css({ '--c': cheia(nomes.indexOf(r)) }) : undefined}>{i + 1}</div>
        })}
      </div>
      <ul>{[...dias].sort((a, b) => a[0] - b[0]).map(([d, r]) => <li key={d}><i style={{ background: cheia(nomes.indexOf(r)) }} /><b className="c5-num">{d}</b> <bdi>{r}</bdi></li>)}</ul>
    </div>
  )
}

function Pessoas({ p }: { p: Props }) {
  return (
    <ul className="c5-ui-pessoas">{objetos(p.dados).map((x, k) => {
      const serie = lista(x.serie).map((v) => num(v) ?? 0)
      const maior = Math.max(...serie, 0) || 1
      return (
        <li key={k} style={css({ '--c': cor(k), '--f': cheia(k) })}>
          <span className="c5-ui-avatar" aria-hidden="true">{str(x.nome).trim().slice(0, 2).toUpperCase()}</span>
          <b><bdi>{str(x.nome)}</bdi></b>
          {x.valor !== undefined && <Numero v={x.valor} formato={x.formato} />}
          {str(x.detalhe) && <span className={cn('c5-ui-sub', tom(x.tom))}>{str(x.detalhe)}</span>}
          {serie.length > 1 && <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d={serie.map((v, i) => `${i ? 'L' : 'M'}${(i * 100) / (serie.length - 1)} ${28 - (v / maior) * 24}`).join('')} /></svg>}
        </li>
      )
    })}</ul>
  )
}

/** "Maria Souza" → MS; "Wi-Fi" → WI. */
const iniciais = (nome: string): string => {
  const ps = nome.split(/[\s-]+/).filter((x) => /^[\p{L}\d]/u.test(x))
  return `${ps[0]?.[0] ?? ''}${ps.length > 1 ? ps[ps.length - 1][0] : ps[0]?.[1] ?? ''}`.toUpperCase()
}
/** A ficha de uma coisa só (contato, negócio, campanha): o nome em cima, os selos e os campos em pares. Com `exemplo`, diz que o dado é fictício. */
function Ficha({ p }: { p: Props }) {
  const { pedir } = useContext(DaInterface)
  const nome = str(p.nome).trim()
  const icone = str(p.icone)
  const selos = lista(p.selos).map(str).filter(Boolean).slice(0, 6)
  const d = objetos(p.dados)
  return (
    <div className="c5-ui-ficha">
      {(nome || p.exemplo === true) && (
        <header>
          {nome && <span className="c5-ui-avatar" aria-hidden="true">{icone && temIcone(icone) ? <Icone nome={icone} tamanho={18} /> : iniciais(nome)}</span>}
          <div>{nome && <b><bdi>{nome}</bdi></b>}{str(p.detalhe) && <span className="c5-ui-sub">{str(p.detalhe)}</span>}</div>
          {p.exemplo === true && <span className="c5-ui-selo c5-ui-de-exemplo">Exemplo</span>}
        </header>
      )}
      {selos.length > 0 && <ul className="c5-ui-selos" aria-label="Etiquetas">{selos.map((s, i) => <li key={i} className="c5-ui-selo"><bdi>{s}</bdi></li>)}</ul>}
      {d.length > 0 && (
        <dl>{d.map((x, i) => (
          <div key={i}>
            <dt>{str(x.rotulo)}</dt>
            <dd className={tom(x.tom)}>{typeof x.valor === 'number' ? fmt(x.valor, x.formato) : str(x.valor) || fmt(null)}{str(x.detalhe) && <small>{str(x.detalhe)}</small>}</dd>
          </div>
        ))}</dl>
      )}
      {typeof p.pedido === 'string' && p.pedido && pedir && <button type="button" className="c5-ui-acao" title={p.pedido} onClick={() => pedir(p.pedido as string)}>{rotuloDoPedido(p.pedido)}</button>}
    </div>
  )
}

function Deslizar({ p }: { p: Props }) {
  const mudar = funcao(p.aoMudar)
  const min = num(p.min) ?? 0
  const max = Math.max(num(p.max) ?? 100, min + 0.0001)
  const v = Math.min(max, Math.max(min, num(p.valor) ?? min))
  const escrito = comUnidade((q) => fmt(v, q), undefined, p.sufixo)
  return (
    <label className="c5-ui-deslizar">
      <span><span>{str(p.rotulo)}</span><b className="c5-num">{escrito}</b></span>
      <input type="range" value={v} min={min} max={max} step={num(p.passo) || 1} disabled={!mudar} aria-valuetext={escrito} style={css({ '--p': `${((v - min) / (max - min)) * 100}%` })} onChange={(e) => mudar?.(Number(e.target.value))} />
    </label>
  )
}

function Escolha({ p }: { p: Props }) {
  const mudar = funcao(p.aoMudar)
  return (
    <div className="c5-ui-escolha">
      {str(p.rotulo) && <span className="c5-ui-rot">{str(p.rotulo)}</span>}
      <div role="group" aria-label={str(p.rotulo) || 'Opções'}>{lista(p.opcoes).map((o, k) => {
        const obj = o && typeof o === 'object' ? (o as Props) : null
        const v = obj ? obj.valor : o
        return <button key={k} type="button" aria-pressed={v === p.valor} disabled={!mudar} onClick={() => mudar?.(v)}>{str(obj ? obj.rotulo : o)}</button>
      })}</div>
    </div>
  )
}

function Marcar({ n }: { n: Exclude<Peca, { m: string }> }) {
  const p = n.p
  const { caixas, marcas, marcar } = useContext(DaInterface)
  const chave = caixas.get(n) ?? ''
  const mudar = funcao(p.aoMudar)
  return (
    <label className="c5-ui-marcar">
      <input type="checkbox" checked={(mudar ? undefined : marcas[chave]) ?? p.valor === true} onChange={(e) => (mudar ? mudar(e.target.checked) : marcar(chave, e.target.checked))} />
      <span>{str(p.rotulo)}{str(p.detalhe) && <small>{str(p.detalhe)}</small>}</span>
    </label>
  )
}

/**
 * O botão do contrato (auditoria de 22/12, L5; `tipoDoBotao`): a fonte abre a tela dela com os filtros e o rótulo da tela; a
 * ação manda o pedido que prepara a mudança, que a pessoa aprova no cartão; o pedido vai como fala da pessoa; `abrir`, a tela
 * inteira. A fonte que o turno não tem (ou que ainda não chegou na conferência) cai no tipo seguinte; sem nenhum, o botão some.
 */
function Botao({ p, children }: { p: Props; children: ReactNode }) {
  const { pedir } = useContext(DaInterface)
  const { porCodigo } = useContext(FontesDoTurno)
  const b = tipoDoBotao(p, (c) => Object.hasOwn(porCodigo, c))
  const clicar = funcao(p.aoClicar)
  if (b?.tipo === 'fonte') {
    const f = porCodigo[b.fonte]
    const { href, semFiltro } = destinoDaFonte(f)
    const dica = [f.rotulo, f.periodo, semFiltro.length && `abre sem filtro; filtre por ${semFiltro.join(', ')}`].filter(Boolean).join(' · ')
    return <Abrir rota={href} className="c5-bt-sec" dica={dica}>{rotuloDaFonte(f.rotulo)}</Abrir>
  }
  if (b?.tipo === 'abrir') return <Abrir rota={telaDe(b.tela)!} className="c5-bt-sec">{children || abrirTela(b.tela)}</Abrir>
  if (b) {
    const dica = b.tipo === 'acao' ? `${b.pedido} (prepara a mudança; nada muda sem a sua aprovação)` : b.pedido
    return <button type="button" className="c5-bt-pri" title={dica} disabled={!pedir} onClick={() => pedir?.(b.pedido)}>{children || rotuloDoPedido(b.pedido)}</button>
  }
  return clicar ? <button type="button" className="c5-bt-sec" onClick={() => clicar()}>{children}</button> : null
}

const soTexto = (f: readonly Peca[]): string => f.map((x) => ('m' in x ? x.m : soTexto(x.f))).join('')
/** Texto e selo na mesma linha, dentro de um `<text>`, um `<title>` ou um botão. */
const naLinha = (f: readonly Peca[]): ReactNode[] => f.map((x, i) => ('m' in x ? <Fragment key={i}>{emLinha(x.m, String(i))}</Fragment> : x.t === 'text' ? <span key={i} className={tom(x.p.tom)} style={estiloDoTexto(x.p)}>{naLinha(x.f)}</span> : <Uma key={i} n={x} />))
/** Os que ocupam mais altura: o esqueleto já reserva o espaço deles. */
const ALTOS = new Set(['box', 'svg', 'desenho', 'bars', 'line', 'donut', 'funnel', 'heatmap', 'table', 'matrix', 'steps', 'calendar', 'people', 'numbers', 'stages', 'flow', 'timeline', 'schedule', 'compare', 'simulator', 'palette', 'record', 'shots'])
/** O nome da versão, escrito em negrito na primeira linha, não é parte da mensagem: vai em cima do balão. O negrito do WhatsApp é com um asterisco só. */
function Mensagem({ texto }: { texto: string }) {
  const m = /^\*\*([^*\n]+)\*\*\s*\n/.exec(texto)
  const corpo = texto.slice(m?.[0].length ?? 0).replace(/\*\*([^*]+)\*\*/g, '*$1*').trim()
  const copiar = () => void navigator.clipboard?.writeText(corpo).then(() => avisar('Mensagem copiada'), () => {})
  return (
    <div className="c5-ui-mensagem">
      {m && <h5 className="c5-ui-titulo c5-ui-da-mensagem">{m[1]}</h5>}
      <div><PreviaDoWhatsApp texto={corpo} /><button type="button" className="c5-ui-copiar" aria-label="Copiar mensagem" title="Copiar" onClick={copiar}><Icone nome="copy" tamanho={16} /></button></div>
    </div>
  )
}
const GRANDES = new Set(['2xl', '3xl', '4xl', '5xl'])
/** Ao vivo, a linha já nasce como cartões no primeiro número: esperar o segundo trocaria o arranjo no meio. */
const soNumeros = (f: readonly Peca[], aoVivo = false): boolean => {
  const n = f.filter((x) => 't' in x && x.t === 'stat').length
  return n > (aoVivo ? 0 : 1) && f.every((x) => 't' in x && (x.t === 'stat' || x.t === MONTANDO))
}
/** O número solto vira item do grupo, sem perder o que tinha de moldura. */
const doNumeroSolto = (p: Props): Props => {
  const nome = str(p.rotulo) || str(p.titulo)
  return { ...p, rotulo: nome, nota: [str(p.detalhe), nome === str(p.titulo) ? '' : str(p.titulo), str(p.sub)].filter(Boolean).join(' · ') || undefined, detalhe: undefined }
}
const DE_DADO = new Set(['box', 'svg', 'stat', 'goal', 'bars', 'line', 'donut', 'funnel', 'heatmap', 'table', 'people', 'numbers', 'stages', 'flow', 'timeline', 'schedule', 'compare', 'simulator', 'palette', 'record'])

/** O que a peça precisa ter para ser desenhada enquanto chega. Sem isso, fica a forma dela. */
const dePe = (n: Exclude<Peca, { m: string }>): boolean => {
  const { lista: l, aoVivo } = CONTRATOS[n.t!]
  if (!l) return n.p.valor !== undefined
  // A grade fica de pé com os nomes das linhas e das colunas, e os valores a preenchem; com muitas horas, as vazias das pontas
  // só saem no fim, então ela espera.
  if (n.t === 'heatmap') return lista(n.p.linhas).length > 0 && lista(n.p.colunas).length > 0 && lista(n.p.colunas).length <= 12
  if (!aoVivo || lista(n.p[l]).length < aoVivo) return false
  return n.t === 'table' ? lista(n.p.colunas).length > 0 : n.t === 'matrix' ? lista(n.p.opcoes).length > 0 : n.t === 'calendar' ? str(n.p.mes) !== '' : true
}
/** A peça, chegando ou inteira: a mesma árvore nos dois casos, para nada ser montado de novo quando ela se completa. */
function Desenhada({ n }: { n: Exclude<Peca, { m: string }> }) {
  const { aoVivo } = useContext(DaInterface)
  const naCaixa = useContext(NaCaixa)
  const naMoldura = useContext(NaMoldura)
  // Ao vivo, a caixa de fora sem nada que já ocupe lugar (o primeiro número ainda vem) guarda a espera que tinha enquanto o nome chegava:
  // vazia, ela teria altura zero, e a resposta recuaria até o filho aparecer. A marca `vem` não serve: a tag da caixa já fechou,
  // quem chega são os filhos.
  if (aoVivo && !naCaixa && !naMoldura && n.t === 'box' && !n.f.some((x) => reserva(x, true))) return <section className="c5-ui-painel" aria-hidden="true"><Espera planta="texto" /></section>
  if (!temContrato(n)) return <Feita n={n} />
  const { planta, colunas } = CONTRATOS[n.t!]
  return <Vindo.Provider value={n.vem === true}>{n.vem && !dePe(n) ? <Espera planta={planta} colunas={colunas} /> : <Feita n={n} />}</Vindo.Provider>
}
function Feita({ n }: { n: Exclude<Peca, { m: string }> }) {
  const p = n.p
  const id = useId()
  const { cercas, aoVivo } = useContext(DaInterface)
  switch (n.t) {
    // A caixa sem aparência é a moldura de fora (`Moldura`): aqui só o que vai dentro.
    case 'box': return semMoldura(n) ? <Caixa n={n} id={id} /> : <Varias ns={n.f} />
    // Números soltos numa linha viram um grupo só, com o principal e os outros ao lado.
    case 'row': if (soNumeros(n.f, aoVivo)) return <ComUmSelo ns={[{ t: 'numbers', ...(n.f.some((x) => 't' in x && x.vem) ? { vem: true as const } : {}), p: { dados: n.f.filter((x) => 't' in x && x.t === 'stat' && !(x.vem && x.p.valor === undefined)).map((x) => doNumeroSolto((x as { p: Props }).p)) }, f: [] }]} />
      return temAparencia(p) ? <Caixa n={n} id={id} naLinha /> : <ComUmSelo ns={n.f} className="c5-ui-lado" />
    case 'col': return temAparencia(p) ? <Caixa n={n} id={id} /> : <div className="c5-ui-pilha"><Varias ns={n.f} /></div>
    case 'icon': return <Icone nome={str(p.name)} tamanho={Math.min(96, Math.max(12, num(p.size) ?? 20))} cor={tinta(p.color)} />
    case 'svg': return <Desenho n={n} />
    case 'more': return <details className="c5-ui-mais"><summary>{str(p.titulo) || 'Ver mais'}</summary><div className="c5-ui-pilha"><Varias ns={n.f} /></div></details>
    case 'divider': return <hr className="c5-ui-divisor" />
    case 'title': return <h5 className="c5-ui-titulo">{naLinha(n.f)}</h5>
    case 'text': return GRANDES.has(str(p.size)) && soTexto(n.f).length < 22
      ? <Cabe className={cn('c5-ui-texto', tom(p.tom))} style={estiloDoTexto(p)}>{naLinha(n.f)}</Cabe>
      : <p className={cn('c5-ui-texto', tom(p.tom))} style={estiloDoTexto(p)}>{naLinha(n.f)}</p>
    case 'badge': return <span className={cn('c5-ui-etiqueta', tom(p.tom))}>{naLinha(n.f)}</span>
    case 'stat': return <Dado p={p} />
    case 'goal': return <Meta p={p} />
    case 'numbers': return <Numeros p={p} />
    case 'stages': return <Etapas p={p} />
    case 'flow': return <Fluxo p={p} />
    case 'timeline': return <LinhaDoTempo p={p} />
    case 'schedule': return <Escala p={p} />
    case 'compare': return <Comparar p={p} />
    case 'simulator': return <Simulador p={p} />
    case 'bars': return <Barras p={p} />
    case 'line': return Array.isArray(p.dados) ? <Linha p={p} /> : null
    case 'donut': return <Rosca p={p} />
    case 'funnel': return <Funil p={p} />
    case 'heatmap': return <Calor p={p} />
    case 'table': return <Tabela p={p} />
    case 'matrix': return <Criterios p={p} />
    case 'steps': return <Passos p={p} />
    case 'calendar': return <Calendario p={p} />
    case 'people': return <Pessoas p={p} />
    case 'palette': return <PaletaDeCores p={p} />
    case 'record': return <Ficha p={p} />
    case 'shots': return <Capturas p={p} />
    case 'message': return <Mensagem texto={soTexto(n.f).trim()} />
    case 'slider': return <Deslizar p={p} />
    case 'choice': return <Escolha p={p} />
    case 'checkbox': return <Marcar n={n} />
    case 'button': return <Botao p={p}>{n.f.length > 0 && naLinha(n.f)}</Botao>
    case 'desenho': return <Suspense fallback={<div className="c5-ui-montando c5-ui-alto" aria-hidden="true" />}><DesenhoLivre titulo={str(p.titulo)} codigo={typeof p.codigo === 'string' ? p.codigo : ''} vem={n.vem} /></Suspense>
    // O nome da peça chegou, e o resto não: a moldura dela já vale, do tamanho que terá no instante seguinte.
    case MONTANDO: return Object.hasOwn(CONTRATOS, str(p.de)) || p.de === 'box'
      ? <section className="c5-ui-painel" aria-hidden="true"><Espera planta={CONTRATOS[str(p.de)]?.planta ?? 'texto'} colunas={CONTRATOS[str(p.de)]?.colunas} /></section>
      : <div className="c5-ui-montando c5-ui-alto" aria-hidden="true" />
    case 'cerca': return <>{cercas[num(p.n) ?? -1] ?? null}</>
    default: return <Varias ns={n.f} />
  }
}

/** A caixa com a aparência que o modelo escolheu. Com `aoClicar`, ela é um botão. */
function Caixa({ n, id, naLinha: deitada = false }: { n: Exclude<Peca, { m: string }>; id: string; naLinha?: boolean }) {
  const p = n.p
  const clicar = funcao(p.aoClicar)
  const dentro = useContext(NaMoldura)
  const colunas = num(p.columns)
  // Cartões vizinhos têm a mesma altura, com qualquer tamanho de texto.
  const cartoes = deitada && p.align === undefined && n.f.filter((x) => 't' in x && x.t === 'box' && x.f.length > 0).length > 1
  return (
    <div
      className={cn('c5-ui-caixa', cartoes && 'c5-ui-cartoes', !emFundoCheio(p) && p.background !== undefined && 'c5-ui-neutra', colunas && 'c5-ui-grade', colunas && colunas <= 4 && 'c5-ui-grade-solta', emFundoCheio(p) && 'c5-ui-cheio', clicar && 'c5-ui-clicavel')}
      style={{ ...estiloDaCaixa(p, deitada), ...(deitada && p.align === undefined && n.f.some((x) => 't' in x && (x.t === 'stat' || x.t === 'col')) ? { alignItems: 'flex-start' } : cartoes ? { alignItems: 'stretch' } : {}) }}
      {...(str(p.titulo) ? { 'aria-labelledby': id } : {})}
      {...(clicar ? { role: 'button', tabIndex: 0, onClick: () => clicar(), onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicar() } } } : {})}
    >
      {str(p.titulo) && <header className="c5-ui-cab"><h4 id={id}><bdi>{str(p.titulo)}</bdi></h4>{str(p.sub) && <p><bdi>{str(p.sub)}</bdi></p>}</header>}
      {/* A caixa com fundo ou borda já é o contorno do que está nela. */}
      <NaMoldura.Provider value={dentro || Boolean(p.border) || (p.background !== undefined && !/^(?:none|transparent)$/.test(str(p.background)))}><NaCaixa.Provider value><ComUmSelo ns={n.f} /></NaCaixa.Provider></NaMoldura.Provider>
    </div>
  )
}

/** A fonte que o painel ou a linha já mostra: as peças de dentro não repetem o selo. */
const FonteDeFora = createContext<string | null>(null)
const fonteDe = (n: Peca): string | null => ('t' in n && n.t && DE_DADO.has(n.t) && typeof n.p.fonte === 'string' && /^F\d{1,3}$/.test(n.p.fonte) ? n.p.fonte : null)
const fontesDe = (ns: readonly Peca[]): string[] => ns.flatMap((n) => ('t' in n ? [...(fonteDe(n) ? [fonteDe(n)!] : []), ...fontesDe(n.f)] : []))

/** A fonte que todas as peças de um grupo dividem. */
const unicaDe = (ns: readonly Peca[]): string | null => { const f = fontesDe(ns); return f.length > 0 && new Set(f).size === 1 ? f[0] : null }

/** Duas ou mais peças da mesma fonte levam um selo só, no fim do grupo. */
function ComUmSelo({ ns, className }: { ns: readonly Peca[]; className?: string }) {
  const deFora = useContext(FonteDeFora)
  const fontes = fontesDe(ns)
  const unica = fontes.length > 1 && new Set(fontes).size === 1 && fontes[0] !== deFora ? fontes[0] : null
  const dentro = className ? <div className={className}><Varias ns={ns} /></div> : <Varias ns={ns} />
  return unica ? <FonteDeFora.Provider value={unica}>{dentro}<span className="c5-ui-fonte"><SeloDeFonte codigo={unica} /></span></FonteDeFora.Provider> : dentro
}

/** Dentro de uma moldura: a peça não desenha outra. */
const NaMoldura = createContext(false)
/** Dentro de outra caixa: a de dentro não guarda lugar enquanto chega (abriria e fecharia espaço num cartão). */
const NaCaixa = createContext(false)
const temContrato = (n: Exclude<Peca, { m: string }>): boolean => n.t !== null && Object.hasOwn(CONTRATOS, n.t)
/** A caixa com aparência escolhida, ou que é um botão, cuida do próprio contorno. */
const semMoldura = (n: Exclude<Peca, { m: string }>): boolean => temAparencia(n.p) || Boolean(funcao(n.p.aoClicar))

/** A moldura de toda peça de dado: uma superfície, com o nome, o período ou a unidade e a fonte sempre no mesmo lugar. */
/** A peça já está ampliada: o menu dela não oferece ampliar de novo. */
const Ampliada = createContext(false)

function Moldura({ n, fonte, aviso, children }: { n: Exclude<Peca, { m: string }>; fonte: string | null; aviso: ReactNode; children: ReactNode }) {
  const id = useId()
  const dentro = useContext(NaMoldura)
  const ampliada = useContext(Ampliada)
  const painel = useRef<HTMLElement>(null)
  const [ampliar, setAmpliar] = useState(false)
  const selo = fonte && <span className="c5-ui-fonte"><SeloDeFonte codigo={fonte} /></span>
  if (!temContrato(n) && (n.t !== 'box' || semMoldura(n))) return <>{children}{selo}{aviso}</>
  const [titulo, sub] = [str(n.p.titulo), str(n.p.sub)]
  // O menu é da moldura de fora, e só quando a peça terminou de chegar.
  const menu = !dentro && !n.vem
  return (
    <section ref={painel} className={cn('c5-ui-painel', dentro && 'c5-ui-raso')} aria-labelledby={titulo ? id : undefined}>
      {(titulo || sub || selo || menu) && (
        // Sem título (bateria de 25/12, o medidor): só o menu, no canto, sem abrir uma faixa vazia em cima da peça.
        <header className={!titulo && !sub && !selo ? 'c5-ui-so-menu' : undefined}>
          <div>{titulo && <h4 id={id}><bdi>{titulo}</bdi></h4>}{sub && <p><bdi>{sub}</bdi></p>}</div>
          {selo}
          {menu && <MenuDaPeca n={n} titulo={titulo} fonte={fonte} painel={painel} aoAmpliar={ampliada ? undefined : () => setAmpliar(true)} />}
        </header>
      )}
      <NaMoldura.Provider value>{children}</NaMoldura.Provider>
      {aviso}
      {ampliar && (
        <ModalC5 aberto aoFechar={() => setAmpliar(false)} rotulo={titulo || 'Peça ampliada'} className="c5-ui-janela-da-peca">
          <Ampliada.Provider value><NaMoldura.Provider value={false}><div className="c5-ui"><Uma n={n} /></div></NaMoldura.Provider></Ampliada.Provider>
        </ModalC5>
      )}
    </section>
  )
}

function Uma({ n }: { n: Peca }) {
  const { semFonte } = useContext(DaInterface)
  const deFora = useContext(FonteDeFora)
  if ('m' in n) return <TextoRico texto={n.m.replaceAll(SEM_CONTA, '–')} />
  const trocados = (n.i === undefined ? [] : semFonte.get(n.i) ?? []).filter((x) => x.includes(':'))
  const fonte = fonteDe(n) ?? (n.t === 'box' ? unicaDe(n.f) : null)
  const aviso = trocados.length > 0 && <p className="c5-ui-ressalva">Confira: nos dados, {trocados.length === 1 ? 'este número é' : 'estes números são'} de outro item ({trocados.join('; ')}).</p>
  return (
    // Uma peça que quebra some sozinha; o resto da resposta fica.
    <Contem reserva={null}>
      <Moldura n={n} fonte={fonte !== deFora ? fonte : null} aviso={aviso}>{fonte ? <FonteDeFora.Provider value={fonte}><Desenhada n={n} /></FonteDeFora.Provider> : <Desenhada n={n} />}</Moldura>
    </Contem>
  )
}

/** Só a peça alta ganha um lugar antes de chegar. O texto que começa dentro de um cartão abriria e fecharia um espaço a cada frase. */
const reserva = (n: Peca, aoVivo = false) => !('t' in n) || n.t !== MONTANDO || (aoVivo && ALTOS.has(str(n.p.de)))
const miudo = (n: Peca) => 't' in n && (n.t === 'button' || n.t === 'badge')
/** Botões e selos vizinhos ficam numa linha só. A chave é a posição: a peça continua a mesma a cada pedaço que chega. */
export function Varias({ ns: todas }: { ns: readonly Peca[] }) {
  const { aoVivo } = useContext(DaInterface)
  const ns = todas.filter((n) => reserva(n, aoVivo))
  const out: ReactNode[] = []
  for (let i = 0; i < ns.length; i += 1) {
    const inicio = i
    if (miudo(ns[i])) {
      const grupo: ReactNode[] = []
      for (; i < ns.length && miudo(ns[i]); i += 1) grupo.push(<Uma key={i} n={ns[i]} />)
      i -= 1
      out.push(<div key={inicio} className="c5-ui-peca c5-ui-botoes">{grupo}</div>)
    } else {
      const n = ns[i]
      const el = 't' in n ? n : null
      if (el?.t === 'icon' && !temIcone(str(el.p.name))) continue
      out.push(<div key={i} className={cn('c5-ui-peca', !el && 'c5-ui-fala', el?.t === 'icon' && 'c5-ui-do-icone')} style={el ? { ...lugarDe(el.p), ...(el.t === 'box' && el.f.length > 0 && num(el.p.flex) !== null ? { minWidth: 'min(100%, 116px)' } : {}) } : undefined}><Uma n={n} /></div>)
    }
  }
  return <>{out}</>
}
