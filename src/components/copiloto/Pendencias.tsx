// ─── Pendências e "O que sabe" (ORY-198) ─────────────────────────────────────
//
// Pendências: o que o Copiloto propôs para a memória da conta. Vale para a equipe toda, então só a
// gestão decide; nada entra na memória sem essa aprovação.
// O que sabe: a memória da conta (regras da casa, decisões, glossário) e as preferências da pessoa.

import { useCallback, useEffect, useState } from 'react'
import { Banner } from '@/components/ui/Banner'
import { Button } from '@/components/ui/Button'
import { copilotoApi, ErroDoCopiloto, type ArquivoDeMemoria, type PropostaDeMemoria } from './api'
import { TextoRico } from './TextoRico'

const ONDE: Record<string, string> = { 'regras-da-casa.md': 'Regras da casa', 'decisoes.md': 'Decisões da equipe', 'glossario.md': 'Glossário' }
const quando = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

export function Pendencias() {
  const [itens, setItens] = useState<PropostaDeMemoria[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [decidindo, setDecidindo] = useState<string | null>(null)
  const carregar = useCallback(() => {
    copilotoApi.propostas().then(setItens).catch((e: unknown) => setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para carregar as pendências.'))
  }, [])
  useEffect(carregar, [carregar])

  const decidir = async (id: string, aprovar: boolean) => {
    setDecidindo(id)
    setErro(null)
    try {
      await copilotoApi.decidirProposta(id, aprovar)
      setItens((l) => l?.filter((p) => p.id !== id) ?? null)
    } catch (e) {
      setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para registrar a decisão.')
      carregar()
    } finally {
      setDecidindo(null)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <div>
        <h2 className="text-base font-semibold text-surface-50">Pendências</h2>
        <p className="text-sm text-surface-400">O que o Copiloto propôs guardar na memória da conta. Vale para a equipe toda: só entra se você aprovar.</p>
      </div>
      {erro && <Banner variant="warning">{erro}</Banner>}
      {itens === null && !erro && <p className="text-sm text-surface-400" role="status">Carregando…</p>}
      {itens?.length === 0 && <p className="text-sm text-surface-400">Nada esperando a sua decisão.</p>}
      <ul className="space-y-3">
        {itens?.map((p) => (
          <li key={p.id} className="space-y-2 rounded-xl border border-surface-700 bg-surface-900 p-4">
            <p className="text-xs text-surface-400">{ONDE[p.caminho] ?? p.caminho} · proposto em {quando(p.criadaEm)}</p>
            <p className="text-sm text-surface-50">{p.texto}</p>
            {p.motivo && <p className="text-xs text-surface-400">Por quê: {p.motivo}</p>}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="neutral" disabled={decidindo === p.id} onClick={() => decidir(p.id, false)}>Recusar</Button>
              <Button size="sm" variant="primary" disabled={decidindo === p.id} onClick={() => decidir(p.id, true)}>Guardar na memória</Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

const NOME_DO_ARQUIVO = (caminho: string) => ONDE[caminho.replace(/^\//, '')] ?? (caminho.includes('preferencias') ? 'Suas preferências' : caminho.replace(/^\//, '').replace(/\.md$/, ''))

function Arquivos({ itens }: { itens: ArquivoDeMemoria[] }) {
  if (!itens.length) return <p className="text-sm text-surface-400">Nada guardado ainda.</p>
  return (
    <div className="space-y-3">
      {itens.map((a) => (
        <section key={a.caminho} className="rounded-xl border border-surface-700 bg-surface-900 p-4" aria-label={NOME_DO_ARQUIVO(a.caminho)}>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-surface-400">{NOME_DO_ARQUIVO(a.caminho)}</h4>
          {/* O título do arquivo já está no cabeçalho do cartão. */}
          <TextoRico texto={a.conteudo.replace(/^#[^\n]*\n+/, '')} />
        </section>
      ))}
    </div>
  )
}

export function OQueSabe() {
  const [m, setM] = useState<{ conta: ArquivoDeMemoria[]; pessoa: ArquivoDeMemoria[] } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    copilotoApi.memoria().then(setM).catch((e: unknown) => setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para ler a memória.'))
  }, [])
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <div>
        <h2 className="text-base font-semibold text-surface-50">O que o Copiloto sabe</h2>
        <p className="text-sm text-surface-400">Ele consulta isto antes de agir. A memória da conta só muda pelas Pendências; as suas preferências, ele ajusta quando você diz como prefere.</p>
      </div>
      {erro && <Banner variant="warning">{erro}</Banner>}
      {!m && !erro && <p className="text-sm text-surface-400" role="status">Carregando…</p>}
      {m && (
        <>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-surface-100">Da conta (vale para a equipe toda)</h3>
            <Arquivos itens={m.conta} />
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-surface-100">Suas preferências</h3>
            <Arquivos itens={m.pessoa} />
          </div>
        </>
      )}
    </div>
  )
}
