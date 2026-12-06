import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'
import { adminSupportApi } from '@/services/supportApi'
import type { ItemDaFila } from '@/types/support'
import { candidatosAPrincipal, type EscolhaDoPrincipal } from './principalDoDuplicado'
import { motivoDaFalha } from './modeloDaFila'
import { StatusNaFila } from './PecasDaFila'

/**
 * ORY-131 (B) — "Duplicado de outro chamado…": a equipe escolhe o chamado que
 * segue com o acompanhamento, entre os abertos da MESMA empresa. O duplicado é
 * encerrado sem resposta; as mensagens, o relato e quem relatou vão para o principal.
 */
export function EscolherChamadoPrincipal({ escolha, onEscolher, onFechar }: {
  escolha: EscolhaDoPrincipal | null
  onEscolher: (principal: { id: string; numero: string }) => void
  onFechar: () => void
}) {
  const [estado, setEstado] = useState<{ chave: string; itens: ItemDaFila[] | null; erro: string | null } | null>(null)
  const [busca, setBusca] = useState('')
  const chave = escolha ? `${escolha.tenantId}:${escolha.excluir.join(',')}` : ''

  useEffect(() => {
    if (!escolha) return
    let vivo = true
    adminSupportApi.listar({ empresa: escolha.tenantId, situacao: 'abertos', limite: 100 })
      .then((p) => { if (vivo) setEstado({ chave, itens: p.itens, erro: null }) })
      .catch((err) => { if (vivo) setEstado({ chave, itens: null, erro: motivoDaFalha(err) }) })
    return () => { vivo = false }
  }, [chave]) // eslint-disable-line react-hooks/exhaustive-deps

  const atual = estado?.chave === chave ? estado : null
  const candidatos = atual?.itens && escolha ? candidatosAPrincipal(atual.itens, escolha.excluir, busca) : []
  const fechar = () => { setBusca(''); onFechar() }

  return (
    <Modal open={!!escolha} onClose={fechar} title="Duplicado de qual chamado?" className="max-w-[520px]">
      {escolha && (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-surface-300 leading-snug">
            Chamados em aberto de <b className="text-surface-100">{escolha.tenantNome}</b>. O escolhido segue com o acompanhamento e recebe
            as mensagens e o relato; {escolha.excluir.length > 1 ? 'os outros são encerrados' : 'este é encerrado'} sem resposta, e a empresa pode reabrir.
          </p>
          <Input size="sm" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo número ou pelo relato"
            aria-label="Buscar o chamado principal" />
          {!atual && <div className="flex justify-center py-6"><Spinner /></div>}
          {atual?.erro && <p className="text-[13px] text-danger" role="alert">{atual.erro}</p>}
          {atual?.itens && !candidatos.length && (
            <p className="text-[13px] text-surface-400 py-4 text-center">
              {busca.trim() ? 'Nenhum chamado aberto com essa busca.' : 'Esta empresa não tem outro chamado em aberto.'}
            </p>
          )}
          {candidatos.length > 0 && (
            <ul className="flex flex-col max-h-[50vh] overflow-y-auto -mx-1" aria-label="Chamados em aberto da empresa">
              {candidatos.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => { setBusca(''); onEscolher({ id: x.id, numero: x.numero }) }}
                    className="w-full text-left rounded-[8px] px-2 py-2 hover:bg-surface-800 focus-visible:bg-surface-800 outline-none flex flex-col gap-1">
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-[12.5px] text-surface-50">{x.numero}</span>
                      <StatusNaFila status={x.status} />
                    </span>
                    <span className="text-[12.5px] text-surface-300 leading-snug line-clamp-2">{x.descricao}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  )
}
