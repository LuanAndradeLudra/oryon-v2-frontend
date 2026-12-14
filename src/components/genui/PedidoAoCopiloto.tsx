// A caixa de pedido acoplada à tela: a mesma cara do Copiloto (CaixaDePedido, marca e tokens v5),
// sem levar a conversa inteira. Em cima da caixa fica a linha do Copiloto: a narração enquanto monta,
// "Pausei. Continuar?" quando a pessoa assume, e a resposta no fim (inclusive o "não entendi").

import { useState } from 'react'
import { CaixaDePedido } from '@/components/copiloto/CaixaDePedido'
import { Marca } from '@/components/copiloto/Marca'
import { IconeC5 } from '@/components/copiloto/IconesDoCopiloto'
import { cn } from '@/lib/utils'
import type { EstadoDaMontagem } from './montagem'
import '@/components/copiloto/v5.css'
import './genui.css'

interface Props {
  placeholder: string
  exemplos: string[]
  aoPedir: (texto: string) => void
  estado: EstadoDaMontagem
  narracao: string | null
  /** A última fala do Copiloto (some quando a pessoa pede de novo). */
  resposta: { texto: string; entendeu: boolean } | null
  aoFecharResposta: () => void
  aoContinuar: () => void
  aoParar: () => void
  /** Lendo o catálogo ou a rede antes de interpretar. */
  pensando?: boolean
  className?: string
}

export function PedidoAoCopiloto({
  placeholder, exemplos, aoPedir, estado, narracao, resposta, aoFecharResposta, aoContinuar, aoParar, pensando, className,
}: Props) {
  const [texto, setTexto] = useState('')
  const ocupado = estado !== 'parada' || !!pensando
  const enviar = (t = texto) => {
    const limpo = t.trim()
    if (!limpo) return
    setTexto('')
    aoPedir(limpo)
  }

  let linha: React.ReactNode = null
  if (estado === 'pausada') {
    linha = (
      <div className="genui-fala" role="status">
        <Marca estado="espera" tamanho={18} />
        <span className="genui-fala-texto">Pausei: o que você mudou vale. Continuar?</span>
        <span className="genui-fala-acoes">
          <button type="button" className="genui-bt genui-bt-forte" onClick={aoContinuar}>Continuar</button>
          <button type="button" className="genui-bt" onClick={aoParar}>Parar aqui</button>
        </span>
      </div>
    )
  } else if (estado === 'montando' || pensando) {
    linha = (
      <div className="genui-fala" role="status" aria-live="polite">
        <Marca estado="vivo" tamanho={18} />
        <span className="genui-fala-texto">{narracao ?? 'Lendo o que a conta tem…'}</span>
      </div>
    )
  } else if (resposta) {
    linha = (
      <div className={cn('genui-fala', !resposta.entendeu && 'genui-fala-aviso')} role="status" aria-live="polite">
        <Marca estado={resposta.entendeu ? 'parado' : 'espera'} tamanho={18} />
        <span className="genui-fala-texto">{resposta.texto}</span>
        <button type="button" className="genui-fechar" aria-label="Fechar a resposta" onClick={aoFecharResposta}>
          <IconeC5 nome="fechar" tamanho={16} />
        </button>
      </div>
    )
  }

  return (
    <div className={cn('c5 genui-pedido', className)}>
      {linha}
      {!ocupado && !texto && exemplos.length > 0 && (
        <div className="genui-exemplos" aria-label="Exemplos de pedido">
          {exemplos.map((e) => (
            <button key={e} type="button" className="genui-exemplo" onClick={() => enviar(e)} title={e}>{e}</button>
          ))}
        </div>
      )}
      <CaixaDePedido
        texto={texto}
        aoMudar={setTexto}
        aoEnviar={() => enviar()}
        aoParar={aoParar}
        ocupado={ocupado}
        podeParar={estado === 'montando'}
        placeholder={placeholder}
        fila={[]}
        aoTirarDaFila={() => undefined}
      />
      <p className="genui-nota">Nesta prévia o pedido é entendido por regras; na versão final, pelo Copiloto.</p>
    </div>
  )
}
