// ─── "Esperando você" e "Memória" (visual v5) ────────────────────────────────
//
// Esperando você: as conversas com pergunta ou aprovação esperando a pessoa (abrir leva até a caixa com
// o cartão encaixado) e, para a gestão, o que o Copiloto propôs guardar na memória da conta (vale para a
// equipe toda; só entra com aprovação). Memória: a da conta e as preferências da pessoa.

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { copilotoApi, ErroDoCopiloto, type ArquivoDeMemoria, type ResumoDaConversa } from './api'
import { usePropostasDeMemoria } from './usePropostasDeMemoria'
import { TextoRico } from './TextoRico'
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

const NOME_DO_ARQUIVO = (caminho: string) => ONDE[caminho.replace(/^\//, '')] ?? (caminho.includes('preferencias') || caminho.includes('perfil') ? 'Suas preferências' : caminho.replace(/^\//, '').replace(/\.md$/, ''))

function Arquivos({ itens, vazio }: { itens: ArquivoDeMemoria[]; vazio: string }) {
  if (!itens.length) return <p className="c5-menu-vazio" style={{ padding: 0 }}>{vazio}</p>
  return (
    <div className="c5-memoria">
      <ul>
        {itens.map((a) => (
          <li key={a.caminho} style={{ display: 'block' }}>
            <b style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--tx2)', marginBottom: 4 }}>{NOME_DO_ARQUIVO(a.caminho)}</b>
            <TextoRico texto={a.conteudo.replace(/^#[^\n]*\n+/, '')} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A memória (dentro das Configurações → Memória). */
export function OQueSabe() {
  const [m, setM] = useState<{ conta: ArquivoDeMemoria[]; pessoa: ArquivoDeMemoria[] } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    copilotoApi.memoria().then(setM).catch((e: unknown) => setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para ler a memória.'))
  }, [])
  return (
    <>
      <h3>Memória</h3>
      <p className="c5-apoio">O que eu consulto antes de agir. A memória da conta só muda pelo "Esperando você"; as suas preferências, só em Personalização. O que você me diz numa conversa vale só para ela.</p>
      {erro && <div className="c5-faixa c5-erro-f"><IconeC5 nome="fechar" tamanho={16} /><span>{erro}</span></div>}
      {!m && !erro && <div className="c5-esqueleto"><div className="c5-esq-l" style={{ width: '80%' }} /><div className="c5-esq-l" style={{ width: '60%' }} /></div>}
      {m && (
        <>
          <div className="c5-campo c5-coluna-c"><span className="c5-rot"><b>Da conta</b><small>Vale para a equipe toda.</small></span><Arquivos itens={m.conta} vazio="Nada guardado para a conta ainda." /></div>
          <div className="c5-campo c5-coluna-c"><span className="c5-rot"><b>Suas preferências</b><small>Só para você.</small></span><Arquivos itens={m.pessoa} vazio="Nenhuma preferência sua ainda." /></div>
        </>
      )}
    </>
  )
}
