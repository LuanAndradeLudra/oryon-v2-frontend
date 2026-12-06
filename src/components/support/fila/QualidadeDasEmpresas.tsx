import { useEffect, useState } from 'react'
import { Info, Mail, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Drawer } from '@/components/ui/Drawer'
import { ErrorState } from '@/components/ui/ErrorState'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { showToast } from '@/hooks/useToast'
import { cn, getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi } from '@/services/supportApi'
import type { IndicadorDaQualidade, PreviaDoEmailDaQualidade, VisaoDaQualidade } from '@/types/support'
import { LIMITES_DA_QUALIDADE, ULTIMOS_7_DIAS, fracaoCurta, foraDoEsperado, nomeDoPeriodo, valorEmDestaque } from '../qualidade'

/**
 * As colunas que respondem "a IA está bem nesta empresa?". "Respostas da IA"
 * saiu (ficava sempre perto de 100% e não dizia nada). A explicação de cada
 * uma aparece ao passar o mouse no rótulo.
 */
const COLUNAS: ReadonlyArray<{ chave: string; nome: string; ajuda: string }> = [
  { chave: 'respondeu_sozinha', nome: 'IA resolveu sozinha', ajuda: 'Turnos em que a IA atendeu sem passar para humano.' },
  { chave: 'encaminhou', nome: 'Passou para humano', ajuda: 'Inclui as passagens por regra de negócio e por segurança.' },
  { chave: 'sem_resposta', nome: 'Ficou sem resposta', ajuda: 'Turnos em que a IA não respondeu (tempo esgotado, erro, resposta vazia).' },
  { chave: 'chamados_sobre_ia', nome: 'Chamados sobre a IA', ajuda: 'Chamados abertos pela empresa sobre respostas da IA.' },
  { chave: 'confirmados', nome: 'Confirmados', ajuda: 'Dos chamados sobre a IA já analisados, quantos a equipe confirmou.' },
  { chave: 'primeira_resposta', nome: '1ª resposta', ajuda: 'Mediana do tempo até a 1ª resposta da equipe Oryon.' },
]
const ajudaDa = (k: { chave: string; ajuda: string }) =>
  LIMITES_DA_QUALIDADE[k.chave] ? `${k.ajuda} Em destaque quando ${LIMITES_DA_QUALIDADE[k.chave].descricao}.` : k.ajuda

type Linha = VisaoDaQualidade['empresas'][number]

/** "2026-11" do mês atual e do anterior (pelo relógio de quem vê). */
function mesesRecentes(agora = new Date()): [string, string] {
  const mes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  return [mes(agora), mes(new Date(agora.getFullYear(), agora.getMonth() - 1, 1))]
}
const soOMes = (p: string) => nomeDoPeriodo(p).replace(/ de \d{4}$/, '')

/** O valor de uma célula ou cartão: um número só; a fração e o texto completo ao passar o mouse. */
function Valor({ i, grande = false }: { i: IndicadorDaQualidade | undefined; grande?: boolean }) {
  if (!i) return <span className="text-surface-400">—</span>
  const fora = foraDoEsperado(i)
  const fracao = fracaoCurta(i)
  return (
    <span title={i.texto || fracao || undefined}
      className={cn('inline-block rounded-[5px] tabular-nums', grande ? 'px-1.5 text-[20px] font-semibold leading-tight' : 'px-1.5 py-0.5',
        fora ? 'bg-[var(--fila-atencao-bg)] text-[var(--fila-atencao-fg)] font-semibold' : grande ? 'text-surface-50' : 'text-surface-100')}>
      {valorEmDestaque(i)}
    </span>
  )
}

/**
 * QUALIDADE POR EMPRESA (SCRUM-1391), PÁGINA da equipe (ORY-147), não mais
 * janela sobre a fila. Período em SegmentedControl (últimos 7 dias, mês atual,
 * mês anterior); uma linha por empresa com o valor único em vírgula decimal e
 * o que está fora do esperado em destaque (selo âmbar sólido suave). A linha
 * abre a gaveta da empresa com os cartões (um número só por cartão) e a
 * prévia do e-mail do mês. Aberta pelo chamado, já abre a gaveta da empresa.
 */
