// ─── Artefatos (visual v5) ───────────────────────────────────────────────────
//
// Na conversa: um cartão compacto e neutro (glifo do tipo, título, "Relatório · versão 2"); clicar só
// abre — fechar é pelo X ou Esc. Ao lado (ou por cima, em telas estreitas e no painel): a folha como
// documento, com versões ‹ v2 ›, copiar, baixar, largura total e fechar; abas por tipo (Visão geral /
// Dados / Versões; na campanha, Prévia / Detalhes / Versões); números contando ao abrir.

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { csvDaTabela, NOME_DA_TELA, NOME_DO_TIPO, tabelasDoMarkdown, type Artefato, type Indicador } from './leitorDeArtefatos'
import { TextoRico } from './TextoRico'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'
import { MenuC5 } from './Camada'
import { avisar, GLIFO_DO_TIPO } from './avisos'


export function CartaoDeArtefato({ a, versao, aberto, aoAbrir }: { a: Artefato; versao: number; aberto: boolean; aoAbrir: () => void }) {
  return (
    <button type="button" onClick={aoAbrir} aria-pressed={aberto} className={cn('c5-cartao-art', aberto && 'c5-aberto')}>
      <span className="c5-glifo"><IconeC5 nome={GLIFO_DO_TIPO[a.tipo]} tamanho={20} /></span>
      <span className="c5-txt">
        <span className="c5-tt">{a.titulo}</span>
        <span className="c5-k">{NOME_DO_TIPO[a.tipo]}{versao > 1 ? ` · versão ${versao}` : ''}{a.tipo === 'campanha' ? ' · rascunho' : ''}</span>
      </span>
    </button>
  )
}

export function MontandoArtefato() {
  return (
    <div className="c5-cartao-art c5-montando" role="status">
      <span className="c5-glifo"><Marca estado="vivo" tamanho={20} /></span>
      <span className="c5-txt"><span className="c5-tt c5-brilho">Montando o artefato</span><span className="c5-barrinha c5-indet"><i /></span></span>
    </div>
  )
}

/** Conta do zero até o valor (só a parte numérica; o resto do texto fica). */
function NumeroContando({ valor }: { valor: string }) {
  const m = valor.match(/^([^\d-]*)(-?[\d.]+(?:,\d+)?)(.*)$/)
  const alvo = m ? Number(m[2].replace(/\./g, '').replace(',', '.')) : NaN
  const decimais = m && m[2].includes(',') ? m[2].split(',')[1].length : 0
  const parado = !Number.isFinite(alvo) || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const [v, setV] = useState(() => (parado ? alvo : 0))
  const raf = useRef(0)
  useEffect(() => {
    if (parado) return
    const t0 = performance.now()
    const passo = (t: number) => {
      const k = Math.min(1, (t - t0) / 700)
      setV(alvo * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf.current = requestAnimationFrame(passo)
    }
    raf.current = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf.current)
  }, [alvo, parado])
  if (!m || !Number.isFinite(alvo)) return <>{valor}</>
  return <>{m[1]}{v.toLocaleString('pt-BR', { minimumFractionDigits: decimais, maximumFractionDigits: decimais })}{m[3]}</>
}

export function Indicadores({ itens }: { itens: Indicador[]; compacto?: boolean }) {
  if (!itens.length) return null
  return (
    <div className="c5-kpis" role="list" aria-label="Números-chave">
      {itens.map((i) => (
        <div key={i.rotulo} role="listitem" className="c5-kpi">
          <small title={i.rotulo}>{i.rotulo}</small>
          <b className="c5-num"><span aria-hidden="true"><NumeroContando valor={i.valor} /></span><span className="sr-only">{i.valor}</span></b>
          {i.variacao && <span className="c5-var">{i.variacao}</span>}
        </div>
      ))}
    </div>
  )
}

function baixar(nome: string, conteudo: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }))
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.click()
  URL.revokeObjectURL(url)
}
const nomeDeArquivo = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'artefato'

