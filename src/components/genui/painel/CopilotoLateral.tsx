// O Copiloto no painel lateral (§16; G7, G8): EMPURRA o conteúdo (nunca cobre o painel). Mostra o
// pedido, os passos que ele está fazendo (cada um com o resultado curto quando termina), a resposta e um
// campo para o próximo pedido. O bloco selecionado aparece como contexto. Os pedidos anteriores deste
// painel ficam listados com "Voltar para antes deste pedido".

import { ArrowUp, Check, History, Pause, Play, SkipForward, Square, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Marca } from '@/components/copiloto/Marca'
import '@/components/copiloto/v5.css'
import { horaDeBrasilia } from '../regras'

/** `rodape`: uma linha discreta sob o passo feito (ex.: quem entendeu o pedido). */
export interface PassoVisivelNoLado { id: string; fazendo: string; feito: string | null; rodape?: string }

export interface CopilotoLateralProps {
  fase: 'parado' | 'lendo' | 'montando' | 'pausado'
  pedido: string | null
  passos: PassoVisivelNoLado[]
  /** Índice do passo em andamento (os anteriores estão feitos). */
  atual: number
  resposta: { texto: string; tom: 'ok' | 'aviso' } | null
  aoFecharResposta: () => void
  /** Os pedidos anteriores (do mais novo ao mais antigo). */
  pedidosAnteriores?: Array<{ id: string; em: number; pedido: string }>
  aoVoltarAntesDe?: (id: string) => void
  contexto: string | null
  aoLimparContexto: () => void
  aoPedir: (texto: string) => void
  aoPausar: () => void
  aoContinuar: () => void
  aoPular: () => void
  aoEncerrar: () => void
  /** Sem esta função o Copiloto não fecha (a campanha é feita com ele). */
  aoFechar?: () => void
  exemplos: string[]
  placeholder: string
  refCampo?: RefObject<HTMLTextAreaElement | null>
  /** Conteúdo a mais no fim do corpo (a campanha põe o botão de assumir). */
  extra?: ReactNode
}

