import { useCallback, useState, useEffect } from 'react'
import { Plus, Search, Pencil, Trash2, Copy, Zap } from 'lucide-react'
import axios from 'axios'
import { api, cannedResponsesApi } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { isAdminTier } from '@/lib/roleHelpers'
import { useEstadoNaUrl } from '@/hooks/useEstadoNaUrl'
import { SectionHeader } from '../SectionHeader'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { SkeletonTable } from '@/components/ui/Skeleton'
import { ConfirmModal } from '@/components/ui/Modal'
import { BotaoArquivar, SecaoDeArquivados } from '@/components/settings/arquivar/Arquivar'
import { QuickReplyModal } from '../modals/QuickReplyModal'
import { useToast } from '@/hooks/useToast'
import { useContextMenu } from '@/hooks/useContextMenu'
import type { ContextMenuEntry } from '@/components/ui/ContextMenu'
import { formatRelativeTime } from '@/lib/utils'
import type { CannedResponse } from '@/types'

// ── Row (extracted so it can own its own useContextMenu hook) ────────────────

function QuickReplyRow({
  response,
  canManage,
  onEdit,
  onDelete,
  onArquivar,
}: {
  onArquivar: () => void
  response: CannedResponse
  canManage: boolean
  onEdit: (r: CannedResponse) => void
  onDelete: (r: CannedResponse) => void
}) {
  const buildContextMenu = useCallback((): ContextMenuEntry[] => {
    const items: ContextMenuEntry[] = [
      ...(canManage ? [{ label: 'Editar', icon: Pencil, onClick: () => onEdit(response) }] : []),
      {
        label: 'Copiar atalho',
        icon: Copy,
        // SCRUM-485: shortcut já inclui a barra — não prefixar com '/'
        onClick: () => navigator.clipboard.writeText(response.shortcut).catch(() => {}),
      },
      {
        label: 'Copiar conteúdo',
        icon: Copy,
        onClick: () => navigator.clipboard.writeText(response.body).catch(() => {}),
      },
      ...(canManage ? [{ separator: true } as ContextMenuEntry, { label: 'Excluir', icon: Trash2, danger: true, onClick: () => onDelete(response) }] : []),
    ]
    return items
  }, [response, canManage, onEdit, onDelete])
  const { onContextMenu } = useContextMenu(buildContextMenu)

  return (
    <tr onContextMenu={onContextMenu} className="hover:bg-[var(--rowhover)] transition-colors">
      <td className="px-3 py-3 first:pl-0 last:pr-0">
        <code className="shortcut-tag inline-block max-w-[180px] truncate align-bottom text-xs font-mono text-accent-dark bg-accent-soft px-2 py-1 rounded-[6px]" title={response.shortcut}>
          {response.shortcut}
        </code>
      </td>
      <td className="px-3 py-3 first:pl-0 last:pr-0">
        <p className="text-sm font-medium text-surface-100">{response.title}</p>
      </td>
      <td className="px-3 py-3 first:pl-0 last:pr-0 max-w-xs">
        <p className="text-xs text-surface-400 truncate">{response.body}</p>
      </td>
      <td className="px-3 py-3 first:pl-0 last:pr-0">
        <div>
          <p className="text-xs text-surface-300">{response.createdByName}</p>
          <p className="text-xs text-surface-500">{formatRelativeTime(response.createdAt)}</p>
        </div>
      </td>
      <td className="px-3 py-3 first:pl-0 last:pr-0">
        {canManage && (
          <div className="flex items-center gap-1 justify-end">
            <button
              onClick={() => onEdit(response)}
              className="p-1.5 rounded-[6px] text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <BotaoArquivar tipo="resposta_pronta" alvo={{ id: response.id }} nome={response.shortcut} aoFeito={onArquivar} />
            <button
              onClick={() => onDelete(response)}
              className="p-1.5 rounded-[6px] text-surface-400 hover:text-danger hover:bg-danger/10 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </td>
    </tr>
  )
}


function errorMessage(e: unknown, fallback: string): string {
  if (axios.isAxiosError(e)) {
    const msg = e.response?.data?.message
    if (Array.isArray(msg)) return msg.join(', ')
    if (typeof msg === 'string') return msg
    if (e.response?.status === 403) return 'Você não tem permissão para esta ação.'
  }
  return fallback
}

/**
 * `buscaNaUrl`: em /settings a busca vai para a URL (regra do PO). Aberta num
 * painel dentro de outra tela (ex.: compositor da conversa) fica local — a
 * chave `busca` da conversa é a busca da inbox e não pode ser sobrescrita.
 */
export function QuickReplies({ buscaNaUrl = true }: { buscaNaUrl?: boolean } = {}) {
  const { toast } = useToast()
  const { user: actor } = useAuth()
  const canManage = isAdminTier(actor?.role)
  const [responses, setResponses] = useState<CannedResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [buscaUrl, setBuscaUrl] = useEstadoNaUrl<string>('busca', { padrao: '' })
  const [buscaLocal, setBuscaLocal] = useState('')
  const search = buscaNaUrl ? buscaUrl : buscaLocal
  const setSearch = buscaNaUrl ? setBuscaUrl : setBuscaLocal
  const [modalOpen, setModalOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<CannedResponse | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CannedResponse | null>(null)
  const [fetchError, setFetchError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    setFetchError(false)
    cannedResponsesApi.fetchAll().then((list) => {
      setResponses(list)
      setLoading(false)
    }).catch(() => {
      setFetchError(true)
      setLoading(false)
    })
  }, [reloadKey])

  const filtered = responses.filter(
    (r) =>
      r.shortcut.toLowerCase().includes(search.toLowerCase()) ||
      r.title.toLowerCase().includes(search.toLowerCase()) ||
      r.body.toLowerCase().includes(search.toLowerCase())
  )

  const handleSave = async (data: { shortcut: string; title: string; body: string }) => {
    try {
      if (editTarget) {
        const r = await api.patch<CannedResponse>(`/canned-responses/${editTarget.id}`, data)
        setResponses((prev) => prev.map((x) => x.id === editTarget.id ? r.data : x))
        toast('Resposta atualizada.', 'success')
      } else {
        const r = await api.post<CannedResponse>('/canned-responses', data)
        setResponses((prev) => [...prev, r.data])
        toast('Resposta criada!', 'success')
      }
      setEditTarget(null)
    } catch (e) {
      toast(errorMessage(e, 'Não foi possível salvar a resposta.'), 'error')
      throw e
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await api.delete(`/canned-responses/${deleteTarget.id}`)
      setResponses((prev) => prev.filter((x) => x.id !== deleteTarget.id))
      toast('Resposta excluída.', 'success')
      setDeleteTarget(null)
    } catch (e) {
      toast(errorMessage(e, 'Não foi possível excluir a resposta.'), 'error')
    }
  }

  return (
    <div>
      <SectionHeader
        title="Respostas Rápidas"
        description="Crie atalhos de texto para agilizar o atendimento."
        action={
          canManage ? (
            <Button onClick={() => { setEditTarget(null); setModalOpen(true) }} leftIcon={<Plus className="w-4 h-4" />}>
              Nova resposta
            </Button>
          ) : null
        }
      />

      {/* Search */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400 pointer-events-none" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por atalho, título ou conteúdo..."
          className="pl-9"
        />
      </div>

      {/* Gramática nova: tabela densa é o conteúdo principal — largura total,
          sem chrome de card; header hairline + divisores hairline. */}
      <div className="overflow-x-auto">
        {loading ? (
          <SkeletonTable rows={5} cols={4} className="py-3" />
        ) : fetchError ? (
          <ErrorState
            compact
            onRetry={() => { setLoading(true); setReloadKey((k) => k + 1) }}
          />
        ) : filtered.length === 0 ? (
          search ? (
            <div className="p-10 text-center text-sm text-surface-400">
              Nenhuma resposta encontrada.
            </div>
          ) : canManage ? (
            <EmptyState
              icon={Zap}
              title="Nenhuma resposta rápida criada ainda"
              hint="Crie atalhos de texto para responder mais rápido no atendimento."
            />
          ) : (
            <div className="p-10 text-center text-sm text-surface-400">
              Nenhuma resposta rápida disponível.
            </div>
          )
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-surface-700">
                <th className="text-left px-3 py-2.5 first:pl-0 last:pr-0 text-2xs font-semibold text-surface-500 uppercase tracking-[.14em]">Atalho</th>
                <th className="text-left px-3 py-2.5 first:pl-0 last:pr-0 text-2xs font-semibold text-surface-500 uppercase tracking-[.14em]">Título</th>
                <th className="text-left px-3 py-2.5 first:pl-0 last:pr-0 text-2xs font-semibold text-surface-500 uppercase tracking-[.14em]">Preview</th>
                <th className="text-left px-3 py-2.5 first:pl-0 last:pr-0 text-2xs font-semibold text-surface-500 uppercase tracking-[.14em]">Criado por</th>
                <th className="px-3 py-2.5 first:pl-0 last:pr-0" />
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-700">
              {filtered.map((cr) => (
                <QuickReplyRow
                  key={cr.id}
                  response={cr}
                  canManage={canManage}
                  onEdit={(r) => { setEditTarget(r); setModalOpen(true) }}
                  onDelete={(r) => setDeleteTarget(r)}
                  onArquivar={() => setReloadKey((k) => k + 1)}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {canManage && <SecaoDeArquivados<CannedResponse> tipo="resposta_pronta" nomeDe={(r) => r.shortcut} idDe={(r) => r.id} recarregarLista={() => setReloadKey((k) => k + 1)} versao={responses.length} />}

      <QuickReplyModal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditTarget(null) }}
        editing={editTarget}
        onSave={handleSave}
      />

      <ConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir resposta rápida"
        impact={{ label: `Atalho ${deleteTarget?.shortcut ?? ''}`.trim(), tone: 'danger' }}
        description="Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        danger
      />
    </div>
  )
}
