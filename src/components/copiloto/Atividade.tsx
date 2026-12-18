// ─── O que o Copiloto está fazendo (visual v5) ───────────────────────────────
//
// Uma linha com a marca: trabalhando, a etapa atual em brilho e as etapas abertas embaixo; no fim,
// vira o recibo recolhido ("Concluído · N etapas · 14 s ▾"), que a pessoa abre se quiser. Etapa com
// erro em vermelho; as que não chegaram a rodar ficam apagadas. Aviso e revisão aparecem sempre.

import { useEffect, useId, useState } from 'react'
import { cn } from '@/lib/utils'
import { duracao, type EtapaDoPlano, type ItemDaTrilha } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'

function useAgora(ativo: boolean) {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    if (!ativo) return
    const t = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [ativo])
  return agora
}

function Ponto({ estado }: { estado: 'feito' | 'agora' | 'erro' | 'nao-feito' | 'pendente' }) {
  return <span className="c5-p" aria-hidden="true">{estado === 'feito' ? <IconeC5 nome="check" tamanho={14} /> : estado === 'erro' ? <IconeC5 nome="fechar" tamanho={14} /> : <i />}</span>
}

/** Linhas iguais seguidas viram uma só com a contagem (bateria de 04/12: 47 linhas "Consultou as conversas"). */
type LinhaDaTrilha = { item: ItemDaTrilha; vezes: number }
export function agruparTrilha(trilha: ItemDaTrilha[]): LinhaDaTrilha[] {
  const linhas: LinhaDaTrilha[] = []
  for (const item of trilha) {
    const ant = linhas[linhas.length - 1]
    if (ant && item.tipo === 'etapa' && ant.item.tipo === 'etapa' && ant.item.texto === item.texto && ant.item.erro === item.erro) ant.vezes++
    else linhas.push({ item, vezes: 1 })
  }
  return linhas
}
/** Mais de 4 consultas seguidas viram uma linha só ("24 consultas: negócios ×12, contatos ×9…"), que abre se a pessoa quiser. */
const MAX_CONSULTAS_ABERTAS = 4
type BlocoDaLista = { tipo: 'linha'; linha: LinhaDaTrilha } | { tipo: 'consultas'; linhas: LinhaDaTrilha[] }
function emBlocos(linhas: LinhaDaTrilha[]): BlocoDaLista[] {
  const out: BlocoDaLista[] = []
  let corrida: LinhaDaTrilha[] = []
  const fechar = () => {
    if (corrida.length > MAX_CONSULTAS_ABERTAS) out.push({ tipo: 'consultas', linhas: corrida })
    else out.push(...corrida.map((linha) => ({ tipo: 'linha' as const, linha })))
    corrida = []
  }
  for (const l of linhas) {
    if (l.item.tipo === 'etapa' && !l.item.erro && LEITURA.test(l.item.texto)) corrida.push(l)
    else { fechar(); out.push({ tipo: 'linha', linha: l }) }
  }
  fechar()
  return out
}
/** Só o que leu entra no agrupamento; o que mudou algo ("Pediu para: salvar etiqueta") fica à vista, sempre. */
const LEITURA = /^(Consultou|Viu|Leu|Abriu|Buscou|Procurou|Tentou abrir|Pesquisou|Conferiu)\b/i
const textoDe = (x: ItemDaTrilha) => ('texto' in x ? x.texto : '')
const semVerbo = (t: string) => t.replace(/^(Consultou|Viu|Leu|Abriu|Buscou)\s+(o |a |os |as )?/i, '')
function LinhaDeConsultas({ linhas }: { linhas: LinhaDaTrilha[] }) {
  const [aberta, setAberta] = useState(false)
  const total = linhas.reduce((a, l) => a + l.vezes, 0)
  const nomes = linhas.map((l) => `${semVerbo(textoDe(l.item))}${l.vezes > 1 ? ` ×${l.vezes}` : ''}`)
  const resumo = nomes.length > 3 ? `${nomes.slice(0, 3).join(', ')} e mais ${nomes.length - 3}` : nomes.join(', ')
  return (
    <li className="c5-feito c5-consultas">
      <Ponto estado="feito" />
      <span>
        <button type="button" className="c5-consultas-bt" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>{total} consultas</button>
        <span className="c5-fonte"> · {resumo}</span>
        {aberta && <ul>{linhas.map((l) => <li key={l.item.seq}>{textoDe(l.item)}{l.vezes > 1 ? ` ×${l.vezes}` : ''}</li>)}</ul>}
      </span>
    </li>
  )
}

