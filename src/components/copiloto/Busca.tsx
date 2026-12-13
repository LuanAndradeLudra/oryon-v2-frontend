// ─── Buscar (visual v5) ──────────────────────────────────────────────────────
//
// Modal com o campo no topo: conversas e ações filtradas enquanto digita; setas, Enter e Esc (Ctrl /).
// Onda 2, §5: as conversas vêm da busca do gateway (título e pedidos da pessoa, todas as páginas), não só das
// que estão na barra. Sem texto, mostra as recentes.

import { useEffect, useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { copilotoApi, type ResumoDaConversa } from './api'
import { ModalC5 } from './Camada'
import { IconeC5, type NomeDoIcone } from './IconesDoCopiloto'
import { Marca } from './Marca'
import { agruparPorData } from './acesso'

/** Espera a pessoa parar de digitar: uma busca por pausa, não uma por letra. */
const PAUSA_DA_BUSCA_MS = 250

/** O que o gateway achou para o termo (nulo: ainda buscando o termo atual). */
function useBuscaDeConversas(termo: string): { conversas: ResumoDaConversa[]; erro: boolean } | null {
  const [achado, setAchado] = useState<{ termo: string; conversas: ResumoDaConversa[]; erro: boolean } | null>(null)
  useEffect(() => {
    if (!termo) return
    let vivo = true
    const espera = window.setTimeout(() => {
      copilotoApi.conversas({ busca: termo })
        .then((p) => { if (vivo) setAchado({ termo, conversas: p.conversas, erro: false }) })
        .catch(() => { if (vivo) setAchado({ termo, conversas: [], erro: true }) })
    }, PAUSA_DA_BUSCA_MS)
    return () => { vivo = false; window.clearTimeout(espera) }
  }, [termo])
  return achado?.termo === termo ? achado : null
}

export function Busca({ aberta, aoFechar, conversas, aoAbrir, acoes }: {
  aberta: boolean
  aoFechar: () => void
  conversas: ResumoDaConversa[] | null
  aoAbrir: (id: string) => void
  acoes: Array<{ id: string; nome: string; icone: NomeDoIcone; fazer: () => void }>
}) {
  const [q, setQ] = useState('')
  const [ativa, setAtiva] = useState(0)
  const termo = q.trim()
  const achado = useBuscaDeConversas(termo)
  const lista = useMemo(() => (termo ? achado?.conversas ?? [] : (conversas ?? []).slice(0, 12)), [termo, achado, conversas])
  const grupoDe = useMemo(() => {
    const m = new Map<string, string>()
    for (const g of agruparPorData(lista)) for (const c of g.itens) m.set(c.id, g.nome)
    return m
  }, [lista])
  const s = termo.toLowerCase()
  const acoesF = acoes.filter((a) => a.nome.toLowerCase().includes(s))
  const todos = [...lista.map((c) => () => { aoFechar(); aoAbrir(c.id) }), ...acoesF.map((a) => () => { aoFechar(); a.fazer() })]
  const fechar = () => { setQ(''); setAtiva(0); aoFechar() }
  return (
    <ModalC5 aberto={aberta} aoFechar={fechar} rotulo="Buscar">
      <div className="c5-busca-campo">
        <IconeC5 nome="buscar" />
        <input
          autoFocus
          placeholder="Buscar conversas e ações"
          autoComplete="off"
          aria-label="Buscar conversas e ações"
          value={q}
          onChange={(e) => { setQ(e.target.value); setAtiva(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAtiva((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + Math.max(1, todos.length)) % Math.max(1, todos.length)) }
            if (e.key === 'Enter') { e.preventDefault(); todos[ativa]?.() ; setQ('') }
          }}
        />
        <kbd style={{ fontSize: 12, color: 'var(--tx3)' }}>Esc</kbd>
      </div>
      <div className="c5-busca-res" role="listbox">
        {lista.length > 0 && <div className="c5-menu-rot">Conversas</div>}
        {lista.map((c, i) => (
          <button key={c.id} type="button" role="option" aria-selected={ativa === i} className={cn('c5-opcao c5-uma', ativa === i && 'c5-ativa')} onMouseEnter={() => setAtiva(i)} onClick={() => { fechar(); aoAbrir(c.id) }}>
            <span className="c5-ico">{c.esperando ? <Marca estado="espera" tamanho={16} /> : <IconeC5 nome="conversas" tamanho={16} />}</span>
            <span className="c5-txt"><span className="c5-nm" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.titulo ?? 'Conversa sem pedido'}</span></span>
            <kbd>{c.fixada ? 'Fixada' : grupoDe.get(c.id) ?? ''}</kbd>
          </button>
        ))}
        {acoesF.length > 0 && <div className="c5-menu-rot">Ações</div>}
        {acoesF.map((a, k) => {
          const i = lista.length + k
          return (
            <button key={a.id} type="button" role="option" aria-selected={ativa === i} className={cn('c5-opcao c5-uma', ativa === i && 'c5-ativa')} onMouseEnter={() => setAtiva(i)} onClick={() => { fechar(); a.fazer() }}>
              <span className="c5-ico"><IconeC5 nome={a.icone} tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">{a.nome}</span></span>
            </button>
          )
        })}
        {termo && !achado && !acoesF.length && <p className="c5-menu-vazio" role="status">Buscando…</p>}
        {achado?.erro && <p className="c5-menu-vazio" role="alert">Não deu para buscar agora. Tente de novo em instantes.</p>}
        {(!termo || (achado && !achado.erro)) && !lista.length && !acoesF.length && <p className="c5-menu-vazio">Nada encontrado. A busca olha o nome das conversas e o que você pediu.</p>}
      </div>
    </ModalC5>
  )
}
