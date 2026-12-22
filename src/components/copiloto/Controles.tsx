// ─── Raciocínio, autonomia e franquia (visual v5) ────────────────────────────
//
// Pílulas dentro da caixa de pedido: a Autonomia à esquerda (escada de quartos), o Raciocínio à direita
// (órbitas). O menu tem título curto, nome + resultado e check na escolhida (padrão Claude/Gemini).
// A franquia é o anel com o satélite na ponta; o clique mostra uso, projeção e renovação.

import { useEffect, useRef, useState } from 'react'
import { copilotoApi, type EstadoDaFranquia, type ModoDaConversa, type NivelDaConversa } from './api'
import { MenuC5 } from './Camada'
import { IconeC5 } from './IconesDoCopiloto'
import { AnelFranquia, Autonomia } from './Marca'
import { MODOS, NIVEIS, NOTA_DA_ACAO_CRITICA, useModos } from './opcoes'
import { mesPorExtenso } from './estado'

function Chevron() { return <IconeC5 nome="chev" className="c5-chev" /> }

/** Escolha de uma entre poucas opções, lado a lado (Configurações). */
export function Seg<T extends string>({ rotulo, valor, opcoes, aoEscolher }: { rotulo: string; valor: T; opcoes: Array<{ valor: T; nome: string; dica?: string }>; aoEscolher: (v: T) => void }) {
  return (
    <span className="c5-seg-cfg" role="radiogroup" aria-label={rotulo}>
      {opcoes.map((o) => <button key={o.valor} type="button" role="radio" aria-checked={valor === o.valor} aria-pressed={valor === o.valor} title={o.dica} onClick={() => aoEscolher(o.valor)}>{o.nome}</button>)}
    </span>
  )
}

export function PilulaDoModo({ modo, aoAjustar, desligado, aoDetalhes }: {
  modo: ModoDaConversa
  aoAjustar: (c: { modo: ModoDaConversa }) => void
  desligado?: boolean
  compacto?: boolean
  /** "O que cada modo faz sozinho": abre as Configurações (Geral), onde está a lista por extenso. */
  aoDetalhes?: () => void
}) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const modos = useModos(aberto)
  const atual = MODOS.find((m) => m.valor === modo) ?? MODOS[1]
  return (
    <>
      <button ref={ref} type="button" className="c5-pilula" disabled={desligado} aria-haspopup="menu" aria-expanded={aberto} aria-label={`Autonomia: ${atual.nome}`} title="Autonomia nas mudanças" onClick={() => setAberto((a) => !a)}>
        <Autonomia n={atual.quartos} /><span className="c5-nm">{atual.nome}</span><Chevron />
      </button>
      <MenuC5 aberto={aberto} aoFechar={() => setAberto(false)} ancora={ref} largura={340} rotulo="Autonomia">
        <div className="c5-menu-rot">Autonomia nas mudanças</div>
        {modos.map((o) => (
          <button key={o.valor} type="button" className="c5-opcao" role="menuitemradio" aria-checked={o.valor === modo} onClick={() => { aoAjustar({ modo: o.valor }); setAberto(false); ref.current?.focus() }} title={o.dica}>
            <span className="c5-ico"><Autonomia n={o.quartos} tamanho={20} /></span>
            <span className="c5-txt"><span className="c5-nm">{o.nome}{o.padrao && <span className="c5-selo">Padrão</span>}</span><span className="c5-ds">{o.resultado}</span></span>
            <IconeC5 nome="check" className="c5-ok" />
          </button>
        ))}
        <div className="c5-sep" />
        <p className="c5-menu-nota">{NOTA_DA_ACAO_CRITICA}</p>
        {aoDetalhes && <button type="button" className="c5-menu-pe" onClick={() => { setAberto(false); aoDetalhes() }}>O que cada modo faz sozinho</button>}
      </MenuC5>
    </>
  )
}

