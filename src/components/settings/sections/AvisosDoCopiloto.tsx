import { useCallback, useEffect, useState } from 'react'
import { Lightbulb, Plus, X } from 'lucide-react'
import { SectionHeader } from '../SectionHeader'
import { SettingsSection } from '../SettingsSection'
import { Switch } from '@/components/ui/Switch'
import { Banner } from '@/components/ui/Banner'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { api } from '@/services/api'
import { AVISOS_DA_CONVERSA, custoTipicoLegivel, DIAS_DA_SEMANA, EXEMPLOS, quandoCurto, resumoDosLigados, TAREFAS_COM_IA, type AvisoDaPessoa, type AvisosDaPessoa, type Parametros, type TipoDeAviso } from './textosDosAvisos'

/**
 * ORY-199 (H7) — Avisos do Copiloto. O Copiloto avisa sozinho, sem IA, quando algo pede atenção.
 * Cada pessoa vê só os avisos do seu papel, liga, desliga e ajusta horário e limiar. A lista, os
 * textos e o horário de silêncio vêm do backend (`/copiloto/avisos`).
 */

/** Onda 6, §2.4: as três tarefas agendadas com IA ficam num grupo à parte (abrem uma sessão do Copiloto). */
const ehTarefaComIa = (a: Pick<AvisoDaPessoa, 'tipo' | 'modo'>) => a.modo === 'm3' || TAREFAS_COM_IA.includes(a.tipo)
/** A tarefa roda de 07:00 às 20:59 (Brasília): o backend recusa fora disso, e a tela avisa antes. */
const horaDaTarefaValida = (h: string | undefined) => /^\d{2}:\d{2}$/.test(h ?? '') && Number(h!.slice(0, 2)) >= 7 && Number(h!.slice(0, 2)) <= 20 && Number(h!.slice(3)) <= 59

function mensagemDoErro(e: unknown): string {
  const r = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message
  return typeof r === 'string' ? r : 'Não deu para salvar agora. Tente de novo em instantes.'
}

