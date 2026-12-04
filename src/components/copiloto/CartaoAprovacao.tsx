// ─── Cartão de decisão: aprovação (visual v5) ────────────────────────────────
//
// A mudança que o Copiloto quer fazer e que precisa da pessoa. Linha de cima com a marca âmbar e
// "Precisa da sua aprovação" (crítica: "Ação crítica · precisa da sua confirmação"); o título é a ação
// em frase; os detalhes num bloco (rótulo à esquerda, valor à direita); alertas quando li mensagens de
// clientes ou um dado não tem origem. Ação principal + secundária. Decidida, vira uma linha.
// Fica encaixada no topo da caixa de pedido enquanto espera (a Conversa decide onde mostrar).

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { camposLegiveis, nomeDaAcao, RISCO_EM_PORTUGUES, tituloDaAprovacao, type AprovacaoNaTela } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'

const FIM: Record<AprovacaoNaTela['estado'], string> = {
  aberta: '',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  expirada: 'Expirou',
}

function Detalhes({ a }: { a: AprovacaoNaTela }) {
  const campos = camposLegiveis(a.entrada)
  if (!campos.length) return null
  return (
    <dl className="c5-detalhes">
      {campos.map((c) => (
        <div key={c.rotulo} className="c5-det"><dt>{c.rotulo}</dt><dd>{/^#[0-9a-f]{6}$/i.test(c.valor) ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, background: c.valor, display: 'inline-block' }} />{c.valor}</span> : c.codigo ? <code>{c.valor}</code> : c.valor}</dd></div>
      ))}
    </dl>
  )
}

function Alertas({ a }: { a: AprovacaoNaTela }) {
  return (
    <>
      {a.contaminada && <div className="c5-alerta-d"><IconeC5 nome="espera" /><span>Nesta conversa eu li mensagens de clientes. Confira se o pedido veio mesmo de você.</span></div>}
      {a.semOrigem.length > 0 && (
        <div className="c5-alerta-d"><IconeC5 nome="espera" /><span>Não achei de onde veio {a.semOrigem.map((f) => `“${f.bruto}”`).join(', ')}: fui eu que escolhi. Confira antes de aprovar.</span></div>
      )}
    </>
  )
}

/** A linha que fica depois de decidida (abre os detalhes). */
function Decidida({ a, titulo }: { a: AprovacaoNaTela; titulo: string }) {
  const [aberta, setAberta] = useState(false)
  return (
    <section aria-label={`${a.critica ? 'Confirmação' : 'Aprovação'}: ${titulo}`}>
      <div className="c5-decisao c5-feita">
        {a.estado === 'aprovada' ? <IconeC5 nome="check" tamanho={16} className="c5-ok" /> : a.estado === 'expirada' ? <IconeC5 nome="espera" tamanho={16} className="c5-no" /> : <IconeC5 nome="fechar" tamanho={16} className="c5-no" />}
        <span className="c5-txt"><b>{FIM[a.estado]}</b> · {titulo}{a.estado === 'expirada' ? ' (o trabalho parou antes da decisão)' : ''}</span>
        {camposLegiveis(a.entrada).length > 0 && <button type="button" className="c5-lnk" aria-expanded={aberta} onClick={() => setAberta((x) => !x)}>{aberta ? 'Ocultar' : 'Ver'}</button>}
      </div>
      {aberta && <div style={{ marginTop: 8 }}><Detalhes a={a} /></div>}
    </section>
  )
}

export function CartaoAprovacao({ a, aoDecidir }: { a: AprovacaoNaTela; aoDecidir: (aprovar: boolean, motivo?: string) => Promise<void> }) {
  const [enviando, setEnviando] = useState<'sim' | 'nao' | null>(null)
  const { titulo, botao, recusar } = tituloDaAprovacao(a)
  if (a.estado !== 'aberta') return <Decidida a={a} titulo={titulo} />
  const decidir = async (aprovar: boolean) => {
    setEnviando(aprovar ? 'sim' : 'nao')
    try { await aoDecidir(aprovar) } finally { setEnviando(null) }
  }
  const risco = a.risco && a.risco !== 'low' ? ` · risco ${RISCO_EM_PORTUGUES[a.risco] ?? a.risco}` : ''
  return (
    <section aria-label={`${a.critica ? 'Confirmação' : 'Aprovação'}: ${titulo}`} className={cn('c5-decisao', a.critica && 'c5-critica')}>
      <div>
        <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>{a.critica ? 'Ação crítica · precisa da sua confirmação' : 'Precisa da sua aprovação'}{risco}</span></div>
        <h4>{titulo}</h4>
        <p className="c5-efeito">Nada foi feito ainda.</p>
      </div>
      <Detalhes a={a} />
      <Alertas a={a} />
      <details className="c5-tecnico">
        <summary>Ver os dados técnicos</summary>
        <pre>{JSON.stringify(a.entrada, null, 2)}</pre>
      </details>
      <div className="c5-acoes-d">
        <button type="button" className={cn('c5-bt-pri', enviando === 'sim' && 'c5-carregando')} disabled={Boolean(enviando)} onClick={() => void decidir(true)}>{botao}</button>
        <button type="button" className="c5-bt-sec" disabled={Boolean(enviando)} onClick={() => void decidir(false)}>{recusar}</button>
        <span className="c5-rodape-d">Ou diga na caixa o que fazer de diferente.</span>
      </div>
    </section>
  )
}

/** Várias mudanças esperando ao mesmo tempo: marcar as que valem e decidir de uma vez. */
export function RevisaoEmLote({ abertas, aoDecidir }: { abertas: AprovacaoNaTela[]; aoDecidir: (acaoId: string, aprovar: boolean) => Promise<void> }) {
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(abertas.map((a) => a.acaoId)))
  const [enviando, setEnviando] = useState(false)
  const alternar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const enviar = async () => {
    setEnviando(true)
    try { for (const a of abertas) await aoDecidir(a.acaoId, marcadas.has(a.acaoId)) } finally { setEnviando(false) }
  }
  return (
    <section aria-label="Revisão em lote" className="c5-decisao">
      <div>
        <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>Precisa da sua aprovação</span></div>
        <h4>{abertas.length} mudanças esperam a sua aprovação</h4>
        <p className="c5-efeito">Nada foi feito ainda. Desmarque o que não deve acontecer.</p>
      </div>
      <div className="c5-escolhas" role="group" aria-label="Mudanças">
        {abertas.map((a, i) => (
          <button key={a.acaoId} type="button" className="c5-escolha" role="checkbox" aria-checked={marcadas.has(a.acaoId)} onClick={() => alternar(a.acaoId)}>
            <span className="c5-k">{marcadas.has(a.acaoId) ? <IconeC5 nome="check" tamanho={14} /> : i + 1}</span>
            <span className="c5-txt">{nomeDaAcao(a.nome)}<small>{camposLegiveis(a.entrada).map((c) => `${c.rotulo}: ${c.valor}`).join(' · ')}{a.semOrigem.length ? ` · confira: ${a.semOrigem.map((f) => `“${f.bruto}”`).join(', ')} não veio de nenhum dado` : ''}</small></span>
          </button>
        ))}
      </div>
      <div className="c5-acoes-d">
        <button type="button" className={cn('c5-bt-pri', enviando && 'c5-carregando')} disabled={enviando} onClick={() => void enviar()}>
          {marcadas.size === abertas.length ? 'Aprovar todas' : marcadas.size ? `Aprovar ${marcadas.size} e recusar o resto` : 'Recusar todas'}
        </button>
        <span className="c5-rodape-d">{marcadas.size} de {abertas.length} marcadas</span>
      </div>
    </section>
  )
}
