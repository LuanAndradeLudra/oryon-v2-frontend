// ─── Camada do Copiloto: menus, modais e avisos (visual v5) ──────────────────
//
// Tudo o que flutua sai num portal `.c5.c5-camada` no <body>, para herdar os tokens do Copiloto.
// Menu: posicionado pelo gatilho (acima ou abaixo, alinhado à esquerda ou à direita); no celular vira
// folha de baixo com fundo escurecido. Fecha com Esc (o foco volta ao gatilho) ou clique fora; setas
// andam entre as opções. Modal: fundo + caixa centrada, Esc fecha. Avisos: no topo, somem em 2,8 s.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { IconeC5 } from './IconesDoCopiloto'
import { assinarAvisos, fecharAviso, lerAvisos } from './avisos'

export function CamadaC5({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null
  return createPortal(<div className="c5 c5-camada">{children}</div>, document.body)
}

const ehCelular = () => typeof window !== 'undefined' && window.innerWidth < 768

export function MenuC5({ aberto, aoFechar, ancora, lado = 'cima', alinhar = 'esquerda', largura, rotulo, papel = 'menu', manterFoco, className, children }: {
  aberto: boolean
  aoFechar: () => void
  ancora: RefObject<HTMLElement | null>
  lado?: 'cima' | 'baixo'
  alinhar?: 'esquerda' | 'direita'
  largura?: number
  rotulo?: string
  papel?: 'menu' | 'listbox' | 'dialog'
  /** Paletas: o foco fica no campo de texto. */
  manterFoco?: boolean
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties>({})
  const [celular, setCelular] = useState(ehCelular)
  useLayoutEffect(() => {
    if (!aberto) return
    const medir = () => {
      const cel = ehCelular(); setCelular(cel)
      const a = ancora.current?.getBoundingClientRect()
      if (!a || cel) { setPos({}); return }
      const W = window.innerWidth, H = window.innerHeight, w = largura ?? 300
      const p: CSSProperties = { width: w }
      if (lado === 'cima') { p.bottom = H - a.top + 8; p.maxHeight = a.top - 16 } else { p.top = a.bottom + 6; p.maxHeight = H - a.bottom - 16 }
      if (alinhar === 'direita') p.right = Math.max(8, W - a.right)
      else p.left = Math.max(8, Math.min(a.left, W - w - 8))
      p.transformOrigin = `${lado === 'cima' ? 'bottom' : 'top'} ${alinhar === 'direita' ? 'right' : 'left'}`
      setPos(p)
    }
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [aberto, ancora, lado, alinhar, largura])
  useEffect(() => {
    if (!aberto) return
    if (!manterFoco) {
      const alvo = ref.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? ref.current?.querySelector<HTMLElement>('.c5-opcao')
      alvo?.focus({ preventScroll: true })
    }
    const fora = (e: PointerEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || ancora.current?.contains(t)) return
      aoFechar()
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); aoFechar(); ancora.current?.focus?.() }
      if (manterFoco) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const ops = [...(ref.current?.querySelectorAll<HTMLElement>('.c5-opcao') ?? [])]
        if (!ops.length) return
        e.preventDefault()
        const i = ops.indexOf(document.activeElement as HTMLElement)
        ops[(i + (e.key === 'ArrowDown' ? 1 : -1) + ops.length) % ops.length].focus()
      }
    }
    document.addEventListener('pointerdown', fora, true)
    document.addEventListener('keydown', tecla, true)
    return () => { document.removeEventListener('pointerdown', fora, true); document.removeEventListener('keydown', tecla, true) }
  }, [aberto, aoFechar, ancora, manterFoco])
  if (!aberto) return null
  return (
    <CamadaC5>
      {celular && <div className="c5-menu-fundo" onClick={aoFechar} />}
      <div ref={ref} role={papel} aria-label={rotulo} className={cn('c5-menu', celular && 'c5-folha-baixo', className)} style={celular ? undefined : { ...pos, position: 'fixed' }}>
        {children}
      </div>
    </CamadaC5>
  )
}

export function ModalC5({ aberto, aoFechar, rotulo, tipo, className, children }: {
  aberto: boolean
  aoFechar: () => void
  rotulo: string
  tipo?: 'config' | 'confirma'
  className?: string
  children: ReactNode
}) {
  useEffect(() => {
    if (!aberto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); aoFechar() } }
    document.addEventListener('keydown', tecla, true)
    return () => document.removeEventListener('keydown', tecla, true)
  }, [aberto, aoFechar])
  if (!aberto) return null
  return (
    <CamadaC5>
      <div className="c5-fundo-modal" onClick={aoFechar} />
      <div role={tipo === 'confirma' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-label={rotulo} className={cn('c5-modal', tipo && `c5-${tipo}`, className)}>
        {children}
      </div>
    </CamadaC5>
  )
}

/** Confirmação: título, texto e o botão (perigo opcional). */
export function ConfirmacaoC5({ aberta, titulo, texto, botao, perigo, aoConfirmar, aoFechar }: {
  aberta: boolean; titulo: string; texto: ReactNode; botao: string; perigo?: boolean; aoConfirmar: () => void; aoFechar: () => void
}) {
  return (
    <ModalC5 aberto={aberta} aoFechar={aoFechar} rotulo={titulo} tipo="confirma">
      <div className="c5-corpo"><h2>{titulo}</h2><p>{texto}</p></div>
      <div className="c5-pe">
        <button type="button" className="c5-bt-sec" onClick={aoFechar}>Cancelar</button>
        <button type="button" className={cn('c5-bt-pri', perigo && 'c5-perigo')} autoFocus onClick={() => { aoFechar(); aoConfirmar() }}>{botao}</button>
      </div>
    </ModalC5>
  )
}

// ─── Avisos flutuantes (a fila fica em avisos.ts) ────────────────────────
export function AvisosC5() {
  const lista = useSyncExternalStore(assinarAvisos, lerAvisos, lerAvisos)
  if (!lista.length) return null
  return (
    <CamadaC5>
      {lista.map((a) => (
        <div key={a.id} className="c5-aviso-flut" role={a.erro ? 'alert' : 'status'}>
          <IconeC5 nome={a.icone} tamanho={16} />
          <span style={a.erro ? { color: 'var(--danger)' } : undefined}>{a.texto}</span>
          {a.erro && <button type="button" className="c5-lnk" onClick={() => fecharAviso(a.id)}>Fechar</button>}
        </div>
      ))}
    </CamadaC5>
  )
}