export function CopilotoLateral(p: CopilotoLateralProps) {
  const [texto, setTexto] = useState('')
  const corpo = useRef<HTMLDivElement>(null)
  const trabalhando = p.fase === 'lendo' || p.fase === 'montando'
  const ocupado = p.fase !== 'parado'
  const feitos = p.passos.filter((x, i) => i < p.atual && x.feito !== null).length

  // O passo da vez sempre à vista no painel lateral.
  useEffect(() => { corpo.current?.querySelector('[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest' }) }, [p.atual, p.passos.length])

  const enviar = (t = texto) => {
    const limpo = t.trim()
    if (!limpo || ocupado) return
    setTexto('')
    p.aoPedir(limpo)
  }

  return (
    <aside className="dv-cop" aria-label="Copiloto">
      <header className="dv-cop-cab">
        <span className="c5 dv-cop-marca"><Marca estado={trabalhando ? 'vivo' : p.fase === 'pausado' ? 'espera' : 'parado'} tamanho={18} /></span>
        <b>Copiloto</b>
        <span className="dv-cop-status" aria-live="polite">
          {trabalhando ? 'trabalhando' : p.fase === 'pausado' ? 'pausado' : p.pedido ? 'pronto' : ''}
        </span>
        {p.aoFechar && <button type="button" className="dv-icbt" onClick={p.aoFechar} aria-label="Fechar o Copiloto"><X size={16} /></button>}
      </header>

      <div className="dv-cop-corpo" ref={corpo}>
        {!!p.pedidosAnteriores?.length && (
          <details className="dv-cop-hist">
            <summary><History size={13} aria-hidden="true" />Pedidos neste painel ({p.pedidosAnteriores.length})</summary>
            <ol>
              {p.pedidosAnteriores.map((x) => (
                <li key={x.id}>
                  <span className="dv-cop-hist-hora">{horaDeBrasilia(x.em)}</span>
                  <span className="dv-cop-hist-pedido">“{x.pedido}”</span>
                  <button type="button" className="dv-link" disabled={ocupado} onClick={() => p.aoVoltarAntesDe?.(x.id)}>Voltar para antes</button>
                </li>
              ))}
            </ol>
          </details>
        )}

        {p.pedido ? (
          <>
            <div className="dv-cop-pedido"><span className="dv-cop-quem">Você</span><p>{p.pedido}</p></div>
            <div className="dv-cop-plano">
              <div className="dv-cop-plano-cab">
                <span>Passos</span>
                <span className="dv-contador">{feitos}/{p.passos.length}</span>
              </div>
              <ol className="dv-passos">
                {p.passos.map((x, i) => {
                  const sit = i < p.atual && x.feito !== null ? 'feito' : i === p.atual && ocupado ? 'atual' : i < p.atual ? 'feito' : 'futuro'
                  return (
                    <li key={x.id} className="dv-passo" data-situacao={sit} aria-current={sit === 'atual' ? 'step' : undefined}>
                      <span className="dv-passo-icone" aria-hidden="true">{sit === 'feito' ? <Check size={12} strokeWidth={3} /> : null}</span>
                      <span className="dv-passo-texto">
                        {sit === 'feito' ? x.feito ?? x.fazendo : x.fazendo}
                        {sit === 'feito' && x.rodape && <small className="dv-passo-rodape">{x.rodape}</small>}
                      </span>
                      <span className="dv-passo-tempo">{String(i + 1).padStart(2, '0')}</span>
                    </li>
                  )
                })}
              </ol>
            </div>
          </>
        ) : (
          <p className="dv-cop-vazio">Peça um painel ou uma mudança; os passos aparecem aqui, e o painel se monta ao lado.</p>
        )}

        {p.resposta && (
          <div className="dv-cop-resposta" data-tom={p.resposta.tom} role="status" aria-live="polite">
            <p>{p.resposta.texto}</p>
            <button type="button" className="dv-icbt" onClick={p.aoFecharResposta} aria-label="Fechar a resposta"><X size={14} /></button>
          </div>
        )}
        {p.extra}
      </div>

      <footer className="dv-cop-pe">
        {ocupado && p.fase !== 'lendo' && (
          <div className="dv-cop-controles">
            {p.fase === 'pausado' ? (
              <>
                <button type="button" className="dv-bt" onClick={p.aoContinuar}><Play size={14} />Continuar</button>
                <button type="button" className="dv-bt" onClick={p.aoEncerrar}><Square size={13} />Encerrar aqui</button>
              </>
            ) : <button type="button" className="dv-bt" onClick={p.aoPausar}><Pause size={14} />Parar</button>}
            <button type="button" className="dv-bt" onClick={p.aoPular}><SkipForward size={14} />Pular para o fim</button>
          </div>
        )}
        {p.contexto && (
          <div className="dv-contexto">
            <span className="dv-contexto-rotulo">Bloco selecionado</span>
            <p><b>{p.contexto}</b>: o próximo pedido vale para ele (“troque isto para barras”).</p>
            <button type="button" className="dv-icbt dv-contexto-x" onClick={p.aoLimparContexto} aria-label="Tirar o bloco do contexto"><X size={14} /></button>
          </div>
        )}
        {!ocupado && !texto && p.exemplos.length > 0 && (
          <div className="dv-cop-exemplos" aria-label="Exemplos de pedido">
            {p.exemplos.map((e) => <button key={e} type="button" className="dv-chip-bt" onClick={() => enviar(e)}>{e}</button>)}
          </div>
        )}
        <form className="dv-cop-campo" onSubmit={(e) => { e.preventDefault(); enviar() }}>
          <label htmlFor="copiloto-pedido" className="sr-only">Pedido ao Copiloto</label>
          <textarea
            id="copiloto-pedido"
            ref={p.refCampo}
            rows={2}
            value={texto}
            placeholder={p.contexto ? `Peça uma mudança em “${p.contexto}”…` : p.placeholder}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() } }}
            disabled={ocupado}
          />
          <button type="submit" className="dv-cop-enviar" disabled={ocupado || !texto.trim()} aria-label="Enviar o pedido"><ArrowUp size={16} /></button>
        </form>
      </footer>
    </aside>
  )
}
