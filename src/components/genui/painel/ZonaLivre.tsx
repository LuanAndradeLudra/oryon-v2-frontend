// A zona livre do Dashboard (desenho v2 §2 e §8): os painéis padrão (Agora e Relatórios, desenhados
// pelos componentes de sempre) e os painéis da pessoa, com o Copiloto montando à vista.
//
// Fluxo de um pedido: lê o catálogo de métricas (e a rede, se o pedido fala de unidades) → o
// interpretador devolve operações → a montagem aplica uma a uma, narrando → no fim, uma versão no
// histórico e um "Desfazer" que volta tudo de uma vez. Se a pessoa mexer no meio, a montagem pausa.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { showToast } from '@/hooks/useToast'
import type { AbaDoPainel } from '@/lib/abaDoPainel'
import { usePaineis, type VersaoDoPainel } from '../armazenamento'
import { fontesDoPainel, type MetricaDoCatalogoDoPainel } from '../fontes'
import { falaDeUnidades, interpretarPedido } from '../interpretador'
import { useMontagem } from '../montagem'
import { PedidoAoCopiloto } from '../PedidoAoCopiloto'
import { aplicarOperacao, MAX_PAINEIS, narrar, novoPainel, type Operacao, type TelaSpec } from '../tela'
import { ContextoDosPaineis } from './contexto'
import { PainelMontavel } from './PainelMontavel'

export const EXEMPLOS_DO_DASHBOARD = [
  'Monte um painel com agendamentos de ontem, fila agora, quanto a IA resolveu sozinha e negócios parados',
  'Coloque as unidades lado a lado',
  'Troque para barras',
  'Tire a fila',
  'Só este mês',
  'Ponha negócios parados no topo',
]

interface Props {
  aba: AbaDoPainel
  onAba: (a: AbaDoPainel) => void
  /** O painel padrão aberto (Agora ou Relatórios), desenhado como sempre. */
  padrao: ReactNode
}

type Resposta = { texto: string; entendeu: boolean }

