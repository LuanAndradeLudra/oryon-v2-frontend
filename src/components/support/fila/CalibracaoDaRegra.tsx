import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ErrorState } from '@/components/ui/ErrorState'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { Switch } from '@/components/ui/Switch'
import { Textarea } from '@/components/ui/Textarea'
import { showToast } from '@/hooks/useToast'
import { cn, getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { VisaoDaCalibracao } from '@/types/support'
import { type Prioridade } from './modeloDaFila'

type Situacao = VisaoDaCalibracao['empresas'][number]['situacao']
const SITUACAO: Record<Situacao, { nome: string; ajuda: string; classe: string }> = {
  confirma: { nome: 'Confiável', ajuda: 'Os relatos urgentes desta empresa se confirmam na triagem.', classe: 'bg-[var(--fila-ok-bg)] text-[var(--fila-ok-fg)]' },
  inflado: { nome: 'Exagera', ajuda: 'Menos da metade dos relatos urgentes se confirma: o ajuste pode rebaixar o P2 sugerido.', classe: 'bg-[var(--fila-atencao-bg)] text-[var(--fila-atencao-fg)]' },
  poucos_dados: { nome: 'Sem base', ajuda: 'Ainda não há relatos triados suficientes para medir.', classe: 'bg-[var(--fila-neutro-bg)] text-[var(--fila-neutro-fg)]' },
}
const ORDEM: Prioridade[] = ['P1', 'P2', 'P3']

/**
 * CALIBRAÇÃO DA PRIORIDADE (SCRUM-1392), PÁGINA da equipe (ORY-148), não mais
 * janela sobre a fila: título e uma frase; o cartão do ajuste automático com a
 * chave (pede motivo ao mudar, fica no histórico), o efeito numa frase e a
 * simulação "Ligando hoje, N de M chamados mudariam"; a tabela por empresa
 * com a barra neutra de confirmados e a situação; "Como ler" no rodapé.
 */
export function PaginaDaCalibracao() {
  const [visao, setVisao] = useState<VisaoDaCalibracao | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pedido, setPedido] = useState(0)
  useEffect(() => {
    let vivo = true
    adminSupportApi.calibracao()
      .then((v) => { if (vivo) setVisao(v) })
      .catch((e) => { if (vivo) setErro(getApiErrorMessage(e, 'Tente de novo em instantes.')) })
    return () => { vivo = false }
  }, [pedido])

  const [mudando, setMudando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const mudar = async () => {
    if (!visao || motivo.trim().length < 5) return
    setSalvando(true)
    try {
      await adminSupportApi.definirConfiguracao('calibracao', { ...visao.config, ligado: !visao.config.ligado }, motivo.trim())
      showToast(visao.config.ligado ? 'Ajuste automático desligado. O motivo ficou no histórico.' : 'Ajuste automático ligado. O motivo ficou no histórico.', 'success')
      setMudando(false)
      setMotivo('')
      setPedido((v) => v + 1)
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Não foi possível salvar. Tente de novo.'), 'error')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-[880px] mx-auto px-4 md:px-6 py-6 flex flex-col gap-4">
        <div>
          <h1 className="text-[17px] font-semibold text-surface-50">Calibração da prioridade</h1>
          <p className="text-[13px] text-surface-400 mt-0.5">Quanto os relatos urgentes de cada empresa se confirmam na triagem. Só a equipe Oryon vê.</p>
        </div>
        {erro ? (
          <ErrorState title="Não foi possível carregar a calibração" hint={erro} onRetry={() => { setErro(null); setPedido((v) => v + 1) }} />
        ) : !visao ? (
          <p className="text-[13px] text-surface-400" role="status">Carregando…</p>
        ) : (
          <>
            <section aria-label="Ajuste automático" className="rounded-[12px] bg-surface-900 px-4 py-3.5 flex flex-col gap-2">
              <div className="flex items-start gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold text-surface-50">Ajuste automático {visao.config.ligado ? 'ligado' : 'desligado'}</p>
                  <p className="text-[12.5px] text-surface-400 mt-0.5">
                    Ligado, a empresa com menos de {Math.round(visao.config.limiar * 100)}% de relatos urgentes confirmados (com ao menos {visao.config.minimo} triados
                    em {visao.config.janelaDias} dias) tem o P2 sugerido pelos fatos começando em P3. P0 e P1 nunca mudam.
                  </p>
                  <p className="text-[12.5px] text-surface-200 mt-1.5" aria-label="Simulação com o histórico">
                    {visao.simulacao.mudariam === 0
                      ? `Ligando hoje, nenhum dos ${visao.simulacao.chamados} chamados mudaria de prioridade.`
                      : <>Ligando hoje, <b>{visao.simulacao.mudariam} de {visao.simulacao.chamados}</b> chamados mudariam de prioridade</>}
                    {visao.simulacao.mudariam > 0 && (
                      <span className="text-surface-400"> ({ORDEM.map((p) => `${p}: ${visao.simulacao.antes[p]} → ${visao.simulacao.depois[p]}`).join(' · ')}).</span>
                    )}
                  </p>
                </div>
                <Switch checked={visao.config.ligado} onChange={() => { setMudando(true); setMotivo('') }} disabled={mudando}
                  aria-label="Ajuste automático da prioridade" />
              </div>
              {mudando && (
                <div className="flex flex-col gap-1.5">
                  <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} autoFocus
                    placeholder="Por que mudar (fica no histórico)" aria-label="Motivo da mudança do ajuste" />
                  <div className="flex gap-1.5">
                    <Button size="sm" disabled={motivo.trim().length < 5} loading={salvando} onClick={() => void mudar()}>
                      {visao.config.ligado ? 'Desligar' : 'Ligar'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setMudando(false); setMotivo('') }}>Cancelar</Button>
                  </div>
                </div>
              )}
            </section>

            <section aria-label="Empresas" className="rounded-[12px] bg-surface-900 overflow-x-auto">
              {visao.empresas.length === 0 ? <p className="px-4 py-3 text-[13px] text-surface-400">Nenhum chamado na janela.</p> : (
                <table className="w-full min-w-[560px] text-[13px]">
                  <thead className="text-surface-400 text-[12px]">
                    <tr>
                      <th scope="col" className="text-left font-medium px-4 py-2.5">Empresa</th>
                      <th scope="col" className="text-left font-medium px-3 py-2.5 w-[46%]" title={`Dos relatos que a regra pôs em P2 pelos fatos e a equipe triou, quantos ela manteve (${visao.config.janelaDias} dias)`}>
                        Relatos urgentes confirmados
                      </th>
                      <th scope="col" className="text-right font-medium px-4 py-2.5">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visao.empresas.map((e) => (
                      <tr key={e.tenantId} className="border-t border-surface-800">
                        <th scope="row" className="px-4 py-3 text-left text-surface-100 font-medium">{e.empresa}</th>
                        <td className="px-3 py-3">
                          {e.situacao === 'poucos_dados' || !e.triados
                            ? <span className="text-surface-400">Poucos dados ({e.triados} {e.triados === 1 ? 'triado' : 'triados'})</span>
                            : (
                              <span className="flex items-center gap-3" title={`${e.taxa ?? 0}% · ${e.rebaixados} rebaixados, ${e.elevados} subiram`}>
                                <ProgressBar value={e.confirmados} max={e.triados} className="flex-1" colorClass="bg-surface-300" />
                                <span className="text-surface-200 tabular-nums whitespace-nowrap">{e.confirmados} de {e.triados}</span>
                              </span>
                            )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span title={SITUACAO[e.situacao].ajuda} className={cn('inline-block rounded-[5px] px-1.5 py-0.5 text-[12px] font-semibold', SITUACAO[e.situacao].classe)}>
                            {SITUACAO[e.situacao].nome}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section aria-label="Como ler" className="flex flex-col gap-1 text-[12.5px] text-surface-400">
              <p className="font-semibold text-surface-300">Como ler</p>
              <p>A barra mostra, dos relatos urgentes que a equipe já triou, quantos ela manteve como urgentes. <b className="text-surface-200 font-semibold">Confiável</b>: a empresa costuma acertar a urgência. <b className="text-surface-200 font-semibold">Exagera</b>: abaixo de {Math.round(visao.config.limiar * 100)}%. <b className="text-surface-200 font-semibold">Sem base</b>: menos de {visao.config.minimo} relatos triados.</p>
            </section>
          </>
        )}
      </div>
    </div>
  )
}
