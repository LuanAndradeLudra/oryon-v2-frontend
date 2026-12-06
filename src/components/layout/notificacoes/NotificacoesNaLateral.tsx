// ─── Notificações na lateral ─────────────────────────────────────────────────
//
// Item "Notificações" com o contador de não lidas, na base da lateral. Abre o painel como
// gaveta de altura inteira logo depois da lateral (a barra superior, onde ficava o sino,
// saiu em 06/12/2026).

import { useCallback, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { SidebarLink } from '@/components/ui/sidebar'
import { useLayer } from '@/contexts/LayerContext'
import { useNotifications } from '@/hooks/useNotifications'
import { bordaDaLateral } from '../bordaDaLateral'
import { NotificationsPanel } from './PainelDeNotificacoes'

export function NotificacoesNaLateral() {
  const { unreadCount } = useNotifications()
  const [aoLado, setAoLado] = useState<number | null>(null)
  const fechar = useCallback(() => setAoLado(null), [])
  // Esc fecha pelo LayerContext (o modal de detalhe aberto por cima fecha primeiro).
  useLayer(aoLado !== null, fechar)

  // O aviso leva a outra tela ("Ver chamado"): mudou a rota, o painel fecha.
  const { pathname, search } = useLocation()
  const rotaAtual = `${pathname}${search}`
  const [rotaDoPainel, setRotaDoPainel] = useState(rotaAtual)
  if (rotaDoPainel !== rotaAtual) {
    setRotaDoPainel(rotaAtual)
    if (aoLado !== null) setAoLado(null)
  }

  return (
    <>
      <SidebarLink
        icon={<Bell className="w-[16.5px] h-[16.5px]" />}
        label="Notificações"
        badge={unreadCount > 0 ? unreadCount : undefined}
        rotuloAcessivel={unreadCount > 0 ? `Notificações (${unreadCount > 9 ? '9+' : unreadCount} não lidas)` : 'Notificações'}
        abre="dialog"
        aberto={aoLado !== null}
        onClick={() => setAoLado((atual) => (atual === null ? bordaDaLateral() : null))}
      />
      {aoLado !== null && (
        <>
          <div className="overlay-scrim z-40" aria-hidden onMouseDown={fechar} />
          <NotificationsPanel aoLado={aoLado} />
        </>
      )}
    </>
  )
}
