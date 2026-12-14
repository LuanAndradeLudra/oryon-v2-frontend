// Campanhas: "Nova campanha por intenção". A pessoa escreve o que quer; a tela monta os 4 passos com
// dados reais (público pela prévia de segmento, modelo aprovado, regras da empresa, histórico das
// campanhas). "Ajustar em texto" refaz só o passo afetado e mostra o antes × depois.

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { stagesApi, tagsApi } from '@/services/api'
import { ProvedorDeAprovacao } from '../AprovacaoDaPrevia'
import { usePedirAprovacao } from '../aprovacao'
import { CONSULTAS } from '../consultas'
import { useVisao } from '../motor'
import type { AlertaProps, MensagemProps, MetricaProps, PublicoProps } from '../props'
import { receitaCampanha } from '../receitas'
import { ajustarPlano, interpretarCampanha, type PassoDaCampanha, type PlanoDeCampanha } from '../regras'
import { VisaoRenderizada, type Antes } from '../Visao'

type Catalogo = Parameters<typeof interpretarCampanha>[1]

const NOME_DO_PASSO: Record<PassoDaCampanha, string> = { publico: 'Público', mensagem: 'Mensagem', quando: 'Quando', custo: 'Custo e previsão' }

const campo = 'w-full rounded-[6px] border border-[var(--bd2)] bg-surface-900 px-3 text-[13px] text-surface-100 placeholder:text-surface-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-btn-primary-bg)]'

function Plano({ plano, idDoPlano, catalogo, onPlano }: {
  plano: PlanoDeCampanha
  idDoPlano: string
  catalogo: Catalogo
  onPlano: (p: PlanoDeCampanha) => void
}) {
  const visao = useMemo(() => receitaCampanha(plano, idDoPlano), [plano, idDoPlano])
  const resolvida = useVisao(visao, CONSULTAS)
  const [antes, setAntes] = useState<Record<string, Antes>>({})
  const [ajuste, setAjuste] = useState('')
  const [aviso, setAviso] = useState<string | null>(null)
  const pedir = usePedirAprovacao()

  const aplicar = (e: FormEvent) => {
    e.preventDefault()
    const t = ajuste.trim()
    if (!t) return
    const r = ajustarPlano(plano, t, catalogo)
    if (r.passo === 'custo') {
      setAviso('O custo depende do preço por conversa da Meta, que não está ligado nesta prévia: nada mudou.')
      return
    }
    // Guarda o "antes" do passo mexido, tal como está na tela agora.
    const atual = resolvida.estados[r.passo]
    if (atual && atual.estado !== 'carregando') setAntes({ [r.passo]: { estado: atual, titulo: NOME_DO_PASSO[r.passo] } })
    setAviso(`Ajuste aplicado ao passo ${NOME_DO_PASSO[r.passo]}: “${t}”.`)
    setAjuste('')
    onPlano(r.plano)
  }

  const e = resolvida.estados
  const publico = e.publico?.estado === 'ok' ? (e.publico.props as unknown as PublicoProps) : null
  const mensagem = e.mensagem?.estado === 'ok' ? (e.mensagem.props as unknown as MensagemProps) : null
  const quando = e.quando?.estado === 'ok' ? (e.quando.props as unknown as AlertaProps) : null
  const custo = e.custo?.estado === 'ok' ? (e.custo.props as unknown as MetricaProps) : null
  const pronto = !!publico && !!mensagem

  const preparar = () => pedir({
    id: 'disparo',
    rotulo: 'Preparar disparo',
    principal: true,
    ferramenta: 'preparar_disparo_de_campanha',
    resumo: `Disparar “${mensagem?.nome}” para ${publico?.total.toLocaleString('pt-BR')} contatos.`,
    detalhes: [
      { rotulo: 'Pedido', valor: plano.intencao },
      { rotulo: 'Público', valor: publico?.descricao ?? '[sem dado nesta prévia]' },
      { rotulo: 'Modelo', valor: mensagem?.nome ?? '[sem dado nesta prévia]' },
      { rotulo: 'Quando', valor: quando?.itens?.[quando.itens.length - 1]?.valor ?? '[sem dado nesta prévia]' },
      { rotulo: 'Custo estimado', valor: '[sem dado nesta prévia]' },
      { rotulo: 'Respostas previstas', valor: custo?.itens?.[2]?.valor != null ? String(custo.itens[2].valor) : '[sem dado nesta prévia]' },
    ],
    mensagem: mensagem?.corpo,
  })

  return (
    <div className="flex flex-col gap-4">
      <VisaoRenderizada resolvida={resolvida} antes={antes} />

      <form onSubmit={aplicar} className="flex flex-col gap-1.5">
        <label htmlFor="genui-ajuste" className="text-xs font-medium text-surface-400">Ajustar em texto</label>
        <div className="flex gap-2">
          <input
            id="genui-ajuste"
            value={ajuste}
            onChange={(ev) => setAjuste(ev.target.value)}
            placeholder="Ex.: “só quem tem a etiqueta Retorno”, “sexta às 9h”, “outra mensagem de lembrete”"
            className={`${campo} h-9 flex-1 min-w-0`}
          />
          <Button type="submit" variant="neutral" disabled={!ajuste.trim()}>Ajustar</Button>
        </div>
        {aviso && <p className="text-xs text-surface-400" role="status">{aviso}</p>}
      </form>

      <div className="flex items-center justify-between gap-3 flex-wrap border-t border-surface-700 pt-3">
        <p className="text-xs text-surface-400">Prévia: preparar abre o cartão de aprovação; nada é enviado.</p>
        <Button onClick={preparar} disabled={!pronto}>Preparar disparo</Button>
      </div>
    </div>
  )
}

