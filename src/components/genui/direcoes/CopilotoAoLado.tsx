// O Copiloto ao lado (desenho v2 §16): painel lateral que empurra o conteúdo, com o pedido, os passos
// que ele está fazendo (cada um com o raciocínio curto) e os controles Parar, Continuar e Pular.

import { Check, Pause, Play, SkipForward, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Marca } from '@/components/copiloto/Marca'
import '@/components/copiloto/v5.css'
import type { EstadoDaCoreografia } from './coreografia'
import { situacaoDoPasso } from './coreografia'

export interface PassoVisivel {
  id: string
  /** O que fica escrito quando o passo termina. */
  feito: string
  /** O que aparece enquanto o passo está em andamento. */
  fazendo: string
}

export function CopilotoAoLado({
  pedido, passos, estado, aoPausar, aoContinuar, aoPular, aoFechar, contexto, rodape, acaoExtra,
}: {
  pedido: string | null
  passos: PassoVisivel[]
  estado: EstadoDaCoreografia
  aoPausar: () => void
  aoContinuar: () => void
  aoPular: () => void
  aoFechar: () => void
  /** O bloco selecionado que vai como contexto do próximo pedido. */
  contexto?: string | null
  rodape?: ReactNode
  acaoExtra?: ReactNode
}) {
  const trabalhando = estado.fase === 'tocando'
  const feitos = passos.filter((_, i) => situacaoDoPasso(estado, i) === 'feito').length
  return (
    <aside className="dv-cop" aria-label="Copiloto">
      <header className="dv-cop-cab">
        <span className="c5 dv-cop-marca"><Marca estado={trabalhando ? 'vivo' : estado.fase === 'pausada' ? 'espera' : 'parado'} tamanho={18} /></span>
        <b>Copiloto</b>
        <span className="dv-cop-status" aria-live="polite">
          {trabalhando ? 'trabalhando' : estado.fase === 'pausada' ? 'pausado' : pedido ? 'pronto' : ''}
        </span>
        <button type="button" className="dv-icbt" onClick={aoFechar} aria-label="Fechar o Copiloto"><X size={16} /></button>
      </header>

      <div className="dv-cop-corpo">
        {pedido ? (
          <>
            <div className="dv-cop-pedido"><span className="dv-cop-quem">Você</span><p>{pedido}</p></div>
            <div className="dv-cop-plano">
              <div className="dv-cop-plano-cab">
                <span>Passos</span>
                <span className="dv-contador">{feitos}/{passos.length}</span>
              </div>
              <ol className="dv-passos">
                {passos.map((p, i) => {
                  const sit = situacaoDoPasso(estado, i)
                  return (
                    <li key={p.id} className="dv-passo" data-situacao={sit} aria-current={sit === 'atual' ? 'step' : undefined}>
                      <span className="dv-passo-icone" aria-hidden="true">{sit === 'feito' ? <Check size={12} strokeWidth={3} /> : null}</span>
                      <span className="dv-passo-texto">{sit === 'feito' ? p.feito : p.fazendo}</span>
                      <span className="dv-passo-tempo">{String(i + 1).padStart(2, '0')}</span>
                    </li>
                  )
                })}
              </ol>
            </div>
          </>
        ) : (
          <p className="dv-cop-vazio">Peça um painel ou uma campanha; os passos aparecem aqui.</p>
        )}
        {contexto && (
          <div className="dv-contexto">
            <span className="dv-contexto-rotulo">Bloco selecionado</span>
            <p><b>{contexto}</b>: o Copiloto vai usar este bloco como contexto no próximo pedido.</p>
          </div>
        )}
      </div>

      <footer className="dv-cop-pe">
        {(trabalhando || estado.fase === 'pausada') && (
          <div className="dv-cop-controles">
            {trabalhando
              ? <button type="button" className="dv-bt" onClick={aoPausar}><Pause size={14} />Parar</button>
              : <button type="button" className="dv-bt" onClick={aoContinuar}><Play size={14} />Continuar</button>}
            <button type="button" className="dv-bt" onClick={aoPular}><SkipForward size={14} />Pular para o fim</button>
            {acaoExtra}
          </div>
        )}
        {rodape}
        <div className="dv-cop-caixa" aria-disabled="true">
          <span>{contexto ? `Pergunte sobre “${contexto}”…` : 'Peça uma mudança…'}</span>
          <span className="dv-cop-caixa-nota">nesta rodada o pedido é só a reprodução</span>
        </div>
      </footer>
    </aside>
  )
}
