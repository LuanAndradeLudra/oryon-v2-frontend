import { useCallback, useEffect, useRef, useState } from 'react'
import { showToast } from '@/hooks/useToast'
import { getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import { desfechoDoLote, type Desfecho } from './textosPadrao'

/** Quanto o "Desfazer" fica no aviso — e quanto o envio espera. */
export const ESPERA_DO_DESFAZER_MS = 6000

export interface AlvoDoFechamento { id: string; numero: string; kind: 'sup' | 'oco' }

/**
 * Envia um desfecho para UM chamado: SUP resolve pela causa com o texto vazio (o backend grava
 * o padrão) ou encerra sem resposta (ORY-131); OCO encerra com o motivo.
 */
export async function enviarDesfecho(a: AlvoDoFechamento, d: Desfecho): Promise<void> {
  // A versão é relida na hora do envio: em 6 s o chamado pode ter mudado (atualização periódica, outra aba).
  const atual = await adminSupportApi.obter(a.id)
  if (a.kind === 'oco') await adminSupportApi.encerrarOcorrencia(a.id, d.texto, atual.version)
  else if (d.encerrar) {
    await adminSupportApi.encerrar(a.id, {
      motivo: d.encerrar.motivo, version: atual.version, ...(d.encerrar.duplicadoDe ? { duplicadoDe: d.encerrar.duplicadoDe.id } : {}),
    })
  } else {
    await adminSupportApi.responder(a.id, {
      resumo: '', dependeDaClinica: null, deixarComo: 'resolved', version: atual.version, ...(d.causa ? { causaRaiz: d.causa } : {}),
    })
  }
}

/**
 * Envia o desfecho para os alvos: um chamado vai pela rota dele; vários, numa
 * chamada só de lote (ORY-131, E). Devolve os que falharam, com o motivo.
 */
export async function enviarFechamento(alvos: AlvoDoFechamento[], d: Desfecho): Promise<Array<{ numero: string; erro: string }>> {
  if (alvos.length === 1) {
    try {
      await enviarDesfecho(alvos[0], d)
      return []
    } catch (err) {
      return [{ numero: alvos[0].numero, erro: getApiErrorMessage(err, `Não foi possível concluir ${alvos[0].numero}.`) }]
    }
  }
  try {
    const { resultados } = await adminSupportApi.lote(alvos.map((a) => a.id), desfechoDoLote(d))
    const numero = new Map(alvos.map((a) => [a.id, a.numero]))
    return resultados.filter((r) => !r.ok).map((r) => ({ numero: numero.get(r.id) ?? r.id, erro: r.erro ?? 'Não foi possível concluir.' }))
  } catch (err) {
    const erro = getApiErrorMessage(err, 'Não foi possível concluir.')
    return alvos.map((a) => ({ numero: a.numero, erro }))
  }
}

/** "SUP-0012 resolvido", "3 chamados encerrados", "2 ocorrências encerradas" — o aviso com o "Desfazer". */
export function textoDoAviso(alvos: AlvoDoFechamento[], d: Desfecho): string {
  const um = alvos.length === 1
  const nome = um ? alvos[0].numero : `${alvos.length} ${alvos.every((a) => a.kind === 'oco') ? 'ocorrências' : 'chamados'}`
  const verbo = d.oco ? (um ? 'encerrada' : 'encerradas') : d.encerrar ? (um ? 'encerrado' : 'encerrados') : (um ? 'resolvido' : 'resolvidos')
  return `${nome} ${verbo} · ${d.titulo}`
}

/**
 * RESOLVER / ENCERRAR COM DESFAZER (ORY-139), o padrão "desfazer envio":
 *  • o chamado sai da fila na hora (fica em `pendentes`);
 *  • o aviso mostra "SUP-0012 resolvido · Corrigido" com "Desfazer" por 6 s;
 *  • o envio só sai quando o aviso vence; "Desfazer" cancela e devolve o chamado.
 * Vale para um chamado e para o lote (ORY-131: o lote vai numa chamada só, e
 * cada chamado que falhar ganha o seu aviso).
 *
 * Risco aceito (épico): fechar a ABA nesses 6 s cancela o envio e o chamado
 * volta para a fila — o navegador pergunta antes de sair. Sair da tela dentro
 * do app (desmontar) envia na hora, para não perder o que a pessoa decidiu.
 */
export function useFechamentoComDesfazer({ onEnviado }: { onEnviado: () => void }) {
  const [pendentes, setPendentes] = useState<ReadonlySet<string>>(new Set())
  const fila = useRef(new Map<number, () => Promise<void>>())
  const aoEnviar = useRef(onEnviado)
  useEffect(() => { aoEnviar.current = onEnviado })

  const soltar = useCallback((ids: Set<string>) => {
    setPendentes((p) => { const n = new Set(p); ids.forEach((x) => n.delete(x)); return n })
  }, [])

  const aplicar = useCallback((alvos: AlvoDoFechamento[], d: Desfecho, { onDesfazer }: { onDesfazer?: () => void } = {}) => {
    if (!alvos.length) return
    const ids = new Set(alvos.map((a) => a.id))
    setPendentes((p) => new Set([...p, ...ids]))
    const enviar = async () => {
      fila.current.delete(timer)
      const falhas = await enviarFechamento(alvos, d)
      for (const f of falhas) showToast(alvos.length === 1 ? f.erro : `${f.numero}: ${f.erro}`, 'error')
      soltar(ids)
      aoEnviar.current()
    }
    const timer = window.setTimeout(() => { void enviar() }, ESPERA_DO_DESFAZER_MS)
    fila.current.set(timer, enviar)
    showToast(textoDoAviso(alvos, d), 'success', {
      label: 'Desfazer',
      onClick: () => {
        if (!fila.current.has(timer)) return // já saiu
        window.clearTimeout(timer)
        fila.current.delete(timer)
        soltar(ids)
        onDesfazer?.()
      },
    }, ESPERA_DO_DESFAZER_MS)
  }, [soltar])

  // Fechar a aba com envio pendente: o navegador pergunta (o envio só sai quando o aviso vence).
  useEffect(() => {
    if (!pendentes.size) return
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [pendentes.size])

  // Saiu da tela dentro do app: envia o que estava esperando, em vez de perder.
  useEffect(() => () => {
    const restantes = [...fila.current.entries()]
    fila.current.clear()
    for (const [timer, enviar] of restantes) { window.clearTimeout(timer); void enviar() }
  }, [])

  return { pendentes, aplicar }
}
