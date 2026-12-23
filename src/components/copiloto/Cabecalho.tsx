// ─── Cabeçalho da conversa (visual v5) ───────────────────────────────────────
//
// O título é um botão: abre as Recentes, Nova conversa, Renomear (o título vira campo no lugar),
// Fixar, Exportar, "Abrir na página do Copiloto" (no painel), Configurações e Apagar. À direita, o botão
// "Artefatos (n)" com a lista da conversa e os botões de quem usa (☰, nova, fechar…).

import { Check, Globe, Layers } from 'lucide-react-original'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import type { ResumoDaConversa } from './api'
import type { AcoesDaConversa } from './useAcoesDaConversa'
import { MenuC5 } from './Camada'
import { IconeC5, type NomeDoIcone } from './IconesDoCopiloto'
import { GLIFO_DO_TIPO } from './avisos'
import { IconeDoSite } from './PainelDeAtividade'
import type { TipoDeArtefato } from './leitorDeArtefatos'

export interface CabecalhoDaConversa {
  recentes: ResumoDaConversa[] | null
  aoEscolher: (id: string) => void
  aoNova: () => void
  aoAbrirRecentes?: () => void
  /** Antes do título (☰ no celular, a marca no painel). */
  inicio?: ReactNode
  /** Depois de tudo, à direita (botões do painel). */
  fim?: ReactNode
  paginaHref?: string
  aoIrParaPagina?: () => void
  acoes?: AcoesDaConversa
  aoAbrirConfiguracoes?: () => void
}

function Item({ icone, nome, onClick, perigo, extra }: { icone: NomeDoIcone; nome: string; onClick: () => void; perigo?: boolean; extra?: ReactNode }) {
  return (
    <button type="button" className={`c5-opcao c5-uma${perigo ? ' c5-perigo' : ''}`} role="menuitem" onClick={onClick}>
      <span className="c5-ico"><IconeC5 nome={icone} tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">{nome}</span></span>{extra}
    </button>
  )
}