const idDoPainel = () => `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

function proximoTitulo(existentes: string[]): string {
  if (!existentes.includes('Meu dia')) return 'Meu dia'
  for (let n = 2; ; n++) if (!existentes.includes(`Painel ${n}`)) return `Painel ${n}`
}

export function ZonaLivre({ aba, onAba, padrao }: Props) {
  const { user } = useAuth()
  const dono = user?.id ?? null
  const store = usePaineis(dono)
  const [searchParams, setSearchParams] = useSearchParams()
  const painelId = searchParams.get('painel')
  const spec = store.paineis.find((p) => p.painel === painelId) ?? null

  // O estado vivo dos painéis (as operações da montagem chegam antes do próximo render).
  const vivos = useRef(store.paineis)
  vivos.current = store.paineis
  const specVivo = (id: string | null) => (id ? vivos.current.find((p) => p.painel === id) ?? null : null)
  const guardar = useCallback((s: TelaSpec, opcoes?: Parameters<typeof store.salvar>[1]) => {
    vivos.current = vivos.current.some((p) => p.painel === s.painel) ? vivos.current.map((p) => (p.painel === s.painel ? s : p)) : [...vivos.current, s]
    store.salvar(s, opcoes)
  }, [store])

  const abrir = useCallback((id: string) => {
    setSearchParams((prev) => {
      const n = new URLSearchParams(prev)
      for (const k of ['aba', 'fila', 'filaPag', 'equipePag', 'verificarPag', 'periodo']) n.delete(k)
      n.set('painel', id)
      return n
    })
  }, [setSearchParams])

  // ─── Catálogo de métricas da empresa (uma vez; sem ele, só as fontes fixas) ───
  const catalogo = useRef<Promise<MetricaDoCatalogoDoPainel[]> | null>(null)
  const [metricas, setMetricas] = useState<MetricaDoCatalogoDoPainel[]>([])
  const lerCatalogo = useCallback(() => {
    catalogo.current ??= api.get<{ metricas?: MetricaDoCatalogoDoPainel[] }>('/home/metrics/catalog')
      .then((r) => (Array.isArray(r.data?.metricas) ? r.data.metricas : []))
      .catch(() => [])
    return catalogo.current
  }, [])
  useEffect(() => { void lerCatalogo().then(setMetricas) }, [lerCatalogo])
  const fontes = useMemo(() => fontesDoPainel(metricas), [metricas])

  // ─── A montagem ───
  const [resposta, setResposta] = useState<Resposta | null>(null)
  const [pensando, setPensando] = useState(false)
  const [realce, setRealce] = useState<{ id: string; n: number } | null>(null)
  const pedido = useRef<{ texto: string; resposta: string; painel: string | null; recusadas: string[]; trocando: boolean } | null>(null)

  useEffect(() => {
    if (!realce) return
    const t = setTimeout(() => setRealce(null), 1200)
    return () => clearTimeout(t)
  }, [realce])

  const montagem = useMontagem<Operacao>({
    narrar: (op) => narrar(op, specVivo(pedido.current?.painel ?? null)),
    aplicar: (op) => {
      const p = pedido.current
      if (!p) return
      const r = aplicarOperacao(op.op === 'criar_painel' ? null : specVivo(p.painel), op, { dono })
      if (!r.ok) { p.recusadas.push(r.motivo); return }
      guardar(r.spec)
      if (op.op === 'criar_painel') { p.painel = r.spec.painel; abrir(r.spec.painel) }
      const id = op.op === 'adicionar' ? op.bloco.id : 'blocoId' in op ? op.blocoId : null
      if (id) setRealce((x) => ({ id, n: (x?.n ?? 0) + 1 }))
    },
    aoTerminar: (interrompida) => {
      const p = pedido.current
      if (!p || p.trocando) return
      const s = specVivo(p.painel)
      if (s) guardar(s, { versao: `Copiloto: “${p.texto}”` })
      const recusadas = p.recusadas.length ? ` ${p.recusadas.length === 1 ? 'Uma mudança não entrou' : `${p.recusadas.length} mudanças não entraram`}: ${p.recusadas[0]}.` : ''
      setResposta({ texto: interrompida ? `Parei aqui. O que já entrou fica; “Desfazer” volta tudo.${recusadas}` : `${p.resposta}${recusadas}`, entendeu: true })
      showToast(interrompida ? 'Montagem parada' : 'Painel atualizado pelo Copiloto', 'success', { label: 'Desfazer', onClick: () => { store.desfazer() } })
    },
  })

  const pedir = useCallback(async (texto: string) => {
    if (montagem.estado !== 'parada' && pedido.current) { pedido.current.trocando = true; montagem.parar() }
    setResposta(null)
    setPensando(true)
    try {
      const [cat, rede] = await Promise.all([
        lerCatalogo(),
        falaDeUnidades(texto)
          ? api.get<{ unidades?: Array<{ nome: string }> }>('/networks/me')
            .then((r) => ({ unidades: (r.data?.unidades ?? []).map((u) => u.nome) }))
            .catch((e: { response?: { status?: number } }) => (e?.response?.status === 403 ? null : undefined))
          : Promise.resolve(undefined),
      ])
      const atual = specVivo(painelId)
      const i = interpretarPedido(texto, atual, {
        catalogo: cat,
        rede,
        titulosDosPaineis: vivos.current.map((p) => p.titulo),
        novoIdDePainel: idDoPainel,
      })
      if (!i.operacoes.length) { setResposta({ texto: i.resposta, entendeu: i.entendeu }); return }
      if (i.operacoes[0].op === 'criar_painel' && vivos.current.length >= MAX_PAINEIS) {
        setResposta({ texto: `Você já tem ${MAX_PAINEIS} painéis. Exclua um para eu montar outro.`, entendeu: false })
        return
      }
      store.marcarPasso()
      pedido.current = { texto, resposta: i.resposta, painel: atual?.painel ?? null, recusadas: [], trocando: false }
      montagem.iniciar(i.operacoes)
    } finally {
      setPensando(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [montagem.estado, painelId, lerCatalogo, store])

  // ─── A pessoa edita (mesmas operações; a montagem em curso pausa e o que ela fez vence) ───
  const operar = useCallback((op: Operacao, descricao: string) => {
    if (montagem.estado === 'montando') montagem.pausar()
    const r = aplicarOperacao(specVivo(painelId), op, { dono })
    if (!r.ok) { showToast(`Não deu: ${r.motivo}.`, 'error'); return }
    guardar(r.spec, { versao: descricao, desfazer: true })
    showToast(descricao.charAt(0).toUpperCase() + descricao.slice(1), 'success', { label: 'Desfazer', onClick: () => { store.desfazer() } })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [montagem.estado, painelId, dono, guardar, store])

  const novo = useCallback(() => {
    const s = novoPainel(idDoPainel(), proximoTitulo(vivos.current.map((p) => p.titulo)), dono)
    guardar(s, { versao: 'Painel criado', desfazer: true })
    abrir(s.painel)
    setResposta(null)
    // A caixa do Copiloto já fica pronta para o pedido.
    requestAnimationFrame(() => document.getElementById('copiloto-pedido')?.focus())
  }, [dono, guardar, abrir])

  const ctx = useMemo(() => ({
    paineis: store.paineis.map((p) => ({ id: p.painel, titulo: p.titulo })),
    ativo: spec?.painel ?? null,
    abrir,
    novo,
    cheio: store.paineis.length >= MAX_PAINEIS,
  }), [store.paineis, spec?.painel, abrir, novo])

  const sairDoPainel = (mensagem: string) => {
    onAba('agora')
    showToast(mensagem, 'success', { label: 'Desfazer', onClick: () => { store.desfazer() } })
  }

  return (
    <ContextoDosPaineis.Provider value={ctx}>
      {spec ? (
        <PainelMontavel
          spec={spec}
          aba={aba}
          onAba={onAba}
          operar={operar}
          fontes={fontes}
          realce={realce}
          historico={store.historico(spec.painel)}
          podeDesfazer={store.podeDesfazer}
          aoDesfazer={() => { if (montagem.estado !== 'parada' && pedido.current) { pedido.current.trocando = true; montagem.parar() } store.desfazer() }}
          aoRenomear={(titulo) => operar({ op: 'renomear', alvo: 'painel', titulo }, `O painel agora se chama “${titulo}”`)}
          aoRestaurar={(v: VersaoDoPainel) => {
            guardar(v.spec, { versao: `Voltou à versão das ${new Date(v.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}`, desfazer: true })
            showToast('Voltou à versão escolhida', 'success', { label: 'Desfazer', onClick: () => { store.desfazer() } })
          }}
          aoVoltarAoPadrao={() => { store.voltarAoPadrao(); sairDoPainel('Voltou ao padrão: Agora e Relatórios') }}
          aoExcluir={() => { store.excluir(spec.painel); sairDoPainel(`Painel “${spec.titulo}” excluído`) }}
        />
      ) : padrao}
      <div className="genui-doca -mx-4 -mb-4 mt-2">
        <PedidoAoCopiloto
          placeholder={spec ? `Peça uma mudança em “${spec.titulo}”` : 'Peça um painel ao Copiloto'}
          exemplos={EXEMPLOS_DO_DASHBOARD}
          aoPedir={(t) => { void pedir(t) }}
          estado={montagem.estado}
          narracao={montagem.narracao}
          resposta={resposta}
          aoFecharResposta={() => setResposta(null)}
          aoContinuar={montagem.continuar}
          aoParar={montagem.parar}
          pensando={pensando}
        />
      </div>
    </ContextoDosPaineis.Provider>
  )
}
