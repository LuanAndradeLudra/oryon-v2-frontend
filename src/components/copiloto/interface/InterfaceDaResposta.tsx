// A resposta em interface, ao vivo e gravada. O mesmo componente recebe o texto que chega e o texto final: a cada pedaço ele
// compila de novo, e o que já está na tela continua o mesmo elemento, com o controle onde a pessoa deixou.

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { compilar } from './compilador'
import { DaInterface } from './contexto'
import { guardar, lerGuardado, type EstadoGuardado } from './guardado'
import { montar, type Peca } from './motor'
import { Varias } from './Pecas'
import type { InterfaceGravada } from './tipos'
import { resumo } from './valores'

const SEM_CERCAS: readonly ReactNode[] = []
const MAX_SEM_PROVA = 6

/** A chave de cada caixa de marcar sem código: o rótulo e a vez dele, para valer mesmo que uma lista mude de ordem. */
function caixasDe(pecas: readonly Peca[]): Map<Peca, string> {
  const vezes = new Map<string, number>()
  const out = new Map<Peca, string>()
  const ver = (ps: readonly Peca[]): void => ps.forEach((p) => {
    if ('m' in p) return
    if (p.t === 'checkbox' && typeof p.p.aoMudar !== 'function') {
      const r = resumo(`${String(p.p.rotulo)}|${String(p.p.detalhe)}`)
      vezes.set(r, (vezes.get(r) ?? 0) + 1)
      out.set(p, `${r}-${vezes.get(r)}`)
    }
    ver(p.f)
  })
  ver(pecas)
  return out
}

/** A mesma fonte, citada de novo no mesmo pedaço da resposta, não ganha outro selo: vira ruído em volta dos números. */
function semRepetirFonte(pecas: readonly Peca[]): Peca[] {
  const limpar = (p: Peca, vistas: Set<string>): Peca => {
    if (!('m' in p)) return p.t === 'message' || p.t === 'svg' ? p : { ...p, f: p.f.map((x) => limpar(x, vistas)) }
    return { m: p.m.replace(/\s?\[(F\d{1,3})\]/g, (selo, f: string) => { if (vistas.has(f)) return ''; vistas.add(f); return selo }) }
  }
  return pecas.map((p) => limpar(p, new Set()))
}

export function InterfaceDaResposta({ texto, cercas = SEM_CERCAS, ui, aoPedir, aoVivo = false, guarda }: {
  texto: string
  /** Os blocos e artefatos no meio da resposta, na ordem dos `lugarDaCerca` do texto. */
  cercas?: readonly ReactNode[]
  /** A conferência dos números, que chega com a mensagem gravada. */
  ui?: InterfaceGravada
  aoPedir?: (pedido: string) => void
  aoVivo?: boolean
  /** Onde guardar o que a pessoa mexeu (`guardado.ts`). Sem ela, vale só enquanto a tela está aberta. */
  guarda?: string
}) {
  // Os valores dos `useState` da resposta, na ordem. Mudou um, a resposta inteira é montada de novo.
  const [estado, setEstado] = useState<EstadoGuardado>(() => lerGuardado(guarda))
  const mudar = useCallback((novo: EstadoGuardado) => { setEstado(novo); guardar(guarda, novo) }, [guarda])
  const c = useMemo(() => compilar(texto, { aoVivo }), [texto, aoVivo])
  const montada = useMemo(() => montar(c, { valores: estado.valores, aoMudar: (valores) => mudar({ valores, marcas: estado.marcas }) }), [c, estado, mudar])
  const semFonte = useMemo(() => new Map((ui?.semFonte ?? []).map((a) => [a.i, a.numeros])), [ui])
  const pecas = useMemo(() => semRepetirFonte(montada.pecas), [montada])
  const caixas = useMemo(() => caixasDe(pecas), [pecas])
  const marcar = useCallback((chave: string, v: boolean) => mudar({ valores: estado.valores, marcas: { ...estado.marcas, [chave]: v } }), [estado, mudar])
  const contexto = useMemo(() => ({ pedir: aoPedir, semFonte, cercas, aoVivo, caixas, marcas: estado.marcas, marcar }), [aoPedir, semFonte, cercas, aoVivo, caixas, estado, marcar])
  // A troca de rótulo vem com o nome ("Outubro Rosa: 271") e aparece na peça. O resto é conta ou estimativa do Copiloto: uma linha só, no fim.
  const semProva = [...new Set([...semFonte.values()].flat().filter((n) => !n.includes(':')))]
  return (
    <DaInterface.Provider value={contexto}>
      <div className="c5-ui">
        <Varias ns={pecas} />
        {/* A palavra de tamanho que a conta não sustenta: o gestor decide com a conta, e não com "quase metade" (`tamanho.ts`). */}
        {ui?.exageros?.length ? <p className="c5-ui-ressalva">Confira: {ui.exageros.map((x) => `“${x.palavra}” não bate com a conta (${x.conta})`).join('; ')}.</p> : null}
        {semProva.length > 0 && <p className="c5-ui-origem">{semProva.length === 1 ? 'Conta ou estimativa do Copiloto, que não está pronta nos dados' : 'Contas ou estimativas do Copiloto, que não estão prontas nos dados'}: {semProva.slice(0, MAX_SEM_PROVA).join(' · ')}{semProva.length > MAX_SEM_PROVA && ` e mais ${semProva.length - MAX_SEM_PROVA}`}.</p>}
      </div>
    </DaInterface.Provider>
  )
}
