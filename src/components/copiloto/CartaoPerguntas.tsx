// ─── Cartão de decisão: perguntas (visual v5) ────────────────────────────────
//
// O mesmo cartão da aprovação, uma pergunta por vez: rótulo (Antes de começar / Entrevista · rodada N)
// e "1 de N"; a pergunta como título; as opções em linhas numeradas com a recomendada já marcada;
// "Outra resposta" vira campo na própria linha. Próxima / Voltar / Enviar respostas; "Usar as
// recomendadas" e, na entrevista, "Já dá, pode montar". No fecho, "O que entendi". Respondida, uma linha.

import { useState } from 'react'
import { cn } from '@/lib/utils'
import type { PerguntaNaTela } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'
import { blocosDoTexto } from './markdown'
import { textoDaEspera, useAgora } from './quando'

export interface RespostaDoCartao {
  acao: 'responder' | 'seguir' | 'parar' | 'confirmar' | 'corrigir'
  respostas?: Array<{ escolhas: number[]; livre?: string }>
  texto?: string
}

const tituloDaPergunta = (p: PerguntaNaTela) =>
  p.proposta ? 'Proposta' : p.entendi.length > 0 ? 'O que entendi' : p.rodada ? `Entrevista · rodada ${p.rodada.n}${p.rodada.nome ? `: ${p.rodada.nome}` : ''}` : 'Antes de começar'

/** Onda 5: a resposta não chegou ao trabalho e a pergunta voltou (evento `devolvida`). */
const Devolvida = ({ texto }: { texto?: string }) => (texto ? <div className="c5-alerta-d"><IconeC5 nome="espera" /><span>{texto}</span></div> : null)

