// ─── O navegador do Copiloto, ao vivo (onda 5, §5.2) ─────────────────────────
//
// Quando o Copiloto abre uma página da internet para ler, a pessoa vê o quadro, o endereço e pode fechar a
// janela. O quadro chega do gateway só para a dona da conversa (um JPEG reduzido por segundo, sem gravar nada) e só
// existe enquanto há página aberta: a janela some sozinha quando os quadros param. "Fechar" fecha a janela, não o
// que o Copiloto está fazendo; quando a página fecha, a janela volta ao normal e a próxima página a abre de novo.
// M3 da auditoria ofensiva: o quadro é só uma imagem de uma página de fora, que pode imitar a Oryon ou um login. O
// domínio de verdade vem em destaque (o começo do nome não engana), com o selo "Site externo", e nada na imagem é
// clicável nem arrastável.

import { useEffect, useRef, useState } from 'react'
import { acompanharNavegador } from './api'
import type { EstadoDaConversa } from './estado'
import { limpo } from './fontes'
import { MolduraDaFolha } from './Artefatos'
import { IconeC5 } from './IconesDoCopiloto'

/** As ferramentas do Copiloto que abrem ou usam uma página (onda 5, §5.2). */
const FERRAMENTAS_DO_NAVEGADOR = new Set(['abrir_pagina', 'ler_pagina', 'clicar'])
/** Sem quadro por tanto tempo, a página fechou. */
export const SEM_QUADRO_MS = 6_000
/** O contexto do navegador fecha depois de 5 minutos parado: depois disso nem vale ficar esperando quadro. */
const PARADO_MS = 5 * 60_000
/** Um quadro reduzido é pequeno; maior que isto não é o que o gateway manda e não vai à tela. */
const MAIOR_QUADRO = 600_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

export interface QuadroDoNavegador {
  /** Pronto para `<img src>`: só JPEG em base64, nunca um endereço. */
  src: string
  /** O endereço da página, só o que cabe mostrar (sem caractere invisível). */
  endereco: string
  /** O nome do site partido em dois: o começo ("app.oryon.com.br.") e o domínio que manda nele ("entrar-agora.com"). */
  antes: string
  dominio: string
}

/** Os sufixos de dois níveis mais comuns: o domínio registrável fica com três partes ("clinica.com.br"). */
const SUFIXOS_DE_DOIS_NIVEIS = new Set([
  'com.br', 'gov.br', 'org.br', 'net.br', 'edu.br', 'art.br', 'med.br', 'adv.br', 'eng.br', 'ind.br', 'inf.br', 'blog.br', 'coop.br',
  'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'com.au', 'net.au', 'org.au', 'gov.au', 'com.ar', 'com.mx', 'com.pt', 'co.jp', 'co.nz', 'com.co',
])
/** Quanto do endereço é lido para achar o nome: o gateway manda até 500; o nome do site cabe sempre nisso. */
const ENDERECO_LIDO = 500

/**
 * O domínio que manda no nome (item 6 da revisão): as duas últimas partes, ou três quando as duas últimas são um
 * sufixo da lista ("clinica.com.br"). Fora da lista, nada de adivinhar: "app.oryon.com.br.ag" é de "br.ag".
 */
export function partesDoNome(endereco: string): { antes: string; dominio: string } {
  let host = ''
  try {
    host = new URL(endereco).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return { antes: '', dominio: '' }
  }
  const partes = host.split('.')
  const tres = partes.length >= 3 && SUFIXOS_DE_DOIS_NIVEIS.has(partes.slice(-2).join('.'))
  const dominio = partes.slice(tres ? -3 : -2).join('.')
  return { antes: host.slice(0, host.length - dominio.length), dominio }
}

/** O quadro como o gateway manda (`imagem` em base64 e o `endereco`); o que vier fora disso não vira imagem. */
export function lerQuadro(ev: Record<string, unknown>): QuadroDoNavegador | null {
  const { imagem, endereco } = ev
  if (typeof imagem !== 'string' || imagem.length === 0 || imagem.length > MAIOR_QUADRO || !BASE64.test(imagem)) return null
  // O nome sai do endereço inteiro, e não do cortado: o corte faria "….app.oryon.com.br.evil.com" parecer da Oryon.
  const inteiro = typeof endereco === 'string' ? limpo(endereco, ENDERECO_LIDO) : ''
  return { src: `data:image/jpeg;base64,${imagem}`, endereco: inteiro, ...partesDoNome(inteiro) }
}

