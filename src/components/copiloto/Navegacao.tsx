// ─── O Copiloto leva a pessoa à tela (navegação, aprovada em 22/12) ──────────
//
// O gateway grava `navegar` quando o modelo chama `abrir_tela`. Com `modo: 'abrir'` (a pessoa pediu "abra…"), a tela vai
// direto, uma vez só, e o Copiloto continua aberto ao lado, na mesma conversa. Com `sugerir`, fica um botão. No chat
// sempre fica o cartão com o que foi aplicado (e o que a tela não aplica), para abrir de novo.

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react-original'
import { useCopilotContextOpcional } from '@/contexts/CopilotContext'
import { useIsMobile } from '@/hooks/useIsMobile'
import { enderecoDoDestino, NOME_DA_TELA, type Destino } from './destinos'
import type { NavegacaoNaTela } from './estado'

const NOMES: Record<string, Record<string, string>> = {
  aba: { minhas: 'minhas', todas: 'todas', fila: 'fila', agora: 'agora', relatorios: 'relatórios' },
  situacao: { abertas: 'abertas', pendentes: 'pendentes', resolvidas: 'resolvidas', aprovados: 'aprovados', recusados: 'recusados', pausados: 'pausados', desativados: 'desativados', draft: 'rascunhos', scheduled: 'agendadas', sending: 'enviando', sent: 'enviadas', failed: 'com falha', cancelled: 'canceladas', stopped: 'paradas' },
  ia: { atendendo: 'IA atendendo', pausada: 'IA pausada' },
  ultimo_contato: { '24h': 'contato nas últimas 24 h', '7d': 'contato nos últimos 7 dias', '30d': 'contato nos últimos 30 dias', nunca: 'sem contato' },
  comparar: { ano: 'comparado ao ano anterior' },
}
const LIGADOS: Record<string, string> = { aguardando_resposta: 'aguardando resposta', nao_lidas: 'não lidas', sem_etiqueta: 'sem etiqueta' }
/** Filtros que levam um id: o cartão diz o que é, nunca o id. */
const POR_ID: Record<string, string> = { etiqueta: 'uma etiqueta', contato: 'um contato', linha: 'uma linha', responsavel: 'um responsável' }

const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** O que o cartão diz: a tela e o recorte, em português ("Conversas · fila · aguardando resposta · 16/12 a 22/12"). */
export function rotuloDoDestino(d: Destino): string {
  const partes: string[] = [NOME_DA_TELA[d.tela]]
  if (d.item) partes.push(d.tela === 'conversas' ? 'a conversa' : d.tela === 'contatos' ? 'a ficha do contato' : d.tela === 'funis' ? 'o negócio' : d.tela === 'campanhas' ? 'o relatório' : 'o registro')
  for (const [k, v] of Object.entries(d.filtros ?? {})) {
    if (v === true && LIGADOS[k]) partes.push(LIGADOS[k])
    else if (k === 'responsavel' && v === 'eu') partes.push('minhas')
    else if (k === 'responsavel' && v === 'sem_responsavel') partes.push('sem responsável')
    else if (POR_ID[k]) partes.push(POR_ID[k])
    else if (k === 'busca' || k === 'etapa') partes.push(`“${String(v)}”`)
    else if (typeof v === 'string') partes.push(NOMES[k]?.[v] ?? v)
  }
  if (d.secao) partes.push(d.secao.replace(/-/g, ' '))
  if (d.periodo) partes.push(`${diaCurto(d.periodo.de)} a ${diaCurto(d.periodo.ate)}`)
  return partes.join(' · ')
}

const FEITAS = 'copiloto:navegacoes-feitas'
/** A navegação desta conversa já foi feita (nesta aba)? A tela não volta a pular ao reabrir a conversa ou ao recarregar. */
export function navegacaoFeita(usoId: string): boolean {
  try { return (JSON.parse(sessionStorage.getItem(FEITAS) ?? '[]') as string[]).includes(usoId) } catch { return true }
}
export function marcarNavegacao(usoId: string): void {
  try {
    const feitas = (JSON.parse(sessionStorage.getItem(FEITAS) ?? '[]') as string[]).filter((x) => x !== usoId).slice(-50)
    sessionStorage.setItem(FEITAS, JSON.stringify([...feitas, usoId]))
  } catch { /* sem armazenamento: só não lembra */ }
}

