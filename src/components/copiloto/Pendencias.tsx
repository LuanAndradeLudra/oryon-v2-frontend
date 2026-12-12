// ─── "Esperando você" (visual v5) ────────────────────────────────────────────
//
// As conversas com pergunta ou aprovação esperando a pessoa (abrir leva até a caixa com o cartão encaixado) e,
// para a gestão, o que o Copiloto propôs guardar na memória da conta (vale para a equipe toda; só entra com
// aprovação). A memória em si fica nas Configurações (Memoria.tsx).

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { copilotoApi, ErroDoCopiloto, type ResumoDaConversa } from './api'
import { usePropostasDeMemoria } from './usePropostasDeMemoria'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'
import { avisar } from './avisos'

const ONDE: Record<string, string> = { 'regras-da-casa.md': 'Regras da casa', 'decisoes.md': 'Decisões da equipe', 'glossario.md': 'Glossário' }
const quando = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/** `esperando`: as conversas que esperam a pessoa, todas (onda 2, §5). */
export function EsperandoVoce({ esperando, gestao, aoAbrir }: { esperando: ResumoDaConversa[]; gestao: boolean; aoAbrir: (id: string) => void }) {
  const { itens, setItens, erro, setErro, carregar } = usePropostasDeMemoria(gestao)
  const [decidindo, setDecidindo] = useState<string | null>(null)
  const decidir = async (id: string, aprovar: boolean) => {
    setDecidindo(id)
    setErro(null)
    try {
      await copilotoApi.decidirProposta(id, aprovar)
      setItens((l) => l?.filter((p) => p.id !== id) ?? null)
      avisar(aprovar ? 'Guardado na memória da conta' : 'Proposta recusada')
    } catch (e) {
      setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para registrar a decisão.')
      carregar()
    } finally {
      setDecidindo(null)
    }
  }
  const nada = esperando.length === 0 && itens !== null && itens.length === 0
  return (
    <div className="c5-pendencias">
      <div className="c5-pend-in">
        <h1>Esperando você</h1>
        <p>Aprovações, perguntas e propostas de memória que dependem de uma decisão sua.</p>
        {erro && <div className="c5-faixa c5-erro-f"><IconeC5 nome="fechar" tamanho={16} /><span>{erro}</span></div>}
        {esperando.map((c) => (
          <div key={c.id} className="c5-pend c5-entra">
            <span className="c5-glifo"><Marca estado="espera" tamanho={20} /></span>
            <span className="c5-txt"><b>{c.titulo ?? 'Conversa sem pedido'}</b><small>Uma decisão espera você nesta conversa</small></span>
            <button type="button" className="c5-bt-sec" onClick={() => aoAbrir(c.id)}>Abrir</button>
          </div>
        ))}
        {gestao && itens === null && !erro && <div className="c5-esqueleto"><div className="c5-esq-l" style={{ width: '70%' }} /><div className="c5-esq-l" style={{ width: '55%' }} /></div>}
        {(itens ?? []).map((p) => (
          <div key={p.id} className="c5-decisao c5-entra">
            <div>
              <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>Memória da conta · {ONDE[p.caminho] ?? p.caminho} · proposto em {quando(p.criadaEm)}</span></div>
              <h4>{p.texto}</h4>
              {p.motivo && <p className="c5-efeito">Por quê: {p.motivo}</p>}
            </div>
            <div className="c5-acoes-d">
              <button type="button" className={cn('c5-bt-pri', decidindo === p.id && 'c5-carregando')} disabled={decidindo === p.id} onClick={() => void decidir(p.id, true)}>Guardar na memória</button>
              <button type="button" className="c5-bt-sec" disabled={decidindo === p.id} onClick={() => void decidir(p.id, false)}>Recusar</button>
              <span className="c5-rodape-d">Vale para a equipe toda.</span>
            </div>
          </div>
        ))}
        {nada && <div className="c5-faixa"><IconeC5 nome="check" tamanho={16} /><span>Nada esperando você. Quando eu precisar de uma decisão, aparece aqui.</span></div>}
      </div>
    </div>
  )
}
