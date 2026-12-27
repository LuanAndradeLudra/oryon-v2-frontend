// ─── O painel de ambiente (v1 aprovada pelo João em 23/12; visual minimalista aprovado no mesmo dia) ───
//
// O que está valendo nesta conversa, num lugar só, na ordem do que pede ação para o que é contexto: o que espera você
// (faixa no topo), os controles da conversa (raciocínio num segmentado, autonomia numa régua: sem menu suspenso), a
// franquia (barra fina), a memória (os itens, não a contagem), as instruções (o texto "sobre você" e um resumo) e as
// fontes (site com o ícone dele, arquivos em chips). Sem divisórias nem ícone em toda linha: o espaço separa os blocos.
// Só junta o que já existe (docs/copiloto-v2/painel-de-ambiente/PLANO-V1.md). Bloco vazio some.

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronRight, Clock3, FileText, Lock, Paperclip } from 'lucide-react-original'
import { cn } from '@/lib/utils'
import { copilotoApi, type EstadoDaFranquia, type ItemDeMemoria, type MemoriaDoCopiloto, type ModoDaConversa, type NivelDaConversa, type PerfilDoCopiloto, type ResumoDaConversa } from './api'
import { MolduraDaFolha } from './Artefatos'
import type { SecaoDasConfiguracoes } from './ConfiguracoesDoCopiloto'
import { oQueLiDeFora, type EstadoDaConversa } from './estado'
import { MODOS, NIVEIS, useModos } from './opcoes'
import { IconeDoSite } from './PainelDeAtividade'
import { regrasDaEmpresaApi, type RegrasDaEmpresa } from './regrasDaEmpresa'