export function AvisosDoCopiloto() {
  const [dados, setDados] = useState<AvisosDaPessoa | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState<TipoDeAviso | null>(null)

  const carregar = useCallback(async () => {
    try {
      const { data } = await api.get<AvisosDaPessoa>('/copiloto/avisos')
      setDados(data)
      setErro(null)
    } catch (e) {
      setErro(mensagemDoErro(e))
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const salvar = async (tipo: TipoDeAviso, corpo: { ativa?: boolean; parametros?: Parametros }) => {
    setSalvando(tipo)
    try {
      const { data } = await api.put<AvisosDaPessoa>(`/copiloto/avisos/${tipo}`, corpo)
      setDados(data)
      return null
    } catch (e) {
      return mensagemDoErro(e)
    } finally {
      setSalvando(null)
    }
  }

  const cabecalho = (
    <SectionHeader
      title="Avisos do Copiloto"
      description="O Copiloto avisa sozinho quando algo pede atenção. Esses avisos não usam IA nem gastam créditos."
    />
  )

  if (!dados) {
    return (
      <div className="space-y-6">
        {cabecalho}
        {erro ? <Banner variant="danger">{erro}</Banner> : <SkeletonCard lines={4} />}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {cabecalho}

      <Banner variant="info" icon={<Lightbulb className="h-4 w-4" />}>
        <div className="space-y-1 text-sm">
          <p className="font-medium">Como funciona</p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>O aviso chega no sino e no celular (push). Só avisa quando há novidade: a mesma situação não se repete.</li>
            <li>
              Até {dados.limitePorDia} avisos por dia com push. Depois disso, os avisos ficam só no sino, para não virar
              barulho.
            </li>
            <li>
              Fora do horário de atendimento, que é {dados.horario.texto}, o aviso espera. Só os problemas graves da linha
              chegam a qualquer hora.
              {dados.horario.provisorio && ' Esse horário é provisório, até a empresa cadastrar o próprio.'}
            </li>
          </ul>
        </div>
      </Banner>

      {erro && <Banner variant="danger">{erro}</Banner>}

      <p className="text-sm text-surface-300" data-testid="resumo-dos-avisos">
        {resumoDosLigados(dados.avisos)}
      </p>

      {dados.avisos.length === 0 && (
        <Banner variant="neutral">O seu papel ainda não tem avisos automáticos.</Banner>
      )}

      <SettingsSection title="Quando você sai da conversa" description="O Copiloto também avisa quando termina um pedido ou espera a sua decisão e você não está olhando. Ligue ou desligue em Notificações.">
        <ul className="space-y-2 text-sm text-surface-300" data-testid="avisos-da-conversa">
          {AVISOS_DA_CONVERSA.map((a) => (
            <li key={a.tipo}>
              <span className="font-medium text-surface-100">{a.titulo}.</span> {a.quando}
              <span className="block text-xs text-surface-400">Exemplo: “{a.exemplo}”</span>
            </li>
          ))}
        </ul>
      </SettingsSection>

      {dados.avisos.filter((a) => !ehTarefaComIa(a)).map((a) => (
        <SettingsSection key={a.tipo} title={a.titulo} description={a.quando}>
          <LinhaDoAviso key={JSON.stringify(a.parametros)} aviso={a} salvando={salvando === a.tipo} aoSalvar={(corpo) => salvar(a.tipo, corpo)} />
        </SettingsSection>
      ))}

      {dados.avisos.some(ehTarefaComIa) && (
        <div className="space-y-6" data-testid="tarefas-agendadas">
          <Banner variant="info" icon={<Lightbulb className="h-4 w-4" />}>
            <div className="space-y-1 text-sm">
              <p className="font-medium">Tarefas agendadas com IA</p>
              <ul className="list-disc space-y-0.5 pl-4">
                <li>No dia e na hora que você escolher, o Copiloto abre uma conversa, lê os dados da conta e escreve um relatório.</li>
                <li>Ele só lê. O que ele propõe mudar espera a sua aprovação, na própria conversa.</li>
                <li>Se não houver novidade, a tarefa nem começa e não gasta nada da franquia.</li>
              </ul>
            </div>
          </Banner>
          {dados.avisos.filter(ehTarefaComIa).map((a) => (
            <SettingsSection key={a.tipo} title={a.titulo} description={a.quando}>
              <LinhaDoAviso key={JSON.stringify(a.parametros)} aviso={a} salvando={salvando === a.tipo} aoSalvar={(corpo) => salvar(a.tipo, corpo)} />
            </SettingsSection>
          ))}
        </div>
      )}
    </div>
  )
}

function LinhaDoAviso({
  aviso,
  salvando,
  aoSalvar,
}: {
  aviso: AvisoDaPessoa
  salvando: boolean
  aoSalvar: (corpo: { ativa?: boolean; parametros?: Parametros }) => Promise<string | null>
}) {
  const [rascunho, setRascunho] = useState<Parametros>(aviso.parametros)
  const [novoHorario, setNovoHorario] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const salvar = async (corpo: { ativa?: boolean; parametros?: Parametros }) => setErro(await aoSalvar(corpo))
  const mudou = JSON.stringify(rascunho) !== JSON.stringify(aviso.parametros)
  const tarefa = ehTarefaComIa(aviso)
  const editavel = aviso.tipo === 'fila_sla' || aviso.tipo === 'humano_sem_dono' || aviso.tipo === 'higiene' || tarefa
  const custo = tarefa ? custoTipicoLegivel(aviso) : null
  const horaOk = !tarefa || horaDaTarefaValida(rascunho.hora)

  const numero = (campo: keyof Parametros, rotulo: string, dica: string, min: number, max: number) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-surface-200">{rotulo}</span>
      <Input
        type="number"
        min={min}
        max={max}
        className="w-28"
        value={String(rascunho[campo] ?? '')}
        onChange={(e) => setRascunho((r) => ({ ...r, [campo]: e.target.value === '' ? undefined : Number(e.target.value) }))}
        aria-label={rotulo}
      />
      <span className="text-xs text-surface-400">{dica}</span>
    </label>
  )

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-surface-100">{aviso.ativa ? 'Ligado' : 'Desligado'}</p>
          <p className="text-xs text-surface-400">
            Exemplo: “{EXEMPLOS[aviso.tipo]}”
          </p>
          {aviso.ativa && aviso.proximaEm && (
            <p className="text-xs text-surface-400">{tarefa ? 'Próxima execução' : 'Próxima conferência'}: {quandoCurto(aviso.proximaEm)}.</p>
          )}
          {custo && (
            <p className="text-xs text-surface-300" data-testid={`custo-${aviso.tipo}`}>
              Cada execução com novidade usa {custo}. Sem novidade, não usa nada.
            </p>
          )}
        </div>
        <Switch
          checked={aviso.ativa}
          disabled={salvando}
          onChange={(ativa: boolean) => void salvar({ ativa })}
          aria-label={`${aviso.ativa ? 'Desligar' : 'Ligar'} o aviso ${aviso.titulo}`}
        />
      </div>

      {aviso.ativa && editavel && (
        <div className="space-y-4 border-t border-surface-700 pt-4">
          {aviso.tipo === 'fila_sla' && (
            <>
              <div className="space-y-2">
                <p className="text-sm text-surface-200">Horários da conferência (seg a sáb)</p>
                <div className="flex flex-wrap items-center gap-2">
                  {(rascunho.horarios ?? []).map((h) => (
                    <span
                      key={h}
                      className="inline-flex items-center gap-1 rounded-md bg-surface-700 px-2 py-1 text-sm text-surface-100"
                    >
                      {h}
                      <button
                        type="button"
                        className="text-surface-400 hover:text-surface-100 disabled:opacity-40"
                        disabled={(rascunho.horarios ?? []).length <= 1}
                        onClick={() => setRascunho((r) => ({ ...r, horarios: (r.horarios ?? []).filter((x) => x !== h) }))}
                        aria-label={`Tirar o horário ${h}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                  {(rascunho.horarios ?? []).length < 6 && (
                    <span className="inline-flex items-center gap-1">
                      <Input
                        type="time"
                        className="w-28"
                        value={novoHorario}
                        onChange={(e) => setNovoHorario(e.target.value)}
                        aria-label="Novo horário"
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!/^\d{2}:\d{2}$/.test(novoHorario)}
                        onClick={() => {
                          setRascunho((r) => ({ ...r, horarios: [...new Set([...(r.horarios ?? []), novoHorario])].sort() }))
                          setNovoHorario('')
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" /> Incluir
                      </Button>
                    </span>
                  )}
                </div>
                <p className="text-xs text-surface-400">Entre 07:00 e 20:59, até 6 horários.</p>
              </div>
              <div className="flex flex-wrap gap-6">
                {numero('acimaDaMeta', 'Conversas acima da meta', 'Avisa a partir deste número esperando mais que a meta de resposta.', 1, 200)}
                {numero('semDono', 'Conversas sem responsável', 'Ou a partir deste número sem ninguém atribuído.', 1, 500)}
              </div>
              <p className="text-xs text-surface-400">
                Também avisa quando a conversa mais antiga espera o dobro da meta de resposta do painel.
              </p>
            </>
          )}
          {tarefa && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-end gap-6">
                {aviso.tipo === 'fechamento_mes' ? (
                  <p className="text-sm text-surface-200">Roda no dia 1 de cada mês (ou no primeiro dia útil).</p>
                ) : (
                  <label className="flex flex-col gap-1 text-sm">
                    <span className="text-surface-200">Dia da semana</span>
                    <Select
                      className="w-44"
                      value={String(rascunho.diaDaSemana ?? '')}
                      aria-label="Dia da semana"
                      onChange={(e) => setRascunho((r) => ({ ...r, diaDaSemana: Number(e.target.value) }))}
                    >
                      {DIAS_DA_SEMANA.map((d) => <option key={d.valor} value={d.valor}>{d.nome}</option>)}
                    </Select>
                  </label>
                )}
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-surface-200">Hora (horário de Brasília)</span>
                  <Input
                    type="time"
                    min="07:00"
                    max="20:59"
                    className="w-32"
                    value={rascunho.hora ?? ''}
                    aria-label="Hora (horário de Brasília)"
                    aria-invalid={!horaOk}
                    onChange={(e) => setRascunho((r) => ({ ...r, hora: e.target.value }))}
                  />
                </label>
              </div>
              <p className={horaOk ? 'text-xs text-surface-400' : 'text-xs text-danger'} role={horaOk ? undefined : 'alert'}>
                A hora vai das 07:00 às 20:59.
              </p>
            </div>
          )}
          {aviso.tipo === 'humano_sem_dono' &&
            numero('minutos', 'Minutos sem responsável', 'Depois do pedido de humano, quanto tempo esperar antes de avisar.', 5, 120)}
          {aviso.tipo === 'higiene' &&
            numero('itensMinimos', 'Itens sem uso', 'Só avisa a partir deste número de etiquetas e etapas paradas.', 1, 100)}

          {mudou && (
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={salvando || !horaOk}
                onClick={() => void salvar({ parametros: rascunho })}
              >
                Salvar
              </Button>
              <Button size="sm" variant="ghost" disabled={salvando} onClick={() => setRascunho(aviso.parametros)}>
                Desfazer
              </Button>
            </div>
          )}
        </div>
      )}

      {/* O erro fica junto do aviso que a pessoa estava mexendo, não no topo da página. */}
      {erro && <Banner variant="danger">{erro}</Banner>}
    </div>
  )
}