const AO_LADO = 'copiloto:conversa-ao-lado'
/** A conversa que o painel ao lado abre na próxima vez (a pessoa saiu da tela do Copiloto para a tela pedida). */
export function guardarConversaAoLado(conversaId: string): void { try { sessionStorage.setItem(AO_LADO, conversaId) } catch { /* sem armazenamento */ } }
export function tomarConversaAoLado(): string | null {
  try {
    const id = sessionStorage.getItem(AO_LADO)
    sessionStorage.removeItem(AO_LADO)
    return id
  } catch { return null }
}

/**
 * A navegação pedida ao vivo vai sozinha, uma vez. `aoVivoDesde`: o que chegou antes de a conversa abrir é histórico
 * (reabrir a conversa não leva a pessoa a lugar nenhum).
 */
export function useNavegacaoAoVivo(navegacoes: readonly NavegacaoNaTela[], aoVivoDesde: number, ir: ((href: string) => void) | undefined): void {
  const vistas = useRef(new Set<string>())
  useEffect(() => {
    if (!ir) return
    for (const n of navegacoes) {
      if (n.modo !== 'abrir' || n.seq < aoVivoDesde || vistas.current.has(n.usoId) || navegacaoFeita(n.usoId)) continue
      vistas.current.add(n.usoId)
      marcarNavegacao(n.usoId)
      const e = enderecoDoDestino(n.destino)
      if (e) ir(e.href)
    }
  }, [navegacoes, aoVivoDesde, ir])
}

/**
 * Ir à tela pedida. Da tela própria do Copiloto, a conversa passa para o painel ao lado (no computador), que abre junto;
 * no celular, o Copiloto ocupa a tela inteira e sai da frente para a tela aparecer.
 */
export function useIrParaTela(): (href: string) => void {
  const navegar = useNavigate()
  const { pathname, search } = useLocation()
  const copiloto = useCopilotContextOpcional()
  const movel = useIsMobile()
  return useCallback((href: string) => {
    if (pathname.startsWith('/copilot')) {
      const conversa = new URLSearchParams(search).get('conversa')
      if (conversa) guardarConversaAoLado(conversa)
      if (!movel) copiloto?.open()
    } else if (movel) copiloto?.close()
    navegar(href)
  }, [pathname, search, copiloto, movel, navegar])
}

function NavegacaoAoVivo({ navegacoes, aoVivoDesde }: { navegacoes: readonly NavegacaoNaTela[]; aoVivoDesde: number }) {
  useNavegacaoAoVivo(navegacoes, aoVivoDesde, useIrParaTela())
  return null
}
/** Na conversa: leva à tela pedida ao vivo. Fora de um roteador (a prévia solta, os testes do turno), não faz nada. */
export function NavegacaoDaConversa({ turnos, aoVivoDesde }: { turnos: ReadonlyArray<{ navegacoes?: NavegacaoNaTela[] }>; aoVivoDesde: number }) {
  const navegacoes = useMemo(() => turnos.flatMap((t) => t.navegacoes ?? []), [turnos])
  return useInRouterContext() && navegacoes.length ? <NavegacaoAoVivo navegacoes={navegacoes} aoVivoDesde={aoVivoDesde} /> : null
}

/** O cartão no chat: "Abri …" (ou o botão, na sugestão), com o que a tela não aplica. */
export function CartaoDeNavegacao({ n }: { n: NavegacaoNaTela }) {
  return useInRouterContext() ? <Cartao n={n} /> : null
}
function Cartao({ n }: { n: NavegacaoNaTela }) {
  const aoAbrir = useIrParaTela()
  const e = enderecoDoDestino(n.destino)
  if (!e) return null
  const rotulo = rotuloDoDestino(n.destino)
  const abriu = n.modo === 'abrir' && navegacaoFeita(n.usoId)
  return (
    <div className="c5-nav c5-entra">
      {abriu && <span className="c5-nav-feito">Abri</span>}
      <button type="button" className={abriu ? 'c5-nav-bt c5-nav-de-novo' : 'c5-bt-sec c5-nav-bt'} onClick={() => aoAbrir(e.href)} title={abriu ? 'Abrir de novo' : undefined}>
        <bdi>{rotulo}</bdi>
        <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden />
      </button>
      {e.semAplicar.length > 0 && <small className="c5-nav-sem">a tela abre sem {e.semAplicar.join(', ')}</small>}
    </div>
  )
}
