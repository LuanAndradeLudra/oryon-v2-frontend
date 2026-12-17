// ─── Arquivar e ver os arquivados, igual nas seis telas de cadastro (onda 5, FER-19) ───
//
// O mínimo: o botão "Arquivar" em cada linha e, embaixo da lista, "Arquivados" com "Desarquivar". O desenho fino é da
// sessão de UI. O servidor recusa o que não pode (setor que atende uma linha, etapa com negócio aberto) e diz o motivo.

import { useCallback, useEffect, useState } from 'react'
import { Archive, ArchiveRestore } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/hooks/useToast'
import { getApiErrorMessage } from '@/lib/utils'
import { arquivarCadastro, listarArquivados, TEXTOS_DO_CADASTRO, type AlvoDoCadastro, type TipoDeCadastro } from '@/lib/arquivarCadastros'
import type { ComArquivo } from '@/lib/arquivados'

const artigo = (feminino: boolean) => (feminino ? 'A' : 'O')
const arquivadoA = (feminino: boolean) => (feminino ? 'arquivada' : 'arquivado')

/** O botão da linha. `aoFeito` atualiza a lista da tela (e o cache que os seletores leem). */
export function BotaoArquivar({ tipo, alvo, nome, aoFeito, className }: { tipo: TipoDeCadastro; alvo: AlvoDoCadastro; nome: string; aoFeito: () => void; className?: string }) {
  const { toast } = useToast()
  const [salvando, setSalvando] = useState(false)
  const t = TEXTOS_DO_CADASTRO[tipo]
  const arquivar = async () => {
    setSalvando(true)
    try {
      await arquivarCadastro(tipo, alvo, true)
      toast(`${artigo(t.feminino)} ${t.nome} “${nome}” foi ${arquivadoA(t.feminino)}. ${t.oQueMuda}`, 'success')
      aoFeito()
    } catch (err) {
      // 422: o servidor diz por que não arquiva (por exemplo, "o setor atende conversas de uma linha").
      toast(getApiErrorMessage(err, `Não deu para arquivar ${t.feminino ? 'a' : 'o'} ${t.nome} agora.`), 'error')
    } finally {
      setSalvando(false)
    }
  }
  return (
    <button
      type="button"
      onClick={() => void arquivar()}
      disabled={salvando}
      aria-label={`Arquivar ${nome}`}
      title={`Arquivar: ${t.oQueMuda}`}
      className={className ?? 'rounded-[6px] p-1.5 text-surface-400 hover:bg-[var(--rowhover)] hover:text-surface-100 disabled:opacity-50'}
    >
      <Archive className="h-3.5 w-3.5" />
    </button>
  )
}

/**
 * "Arquivados" embaixo da lista: fechada, só mostra o botão; aberta, lê os arquivados e deixa desarquivar.
 * `recarregarLista` atualiza a lista da tela quando algo volta a ser usado.
 */
export function SecaoDeArquivados<T extends ComArquivo>({ tipo, funilId, nomeDe, idDe, recarregarLista, versao = 0 }: {
  tipo: TipoDeCadastro
  funilId?: string
  nomeDe: (x: T) => string
  idDe: (x: T) => string
  recarregarLista: () => void
  /** Muda quando a lista da tela mudou (alguém arquivou): a seção aberta lê de novo. */
  versao?: number
}) {
  const { toast } = useToast()
  const [aberta, setAberta] = useState(false)
  const [itens, setItens] = useState<T[] | null>(null)
  const [erro, setErro] = useState(false)
  const [cortou, setCortou] = useState(false)
  const t = TEXTOS_DO_CADASTRO[tipo]

  const ler = useCallback(() => {
    listarArquivados<T>(tipo, funilId).then((l) => { setItens(l.itens); setCortou(l.cortou); setErro(false) }).catch(() => { setItens([]); setCortou(false); setErro(true) })
  }, [tipo, funilId])
  useEffect(() => { if (aberta) ler() }, [aberta, ler, versao])

  const desarquivar = async (x: T) => {
    try {
      await arquivarCadastro(tipo, { id: idDe(x), funilId }, false)
      toast(`${artigo(t.feminino)} ${t.nome} “${nomeDe(x)}” voltou a ser usad${t.feminino ? 'a' : 'o'}.`, 'success')
      ler()
      recarregarLista()
    } catch (err) {
      toast(getApiErrorMessage(err, `Não deu para desarquivar ${t.feminino ? 'a' : 'o'} ${t.nome} agora.`), 'error')
    }
  }

  return (
    <div className="mt-4">
      <Button size="sm" variant="ghost" onClick={() => setAberta((a) => !a)} aria-expanded={aberta} leftIcon={<Archive className="h-3.5 w-3.5" />}>
        {aberta ? 'Esconder arquivados' : 'Ver arquivados'}
      </Button>
      {aberta && (
        <div className="mt-2" role="region" aria-label="Arquivados">
          {itens === null ? <p className="text-xs text-surface-500">Lendo…</p>
            : erro ? <p className="text-xs text-surface-500">Não consegui ler os arquivados agora.</p>
              : itens.length === 0 ? <p className="text-xs text-surface-500">Nada arquivado.</p>
                : (
                  <ul className="divide-y divide-surface-700 rounded-[10px] border border-surface-700">
                    {itens.map((x) => (
                      <li key={idDe(x)} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="min-w-0 truncate text-sm text-surface-300"><bdi>{nomeDe(x)}</bdi></span>
                        <Button size="sm" variant="ghost" onClick={() => void desarquivar(x)} leftIcon={<ArchiveRestore className="h-3.5 w-3.5" />} aria-label={`Desarquivar ${nomeDe(x)}`}>Desarquivar</Button>
                      </li>
                    ))}
                  </ul>
                )}
          {cortou && <p className="mt-2 text-xs text-surface-500">Mostrei os primeiros arquivados; pode haver mais arquivados do que cabe aqui.</p>}
        </div>
      )}
    </div>
  )
}