export function PilulaDoNivel({ nivel, aoAjustar, desligado, aoPadroes }: {
  nivel: NivelDaConversa
  aoAjustar: (c: { nivel: NivelDaConversa }) => void
  desligado?: boolean
  compacto?: boolean
  /** "Padrão das conversas novas": abre as Configurações (Geral). */
  aoPadroes?: () => void
}) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const atual = NIVEIS.find((n) => n.valor === nivel) ?? NIVEIS[0]
  return (
    <>
      <button ref={ref} type="button" className="c5-pilula" disabled={desligado} aria-haspopup="menu" aria-expanded={aberto} aria-label={`Raciocínio: ${atual.nome}`} title="Nível de raciocínio" onClick={() => setAberto((a) => !a)}>
        <IconeC5 nome={atual.icone} /><span className="c5-nm">{atual.nome}</span><Chevron />
      </button>
      <MenuC5 aberto={aberto} aoFechar={() => setAberto(false)} ancora={ref} alinhar="direita" rotulo="Raciocínio">
        <div className="c5-menu-rot">Raciocínio</div>
        {NIVEIS.map((o) => (
          <button key={o.valor} type="button" className="c5-opcao" role="menuitemradio" aria-checked={o.valor === nivel} onClick={() => { aoAjustar({ nivel: o.valor }); setAberto(false); ref.current?.focus() }} title={o.dica}>
            <span className="c5-ico"><IconeC5 nome={o.icone} tamanho={20} /></span>
            <span className="c5-txt"><span className="c5-nm">{o.nome}{o.padrao && <span className="c5-selo">Padrão</span>}</span><span className="c5-ds">{o.resultado}</span></span>
            <IconeC5 nome="check" className="c5-ok" />
          </button>
        ))}
        {aoPadroes && (
          <>
            <div className="c5-sep" />
            <button type="button" className="c5-menu-pe" onClick={() => { setAberto(false); aoPadroes() }}>Padrão das conversas novas</button>
          </>
        )}
      </MenuC5>
    </>
  )
}

/** A franquia do mês: o anel com o satélite; o clique mostra os detalhes. */
export function IndicadorDaFranquia({ franquia: f, aoDetalhes }: { franquia: EstadoDaFranquia | null; aoDetalhes?: () => void }) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  if (!f) return null
  const pct = Math.min(100, Math.round(f.usadoPct))
  const dica = f.esgotada ? `A franquia acabou: até renovar (${f.renova}), respondo no nível Rápido.` : `${pct}% da franquia usada este mês`
  return (
    <>
      <button ref={ref} type="button" className="c5-franq" aria-haspopup="dialog" aria-expanded={aberto} aria-label={dica} title={dica} onClick={() => setAberto((a) => !a)}>
        <AnelFranquia pct={pct} />
      </button>
      <MenuC5 aberto={aberto} aoFechar={() => setAberto(false)} ancora={ref} alinhar="direita" largura={280} papel="dialog" rotulo="Franquia">
        <div className="c5-uso">
          <b style={{ fontSize: 14, fontWeight: 600 }}>Franquia de {mesPorExtenso(f.mes)}</b>
          <div className="c5-barra-uso"><i style={{ width: `${pct}%` }} /></div>
          <dl>
            <dt>Usado</dt><dd className="c5-num">{pct}%</dd>
            <dt>No ritmo atual</dt><dd>{f.projecao}</dd>
            <dt>Renova</dt><dd>{f.renova}</dd>
          </dl>
          {f.esgotada && <p className="c5-menu-nota" style={{ padding: '8px 0 0' }}>Até renovar, respondo no nível Rápido.</p>}
        </div>
        {aoDetalhes && (
          <>
            <div className="c5-sep" />
            <button type="button" className="c5-menu-pe" onClick={() => { setAberto(false); aoDetalhes() }}>Detalhes do uso</button>
          </>
        )}
      </MenuC5>
    </>
  )
}

/** O anel pequeno com o rótulo, para o rodapé da barra lateral. */
export function FranquiaNaBarra({ aoDetalhes }: { aoDetalhes: () => void }) {
  const [f, setF] = useState<EstadoDaFranquia | null>(null)
  useEffect(() => { copilotoApi.franquia().then(setF).catch(() => undefined) }, [])
  if (!f) return null
  const pct = Math.min(100, Math.round(f.usadoPct))
  return (
    <button type="button" className="c5-item c5-franquia" onClick={aoDetalhes} title={`Franquia do mês · renova em ${f.renova}`}>
      <AnelFranquia pct={pct} /><span className="c5-t"><span className="c5-num">{pct}%</span> da franquia</span>
    </button>
  )
}