export function CampanhaPorIntencao() {
  const [catalogo, setCatalogo] = useState<Catalogo>({ etiquetas: [], etapas: [] })
  const [texto, setTexto] = useState('')
  const [plano, setPlano] = useState<PlanoDeCampanha | null>(null)
  const [idDoPlano, setIdDoPlano] = useState('')
  const seq = useRef(0)

  useEffect(() => {
    let vivo = true
    Promise.all([
      tagsApi.list().then((r) => r.data).catch(() => []),
      stagesApi.list().then((r) => r.data).catch(() => []),
    ]).then(([etiquetas, etapas]) => {
      if (vivo) setCatalogo({ etiquetas: etiquetas.map((t) => ({ id: t.id, name: t.name })), etapas: etapas.map((s) => ({ key: s.key, label: s.label })) })
    })
    return () => { vivo = false }
  }, [])

  const exemplos = useMemo(() => {
    const lista = ['Reativar quem nunca conversou, amanhã às 10h']
    const etiqueta = catalogo.etiquetas[0]?.name
    if (etiqueta) lista.unshift(`Convidar quem tem a etiqueta ${etiqueta} para voltar`)
    const etapa = catalogo.etapas[0]?.label
    if (etapa) lista.push(`Lembrar os contatos na etapa ${etapa} na sexta de manhã`)
    return lista
  }, [catalogo])

  const montar = (t: string) => {
    const limpo = t.trim()
    if (!limpo) return
    setIdDoPlano(String(++seq.current))
    setPlano(interpretarCampanha(limpo, catalogo))
  }

  return (
    <ProvedorDeAprovacao>
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto w-full px-4 py-5 sm:px-6 flex flex-col gap-4">
          <div>
            <h2 className="text-[15px] font-semibold text-surface-100">Nova campanha por intenção</h2>
            <p className="text-xs text-surface-400 mt-0.5">Escreva o que você quer. A Oryon monta público, mensagem, horário e previsão com os dados da conta.</p>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); montar(texto) }} className="flex flex-col gap-2">
            <label htmlFor="genui-intencao" className="sr-only">O que você quer fazer?</label>
            <textarea
              id="genui-intencao"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={2}
              placeholder="Ex.: reativar quem não volta há tempo, amanhã às 10h"
              className={`${campo} py-2 resize-y min-h-[64px]`}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); montar(texto) } }}
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex flex-wrap gap-1.5">
                {exemplos.map((x) => (
                  <button key={x} type="button" onClick={() => { setTexto(x); montar(x) }} className="rounded-full border border-surface-700 px-2.5 py-1 text-xs text-surface-300 hover:bg-[var(--sel)] hover:text-surface-100">
                    {x}
                  </button>
                ))}
              </div>
              <Button type="submit" variant="neutral" disabled={!texto.trim()}>Montar plano</Button>
            </div>
          </form>
          {plano && (
            <Plano key={idDoPlano} plano={plano} idDoPlano={idDoPlano} catalogo={catalogo} onPlano={setPlano} />
          )}
        </div>
      </div>
    </ProvedorDeAprovacao>
  )
}
