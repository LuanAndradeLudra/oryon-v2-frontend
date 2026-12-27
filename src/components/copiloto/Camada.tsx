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
import { SAIDA_CURTA_MS, useSaida } from './saida'

export function CamadaC5({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null
  return createPortal(<div className="c5 c5-camada">{children}</div>, document.body)
}

const ehCelular = () => typeof window !== 'undefined' && window.innerWidth < 768
/** A altura em que um menu de quatro opções cabe sem rolar. */
const ALTURA_CONFORTAVEL = 400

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
      // Sem altura do lado pedido (a caixa no meio da tela inicial), o menu abre para o lado que tem mais espaço.
      const acima = a.top - 16, abaixo = H - a.bottom - 16
      const paraCima = lado === 'cima' ? !(acima < ALTURA_CONFORTAVEL && abaixo > acima) : abaixo < ALTURA_CONFORTAVEL && acima > abaixo
      if (paraCima) { p.bottom = H - a.top + 8; p.maxHeight = acima } else { p.top = a.bottom + 6; p.maxHeight = abaixo }
      if (alinhar === 'direita') p.right = Math.max(8, W - a.right)
      else p.left = Math.max(8, Math.min(a.left, W - w - 8))
      p.transformOrigin = `${paraCima ? 'bottom' : 'top'} ${alinhar === 'direita' ? 'right' : 'left'}`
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
  const { montado, saindo } = useSaida(aberto, SAIDA_CURTA_MS)
  if (!montado) return null
  return (
    <CamadaC5>
      {celular && <div className={cn('c5-menu-fundo', saindo && 'c5-saindo')} onClick={saindo ? undefined : aoFechar} />}
      <div ref={ref} role={papel} aria-label={rotulo} aria-hidden={saindo || undefined} inert={saindo || undefined} className={cn('c5-menu', celular && 'c5-folha-baixo', saindo && 'c5-saindo', className)} style={celular ? undefined : { ...pos, position: 'fixed' }}>
        {children}
      </div>
    </CamadaC5>
  )
}

const FOCAVEIS = ['a[href]', 'button', 'input', 'select', 'textarea', 'summary', 'iframe', '[tabindex]'].map((s) => `${s}:not([tabindex="-1"])`).join(', ')

export function ModalC5({ aberto, aoFechar, rotulo, tipo, className, children }: {
  aberto: boolean
  aoFechar: () => void
  rotulo: string
  tipo?: 'config' | 'confirma'
  className?: string
  children: ReactNode
}) {
  const janela = useRef<HTMLDivElement>(null)
  // Quem chama passa uma função nova a cada desenho: o efeito não pode recomeçar (devolveria o foco no meio).
  const fechar = useRef(aoFechar)
  fechar.current = aoFechar
  // A janela prende o foco enquanto está aberta e o devolve a quem a abriu (WCAG 2.4.3): sem isso o foco ficava no
  // botão atrás dela, e o Tab andava pela página escondida.
  useEffect(() => {
    if (!aberto) return
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const el = janela.current
    if (el && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ?? el).focus({ preventScroll: true })
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); fechar.current(); return }
      if (e.key !== 'Tab' || !el) return
      const focaveis = [...el.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((x) => !x.hasAttribute('disabled') && !x.closest('[hidden]'))
      if (!focaveis.length) { e.preventDefault(); return }
      const [primeiro, ultimo] = [focaveis[0], focaveis[focaveis.length - 1]]
      if (e.shiftKey && (document.activeElement === primeiro || document.activeElement === el)) { e.preventDefault(); ultimo.focus() }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus() }
    }
    document.addEventListener('keydown', tecla, true)
    return () => {
      document.removeEventListener('keydown', tecla, true)
      if (antes?.isConnected) antes.focus({ preventScroll: true })
    }
  }, [aberto])
  const { montado, saindo } = useSaida(aberto)
  if (!montado) return null
  return (
    <CamadaC5>
      <div className={cn('c5-fundo-modal', saindo && 'c5-saindo')} onClick={saindo ? undefined : aoFechar} />
      <div ref={janela} tabIndex={-1} role={tipo === 'confirma' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-label={rotulo} aria-hidden={saindo || undefined} inert={saindo || undefined} className={cn('c5-modal', tipo && `c5-${tipo}`, saindo && 'c5-saindo', className)}>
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