export function CartaoPerguntas({ p, aoResponder }: { p: PerguntaNaTela; aoResponder: (r: RespostaDoCartao) => Promise<void> }) {
  const titulo = tituloDaPergunta(p)
  const agora = useAgora()
  const espera = p.venceEm && !p.respondida ? textoDaEspera(p.venceEm, agora) : null
  const [passo, setPasso] = useState(0)
  const [escolhas, setEscolhas] = useState<number[][]>(() => p.perguntas.map((q) => (q.varias ? [] : [0])))
  const [livres, setLivres] = useState<string[]>(() => p.perguntas.map(() => ''))
  const [outra, setOutra] = useState<boolean[]>(() => p.perguntas.map(() => false))
  const [corrigindo, setCorrigindo] = useState(false)
  const [correcao, setCorrecao] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enviar = async (r: RespostaDoCartao) => {
    if (enviando) return
    setEnviando(true)
    try { await aoResponder(r) } finally { setEnviando(false) }
  }

  if (p.respondida) {
    return (
      <section aria-label={`Perguntas: ${titulo}`} className="c5-decisao c5-feita">
        <IconeC5 nome="check" tamanho={16} className="c5-ok" />
        <span className="c5-txt"><b>Respondido</b> · {p.respondida.resumo}</span>
      </section>
    )
  }

  if (p.proposta) {
    return (
      <section aria-label={`Proposta: ${p.proposta.titulo}`} className="c5-decisao c5-cartao-proposta">
        <div>
          <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>Proposta para aprovar</span>{espera && <span className="c5-passo">{espera}</span>}</div>
          <h4>{p.proposta.titulo}</h4>
          {p.motivo && <p className="c5-efeito">{p.motivo}</p>}
        </div>
        <Devolvida texto={p.devolvida} />
        <div className="c5-proposta-texto">{blocosDoTexto(p.proposta.texto)}</div>
        {corrigindo ? (
          <>
            <textarea className="c5-campo-livre" rows={3} aria-label="O que ajustar" autoFocus placeholder="O que ajustar na proposta?" value={correcao} onChange={(e) => setCorrecao(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && correcao.trim()) { e.preventDefault(); void enviar({ acao: 'corrigir', texto: correcao.trim() }) } }} />
            <div className="c5-acoes-d">
              <button type="button" className="c5-bt-pri" disabled={enviando || !correcao.trim()} onClick={() => void enviar({ acao: 'corrigir', texto: correcao.trim() })}>Enviar ajuste</button>
              <button type="button" className="c5-bt-sec" disabled={enviando} onClick={() => setCorrigindo(false)}>Voltar</button>
            </div>
          </>
        ) : (
          <div className="c5-acoes-d">
            <button type="button" className={cn('c5-bt-pri', enviando && 'c5-carregando')} disabled={enviando} onClick={() => void enviar({ acao: 'confirmar' })}>Aprovar e seguir</button>
            <button type="button" className="c5-bt-sec" disabled={enviando} onClick={() => setCorrigindo(true)}>Ajustar</button>
          </div>
        )}
      </section>
    )
  }

  if (p.entendi.length > 0) {
    return (
      <section aria-label={`Perguntas: ${titulo}`} className="c5-decisao">
        <div>
          <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>O que entendi</span>{espera && <span className="c5-passo">{espera}</span>}</div>
          <h4>Confira se é isso</h4>
          {p.motivo && <p className="c5-efeito">{p.motivo}</p>}
        </div>
        <Devolvida texto={p.devolvida} />
        <ul className="c5-entendi-l">{p.entendi.map((x, i) => <li key={i}>{x}</li>)}</ul>
        {corrigindo ? (
          <>
            <input className="c5-campo-livre" aria-label="O que corrigir" autoFocus placeholder="O que corrigir?" value={correcao} onChange={(e) => setCorrecao(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && correcao.trim()) void enviar({ acao: 'corrigir', texto: correcao.trim() }) }} />
            <div className="c5-acoes-d">
              <button type="button" className="c5-bt-pri" disabled={enviando || !correcao.trim()} onClick={() => void enviar({ acao: 'corrigir', texto: correcao.trim() })}>Enviar correção</button>
              <button type="button" className="c5-bt-sec" disabled={enviando} onClick={() => setCorrigindo(false)}>Voltar</button>
            </div>
          </>
        ) : (
          <div className="c5-acoes-d">
            <button type="button" className={cn('c5-bt-pri', enviando && 'c5-carregando')} disabled={enviando} onClick={() => void enviar({ acao: 'confirmar' })}>Está certo</button>
            <button type="button" className="c5-bt-sec" disabled={enviando} onClick={() => setCorrigindo(true)}>Corrigir</button>
          </div>
        )}
      </section>
    )
  }

  const total = p.perguntas.length
  const atual = Math.min(passo, total - 1)
  const q = p.perguntas[atual]
  const ultima = atual === total - 1
  const escolher = (k: number) => {
    setOutra((o) => o.map((x, i) => (i === atual ? false : x)))
    setEscolhas((a) => a.map((x, i) => {
      if (i !== atual) return x
      return q.varias ? (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]) : [k]
    }))
  }
  const abrirOutra = () => {
    setOutra((o) => o.map((x, i) => (i === atual ? true : x)))
    if (!q.varias) setEscolhas((a) => a.map((x, i) => (i === atual ? [] : x)))
  }
  const respostas = () => p.perguntas.map((_, i) => ({ escolhas: escolhas[i], ...(livres[i].trim() ? { livre: livres[i].trim() } : {}) }))
  const podeSeguir = escolhas[atual].length > 0 || livres[atual].trim().length > 0

  return (
    <section aria-label={`Perguntas: ${titulo}`} className="c5-decisao">
      <div>
        <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>{titulo}</span>{total > 1 && <span className="c5-passo">{atual + 1} de {total}</span>}{espera && <span className="c5-passo">{espera}</span>}</div>
        <h4>{q.pergunta}{q.varias ? ' (pode marcar mais de uma)' : ''}</h4>
        {p.motivo && atual === 0 && <p className="c5-efeito">{p.motivo}</p>}
      </div>
      <Devolvida texto={p.devolvida} />
      <div key={atual} className="c5-escolhas c5-entra" role={q.varias ? 'group' : 'radiogroup'} aria-label={q.pergunta}>
        {q.opcoes.map((o, k) => (
          <button key={k} type="button" className="c5-escolha" role={q.varias ? 'checkbox' : 'radio'} aria-checked={escolhas[atual].includes(k)} onClick={() => escolher(k)}>
            <span className="c5-k">{k + 1}</span>
            <span className="c5-txt">{o.texto}{o.detalhe && <small>{o.detalhe}</small>}</span>
            {k === 0 && <span className="c5-rec">Recomendado</span>}
          </button>
        ))}
        {outra[atual] ? (
          <div className="c5-escolha" role={q.varias ? 'checkbox' : 'radio'} aria-checked="true">
            <span className="c5-k">{q.opcoes.length + 1}</span>
            <input autoFocus aria-label="Outra resposta" placeholder="Escreva a sua resposta" value={livres[atual]} onChange={(e) => setLivres((l) => l.map((x, i) => (i === atual ? e.target.value : x)))} onKeyDown={(e) => { if (e.key === 'Enter' && livres[atual].trim()) { if (ultima) void enviar({ acao: 'responder', respostas: respostas() }); else setPasso(atual + 1) } }} />
          </div>
        ) : (
          <button type="button" className="c5-escolha" role={q.varias ? 'checkbox' : 'radio'} aria-checked="false" onClick={abrirOutra}>
            <span className="c5-k">{q.opcoes.length + 1}</span><span className="c5-txt" style={{ color: 'var(--tx2)' }}>Outra resposta</span>
          </button>
        )}
      </div>
      <div className="c5-acoes-d">
        {ultima ? (
          <button type="button" className={cn('c5-bt-pri', enviando && 'c5-carregando')} disabled={enviando || !podeSeguir} onClick={() => void enviar({ acao: 'responder', respostas: respostas() })}>{total > 1 ? 'Enviar respostas' : 'Responder'}</button>
        ) : (
          <button type="button" className="c5-bt-pri" disabled={!podeSeguir} onClick={() => setPasso(atual + 1)}>Próxima</button>
        )}
        {atual > 0 && <button type="button" className="c5-bt-sec" disabled={enviando} onClick={() => setPasso(atual - 1)}>Voltar</button>}
        <span className="c5-rodape-d" style={{ display: 'flex', gap: 4 }}>
          <button type="button" className="c5-lnk" disabled={enviando} onClick={() => void enviar({ acao: 'seguir' })}>Usar as recomendadas</button>
          {p.entrevista && <button type="button" className="c5-lnk" disabled={enviando} onClick={() => void enviar({ acao: 'parar' })}>Já dá, pode montar</button>}
        </span>
      </div>
    </section>
  )
}
