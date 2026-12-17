// "Fixar no Dashboard": vira um painel escrito da pessoa, com os números lidos na hora pela ponte.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { avisar } from '../avisos'
import { useDesenhosDaConversa } from './desenhos'

const POR_QUE_NAO = { cheio: 'Você já tem o máximo de painéis. Exclua um no Dashboard para fixar outro.', sem_espaco: 'Não coube no armazenamento deste navegador.' } as const

/** `doMenu`: num menu, que fecha e desmonta o botão, quem guarda o painel criado é o menu. */
export function FixarNoDashboard({ titulo, codigo, doMenu }: { titulo: string; codigo: string; doMenu?: { painel: string | null; aoFixar: (painel: string | null) => void } }) {
  const { dono } = useDesenhosDaConversa()
  const [daqui, setDaqui] = useState<string | null>(null)
  if (!dono) return null
  const painel = doMenu ? doMenu.painel : daqui
  const comum = doMenu ? { role: 'menuitem', className: 'c5-opcao c5-uma' } : { className: 'c5-lnk' }
  const rotulo = (t: string) => (doMenu ? <span className="c5-txt"><span className="c5-nm">{t}</span></span> : t)
  if (painel) return <Link {...comum} to={`/dashboard?painel=${painel}`}>{rotulo('Abrir no Dashboard')}</Link>
  const fixar = async () => {
    const { fixarEscrito } = await import('@/components/genui/escrita/armazenamento')
    const r = fixarEscrito(dono, titulo, codigo)
    if (r.ok) { setDaqui(r.painel); avisar('Fixado no Dashboard') } else avisar(POR_QUE_NAO[r.motivo], 'fechar', true)
    doMenu?.aoFixar(r.ok ? r.painel : null)
  }
  return <button type="button" {...comum} onClick={() => void fixar()}>{rotulo('Fixar no Dashboard')}</button>
}