const TAMANHO: Record<string, string> = { curtas: 'Respostas curtas', equilibradas: 'Respostas equilibradas', detalhadas: 'Respostas detalhadas' }
const VISUAL: Record<string, string> = { completo: 'visual completo', simples: 'visual simples' }
const NIVEL_USADO: Record<string, string> = { rapido: 'Rápido', avancado: 'Avançado' }
const ACAO_NA_MEMORIA: Record<string, string> = { gravada: 'Guardou', proposta: 'Propôs', esquecida: 'Tirou', pedido_de_esquecer: 'Pediu para tirar' }
/** O nome curto de cada modo na régua (o nome inteiro vai na frase de baixo). */
const CURTO_DO_MODO: Record<string, string> = { planejar: 'Planejar', perguntar: 'Perguntar', auto_baixo: 'Baixo risco', auto: 'Automático' }
const MAX_ITENS = 3
const MAX_SITES = 4
const MAX_CHIPS = 6

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const pct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 1 : 0 })}%`

/** Um bloco: o rótulo pequeno em cima (com a ação à direita, se houver) e o conteúdo. */
function Bloco({ rotulo, acao, children }: { rotulo: string; acao?: { texto: string; aoClicar?: () => void }; children: ReactNode }) {
  return (
    <section className="c5-amb-bloco" aria-label={rotulo}>
      <div className="c5-amb-cab">
        <h3>{rotulo}</h3>
        {acao?.aoClicar && <button type="button" className="c5-amb-link" onClick={acao.aoClicar}>{acao.texto}</button>}
      </div>
      {children}
    </section>
  )
}

/** O raciocínio: três posições à vista, o fundo desliza até a escolhida. */
function Segmentado<T extends string>({ rotulo, opcoes, atual, aoEscolher }: { rotulo: string; opcoes: Array<{ valor: T; nome: string }>; atual: T; aoEscolher?: (v: T) => void }) {
  const i = Math.max(0, opcoes.findIndex((o) => o.valor === atual))
  return (
    <div className="c5-amb-seg" role="radiogroup" aria-label={rotulo} style={{ '--n': opcoes.length, '--i': i } as CSSProperties}>
      <span className="c5-amb-seg-fundo" aria-hidden />
      {opcoes.map((o) => (
        <button key={o.valor} type="button" role="radio" aria-checked={o.valor === atual} disabled={!aoEscolher} onClick={() => o.valor !== atual && aoEscolher?.(o.valor)}>{o.nome}</button>
      ))}
    </div>
  )
}

/** A autonomia: uma escala de quatro pontos, de Planejar a Automático; o traço cheio anda até o ponto escolhido. */
function Regua<T extends string>({ rotulo, opcoes, atual, aoEscolher }: { rotulo: string; opcoes: Array<{ valor: T; nome: string }>; atual: T; aoEscolher?: (v: T) => void }) {
  const i = Math.max(0, opcoes.findIndex((o) => o.valor === atual))
  const ultimo = Math.max(1, opcoes.length - 1)
  return (
    <div className="c5-amb-regua" role="radiogroup" aria-label={rotulo} style={{ '--p': i / ultimo } as CSSProperties}>
      <div className="c5-amb-trilho" aria-hidden><span /></div>
      <div className="c5-amb-pontos">
        {opcoes.map((o, k) => (
          <button key={o.valor} type="button" role="radio" aria-checked={o.valor === atual} aria-label={CURTO_DO_MODO[o.valor] ?? o.nome} title={CURTO_DO_MODO[o.valor] ?? o.nome}
            disabled={!aoEscolher} className={cn(k <= i && 'c5-amb-cheio')} onClick={() => o.valor !== atual && aoEscolher?.(o.valor)}>
            <span className="c5-amb-ponto" aria-hidden />
          </button>
        ))}
      </div>
      <div className="c5-amb-pontas" aria-hidden><span>menos</span><span>mais</span></div>
    </div>
  )
}

/** O que os pedidos desta conversa leram, gravaram e geraram. */
function resumoDaConversa(estado: EstadoDaConversa) {
  const sites = new Map<string, { paginas: Set<string>; seq: number }>()
  const guias = new Set<string>()
  const memorias: Array<{ chave: string; texto: string }> = []
  const antigas = new Map<string, string>()
  const anexos: string[] = []
  const gerados: string[] = []
  let continuou = 0
  let ultimoAgente: string | null = null
  for (const t of estado.turnos) {
    if (t.agente) ultimoAgente = t.agente
    for (const a of t.anexos ?? []) anexos.push(a.nome)
    for (const a of t.arquivos ?? []) gerados.push(a.nome)
    if (t.ponto) continuou++
    for (const m of t.memorias ?? []) memorias.push({ chave: `${t.seq}:${m.id}:${m.acao}`, texto: `${ACAO_NA_MEMORIA[m.acao] ?? 'Mexeu'}: ${m.titulo}` })
    for (const c of t.conversasAntigas ?? []) antigas.set(c.conversaId, c.titulo ?? 'Conversa sem título')
    for (const x of t.itens) if (x.tipo === 'etapa' && x.icone === 'guia') guias.add(x.texto.replace(/^Leu (o |as |a |os )?/, ''))
    for (const e of t.web?.etapas ?? []) {
      const visitar = (dominio: string, url?: string) => {
        const s = sites.get(dominio) ?? { paginas: new Set<string>(), seq: t.seq }
        if (url) s.paginas.add(url)
        s.seq = t.seq
        sites.set(dominio, s)
      }
      if (e.tipo === 'pesquisa') e.paginas.filter((p) => p.lida).forEach((p) => visitar(p.dominio, p.url))
      else if (e.tipo === 'mapa') { visitar(e.dominio); e.paginas.forEach((p) => visitar(e.dominio, p.url)) }
      else if (e.tipo === 'visual') visitar(e.dominio)
    }
  }
  for (const d of estado.documentos ?? []) gerados.push(d.titulo || 'Documento')
  return { sites, guias: [...guias], memorias, antigas: [...antigas], anexos, gerados, continuou, ultimoAgente }
}

/** Até três itens de uma memória, com o selo de quem não coube no começo da conversa. */
function Itens({ itens, fora }: { itens: ItemDeMemoria[]; fora: ReadonlySet<string> }) {
  if (!itens.length) return <p className="c5-amb-nada">Nada guardado ainda.</p>
  return (
    <ul className="c5-amb-itens">
      {itens.slice(0, MAX_ITENS).map((i) => (
        <li key={i.id} className={cn(fora.has(i.id) && 'c5-amb-fora')}><bdi>{i.titulo}</bdi>{fora.has(i.id) && <span className="c5-amb-selo" title="Não coube no começo desta conversa">não coube</span>}</li>
      ))}
      {itens.length > MAX_ITENS && <li className="c5-amb-mais">e mais {itens.length - MAX_ITENS}</li>}
    </ul>
  )
}

export function PainelDeAmbiente({ estado, nivel, modo, franquia, paraVoce = 0, aoAjustar, aoAbrirConfiguracoes, aoAbrirAtividade, aoAbrirConversa, aoFechar, flutuante, cheia, aoLarguraTotal }: {
  estado: EstadoDaConversa
  nivel: NivelDaConversa
  modo: ModoDaConversa
  franquia: EstadoDaFranquia | null
  paraVoce?: number
  /** Muda o raciocínio ou a autonomia da conversa (o mesmo que os seletores da caixa de pedido). */
  aoAjustar?: (c: { nivel?: NivelDaConversa; modo?: ModoDaConversa }) => void
  aoAbrirConfiguracoes?: (secao?: SecaoDasConfiguracoes) => void
  /** Abre a atividade do pedido em que o site foi lido. */
  aoAbrirAtividade?: (seq: number) => void
  aoAbrirConversa?: (id: string) => void
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
}) {
  const [memoria, setMemoria] = useState<MemoriaDoCopiloto | null>(null)
  const [perfil, setPerfil] = useState<PerfilDoCopiloto | null>(null)
  const [regras, setRegras] = useState<RegrasDaEmpresa | null>(null)
  const [esperando, setEsperando] = useState<ResumoDaConversa[] | null>(null)
  const [listaDeEspera, setListaDeEspera] = useState(false)
  const modos = useModos(true)
  useEffect(() => {
    // Lê uma vez ao abrir. Resposta torta ou que falhou só deixa o bloco de fora: nunca derruba a tela.
    let vivo = true
    copilotoApi.memoria().then((m) => { if (vivo && Array.isArray(m?.empresa) && Array.isArray(m?.pessoa)) setMemoria({ ...m, foraDoBloco: Array.isArray(m.foraDoBloco) ? m.foraDoBloco : [] }) }, () => undefined)
    copilotoApi.preferencias().then((p) => { if (vivo && p && typeof p === 'object') setPerfil(p) }, () => undefined)
    regrasDaEmpresaApi.ler().then((r) => { if (vivo && Array.isArray(r?.semDisparo)) setRegras(r) }, () => undefined)
    if (paraVoce > 0) copilotoApi.esperando().then((l) => { if (vivo && Array.isArray(l)) setEsperando(l) }, () => undefined)
    return () => { vivo = false }
  }, [paraVoce])
  const r = useMemo(() => resumoDaConversa(estado), [estado])
  const config = (secao?: SecaoDasConfiguracoes) => (aoAbrirConfiguracoes ? () => aoAbrirConfiguracoes(secao) : undefined)
  const nivelAtual = NIVEIS.find((n) => n.valor === nivel) ?? NIVEIS[0]
  const usado = nivel === 'auto' && r.ultimoAgente ? NIVEL_USADO[r.ultimoAgente] : undefined
  const opcoesDeModo = modos.length ? modos : MODOS
  const modoAtual = opcoesDeModo.find((m) => m.valor === modo)
  const ativos = (lista: ItemDeMemoria[]) => lista.filter((i) => i.estado === 'ativa')
  const fora = new Set(memoria?.foraDoBloco ?? [])
  const travas = regras ? regras.semDisparo.length + (typeof regras.descontoMaximoPct === 'number' ? 1 : 0) : 0
  const sites = [...r.sites.entries()].sort((a, b) => b[1].seq - a[1].seq)
  const quantos = esperando?.length ?? paraVoce
  const sobre = typeof perfil?.sobre === 'string' ? perfil.sobre.trim() : ''
  const resumoDasInstrucoes = [
    perfil && TAMANHO[perfil.tamanho] ? `${TAMANHO[perfil.tamanho]}, ${VISUAL[perfil.visual] ?? perfil.visual}` : null,
    travas ? plural(travas, 'trava da empresa', 'travas da empresa') : null,
    r.guias.length ? `guias: ${r.guias.slice(0, 3).join(', ')}` : null,
  ].filter(Boolean).join(' · ')
  const chips = [...r.gerados.map((nome) => ({ nome, Icone: FileText })), ...r.anexos.map((nome) => ({ nome, Icone: Paperclip }))]
  // Uma conversa esperando: a faixa leva direto a ela; mais de uma: abre a lista ali mesmo.
  const abrirEspera = () => (esperando?.length === 1 ? aoAbrirConversa?.(esperando[0].id) : setListaDeEspera(!listaDeEspera))

  return (
    <MolduraDaFolha rotulo="O que está valendo nesta conversa" glifo="config" titulo="Ambiente" subtitulo={estado.encerrada ? 'Conversa encerrada' : ''} rotuloFechar="Fechar" aoFechar={aoFechar}
      acoes={null} flutuante={flutuante} cheia={cheia} aoLarguraTotal={aoLarguraTotal} estreita="copiloto:largura-do-ambiente">
      <div className="c5-amb">
        {quantos > 0 && (
          <div className="c5-amb-espera">
            <button type="button" className="c5-amb-faixa" onClick={abrirEspera} aria-expanded={esperando && esperando.length > 1 ? listaDeEspera : undefined}>
              <Clock3 size={15} strokeWidth={1.6} aria-hidden />
              <span>{quantos === 1 ? '1 conversa espera você' : `${quantos} conversas esperam você`}</span>
              <ChevronRight size={15} strokeWidth={1.6} className="c5-amb-seta" aria-hidden />
            </button>
            {listaDeEspera && esperando && (
              <ul className="c5-amb-itens c5-amb-lista-espera">
                {esperando.map((c) => <li key={c.id}><button type="button" className="c5-amb-link" onClick={() => aoAbrirConversa?.(c.id)}><bdi>{c.titulo || 'Conversa sem título'}</bdi></button></li>)}
              </ul>
            )}
          </div>
        )}

        <Bloco rotulo="Raciocínio">
          <Segmentado rotulo="Raciocínio" opcoes={NIVEIS} atual={nivel} aoEscolher={aoAjustar ? (v) => aoAjustar({ nivel: v }) : undefined} />
          <p className="c5-amb-dica">{nivelAtual.resultado}{usado ? ` · o último pedido usou o ${usado}` : ''}</p>
        </Bloco>

        <Bloco rotulo="Autonomia">
          <Regua rotulo="Autonomia" opcoes={opcoesDeModo} atual={modo} aoEscolher={aoAjustar ? (v) => aoAjustar({ modo: v }) : undefined} />
          {modoAtual && <p className="c5-amb-dica"><b>{CURTO_DO_MODO[modoAtual.valor] ?? modoAtual.nome}</b> · {modoAtual.resultado}</p>}
          {estado.contaminada && <p className="c5-amb-aviso"><Lock size={13} strokeWidth={1.6} aria-hidden />Leu {oQueLiDeFora(estado.leuDeFora ?? [])}: mudanças de risco alto esperam você.</p>}
        </Bloco>

        {franquia && Number.isFinite(franquia.usadoPct) && (
          <section className="c5-amb-bloco" aria-label="Franquia do mês">
            <button type="button" className="c5-amb-franquia" onClick={config('uso')} disabled={!aoAbrirConfiguracoes}>
              <span className="c5-amb-cab"><h3>Franquia do mês</h3><b>{pct(franquia.usadoPct)}</b></span>
              <span className="c5-amb-barra" aria-hidden><span style={{ width: `${Math.min(100, Math.max(0, franquia.usadoPct))}%` }} /></span>
            </button>
          </section>
        )}

        {memoria && (
          <Bloco rotulo="Memória da empresa" acao={{ texto: 'Ver tudo', aoClicar: config('memoria') }}>
            <Itens itens={ativos(memoria.empresa)} fora={fora} />
            <h4 className="c5-amb-sub">Sua</h4>
            <Itens itens={ativos(memoria.pessoa)} fora={fora} />
            {r.memorias.length > 0 && (
              <>
                <h4 className="c5-amb-sub">Nesta conversa</h4>
                <ul className="c5-amb-itens">{r.memorias.slice(-MAX_ITENS).map((m) => <li key={m.chave}><bdi>{m.texto}</bdi></li>)}</ul>
              </>
            )}
            {r.antigas.length > 0 && (
              <>
                <h4 className="c5-amb-sub">Conversas anteriores lidas</h4>
                <ul className="c5-amb-itens">{r.antigas.slice(0, MAX_ITENS).map(([id, titulo]) => <li key={id}><button type="button" className="c5-amb-link" onClick={() => aoAbrirConversa?.(id)}><bdi>{titulo}</bdi></button></li>)}</ul>
              </>
            )}
          </Bloco>
        )}

        {(sobre || resumoDasInstrucoes) && (
          <Bloco rotulo="Sobre você" acao={{ texto: sobre ? 'Editar' : 'Escrever', aoClicar: config('personalizacao') }}>
            {sobre ? <p className="c5-amb-texto"><bdi>{sobre}</bdi></p> : <p className="c5-amb-nada">Conte o que o Copiloto deve saber sobre você.</p>}
            {resumoDasInstrucoes && <p className="c5-amb-dica">{resumoDasInstrucoes}</p>}
          </Bloco>
        )}

        {(sites.length > 0 || chips.length > 0) && (
          <Bloco rotulo="Fontes desta conversa">
            {sites.length > 0 && (
              <ul className="c5-amb-sites">
                {sites.slice(0, MAX_SITES).map(([dominio, s]) => (
                  <li key={dominio}>
                    <button type="button" onClick={() => aoAbrirAtividade?.(s.seq)} disabled={!aoAbrirAtividade} aria-label={`${dominio}: ver na atividade`}>
                      <IconeDoSite dominio={dominio} />
                      <bdi>{dominio}</bdi>
                      <span className="c5-amb-num">{s.paginas.size ? plural(s.paginas.size, 'página', 'páginas') : 'aberto'}</span>
                    </button>
                  </li>
                ))}
                {sites.length > MAX_SITES && <li className="c5-amb-mais">e mais {plural(sites.length - MAX_SITES, 'site', 'sites')}</li>}
              </ul>
            )}
            {chips.length > 0 && (
              <ul className="c5-amb-chips">
                {chips.slice(0, MAX_CHIPS).map(({ nome, Icone }, k) => <li key={`${nome}:${k}`} title={nome}><Icone size={13} strokeWidth={1.6} aria-hidden /><bdi>{nome}</bdi></li>)}
                {chips.length > MAX_CHIPS && <li>+{chips.length - MAX_CHIPS}</li>}
              </ul>
            )}
          </Bloco>
        )}

        {r.continuou > 0 && <p className="c5-amb-rodape">Esta conversa continuou em sessão nova {plural(r.continuou, 'vez', 'vezes')}.</p>}
      </div>
    </MolduraDaFolha>
  )
}
