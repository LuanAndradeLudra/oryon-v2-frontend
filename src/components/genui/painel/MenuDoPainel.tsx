// O menu do painel: renomear, histórico de versões, voltar ao padrão e excluir.

import { useState } from 'react'
import { History, MoreHorizontal, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { horaDeBrasilia } from '../regras'
import type { VersaoDoPainel } from '../armazenamento'
import type { TelaSpec } from '../tela'

export function MenuDoPainel({ spec, historico, aoRenomear, aoRestaurar, aoVoltarAoPadrao, aoExcluir }: {
  spec: TelaSpec
  historico: VersaoDoPainel[]
  aoRenomear: (titulo: string) => void
  aoRestaurar: (v: VersaoDoPainel) => void
  aoVoltarAoPadrao: () => void
  aoExcluir: () => void
}) {
  const [aberto, setAberto] = useState(false)
  const [janela, setJanela] = useState<'nome' | 'historico' | null>(null)
  const [nome, setNome] = useState(spec.titulo)
  return (
    <>
      <Dropdown
        open={aberto}
        onClose={() => setAberto(false)}
        align="right"
        className="w-60"
        anchor={
          <Button variant="neutral" size="sm" iconOnly aria-label="Opções do painel" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
            <MoreHorizontal className="w-4 h-4" aria-hidden />
          </Button>
        }
      >
        <DropdownItem icon={Pencil} onClick={() => { setAberto(false); setNome(spec.titulo); setJanela('nome') }}>Renomear</DropdownItem>
        <DropdownItem icon={History} disabled={!historico.length} onClick={() => { setAberto(false); setJanela('historico') }}>Histórico</DropdownItem>
        <DropdownSeparator />
        <DropdownItem icon={RotateCcw} onClick={() => { setAberto(false); aoVoltarAoPadrao() }}>Voltar ao padrão</DropdownItem>
        <DropdownItem icon={Trash2} danger onClick={() => { setAberto(false); aoExcluir() }}>Excluir este painel</DropdownItem>
      </Dropdown>

      <Modal
        open={janela === 'nome'}
        onClose={() => setJanela(null)}
        title="Renomear o painel"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="neutral" size="sm" onClick={() => setJanela(null)}>Cancelar</Button>
            <Button size="sm" disabled={!nome.trim()} onClick={() => { aoRenomear(nome.trim()); setJanela(null) }}>Salvar</Button>
          </div>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); if (nome.trim()) { aoRenomear(nome.trim()); setJanela(null) } }}>
          <label htmlFor="genui-nome-do-painel" className="block text-xs font-medium text-surface-300 mb-1.5">Nome</label>
          <Input id="genui-nome-do-painel" size="lg" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} autoFocus />
        </form>
      </Modal>

      <Modal open={janela === 'historico'} onClose={() => setJanela(null)} title="Histórico do painel">
        <p className="text-xs text-surface-400 mb-3">As últimas mudanças, da mais nova para a mais antiga. Voltar a uma versão também pode ser desfeito.</p>
        <ol className="flex flex-col divide-y divide-surface-700/60">
          {historico.map((v, i) => (
            <li key={`${v.em}-${i}`} className="flex items-center gap-3 py-2.5">
              <span className="text-xs tabular-nums text-surface-400 w-11 flex-shrink-0">{horaDeBrasilia(v.em)}</span>
              <span className="flex-1 min-w-0 text-[13px] text-surface-100 break-words">{v.descricao}</span>
              {i === 0
                ? <span className="text-2xs text-surface-400">atual</span>
                : <Button variant="neutral" size="sm" onClick={() => { aoRestaurar(v); setJanela(null) }}>Voltar a esta</Button>}
            </li>
          ))}
        </ol>
      </Modal>
    </>
  )
}