/** A mensagem da campanha como o paciente vê no WhatsApp; as variáveis {{assim}} em destaque. */
function PreviaDoWhatsApp({ texto }: { texto: string }) {
  const partes = texto.split(/(\{\{[^}]+\}\})/g)
  return (
    <div className="c5-whats">
      <div className="c5-bolha" style={{ whiteSpace: 'pre-wrap' }}>
        {partes.map((p, i) => (/^\{\{/.test(p) ? <span key={i} className="c5-variavel">{p}</span> : p))}
      </div>
    </div>
  )
}

function TabelaDeDados({ linhas }: { linhas: string[][] }) {
  const [cab, ...resto] = linhas
  return (
    <div className="c5-tabela-wrap">
      <table>
        <thead><tr>{(cab ?? []).map((c, j) => <th key={j} className={j > 0 ? 'c5-n' : undefined}>{c}</th>)}</tr></thead>
        <tbody>{resto.map((l, i) => <tr key={i} className={/^total/i.test(l[0] ?? '') ? 'c5-total' : undefined}>{l.map((c, j) => <td key={j} className={j > 0 ? 'c5-n' : undefined}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function FolhaDoArtefato({ versoes, indice, aoTrocarVersao, aoFechar, flutuante, cheia, aoLarguraTotal }: {
  versoes: Artefato[]
  indice: number
  aoTrocarVersao: (i: number) => void
  aoFechar: () => void
  /** No painel e em telas estreitas: a folha cobre a conversa. */
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
}) {
  const a = versoes[indice]
  const [aba, setAba] = useState<'visao' | 'dados' | 'versoes'>('visao')
  const [menuBaixar, setMenuBaixar] = useState(false)
  const refBaixar = useRef<HTMLButtonElement>(null)
  if (!a) return null
  const campanha = a.tipo === 'campanha'
  const tabelas = tabelasDoMarkdown(a.corpo)
  const markdown = `# ${a.titulo}\n\n${a.descricao ? `${a.descricao}\n\n` : ''}${a.corpo}\n`
  const copiar = () => navigator.clipboard?.writeText(campanha ? a.corpo : markdown).then(() => avisar('Copiado'), () => {})
  const csv = (t: string[][], i: number) => { baixar(`${nomeDeArquivo(a.titulo)}${tabelas.length > 1 ? `-${i + 1}` : ''}.csv`, csvDaTabela(t), 'text/csv;charset=utf-8'); avisar('Planilha baixada', 'baixar') }
  const campos: Array<[string, string]> = [['Modelo', a.campos.modelo], ['Público', a.campos.publico], ['Envio', a.campos.envio]].filter((x): x is [string, string] => Boolean(x[1]))
  const abas: Array<['visao' | 'dados' | 'versoes', string]> = campanha ? [['visao', 'Prévia'], ['dados', 'Detalhes'], ['versoes', 'Versões']] : [['visao', 'Visão geral'], ['dados', 'Dados'], ['versoes', 'Versões']]

  return (
    <section aria-label={`Artefato: ${a.titulo}`} className={cn('c5-folha', flutuante && 'c5-flutuante', cheia && 'c5-cheia')}>
      <div className="c5-folha-topo">
        <span className="c5-glifo"><IconeC5 nome={GLIFO_DO_TIPO[a.tipo]} tamanho={16} /></span>
        <span className="c5-t"><b title={a.titulo}>{a.titulo}</b><small>{NOME_DO_TIPO[a.tipo]}{campanha ? ' · rascunho' : ''}</small></span>
        {versoes.length > 1 && (
          <span className="c5-versoes">
            <button type="button" className="c5-icbt" aria-label="Versão anterior" disabled={indice === 0} style={indice === 0 ? { opacity: 0.35 } : undefined} onClick={() => aoTrocarVersao(indice - 1)}><span style={{ display: 'inline-grid', transform: 'rotate(90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
            <span className="c5-num">v{indice + 1}</span>
            <button type="button" className="c5-icbt" aria-label="Próxima versão" disabled={indice === versoes.length - 1} style={indice === versoes.length - 1 ? { opacity: 0.35 } : undefined} onClick={() => aoTrocarVersao(indice + 1)}><span style={{ display: 'inline-grid', transform: 'rotate(-90deg)' }}><IconeC5 nome="chev" tamanho={14} /></span></button>
          </span>
        )}
        <span className="c5-dir">
          <button type="button" className="c5-icbt" onClick={copiar} aria-label="Copiar" title="Copiar"><IconeC5 nome="copiar" tamanho={16} /></button>
          <button ref={refBaixar} type="button" className="c5-icbt" aria-label="Baixar" title="Baixar" aria-haspopup="menu" aria-expanded={menuBaixar} onClick={() => setMenuBaixar((m) => !m)}><IconeC5 nome="baixar" tamanho={16} /></button>
          {aoLarguraTotal && !flutuante && <button type="button" className="c5-icbt" aria-label="Largura total" title="Largura total" aria-pressed={Boolean(cheia)} onClick={aoLarguraTotal}><IconeC5 nome="expandir" tamanho={16} /></button>}
          <button type="button" className="c5-icbt" onClick={aoFechar} aria-label="Fechar o artefato" title="Fechar (Esc)"><IconeC5 nome="fechar" tamanho={16} /></button>
        </span>
        <MenuC5 aberto={menuBaixar} aoFechar={() => setMenuBaixar(false)} ancora={refBaixar} lado="baixo" alinhar="direita" largura={240} className="c5-estreito" rotulo="Baixar">
          {tabelas.map((t, i) => (
            <button key={i} type="button" className="c5-opcao c5-uma" role="menuitem" onClick={() => { setMenuBaixar(false); csv(t, i) }}>
              <span className="c5-ico"><IconeC5 nome="planilha" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">{tabelas.length > 1 ? `Tabela ${i + 1} (.csv)` : 'Planilha (.csv)'}</span></span>
            </button>
          ))}
          <button type="button" className="c5-opcao c5-uma" role="menuitem" onClick={() => { setMenuBaixar(false); baixar(`${nomeDeArquivo(a.titulo)}.md`, markdown, 'text/markdown;charset=utf-8'); avisar('Documento baixado', 'baixar') }}>
            <span className="c5-ico"><IconeC5 nome="relatorio" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">Documento (.md)</span></span>
          </button>
        </MenuC5>
      </div>

      <div className="c5-folha-rol">
        <div className="c5-doc">
          <div><h2>{a.titulo}</h2>{a.descricao && <p className="c5-sub">{a.descricao}</p>}</div>
          <div className="c5-abas" role="tablist">
            {abas.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)}>{n}</button>)}
          </div>
          <div key={`${aba}-${indice}`} className="c5-painel-aba">
            {aba === 'versoes' ? (
              versoes.map((v, i) => (
                <button key={v.seq} type="button" className={cn('c5-versao-it', i === indice && 'c5-atual')} style={{ textAlign: 'left' }} onClick={() => aoTrocarVersao(i)}>
                  <span className="c5-glifo"><IconeC5 nome={GLIFO_DO_TIPO[v.tipo]} tamanho={16} /></span>
                  <span><b>Versão {i + 1}{i === versoes.length - 1 ? ' · a mais nova' : ''}{i === indice ? ' · aberta' : ''}</b><small>{v.descricao ?? v.titulo}</small></span>
                </button>
              ))
            ) : campanha ? (
              aba === 'visao'
                ? <><PreviaDoWhatsApp texto={a.corpo} />{campos.length > 0 && <dl className="c5-ficha">{campos.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}</>
                : <dl className="c5-ficha">{(campos.length ? campos : [['Modelo', '—']]).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}<dt>Envio</dt><dd>Só depois da sua confirmação no chat</dd></dl>
            ) : aba === 'dados' ? (
              tabelas.length ? tabelas.map((t, i) => <TabelaDeDados key={i} linhas={t} />) : <p className="c5-menu-vazio" style={{ padding: 0 }}>Este artefato não tem tabelas.</p>
            ) : (
              <>
                <Indicadores itens={a.indicadores} />
                <TextoRico texto={a.corpo} />
                <div className="c5-base"><IconeC5 nome="conferido" /><span>Números lidos agora das métricas da conta.</span></div>
              </>
            )}
          </div>
        </div>
      </div>

      {(a.abrir || tabelas.length > 0) && (
        <div className="c5-folha-pe">
          {a.abrir && <Link to={a.abrir} className="c5-lnk"><IconeC5 nome="externo" tamanho={16} />Abrir em {NOME_DA_TELA[a.abrir] ?? 'Oryon'}</Link>}
          {tabelas.length > 0 && !campanha && <button type="button" className="c5-lnk" onClick={() => csv(tabelas[0], 0)}><IconeC5 nome="baixar" tamanho={16} />CSV</button>}
        </div>
      )}
    </section>
  )
}
