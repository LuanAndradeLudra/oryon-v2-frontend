import { ouvirEntrada } from './entradaNavegador'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Compass, ExternalLink, Globe, LoaderCircle, MessageSquarePlus, X } from 'lucide-react-original'
import { copilotoApi, type GuiasDoNavegador } from './api'
import { MolduraDaFolha } from './Artefatos'
import type { QuadroDoNavegador } from './fluxoNavegador'
import { criarCanal } from './canalNavegador'
import { modoDaTela, TelaDoNavegador, type ElementoDaTela } from './TelaDoNavegador'
import { useTamanhoDoNavegador } from './useTamanhoDoNavegador'
import './navegador.css'

// O navegador do Copiloto é uma janela para assistir (20/12): a pessoa lê (rola), alterna as guias que o Copiloto
// abriu, abre a página no navegador dela ou a põe no pedido. Clicar, digitar e navegar ficam com o Copiloto.

const vazio: GuiasDoNavegador = { ativa: 0, voltar: false, avancar: false, guias: [] }
const site = (url: string) => { try { return new URL(url).hostname } catch { return '' } }
/** Só endereços http(s) saem da janela (para o navegador da pessoa ou para o pedido). */
export const enderecoWeb = (url: string) => { try { return /^https?:$/.test(new URL(url).protocol) ? url : '' } catch { return '' } }
/** O rascunho que "Usar esta página no pedido" põe na caixa. */
export const pedidoDaPagina = (titulo: string, url: string) => `Analise esta página: ${titulo ? titulo + ' — ' : ''}${url}`

