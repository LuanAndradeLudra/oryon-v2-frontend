import { useCallback, useEffect, useRef, useState } from 'react'
import { dismissToast, showToast } from '@/hooks/useToast'
import { getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import { desfechoDoLote, type Desfecho } from './textosPadrao'

/** Quanto o "Desfazer" fica no aviso — e quanto o envio espera. */
export const ESPERA_DO_DESFAZER_MS = 6000

/** `version`: a que a pessoa VIU no clique — é ela que vai no envio (nunca relida depois). */
export interface AlvoDoFechamento { id: string; numero: string; kind: 'sup' | 'oco'; version: number }

/** Um chamado que não fechou: `pulado` quando já estava resolvido ou encerrado (aviso, não erro). */
export interface FalhaDoFechamento { numero: string; erro: string; pulado?: boolean }

/**
 * Envia um desfecho para UM chamado: SUP resolve pela causa com o texto vazio (o backend grava
 * o padrão) ou encerra sem resposta (ORY-131); OCO encerra com o motivo.
 *
 * Revisão de 01/12: vai a versão do clique. Se um colega respondeu durante os 6 s do "Desfazer",
 * o backend recusa (409) em vez de sobrescrever a resposta dele.
 */
export async function enviarDesfecho(a: AlvoDoFechamento, d: Desfecho): Promise<void> {
  if (a.kind === 'oco') await adminSupportApi.encerrarOcorrencia(a.id, d.texto, a.version)
  else if (d.encerrar) {
    await adminSupportApi.encerrar(a.id, {
      motivo: d.encerrar.motivo, version: a.version, ...(d.encerrar.duplicadoDe ? { duplicadoDe: d.encerrar.duplicadoDe.id } : {}),
    })
  } else {
    await adminSupportApi.responder(a.id, {
      resumo: '', dependeDaClinica: null, deixarComo: 'resolved', version: a.version, ...(d.causa ? { causaRaiz: d.causa } : {}),
    })
  }
}

/**
 * Envia o desfecho para os alvos: um chamado vai pela rota dele; vários, numa
 * chamada só de lote (ORY-131, E). Devolve os que falharam, com o motivo.
 */
export async function enviarFechamento(alvos: AlvoDoFechamento[], d: Desfecho): Promise<FalhaDoFechamento[]> {
  if (alvos.length === 1) {
    try {
      await enviarDesfecho(alvos[0], d)
      return []
    } catch (err) {
      return [{ numero: alvos[0].numero, erro: getApiErrorMessage(err, `Não foi possível concluir ${alvos[0].numero}.`) }]
    }
  }
  try {
    const { resultados } = await adminSupportApi.lote(alvos.map((a) => ({ id: a.id, version: a.version })), desfechoDoLote(d))
    const numero = new Map(alvos.map((a) => [a.id, a.numero]))
    return resultados.filter((r) => !r.ok).map((r) => ({
      numero: numero.get(r.id) ?? r.id, erro: r.erro ?? 'Não foi possível concluir.', ...(r.pulado ? { pulado: true } : {}),
    }))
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
 * do app (desmontar) envia na hora, para não perder o que a pessoa decidiu, e
 * troca o aviso por um sem "Desfazer" (revisão de 01/12: o botão ficava vivo e
 * o clique tardio não fazia nada). SAIR DA CONTA nesses 6 s não envia: a sessão
 * já foi apagada quando a tela desmonta (o pedido cairia em 401 e o erro na
 * tela de login) — o chamado continua aberto, como no fechar a aba.
 */
export const AVISO_JA_ENVIADO = 'Já foi enviado: não dá mais para desfazer.'

/** A sessão do app (a mesma chave do AuthContext): sair da conta a apaga antes de a tela desmontar. */
const temSessao = () => { try { return !!localStorage.getItem('oryon:session') } catch { return true } }

interface Pendente { enviar: () => Promise<void>; aviso: string; texto: string; caiuASessao: () => boolean }

/** `onEnviado` recebe os ids que acabaram de sair dos pendentes (a tela não deve reabrir um deles sozinha). */
export function useFechamentoComDesfazer({ onEnviado }: { onEnviado: (ids: ReadonlySet<string>) => void }) {
  const [pendentes, setPendentes] = useState<ReadonlySet<string>>(new Set())
  const fila = useRef(new Map<number, Pendente>())
  const aoEnviar = useRef(onEnviado)
  useEffect(() => { aoEnviar.current = onEnviado })

  const soltar = useCallback((ids: Set<string>) => {
    setPendentes((p) => { const n = new Set(p); ids.forEach((x) => n.delete(x)); return n })
  }, [])

  const aplicar = useCallback((alvos: AlvoDoFechamento[], d: Desfecho, { onDesfazer }: { onDesfazer?: () => void } = {}) => {
    if (!alvos.length) return
    const ids = new Set(alvos.map((a) => a.id))
    setPendentes((p) => new Set([...p, ...ids]))
    const logadoNoClique = temSessao()
    const caiuASessao = () => logadoNoClique && !temSessao()
    const enviar = async () => {
      fila.current.delete(timer)
      const falhas = await enviarFechamento(alvos, d)
      // Saiu da conta durante o envio: nenhum erro na tela de login.
      if (caiuASessao()) return
      // Já resolvido/encerrado ficou de fora: aviso. O resto (409 de quem mudou no meio-tempo, regra) é erro.
      for (const f of falhas) showToast(alvos.length === 1 ? f.erro : `${f.numero}: ${f.erro}`, f.pulado ? 'warning' : 'error')
      soltar(ids)
      aoEnviar.current(ids)
    }
    const texto = textoDoAviso(alvos, d)
    const timer = window.setTimeout(() => { dismissToast(aviso); void enviar() }, ESPERA_DO_DESFAZER_MS)
    // `manterVisivel`: o próximo fechamento (o fluxo avança sozinho) ou qualquer outro aviso
    // não cobre este "Desfazer" — cada envio pendente continua desfazível até vencer.
    const aviso = showToast(texto, 'success', {
      label: 'Desfazer',
      manterVisivel: true,
      onClick: () => {
        // Clique tardio (o envio já saiu): diz que não dá mais, nunca em silêncio.
        if (!fila.current.has(timer)) { showToast(AVISO_JA_ENVIADO, 'info'); return }
        window.clearTimeout(timer)
        fila.current.delete(timer)
        soltar(ids)
        onDesfazer?.()
      },
    }, ESPERA_DO_DESFAZER_MS)
    fila.current.set(timer, { enviar, aviso, texto, caiuASessao })
  }, [soltar])

  // Fechar a aba com envio pendente: o navegador pergunta (o envio só sai quando o aviso vence).
  useEffect(() => {
    if (!pendentes.size) return
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [pendentes.size])

  // Saiu da tela dentro do app: envia o que estava esperando, em vez de perder, e o aviso
  // perde o "Desfazer" (não há mais o que desfazer). Saiu da conta: não envia nada.
  useEffect(() => () => {
    const restantes = [...fila.current.entries()]
    fila.current.clear()
    for (const [timer, p] of restantes) {
      window.clearTimeout(timer)
      dismissToast(p.aviso)
      if (p.caiuASessao()) continue
      showToast(p.texto, 'success')
      void p.enviar()
    }
  }, [])

  return { pendentes, aplicar }
}