/** A conversa usou o navegador no último pedido, e ele ainda está andando ou terminou há pouco. */
export function usouONavegadorAgora(e: EstadoDaConversa, agora = Date.now()): boolean {
  const t = e.turnos[e.turnos.length - 1]
  if (!t || e.encerrada) return false
  if (!t.itens.some((x) => x.tipo === 'etapa' && FERRAMENTAS_DO_NAVEGADOR.has(x.nome ?? ''))) return false
  return !t.fim || (t.fimEm !== null && agora - new Date(t.fimEm).getTime() < PARADO_MS)
}

/** O quadro mais novo, enquanto os quadros chegam e a pessoa não fechou a janela. */
export function useNavegadorAoVivo(conversaId: string | null, ativo: boolean) {
  const [quadro, setQuadro] = useState<QuadroDoNavegador | null>(null)
  const [fechado, setFechado] = useState(false)
  const ultimoQuadro = useRef(0)

  useEffect(() => {
    if (!conversaId || !ativo) return
    ultimoQuadro.current = 0
    const parar = acompanharNavegador(conversaId, (ev) => {
      if (ev.tipo !== 'quadro') return
      const q = lerQuadro(ev)
      if (!q) return
      // O primeiro quadro de uma navegação abre o painel sozinho, mesmo que a pessoa tenha fechado o da anterior.
      if (!ultimoQuadro.current) setFechado(false)
      ultimoQuadro.current = Date.now()
      setQuadro(q)
    })
    // Sem quadro novo por um tempo, a página fechou.
    const vigia = window.setInterval(() => {
      if (ultimoQuadro.current && Date.now() - ultimoQuadro.current > SEM_QUADRO_MS) { ultimoQuadro.current = 0; setQuadro(null); setFechado(false) }
    }, 1_000)
    return () => { parar(); window.clearInterval(vigia); setQuadro(null) }
  }, [conversaId, ativo])

  // `quadro`: o mais novo, enquanto a página está aberta (a linha na conversa); `aberto`: o painel lateral.
  return { quadro, aberto: Boolean(quadro) && !fechado, fechar: () => setFechado(true), abrir: () => setFechado(false) }
}

/**
 * O navegador ao vivo no painel lateral (pedido do João, 18/12), o mesmo dos relatórios: ajustável ao lado da
 * conversa e por cima dela no celular, como o navegador do Claude Code. Continua só imagem.
 */
export function PainelDoNavegador({ quadro, aoFechar, flutuante, cheia, aoLarguraTotal }: {
  quadro: QuadroDoNavegador
  aoFechar: () => void
  flutuante?: boolean
  cheia?: boolean
  aoLarguraTotal?: () => void
}) {
  return (
    <MolduraDaFolha
      rotulo="O que o Copiloto está vendo na internet"
      glifo="externo"
      titulo="Navegador ao vivo"
      subtitulo={quadro.dominio || 'Página aberta'}
      acoes={null}
      rotuloFechar="Fechar"
      aoFechar={aoFechar}
      flutuante={flutuante}
      cheia={cheia}
      aoLarguraTotal={aoLarguraTotal}
    >
      <div className="c5-folha-nav">
        <div className="c5-navegador-rod">
          <span className="c5-navegador-end" data-endereco title={quadro.endereco}>
            <span className="c5-selo-externo">Site externo</span>
            {/* Só o começo do nome encolhe com reticências: o domínio aparece sempre inteiro. */}
            {quadro.dominio ? <bdi className="c5-navegador-nome" dir="ltr"><span className="c5-navegador-antes">{quadro.antes}</span><strong>{quadro.dominio}</strong></bdi> : <bdi>Página aberta</bdi>}
          </span>
        </div>
        {/* Só a imagem de uma página de fora: nada nela é clicável nem arrastável (M3). */}
        <img src={quadro.src} alt="Página que o Copiloto está lendo" draggable={false} />
      </div>
    </MolduraDaFolha>
  )
}

/** Na conversa, só a linha: reabre o painel quando a pessoa o fechou. */
export function LinhaDoNavegador({ quadro, aberto, aoAbrir }: { quadro: QuadroDoNavegador; aberto: boolean; aoAbrir: () => void }) {
  return (
    <button type="button" className="c5-linha-nav" aria-expanded={aberto} onClick={aoAbrir}>
      <IconeC5 nome="externo" tamanho={14} />
      <span>Navegador ao vivo</span>
      <span aria-hidden>·</span>
      <bdi dir="ltr"><strong>{quadro.dominio || 'página aberta'}</strong></bdi>
    </button>
  )
}