/** O chip da fonte só quando diz algo que o rótulo não diz ("Consultou as conversas · conversas" repetia). */
const fonteUtil = (texto: string, fonte: string | null) => (fonte && !texto.toLowerCase().includes(fonte.toLowerCase()) ? fonte : null)

export function Atividade({ plano, trilha, emAndamento, suaVez, inicioEm, fimEm, motivoDoFim, recusadas = 0 }: {
  plano: EtapaDoPlano[]
  trilha: ItemDaTrilha[]
  emAndamento: boolean
  /** Pergunta ou aprovação aberta: a marca fica âmbar e a linha diz que espera a pessoa. */
  suaVez: boolean
  inicioEm: string
  fimEm: string | null
  motivoDoFim: string | null
  /** Sem uso desde a auditoria de UX (o anúncio é da conversa inteira); fica até a junção tirar dos chamadores. */
  aoVivo?: boolean
  /** Aprovações que a pessoa recusou: a ferramenta volta com erro, mas não é falha (04/12). */
  recusadas?: number
}) {
  const [aberto, setAberto] = useState<boolean | null>(null)
  const idCorpo = useId()
  const agora = useAgora(emAndamento)
  if (!plano.length && !trilha.length && !emAndamento) return null

  const etapas = trilha.filter((x): x is Extract<ItemDaTrilha, { tipo: 'etapa' }> => x.tipo === 'etapa')
  const falhas = Math.max(0, etapas.filter((x) => x.erro).length - recusadas)
  const inicio = new Date(inicioEm).getTime()
  const tempo = Number.isFinite(inicio) ? duracao((fimEm ? new Date(fimEm).getTime() : agora) - inicio) : ''
  const mostrar = aberto ?? (emAndamento || motivoDoFim === 'erro')
  const avisos = trilha.filter((x): x is Extract<ItemDaTrilha, { tipo: 'aviso' }> => x.tipo === 'aviso')
  const revisao = trilha.find((x) => x.tipo === 'revisao')
  const ultimaLinha = [...trilha].reverse().find((x): x is Extract<ItemDaTrilha, { tipo: 'etapa' | 'passo' }> => x.tipo === 'etapa' || x.tipo === 'passo')
  const atual = plano.find((e) => e.estado === 'fazendo')?.texto ?? ultimaLinha?.texto ?? 'Pensando'
  // Auditoria de UX (17/12, L4): com plano, o título diz quanto falta ("Etapa 2 de 4").
  const iAgora = plano.findIndex((e) => e.estado === 'fazendo')
  const passo = Math.min(plano.length, (iAgora >= 0 ? iAgora : plano.filter((e) => e.estado === 'feito').length) + 1)
  const passoDoPlano = plano.length > 1 ? `Etapa ${passo} de ${plano.length}` : null
  const n = etapas.length
  const nEtapas = `${n} ${n === 1 ? 'etapa' : 'etapas'}`
  // Consulta que não voltou não é falha do pedido: a resposta saiu, e diz o que não leu. Vermelho só quando o pedido falhou.
  const estadoDaMarca = emAndamento ? (suaVez ? 'espera' : 'vivo') : motivoDoFim === 'erro' ? 'erro' : 'parado'
  const terminouBem = !emAndamento && motivoDoFim !== 'erro' && motivoDoFim !== 'interrupted' && motivoDoFim !== 'parado'
  let recusasAMarcar = recusadas
  const titulo = emAndamento
    ? null
    : motivoDoFim === 'erro' ? <><b>Não consegui terminar</b>{n ? ` · ${nEtapas}` : ''}</>
      : motivoDoFim === 'interrupted' || motivoDoFim === 'parado' ? <><b>Parado</b> · depois de {nEtapas}</>
        : falhas ? <><b>Concluído</b> · {nEtapas} · {falhas} {falhas === 1 ? 'consulta sem resposta' : 'consultas sem resposta'}</>
          : recusadas ? <><b>Concluído</b> · você recusou {recusadas === 1 ? '1 mudança' : `${recusadas} mudanças`}</>
            : <><b>Concluído</b> · {nEtapas}</>

  return (
    <div className="c5-turno-ativ">
      <div className={cn('c5-atividade', mostrar && 'c5-aberta')}>
        <Marca estado={estadoDaMarca} />
        <span className="sr-only">{emAndamento ? 'Copiloto trabalhando:' : 'Copiloto:'}</span>
        {emAndamento ? (
          <button type="button" aria-expanded={mostrar} aria-controls={idCorpo} onClick={() => setAberto(!mostrar)}>
            {suaVez ? <span><b>Esperando a sua decisão</b></span> : <>{passoDoPlano && <b className="c5-passo">{passoDoPlano}</b>}<span className="c5-brilho">{atual}</span></>}
            {tempo && <span>· {tempo}</span>}
          </button>
        ) : (
          <button type="button" aria-expanded={mostrar} aria-controls={idCorpo} onClick={() => setAberto(!mostrar)}>
            <span>{titulo}{tempo ? ` · ${tempo}` : ''}</span>
            <IconeC5 nome="chev" tamanho={14} className="c5-chev" />
          </button>
        )}
      </div>
      {(plano.length > 0 || trilha.some((x) => x.tipo === 'etapa' || x.tipo === 'passo' || x.tipo === 'mensagem')) && (
        <div id={idCorpo} className={cn('c5-etapas', !mostrar && 'c5-recolhida')}>
          {/* Sem aria-live: o andamento é anunciado uma vez só, para a conversa toda (AnunciosDaConversa). */}
          <ul aria-label="O que o Copiloto fez">
            {plano.map((e, i) => {
              // Terminado bem, a etapa que o modelo não marcou não é "não feito": só não foi marcada.
              const est = e.estado === 'feito' ? 'feito' : e.estado === 'fazendo' ? 'agora' : e.estado === 'nao_feito' && !terminouBem ? 'nao-feito' : 'pendente'
              return <li key={`p${i}`} className={cn(est !== 'pendente' && `c5-${est}`)}><Ponto estado={est} /><span className="sr-only">{{ feito: 'feito', agora: 'fazendo agora', 'nao-feito': 'não feito', pendente: 'a fazer' }[est]}: </span>{e.texto}</li>
            })}
            {emBlocos(agruparTrilha(trilha)).map((bloco) => {
              if (bloco.tipo === 'consultas') return <LinhaDeConsultas key={bloco.linhas[0].item.seq} linhas={bloco.linhas} />
              const { item: x, vezes } = bloco.linha
              if (x.tipo === 'etapa') {
                // As primeiras etapas com erro de uma conversa com recusa são as recusadas: aparecem neutras.
                const recusada = x.erro && recusasAMarcar > 0 && recusasAMarcar-- > 0
                const fonte = fonteUtil(x.texto, x.fonte)
                return <li key={x.seq} className={x.erro && !recusada ? 'c5-erro' : 'c5-feito'}><Ponto estado={x.erro && !recusada ? 'erro' : 'feito'} />{x.texto}{vezes > 1 && <span className="c5-fonte"> ×{vezes}</span>}{recusada ? <span className="c5-fonte"> · recusado por você</span> : x.erro ? <span className="c5-fonte"> · não deu certo</span> : fonte ? <span className="c5-fonte"> · {fonte}</span> : null}</li>
              }
              if (x.tipo === 'passo') return <li key={x.seq} className="c5-feito"><Ponto estado="feito" />{x.texto}</li>
              if (x.tipo === 'mensagem') return <li key={x.seq} className="c5-narra">{x.texto}</li>
              return null
            })}
          </ul>
        </div>
      )}
      {avisos.map((a) => <div key={a.seq} className="c5-trilha-aviso c5-entra"><IconeC5 nome="espera" /><span>{a.texto}</span></div>)}
      {revisao && !emAndamento && <div className="c5-revisao">{revisao.porOrigem ? 'Refiz a resposta: a primeira tinha valor sem origem nos dados lidos.' : 'Refiz a resposta depois de uma conferência automática.'}</div>}
    </div>
  )
}