export function Navegador({ conversaId, quadro, ocupado, legenda, aoFechar, aoUsarNoPedido, flutuante, cheia, aoLarguraTotal, acoes = null, children }: {
  conversaId?: string | null
  quadro: QuadroDoNavegador | null
  ocupado?: boolean
  legenda?: string | null
  aoFechar: () => void
  /** Põe o texto na caixa de pedido (sem enviar) e dá foco nela. */
  aoUsarNoPedido?: (texto: string) => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
  /** No topo, antes de "Fechar" (voltar à atividade). */
  acoes?: ReactNode
  children: ReactNode
}) {
  const [estado, setEstado] = useState(vazio)
  const [carregando, carregar] = useState(false)
  const [erro, avisar] = useState('')
  const area = useRef<HTMLDivElement>(null)
  const atual = useRef<HTMLButtonElement>(null)
  const ordem = useRef(0)
  const indicador = useRef<HTMLSpanElement>(null)
  const trabalhando = !!ocupado
  const semEdicao = useRef<(() => void) | null>(null)
  const tela = useRef<ElementoDaTela>(null)
  const modo = modoDaTela(quadro)
  const canal = useRef<ReturnType<typeof criarCanal> | null>(null)
  useEffect(() => {
    if (!conversaId) return
    const c = canal.current = criarCanal(conversaId)
    return () => { c.fechar(); canal.current = null }
  }, [conversaId])
  const guias = estado.guias
  const ativa = guias.find((g) => g.id === estado.ativa) ?? guias[0]
  const url = quadro?.endereco ?? ''
  const endereco = site(url) ? url : ativa && site(ativa.endereco) ? ativa.endereco : ''
  const web = enderecoWeb(endereco)
  const titulo = (ativa?.titulo ?? '').trim() || quadro?.dominio || site(endereco)
  const bloqueado = !conversaId || trabalhando || carregando
  // Rolar para ler: com a página na tela e o Copiloto parado (rolar durante o trabalho dele atrapalharia a leitura dele).
  const podeRolar = !bloqueado && !!estado.ativa && !!quadro?.dominio

  useEffect(() => {
    if (!conversaId || carregando) return
    const n = ++ordem.current
    let vivo = true
    void copilotoApi.controlarNavegador(conversaId, 'estado').then((r) => {
      if (vivo && n === ordem.current && r?.guias) setEstado(r)
    }, () => undefined)
    return () => { vivo = false }
  }, [conversaId, url, carregando, trabalhando])
  useEffect(() => {
    atual.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [estado.ativa])

  useTamanhoDoNavegador({ area, canal, finalizar: semEdicao, conversaId, guia: estado.ativa, zoom: 100, trabalhando })

  // Alternar a guia que a janela mostra (as guias são as que o Copiloto abriu).
  const ativar = async (guia: number) => {
    if (!conversaId || bloqueado) return
    const n = ++ordem.current
    carregar(true)
    avisar('')
    try {
      const resposta = await copilotoApi.controlarNavegador(conversaId, 'ativar', { guia })
      if (n === ordem.current && resposta?.guias) setEstado(resposta)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível trocar de guia. Tente novamente.')
    } finally { if (ordem.current === n) carregar(false) }
  }
  useLayoutEffect(() => {
    const el = area.current
    const c = canal.current
    const alvo = tela.current
    if (!el || !c || !alvo || !podeRolar) return
    return ouvirEntrada(el, alvo, c, estado.ativa)
  }, [estado.ativa, podeRolar, conversaId, modo])

  const botao = (nome: string, icone: ReactNode, acao: () => void, desativado = false) => (
    <button className="nv-bt" type="button" title={nome} aria-label={nome} onClick={acao} disabled={desativado}>{icone}</button>
  )
  const abas = guias.length > 0 && <div role="tablist" aria-label="Guias do navegador" className="nv-guias">
    {guias.map((g, i) => {
      const selecionada = g.id === ativa?.id
      const nome = g.titulo || site(g.endereco) || (selecionada && quadro?.dominio) || 'Guia'
      return <div key={g.id} className="nv-guia" data-ativa={selecionada}>
        <button type="button" ref={selecionada ? atual : null} role="tab" aria-selected={selecionada} title={nome} disabled={bloqueado && !selecionada}
          onClick={() => { if (!selecionada) void ativar(g.id) }}
          onKeyDown={(e) => {
            if (!['ArrowRight', 'ArrowLeft'].includes(e.key) || bloqueado) return
            e.preventDefault()
            const alvo = guias[(i + (e.key === 'ArrowRight' ? 1 : guias.length - 1)) % guias.length]
            void ativar(alvo.id).then(() => atual.current?.focus())
          }}>
          {selecionada && carregando ? <LoaderCircle className="nv-gira" /> : <Globe strokeWidth={1.6} />}
          <bdi>{nome}</bdi>
        </button>
      </div>
    })}
  </div>
  return <MolduraDaFolha rotulo="O que o Copiloto está vendo na internet" glifo="externo" titulo="Navegador ao vivo"
    subtitulo={quadro?.dominio ?? ''} guias={abas || null} acoes={acoes} rotuloFechar="Fechar" aoFechar={aoFechar}
    flutuante={flutuante} cheia={cheia} aoLarguraTotal={aoLarguraTotal}>
    <div className="nv">
      <div className="nv-ferramentas" role="toolbar" aria-label="Página">
        <div className="nv-end nv-end-so-leitura" title={endereco || undefined}>
          <Globe />
          {endereco ? <bdi dir="ltr" className="nv-endereco">{endereco}</bdi> : <span className="nv-endereco nv-sem-endereco">Nenhuma página aberta</span>}
        </div>
        {botao('Abrir no meu navegador', <ExternalLink />, () => { window.open(web, '_blank', 'noopener,noreferrer') }, !web)}
        <button type="button" className="nv-usar" title="Usar esta página no pedido" aria-label="Usar esta página no pedido" disabled={!web || !aoUsarNoPedido}
          onClick={() => aoUsarNoPedido?.(pedidoDaPagina(titulo, web))}>
          <MessageSquarePlus aria-hidden /><span>Usar no pedido</span>
        </button>
      </div>
      {carregando && <div className="nv-progresso" role="progressbar" aria-label="Carregando página" />}
      {erro && <div className="nv-erro" role="alert">{erro}{botao('Dispensar aviso', <X />, () => avisar(''))}</div>}
      <div ref={area} className="nv-area" tabIndex={podeRolar ? 0 : undefined}>
        {quadro?.dominio ? <div className="c5-nav-tela" data-rolar={podeRolar}>
          <TelaDoNavegador ref={tela} quadro={quadro} canal={canal} indicador={indicador} />
          <div className="nv-sobreposicao">{children}</div>
        </div> : <div className="nv-inicio">
          <div className="nv-astro"><Compass size={38} strokeWidth={1.45} /></div>
          <p className="nv-vazio">O Copiloto mostra aqui as páginas que abre. Para ele abrir uma página, cole o link no chat.</p>
        </div>}
      </div>
      <footer className="nv-rodape">
        {quadro?.dominio ? <span className="c5-navegador-end" data-endereco title={quadro.endereco}>
          <span className="c5-selo-externo">Site externo</span>
          <bdi className="c5-navegador-nome" dir="ltr"><span className="c5-navegador-antes">{quadro.antes}</span><strong>{quadro.dominio}</strong></bdi>
        </span> : <span className="nv-externo"><Globe size={14}/> Navegador do Copiloto</span>}
        <span ref={indicador} className="nv-status" aria-live="polite">{carregando ? 'Carregando…' : trabalhando ? legenda || 'Copiloto navegando' : quadro?.dominio ? 'Ao vivo' : ''}</span>
      </footer>
    </div>
  </MolduraDaFolha>
}
