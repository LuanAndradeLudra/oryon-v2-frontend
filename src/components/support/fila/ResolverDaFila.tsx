import { useState } from 'react'
import { Archive, Check, ChevronDown, PenLine } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { DESFECHOS, MOTIVOS_DA_OCO, type Desfecho } from './textosPadrao'

/**
 * "RESOLVER ▾" / "ENCERRAR ▾" (ORY-139) — o caminho de 1 clique, o mesmo na
 * barra de lote e no painel do chamado.
 *  • Chamado (SUP): uma opção por CAUSA. A tela manda só a causa, com o texto
 *    vazio; o backend grava o texto padrão (ORY-134), que aparece aqui só para
 *    a equipe saber o que a empresa vai ler.
 *  • Ocorrência interna (OCO): motivos prontos, enviados ao encerrar.
 *  • "Escrever…" leva ao compositor, para o caso que pede texto próprio.
 */
export function ResolverDaFila({ interno, onEscolher, onEscrever, largo = false, rotulo, desabilitado = false }: {
  interno: boolean
  onEscolher: (d: Desfecho) => void
  onEscrever?: () => void
  largo?: boolean
  rotulo?: string
  desabilitado?: boolean
}) {
  const [aberto, setAberto] = useState(false)
  const opcoes = interno ? MOTIVOS_DA_OCO : DESFECHOS
  return (
    <Dropdown open={aberto} onClose={() => setAberto(false)} align="right" className="w-[320px]" wrapperClassName={largo ? 'w-full' : undefined} anchor={(
      <Button size="sm" variant={interno ? 'neutral' : 'primary'} className={largo ? 'w-full' : undefined} disabled={desabilitado}
        aria-haspopup="menu" aria-expanded={aberto}
        leftIcon={interno ? <Archive className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />} rightIcon={<ChevronDown className="w-3.5 h-3.5" />}
        onClick={() => setAberto((v) => !v)}>
        {rotulo ?? (interno ? 'Encerrar' : 'Resolver')}
      </Button>
    )}>
      <p className="px-3 pt-2 pb-1 text-[11.5px] text-surface-400">
        {interno ? 'Encerrar com o motivo (só a equipe vê)' : 'Resolver pela causa: a empresa recebe o texto abaixo'}
      </p>
      {opcoes.map((d) => (
        <DropdownItem key={d.id} className="h-auto py-1.5 items-start" onClick={() => { setAberto(false); onEscolher(d) }}>
          <span className="flex flex-col py-0.5 text-left">
            <span className="text-surface-50">{d.titulo}</span>
            <span className="text-[11.5px] text-surface-400 leading-snug whitespace-normal">{d.texto}</span>
          </span>
        </DropdownItem>
      ))}
      {onEscrever && (
        <>
          <DropdownSeparator />
          <DropdownItem icon={PenLine} onClick={() => { setAberto(false); onEscrever() }}>
            {interno ? 'Escrever outro motivo…' : 'Escrever a resposta…'}
          </DropdownItem>
        </>
      )}
    </Dropdown>
  )
}