export function PaginaDaQualidade({ empresaInicial }: { empresaInicial?: string | null }) {
  const [atual, anterior] = mesesRecentes()
  const [periodo, setPeriodo] = useState<string>(ULTIMOS_7_DIAS)
  const [visao, setVisao] = useState<{ periodo: string; v: VisaoDaQualidade } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pedido, setPedido] = useState(0)
  const [aberta, setAberta] = useState<string | null>(empresaInicial ?? null)
  useEffect(() => {
    let vivo = true
    adminSupportApi.qualidade(periodo)
      .then((v) => { if (vivo) { setVisao({ periodo, v }); setErro(null) } })
      .catch((e) => { if (vivo) setErro(getApiErrorMessage(e, 'Tente de novo em instantes.')) })
    return () => { vivo = false }
  }, [periodo, pedido])
  const daVisao = visao?.periodo === periodo ? visao.v : null
  const linhaAberta = daVisao?.empresas.find((e) => e.tenantId === aberta) ?? null

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-[1120px] mx-auto px-4 md:px-6 py-6 flex flex-col gap-4">
        <div className="flex items-end gap-4 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-[17px] font-semibold text-surface-50">Qualidade por empresa</h1>
            <p className="text-[13px] text-surface-400 mt-0.5">Em destaque, o que está fora do esperado. Clique numa empresa para ver os números e o e-mail do mês.</p>
          </div>
          <SegmentedControl label="Período" className="ml-auto" value={periodo} onChange={setPeriodo}
            options={[{ value: ULTIMOS_7_DIAS, label: 'Últimos 7 dias' }, { value: atual, label: soOMes(atual) }, { value: anterior, label: soOMes(anterior) }]} />
        </div>
        {erro ? (
          <ErrorState title="Não foi possível carregar a qualidade" hint={erro} onRetry={() => { setErro(null); setPedido((v) => v + 1) }} />
        ) : !daVisao ? (
          <p className="text-[13px] text-surface-400" role="status">Carregando…</p>
        ) : daVisao.empresas.length === 0 ? (
          <p className="text-[13px] text-surface-400">Nenhuma empresa com o suporte ligado.</p>
        ) : (
          <div className="rounded-[12px] bg-surface-900 overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13px]">
              <caption className="sr-only">Qualidade por empresa: {nomeDoPeriodo(daVisao.periodo).toLowerCase()}</caption>
              <thead className="text-surface-400 text-[12px]">
                <tr>
                  <th scope="col" className="text-left font-medium px-4 py-2.5">Empresa</th>
                  {COLUNAS.map((k) => (
                    <th key={k.chave} scope="col" className="text-right font-medium px-3 py-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1" title={ajudaDa(k)}>{k.nome}<Info className="w-3 h-3" aria-hidden /></span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {daVisao.empresas.map((e) => {
                  const por = new Map(e.indicadores.map((i) => [i.chave, i]))
                  return (
                    <tr key={e.tenantId} onClick={() => setAberta(e.tenantId)} className="border-t border-surface-800 hover:bg-[var(--rowhover)] cursor-pointer">
                      <th scope="row" className="px-4 py-2.5 text-left font-medium">
                        <button type="button" onClick={(ev) => { ev.stopPropagation(); setAberta(e.tenantId) }}
                          className="text-left text-surface-100 hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-500 rounded-[4px]">
                          {e.empresa}
                        </button>
                        {e.retrato && <span className="block text-[11px] font-normal text-surface-400">retrato do mês</span>}
                      </th>
                      {COLUNAS.map((k) => <td key={k.chave} className="px-3 py-2.5 text-right"><Valor i={por.get(k.chave)} /></td>)}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {daVisao && <p className="text-[12px] text-surface-400">{daVisao.avisoDaTaxaDeErro}</p>}
      </div>
      <Drawer open={!!linhaAberta} onClose={() => setAberta(null)} side="right" ariaLabel="Qualidade da empresa" className="w-full max-w-[520px]">
        {linhaAberta && daVisao && <GavetaDaEmpresa linha={linhaAberta} periodo={daVisao.periodo} fechado={daVisao.fechado} onFechar={() => setAberta(null)} />}
      </Drawer>
    </div>
  )
}

function GavetaDaEmpresa({ linha, periodo, fechado, onFechar }: { linha: Linha; periodo: string; fechado: boolean; onFechar: () => void }) {
  const [previa, setPrevia] = useState<PreviaDoEmailDaQualidade | null>(null)
  const [abrindo, setAbrindo] = useState(false)
  const verEmail = async () => {
    setAbrindo(true)
    try {
      setPrevia(await adminSupportApi.previaDoEmailDaQualidade(linha.tenantId, periodo))
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Não foi possível montar a prévia do e-mail.'), 'error')
    } finally {
      setAbrindo(false)
    }
  }
  const mesFechado = periodo !== ULTIMOS_7_DIAS && fechado
  return (
    <div className="p-5 flex flex-col gap-4 overflow-y-auto h-full">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <h2 className="text-[16px] font-semibold text-surface-50 break-words">{linha.empresa}</h2>
          <p className="text-[12.5px] text-surface-400">{nomeDoPeriodo(periodo)}{linha.retrato ? ' · retrato do mês' : ''}</p>
        </div>
        <button type="button" onClick={onFechar} aria-label="Fechar" className="w-7 h-7 rounded-[6px] flex items-center justify-center text-surface-400 hover:bg-[var(--rowhover)] hover:text-surface-100">
          <X className="w-4 h-4" />
        </button>
      </div>
      {linha.indicadores.length === 0 ? <p className="text-[13px] text-surface-400">Sem dados neste período.</p> : (
        <ul className="grid grid-cols-2 gap-2" aria-label="Números da empresa">
          {COLUNAS.map((k) => {
            const i = linha.indicadores.find((x) => x.chave === k.chave)
            if (!i) return null
            return (
              <li key={k.chave} className="rounded-[10px] bg-surface-900 px-3 py-2.5 flex flex-col gap-1" title={ajudaDa(k)}>
                <p className="text-[12px] text-surface-400">{k.nome}</p>
                <p><Valor i={i} grande /></p>
                {i.nota && <p className="text-[11.5px] text-surface-400">{i.nota}</p>}
              </li>
            )
          })}
        </ul>
      )}
      {mesFechado ? (
        <Button variant="neutral" className="self-start" leftIcon={<Mail className="w-3.5 h-3.5" />} loading={abrindo} onClick={() => void verEmail()}>
          Prévia do e-mail do mês
        </Button>
      ) : (
        <p className="text-[12px] text-surface-400">A prévia do e-mail aparece nos meses fechados.</p>
      )}
      {previa && (
        <section aria-label="Prévia do e-mail do mês" className="flex flex-col gap-2">
          <p className="text-[12px] text-surface-400">
            Assunto: <span className="text-surface-200">{previa.assunto}</span>
            {!previa.retrato && ' · com a conta ao vivo (o retrato do mês ainda não foi guardado)'}
          </p>
          {/* Sem allow-scripts nada roda no e-mail; allow-same-origin só deixa a logo carregar (origem opaca bloqueia). */}
          <iframe title="Prévia do e-mail do mês" sandbox="allow-same-origin" srcDoc={previa.html}
            className="w-full h-[520px] rounded-[10px] bg-white" />
        </section>
      )}
    </div>
  )
}
