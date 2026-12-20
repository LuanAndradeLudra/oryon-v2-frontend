import { useEffect, useRef } from 'react'
import type { CampoManual } from './api'
import type { criarCanal } from './canalNavegador'

// A digitação acontece no próprio Chrome. Envia o texto consolidado, sem aguardar uma ida e volta por tecla.
export function Edicao({ campo, guia, endereco, canal, sair, avisar, finalizar }: {
  finalizar: React.MutableRefObject<(() => void) | null>
  campo: CampoManual; guia: number; endereco: string; canal: ReturnType<typeof criarCanal>
  sair: () => void; avisar: (texto: string) => void
}) {
  const timer = useRef<number | undefined>(undefined)
  const enviado = useRef(campo.valor)
  const valorAtual = useRef(campo.valor)
  const compondo = useRef(false)
  const enviar = (valor: string, buscar = false) => {
    window.clearTimeout(timer.current)
    if (!buscar && enviado.current === valor) return
    enviado.current = valor
    void canal.enviar('digitar', { guia, endereco, campo: campo.id, valor, buscar }).catch(() =>
      avisar(buscar ? 'O site não permite esta pesquisa pelo painel.' : 'O campo mudou. Clique nele para editar de novo.'))
  }
  useEffect(() => {
    finalizar.current = () => { enviar(valorAtual.current); sair() }
    return () => { finalizar.current = null }
  })
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const mudou = (valor: string) => {
    valorAtual.current = valor
    window.clearTimeout(timer.current)
    if (!compondo.current) timer.current = window.setTimeout(() => enviar(valor), 75)
  }
  return <input autoFocus className="nv-campo" aria-label={campo.pesquisa ? 'Pesquisar no site' : 'Texto no site'}
    autoComplete="off" spellCheck={false} defaultValue={campo.valor} maxLength={Math.min(1000, campo.limite)}
    style={{ left: campo.x * 100 + '%', top: campo.y * 100 + '%', width: campo.largura * 100 + '%',
      height: campo.altura * 100 + '%', fontSize: Math.min(24, Math.max(14, campo.fonte)) }}
    onFocus={e => e.target.select()}
    onCompositionStart={() => { compondo.current = true; window.clearTimeout(timer.current) }}
    onCompositionEnd={e => { compondo.current = false; mudou(e.currentTarget.value) }}
    onChange={e => mudou(e.currentTarget.value)}
    onBlur={e => { enviar(e.currentTarget.value); sair() }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); sair() }
      if (e.key === 'Enter') { e.preventDefault(); enviar(e.currentTarget.value, campo.pesquisa); sair() }
    }} />
}
