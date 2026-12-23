// ─── Cabeçalho da conversa (visual v5) ───────────────────────────────────────
//
// O título é um botão: abre as Recentes, Nova conversa, Renomear (o título vira campo no lugar),
// Fixar, Exportar, "Abrir na página do Copiloto" (no painel), Configurações e Apagar. À direita, o botão
// "Artefatos (n)" com a lista da conversa e os botões de quem usa (☰, nova, fechar…).

import { Globe } from 'lucide-react-original'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ResumoDaConversa } from './api'
import type { AcoesDaConversa } from './useAcoesDaConversa'
import { MenuC5 } from './Camada'
import { IconeC5, type NomeDoIcone } from './IconesDoCopiloto'
import { GLIFO_DO_TIPO } from './avisos'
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

export function Cabecalho({ cab, conversaId, titulo, versoesDaFamilia = 1, aoExportar, aoAbrirNavegador, aoAbrirAtividade, atividadeAberta = false, artefatos = [], artefatoAberto = null, aoAbrirArtefato }: {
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
  compacto?: boolean
  artefatos?: Array<{ chave: string; titulo: string; tipo: string; tipoBruto?: TipoDeArtefato; versoes: number }>
  artefatoAberto?: string | null
  aoAbrirArtefato?: (chave: string) => void
}) {
  const [aberto, setAberto] = useState(false)
  const [listaAberta, setListaAberta] = useState(false)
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
        {/* 18/12: os recursos ficam à vista no topo, sem depender da IA: artefatos, baixar a conversa e o navegador. */}
        {conversaId && artefatos.length === 0 && (
          <button type="button" className="c5-bt-art" title="Artefatos desta conversa (ainda nenhum)" aria-label="Artefatos desta conversa (ainda nenhum)" disabled>
            <IconeC5 nome="artefatos" tamanho={16} />
          </button>
        )}
        {artefatos.length > 0 && aoAbrirArtefato && (
          <>
            <button ref={refArt} type="button" className="c5-bt-art" aria-haspopup="menu" aria-expanded={listaAberta} title="Artefatos desta conversa" onClick={() => setListaAberta((a) => !a)}>
              <IconeC5 nome="artefatos" tamanho={16} /><span className="c5-rot">Artefatos</span><span className="c5-n c5-num">{artefatos.length}</span>
            </button>
            <MenuC5 aberto={listaAberta} aoFechar={() => setListaAberta(false)} ancora={refArt} lado="baixo" alinhar="direita" rotulo="Artefatos">
              <div className="c5-menu-rot">Nesta conversa</div>
              {artefatos.map((a) => (
                <button key={a.chave} type="button" className="c5-opcao" role="menuitemradio" aria-checked={a.chave === artefatoAberto} onClick={() => { setListaAberta(false); aoAbrirArtefato(a.chave) }}>
                  <span className="c5-ico"><IconeC5 nome={a.tipoBruto ? GLIFO_DO_TIPO[a.tipoBruto] : 'relatorio'} tamanho={20} /></span>
                  <span className="c5-txt"><span className="c5-nm" title={a.titulo}>{a.titulo}</span><span className="c5-ds">{a.tipo}{a.versoes > 1 ? ` · ${a.versoes} versões` : ''}</span></span>
                  <IconeC5 nome="check" className="c5-ok" />
                </button>
              ))}
            </MenuC5>
          </>
        )}
        {aoExportar && (
          <button type="button" className="c5-bt-art" title="Baixar a conversa (.md)" aria-label="Baixar a conversa" onClick={aoExportar}>
            <IconeC5 nome="baixar" tamanho={16} />
          </button>
        )}
        {aoAbrirAtividade && (
          <button type="button" className="c5-bt-art" title={atividadeAberta ? 'Fechar a atividade' : 'O que o Copiloto fez'} aria-label={atividadeAberta ? 'Fechar a atividade' : 'Abrir a atividade'} aria-pressed={atividadeAberta} onClick={aoAbrirAtividade}>
            <IconeC5 nome="atividade" tamanho={16} />
          </button>
        )}
        {aoAbrirNavegador && (
          <button type="button" className="c5-bt-art" title="Abrir o navegador" aria-label="Abrir o navegador" onClick={aoAbrirNavegador}>
            <Globe size={19} strokeWidth={1.6} aria-hidden />
          </button>
        )}
        {cab.fim}
      </div>
    </header>
  )
}