/** Uma linha do menu dos bastidores: ícone, nome, o detalhe à direita e a tecla; a aberta fica com o fundo marcado. */
function OpcaoDosBastidores({ icone, nome, detalhe, tecla, marcada, desligada, expandida, aoClicar }: {
  icone: ReactNode; nome: string; detalhe?: string; tecla?: string; marcada?: boolean; desligada?: boolean; expandida?: boolean; aoClicar: () => void
}) {
  return (
    <button type="button" className={cn('c5-bast-op', marcada && 'c5-bast-marcada')} role={marcada === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={marcada === undefined ? undefined : marcada}
      aria-expanded={expandida} disabled={desligada} onClick={aoClicar}>
      <span className="c5-bast-ico">{icone}</span>
      <span className="c5-bast-nm">{nome}</span>
      {detalhe && <span className="c5-bast-ds">{detalhe}</span>}
      {tecla && <kbd className="c5-bast-tecla" aria-hidden>{tecla}</kbd>}
    </button>
  )
}

type LadoDaCapsula = { tipo: 'vivo' | 'aviso'; texto: string; dominio?: string; aoClicar: () => void }

/** A dica dos bastidores aparece uma vez por navegador, depois do primeiro pedido pronto. */
const CHAVE_DA_DICA = 'copiloto:dica-dos-bastidores'

export function Cabecalho({ cab, conversaId, titulo, versoesDaFamilia = 1, aoExportar, aoAbrirNavegador, aoAbrirAtividade, atividadeAberta = false, aoAbrirAmbiente, ambienteAberto = false, navegadorAberto = false, atividadeViva = false, aoVivo = null, ambienteNovo = false, avisoDoAmbiente = null, dicaDosBastidores = false, artefatos = [], artefatoAberto = null, aoAbrirArtefato }: {
  cab: CabecalhoDaConversa
  conversaId: string | null
  titulo: string | null
  agente: string | null
  /** Quantas versões a conversa aberta tem (a lista só traz a mais recente da família): apagar leva todas. */
  versoesDaFamilia?: number
  aoExportar?: () => void
  /** O botão do navegador no topo (18/12): abre o painel com a barra de endereço, sem a IA. */
  aoAbrirNavegador?: () => void
  /** O botão da atividade no topo (23/12): abre e fecha o painel do último pedido. */
  aoAbrirAtividade?: () => void
  atividadeAberta?: boolean
  /** O painel de ambiente (v1, 23/12): o que está valendo nesta conversa. */
  aoAbrirAmbiente?: () => void
  ambienteAberto?: boolean
  navegadorAberto?: boolean
  /** Há um pedido em andamento: a atividade diz "ao vivo" no menu dos bastidores. */
  atividadeViva?: boolean
  /** O que ele está fazendo agora: a pílula ao lado do botão, e o clique abre o painel daquilo. */
  aoVivo?: { texto: string; dominio?: string; aoAbrir: () => void } | null
  /** O ambiente mudou e a pessoa ainda não viu: o ponto no botão e "novo" no menu. */
  ambienteNovo?: boolean
  /** O aviso curto do que mudou no ambiente (some sozinho). */
  avisoDoAmbiente?: string | null
  /** A conversa já tem um pedido pronto: a dica da primeira vez pode aparecer. */
  dicaDosBastidores?: boolean
  compacto?: boolean
  artefatos?: Array<{ chave: string; titulo: string; tipo: string; tipoBruto?: TipoDeArtefato; versoes: number }>
  artefatoAberto?: string | null
  aoAbrirArtefato?: (chave: string) => void
}) {
  const [aberto, setAberto] = useState(false)
  const [listaAberta, setListaAberta] = useState(false)
  const [listaDeArtefatos, setListaDeArtefatos] = useState(false)
  const [dicaVista, setDicaVista] = useState(() => { try { return localStorage.getItem(CHAVE_DA_DICA) === '1' } catch { return true } })
  // O lado aberto da cápsula: o que acontece agora vem antes do aviso do ambiente. O último fica guardado enquanto ela fecha.
  const lado: LadoDaCapsula | null = aoVivo ? { tipo: 'vivo', texto: aoVivo.texto, dominio: aoVivo.dominio, aoClicar: aoVivo.aoAbrir }
    : avisoDoAmbiente && aoAbrirAmbiente ? { tipo: 'aviso', texto: avisoDoAmbiente, aoClicar: aoAbrirAmbiente } : null
  const [ladoVisto, setLadoVisto] = useState<LadoDaCapsula | null>(lado)
  useEffect(() => {
    if (lado) { setLadoVisto(lado); return }
    const t = window.setTimeout(() => setLadoVisto(null), 420)
    return () => window.clearTimeout(t)
  }, [lado?.tipo, lado?.texto, lado?.dominio])
  const verDica = () => { setDicaVista(true); try { localStorage.setItem(CHAVE_DA_DICA, '1') } catch { /* só não guarda */ } }
  // Com o menu dos bastidores aberto, A, E e N abrem a atividade, o ambiente e o navegador.
  useEffect(() => {
    if (!listaAberta) { setListaDeArtefatos(false); return }
    const tecla = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const acao = { a: aoAbrirAtividade, e: aoAbrirAmbiente, n: aoAbrirNavegador }[e.key.toLowerCase()]
      if (!acao) return
      e.preventDefault()
      setListaAberta(false)
      acao()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [listaAberta, aoAbrirAtividade, aoAbrirAmbiente, aoAbrirNavegador])
  const refTitulo = useRef<HTMLButtonElement>(null)
  const refArt = useRef<HTMLButtonElement>(null)
  const navegar = useNavigate()
  const recentes = (cab.recentes ?? []).slice(0, 6)
  const fechar = () => setAberto(false)
  const fixada = Boolean(cab.recentes?.find((c) => c.id === conversaId)?.fixada)
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState('')
  const campo = useRef<HTMLInputElement>(null)
  useEffect(() => { if (editando) campo.current?.select() }, [editando])
  const salvar = () => {
    setEditando(false)
    if (conversaId && cab.acoes && rascunho.trim() && rascunho.trim() !== (titulo ?? '')) void cab.acoes.renomear(conversaId, rascunho)
  }

  return (
    <header className="c5-cab">
      {cab.inicio}
      {editando ? (
        <input
          ref={campo}
          className="c5-titulo-input"
          aria-label="Nome da conversa"
          value={rascunho}
          maxLength={120}
          onChange={(e) => setRascunho(e.target.value)}
          onBlur={salvar}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); salvar() }
            if (e.key === 'Escape') { e.preventDefault(); setEditando(false) }
          }}
        />
      ) : (
        <button ref={refTitulo} type="button" className={conversaId ? 'c5-titulo' : 'c5-titulo c5-sem-conversa'} title={titulo ?? undefined} aria-haspopup="menu" aria-expanded={aberto} onClick={() => { if (!aberto) cab.aoAbrirRecentes?.(); setAberto((a) => !a) }}>
          {fixada && <IconeC5 nome="fixar" tamanho={14} />}
          <span className="c5-t">{titulo ?? 'Nova conversa'}</span>
          <IconeC5 nome="chev" tamanho={14} />
        </button>
      )}
      <MenuC5 aberto={aberto} aoFechar={fechar} ancora={refTitulo} lado="baixo" largura={260} rotulo="Conversa">
        {recentes.length > 0 && (
          <>
            <div className="c5-menu-rot">Recentes</div>
            {recentes.map((c) => (
              <button key={c.id} type="button" className="c5-opcao c5-uma" role="menuitemradio" aria-checked={c.id === conversaId} onClick={() => { fechar(); if (c.id !== conversaId) cab.aoEscolher(c.id) }}>
                <span className="c5-txt"><span className="c5-nm" title={c.titulo ?? undefined} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.titulo ?? 'Conversa sem pedido'}</span></span>
                <IconeC5 nome="check" className="c5-ok" />
              </button>
            ))}
            <div className="c5-sep" />
          </>
        )}
        <Item icone="nova" nome="Nova conversa" onClick={() => { fechar(); cab.aoNova() }} />
        {conversaId && cab.acoes && (
          <>
            <Item icone="config" nome="Renomear" onClick={() => { fechar(); setRascunho(titulo ?? ''); setEditando(true) }} />
            <Item icone="fixar" nome={fixada ? 'Desafixar' : 'Fixar'} onClick={() => { fechar(); void cab.acoes!.fixar(conversaId, !fixada) }} />
          </>
        )}
        {aoExportar && <Item icone="baixar" nome="Exportar (.md)" onClick={() => { fechar(); aoExportar() }} />}
        {cab.paginaHref && <Item icone="expandir" nome="Abrir na página do Copiloto" onClick={() => { fechar(); cab.aoIrParaPagina?.(); navegar(cab.paginaHref!) }} />}
        {cab.aoAbrirConfiguracoes && <Item icone="config" nome="Configurações do Copiloto" onClick={() => { fechar(); cab.aoAbrirConfiguracoes!() }} />}
        {conversaId && cab.acoes && (
          <>
            <div className="c5-sep" />
            <Item icone="fechar" nome="Apagar conversa" perigo onClick={() => { fechar(); const r = cab.recentes?.find((c) => c.id === conversaId); cab.acoes!.pedirApagar(conversaId, titulo, Math.max(versoesDaFamilia, r?.versoes ?? 1), r?.esperando) }} />
          </>
        )}
      </MenuC5>
      <div className="c5-dir">
        {/* 23/12: os bastidores num botão só (só o ícone, decisão do João): atividade, ambiente, navegador, os artefatos
            da conversa e baixar. Eram cinco ícones lado a lado ocupando o topo. O ponto diz que há um painel aberto. */}
        {(aoAbrirAtividade || aoAbrirAmbiente || aoAbrirNavegador || artefatos.length > 0 || aoExportar) && (
          <>
            {/* 23/12: um elemento só. Parado, é o botão do ícone; com algo acontecendo, a mesma cápsula se abre para a
                esquerda com o que é (o texto abre o painel daquilo; o ícone, o menu). O último conteúdo fica enquanto ela fecha. */}
            <span className="c5-bast-ancora">
            <span className={cn('c5-bast-capsula', lado && 'c5-bast-aberta')}>
              <span className="c5-bast-lado" aria-hidden={!lado}>
                <span className="c5-bast-lado-in">
                  {ladoVisto && (
                    <button type="button" className="c5-bast-status" onClick={ladoVisto.aoClicar} title={ladoVisto.texto} tabIndex={lado ? 0 : -1}
                      aria-label={`${ladoVisto.texto}: abrir`} role={ladoVisto.tipo === 'aviso' ? 'status' : undefined}>
                      {ladoVisto.tipo === 'vivo' ? <span className="c5-bast-pulso" aria-hidden /> : <Check size={14} strokeWidth={1.8} className="c5-bast-ok" aria-hidden />}
                      {ladoVisto.dominio && <IconeDoSite dominio={ladoVisto.dominio} />}
                      <span className="c5-bast-status-txt">{ladoVisto.texto}</span>
                    </button>
                  )}
                  <span className="c5-bast-traco" aria-hidden />
                </span>
              </span>
              <button ref={refArt} type="button" className="c5-bt-art c5-bastidores" aria-haspopup="menu" aria-expanded={listaAberta} aria-label="Bastidores da conversa" title="Bastidores da conversa" onClick={() => setListaAberta((a) => !a)}>
                <Layers size={17} strokeWidth={1.6} aria-hidden />
                {ambienteNovo ? <span className="c5-bastidores-ponto c5-novo" aria-hidden /> : (atividadeAberta || ambienteAberto || navegadorAberto || artefatoAberto) && <span className="c5-bastidores-ponto" aria-hidden />}
              </button>
            </span>
            {dicaDosBastidores && !dicaVista && !listaAberta && (
              <span className="c5-bast-dica" role="note">
                Aqui ficam os bastidores: o que o Copiloto fez, o que está valendo e o que ele vê na internet.
                <button type="button" onClick={verDica}>Entendi</button>
              </span>
            )}
            </span>
            <MenuC5 aberto={listaAberta} aoFechar={() => setListaAberta(false)} ancora={refArt} lado="baixo" alinhar="direita" largura={264} rotulo="Bastidores da conversa" className="c5-bast">
              {aoAbrirAtividade && (
                <OpcaoDosBastidores icone={<IconeC5 nome="atividade" tamanho={16} />} nome="Atividade" detalhe={atividadeViva ? 'ao vivo' : undefined} tecla="A" marcada={atividadeAberta} aoClicar={() => { setListaAberta(false); aoAbrirAtividade() }} />
              )}
              {aoAbrirAmbiente && (
                <OpcaoDosBastidores icone={<Layers size={16} strokeWidth={1.6} aria-hidden />} nome="Ambiente" detalhe={ambienteNovo ? 'novo' : undefined} tecla="E" marcada={ambienteAberto} aoClicar={() => { setListaAberta(false); aoAbrirAmbiente() }} />
              )}
              {aoAbrirNavegador && (
                <OpcaoDosBastidores icone={<Globe size={16} strokeWidth={1.6} aria-hidden />} nome="Navegador" tecla="N" marcada={navegadorAberto} aoClicar={() => { setListaAberta(false); aoAbrirNavegador() }} />
              )}
              {conversaId && (
                <OpcaoDosBastidores icone={<IconeC5 nome="artefatos" tamanho={16} />} nome="Artefatos" detalhe={artefatos.length ? String(artefatos.length) : 'nenhum'} marcada={Boolean(artefatoAberto)}
                  desligada={!artefatos.length || !aoAbrirArtefato} expandida={artefatos.length ? listaDeArtefatos : undefined} aoClicar={() => setListaDeArtefatos((x) => !x)} />
              )}
              {listaDeArtefatos && aoAbrirArtefato && artefatos.map((a) => (
                <button key={a.chave} type="button" className="c5-bast-sub" role="menuitemradio" aria-checked={a.chave === artefatoAberto} title={a.titulo} onClick={() => { setListaAberta(false); aoAbrirArtefato(a.chave) }}>
                  <span className="c5-bast-nm">{a.titulo}</span><span className="c5-bast-ds">{a.tipo}</span>
                </button>
              ))}
              {aoExportar && (
                <>
                  <div className="c5-bast-sep" role="separator" />
                  <OpcaoDosBastidores icone={<IconeC5 nome="baixar" tamanho={16} />} nome="Baixar a conversa" aoClicar={() => { setListaAberta(false); aoExportar() }} />
                </>
              )}
            </MenuC5>
          </>
        )}
        {cab.fim}
      </div>
    </header>
  )
}
