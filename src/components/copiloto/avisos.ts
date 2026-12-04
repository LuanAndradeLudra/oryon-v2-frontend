// ─── Avisos flutuantes do Copiloto (visual v5): a fila que AvisosC5 mostra ───

import type { NomeDoIcone } from './IconesDoCopiloto'

export type Aviso = { id: number; texto: string; icone: NomeDoIcone; erro?: boolean }
let avisos: Aviso[] = []
let proximo = 1
const ouvintes = new Set<() => void>()
const notificar = () => ouvintes.forEach((f) => f())

/** Sucesso some sozinho em 2,8 s; erro fica até a pessoa fechar. */
export function avisar(texto: string, icone: NomeDoIcone = 'check', erro = false) {
  const a = { id: proximo++, texto, icone, erro }
  avisos = [a]
  notificar()
  if (!erro) window.setTimeout(() => { avisos = avisos.filter((x) => x.id !== a.id); notificar() }, 2800)
}
export function fecharAviso(id: number) { avisos = avisos.filter((x) => x.id !== id); notificar() }
export const assinarAvisos = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
export const lerAvisos = () => avisos

export const GLIFO_DO_TIPO = { relatorio: 'relatorio', tabela: 'planilha', campanha: 'campanha', documento: 'plano' } as const satisfies Record<string, NomeDoIcone>
