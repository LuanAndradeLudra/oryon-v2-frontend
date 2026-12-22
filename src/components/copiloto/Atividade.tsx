// ─── O que o Copiloto está fazendo (visual v5) ───────────────────────────────
//
// Uma linha com a marca diz o que ele faz agora. Embaixo, o plano: cada etapa guarda o que foi feito nela, aberto só na etapa
// da vez, e a altura muda aos poucos (nada pula). Quando a resposta engrena, a lista recolhe e dá lugar ao texto; no fim, vira
// o recibo ("Concluído · N etapas · 14 s ▾"), que a pessoa abre se quiser. Aviso e revisão aparecem sempre.

import { useEffect, useId, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { agoraNaInternet, etapasSemItem, resumoDaEtapa, sitesDaInternet, type AtividadeNaInternet, type EtapaDaInternet } from './atividadeWeb'
import { emCurso } from './emCurso'
import { duracao, type EtapaDoPlano, type ItemDaTrilha } from './estado'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'
import { Pilha } from './PainelDeAtividade'
import { semMovimento } from './saida'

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
/** O texto de agora fica ao menos `ms` na tela: consulta de 0,3 s passaria piscando. */
function useTextoEstavel(texto: string, ms = 700): string {
  const [mostrado, setMostrado] = useState({ texto, em: 0 })
  useEffect(() => {
    if (texto === mostrado.texto) return
    const espera = semMovimento() ? 0 : Math.max(0, mostrado.em + ms - Date.now())
    const t = window.setTimeout(() => setMostrado({ texto, em: Date.now() }), espera)
    return () => window.clearTimeout(t)
  }, [texto, mostrado, ms])
  return semMovimento() ? texto : mostrado.texto
}
/** Verdadeiro só depois de `ms` seguidos com `ativo` ligado. */
function useDepoisDe(ativo: boolean, ms: number): boolean {
  const [passou, setPassou] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setPassou(ativo), ativo ? ms : 0)
    return () => window.clearTimeout(t)
  }, [ativo, ms])
  return ativo && passou
}

/** Quanto depois de a última consulta voltar a linha diz que ele está analisando. */
const PENSANDO_MS = 900
/** A partir daqui, o texto é a resposta, e não a frase entre duas consultas (na trilha real elas têm até ~180 letras). */
const LETRAS_DA_RESPOSTA = 240

type Etapa = Extract<ItemDaTrilha, { tipo: 'etapa' }>
/** Enquanto trabalha, a etapa da vez mostra só as últimas linhas: a altura para de crescer e o resto vira uma contagem. */
const LINHAS_DA_VEZ = 3
/** Só o que leu entra na contagem; o que mudou algo ("Pediu para: salvar etiqueta") fica à vista, sempre. */
const LEITURA = /^(Consultou|Viu|Leu|Abriu|Buscou|Procurou|Tentou abrir|Pesquisou|Conferiu|Calculou|Identificou)\b/i
const ehLeitura = (x: ItemDaTrilha) => x.tipo === 'etapa' && !x.erro && LEITURA.test(x.texto)


/** Uma linha que cresce ao entrar e encolhe ao sair da janela. `nova`: chegou com a tela aberta. */
function Linha({ nova, recolhida, className, children }: { nova?: boolean; recolhida?: boolean; className?: string; children: ReactNode }) {
  return <li className={cn(nova && 'c5-nova', recolhida && 'c5-saiu', className)}><div className="c5-l">{children}</div></li>
}
/** A parte que abre e fecha pela altura. */
function Dobra({ aberta, id, children }: { aberta: boolean; id?: string; children: ReactNode }) {
  return <div id={id} className={cn('c5-dobra', !aberta && 'c5-recolhida')}><div>{children}</div></div>
}

/** O que foi feito numa etapa (ou no pedido todo, sem plano), na ordem. */
function OQueFez({ trilha, web, semItem, agora, noTopo, viva, recusadas, aoAbrirInternet, aoAbrirEtapa, aoAdiantarEtapa }: {
  trilha: ItemDaTrilha[]
  web: EtapaDaInternet[]
  /** Os passos na internet sem linha própria na trilha, quando são daqui. */
  semItem: EtapaDaInternet[]
  /** O `seq` da linha que está acontecendo. */
  agora: number | null
  /** Sem plano, a linha de cima já diz o que está acontecendo. */
  noTopo: boolean
  viva: boolean
  /** Os `seq` das etapas que a pessoa recusou: voltam com erro, mas não são falha. */
  recusadas: ReadonlySet<number>
  aoAbrirInternet?: () => void
  /** Abre o painel de atividade já nesta etapa (detalhe das etapas, 22/12). */
  aoAbrirEtapa?: (id: string) => void
  /** O mouse ou o foco na etapa: o detalhe começa a vir antes do clique. */
  aoAdiantarEtapa?: (id: string, pronta: boolean) => void
}) {
  const [todas, setTodas] = useState(false)
  const linhas = agruparTrilha(trilha.filter((x) => x.tipo === 'etapa' || x.tipo === 'passo' || x.tipo === 'mensagem'))
  const daContagem = todas ? [] : linhas.filter((l) => ehLeitura(l.item)).slice(0, -LINHAS_DA_VEZ)
  const escondidas = new Set(viva || daContagem.length > 1 ? daContagem : [])
  // As que "Mais N" revela entram crescendo, como as que chegam ao vivo (antes surgiam de uma vez).
  const reveladas = new Set(todas ? linhas.filter((l) => ehLeitura(l.item)).slice(0, -LINHAS_DA_VEZ) : [])
  const quantas = [...escondidas].reduce((a, l) => a + l.vezes, 0)
  if (!linhas.length && !semItem.length) return null
  return (
    <ul className="c5-fez">
      {quantas > 0 && <Linha key="antes" nova={viva}><button type="button" className="c5-lnk c5-mais-linhas" onClick={() => setTodas(true)}>Mais {quantas} {quantas === 1 ? 'consulta' : 'consultas'}</button></Linha>}
      {linhas.map((l) => {
        const { item: x, vezes } = l
        const recolhida = escondidas.has(l)
        if (recolhida && !viva) return null
        if (x.tipo === 'mensagem') return <Linha key={x.seq} className="c5-narra">{x.texto}</Linha>
        if (x.tipo === 'passo') return <Linha key={x.seq} nova={viva} className="c5-feito">{x.texto}</Linha>
        if (x.tipo !== 'etapa') return null
        const naInternet = web.find((e) => e.id.endsWith(`:${x.id}`))
        const acontecendo = x.seq === agora
        if (acontecendo && noTopo && !naInternet) return null
        const recusada = recusadas.has(x.seq)
        const falhou = x.erro && !recusada
        // Detalhe das etapas (22/12): na conversa, só o nome da etapa, sem ponto, contagem nem fonte; o resto fica no painel.
        // Só as consultas e as mudanças têm detalhe a buscar.
        const adiantar = x.icone === 'dados' || x.icone === 'acao' ? () => aoAdiantarEtapa?.(x.id, Boolean(x.pronta)) : undefined
        const nome = <>{acontecendo ? emCurso(x.texto) : x.texto}{recusada ? <span className="c5-fonte"> · recusado por você</span> : x.erro ? <span className="c5-fonte"> · não deu certo</span> : null}</>
        return (
          <Linha key={x.seq} nova={viva || reveladas.has(l)} recolhida={recolhida} className={cn('c5-so-texto', falhou ? 'c5-erro' : acontecendo ? 'c5-da-vez' : 'c5-feito')}>
            {naInternet ? <NaInternet e={naInternet} rotulo={x.texto} viva={acontecendo} aoAbrir={aoAbrirInternet} />
              : aoAbrirEtapa ? <button type="button" className="c5-etapa-ln" title={vezes > 1 ? `${vezes} vezes` : undefined} onClick={() => aoAbrirEtapa(x.id)} onPointerEnter={adiantar} onFocus={adiantar}>{nome}</button>
                : <span>{nome}</span>}
          </Linha>
        )
      })}
      {semItem.map((e, i) => {
        const acontecendo = viva && agora === null && i === semItem.length - 1
        return <Linha key={e.id} nova={viva} className={cn('c5-so-texto', acontecendo ? 'c5-da-vez' : 'c5-feito')}><NaInternet e={e} rotulo="" viva={acontecendo} aoAbrir={aoAbrirInternet} /></Linha>
      })}
    </ul>
  )
}

/** O passo na internet, com os ícones dos sites; abre o painel de atividade. */
function NaInternet({ e, rotulo, viva, aoAbrir }: { e: EtapaDaInternet; rotulo: string; viva: boolean; aoAbrir?: () => void }) {
  const texto = viva ? agoraNaInternet(e) : e.tipo === 'pesquisa' ? `${rotulo || 'Pesquisou na internet'} · ${resumoDaEtapa(e)}` : agoraNaInternet({ ...e, fim: true })
  return (
    <button type="button" className="c5-linha-web" onClick={aoAbrir}>
      <bdi>{texto}</bdi>
      <Pilha sites={sitesDaInternet({ ultimoSeq: 0, etapas: [e] }, 5)} />
    </button>
  )
}

const ROTULO_DO_ESTADO = { feito: 'feito', agora: 'fazendo agora', 'nao-feito': 'não feito', pendente: 'a fazer' }

/** Uma etapa do plano, com o que foi feito nela. */
function EtapaNaLista({ texto, estado, viva, atraso, children, tem }: { texto: string; estado: 'feito' | 'agora' | 'nao-feito' | 'pendente'; viva: boolean; atraso: number; children: ReactNode; tem: boolean }) {
  const [escolha, setEscolha] = useState<boolean | null>(null)
  const id = useId()
  const aberta = tem && (escolha ?? (estado === 'agora' || !viva))
  return (
    <li className={cn(viva && 'c5-nova', estado !== 'pendente' && (estado === 'agora' ? 'c5-da-vez' : `c5-${estado}`))} style={viva && atraso ? { animationDelay: `${atraso}ms` } : undefined}>
      <div className="c5-l">
        <Ponto estado={estado} />
        <span className="sr-only">{ROTULO_DO_ESTADO[estado]}: </span>
        {tem
          ? <button type="button" className="c5-etapa-bt" aria-expanded={aberta} aria-controls={id} onClick={() => setEscolha(!aberta)}>{texto}<IconeC5 nome="chev" tamanho={14} className="c5-chev" /></button>
          : <span>{texto}</span>}
      </div>
      {tem && <Dobra id={id} aberta={aberta}>{children}</Dobra>}
    </li>
  )
}

export function Atividade({ plano, trilha, web, emAndamento, suaVez, inicioEm, fimEm, motivoDoFim, recusadas = 0, letras = 0, conferindo = false, aoAbrirInternet, aoAbrirEtapa, aoAdiantarEtapa }: {
  plano: EtapaDoPlano[]
  trilha: ItemDaTrilha[]
  /** O que ele fez na internet: aparece dentro da etapa em que aconteceu. */
  web?: AtividadeNaInternet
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
  /** Quanto da resposta já está na tela (ao vivo ou gravada). */
  letras?: number
  /** O texto está pronto e falta a conferência dos valores. */
  conferindo?: boolean
  aoAbrirInternet?: () => void
  aoAbrirEtapa?: (id: string) => void
  aoAdiantarEtapa?: (id: string, pronta: boolean) => void
}) {
  const [aberto, setAberto] = useState<boolean | null>(null)
  const idCorpo = useId()
  const agora = useAgora(emAndamento)

  const etapas = trilha.filter((x): x is Etapa => x.tipo === 'etapa')
  const ultima = etapas[etapas.length - 1]
  const parou = !emAndamento || suaVez || letras > 0
  // Voltou e nada veio depois: ele está lendo o que recebeu. Consulta rápida atrás de consulta rápida não passa por aqui.
  const pensando = useDepoisDe(!parou && Boolean(ultima?.pronta), PENSANDO_MS)
  const fazendoAgora = parou || pensando || !ultima || ultima.erro ? null : ultima.seq
  const naInternet = web?.etapas ?? []
  const webDeAgora = fazendoAgora !== null ? naInternet.find((e) => e.id.endsWith(`:${ultima.id}`)) : !parou && !pensando ? etapasSemItem(naInternet, trilha).pop() : undefined
  const iAgora = plano.findIndex((e) => e.estado === 'fazendo')
  const acao = useTextoEstavel(suaVez ? 'Esperando a sua decisão'
    : conferindo ? 'Conferindo os valores…'
      : letras > 0 ? (letras < LETRAS_DA_RESPOSTA ? 'Escrevendo' : 'Escrevendo a resposta')
        : webDeAgora && (plano.length || fazendoAgora === null) ? agoraNaInternet(webDeAgora)
          : fazendoAgora !== null ? emCurso(ultima.texto)
            : pensando ? 'Analisando o que encontrou'
              : plano[iAgora]?.texto ?? 'Pensando')
  if (!plano.length && !trilha.length && !emAndamento) return null

  const falhas = Math.max(0, etapas.filter((x) => x.erro).length - recusadas)
  const inicio = new Date(inicioEm).getTime()
  const tempo = Number.isFinite(inicio) ? duracao((fimEm ? new Date(fimEm).getTime() : agora) - inicio) : ''
  // Com a resposta engrenada, a lista dá lugar ao texto. A frase curta entre duas consultas não a fecha.
  // O que já está escrito na lista aberta não se repete na linha de cima.
  const naLista = plano.length > 1 && (fazendoAgora !== null || webDeAgora !== undefined)
  // Detalhe das etapas (22/12): trabalhando, fica só a linha de cima com a etapa de agora; a lista abre quando a pessoa pede.
  const mostrar = aberto ?? motivoDoFim === 'erro'
  const avisos = trilha.filter((x): x is Extract<ItemDaTrilha, { tipo: 'aviso' }> => x.tipo === 'aviso')
  const revisao = trilha.find((x) => x.tipo === 'revisao')
  // Auditoria de UX (17/12, L4): com plano, o título diz quanto falta ("Etapa 2 de 4").
  const passo = Math.min(plano.length, (iAgora >= 0 ? iAgora : plano.filter((e) => e.estado === 'feito').length) + 1)
  const passoDoPlano = plano.length > 1 ? `Etapa ${passo} de ${plano.length}` : null
  const n = etapas.length
  const nEtapas = `${n} ${n === 1 ? 'etapa' : 'etapas'}`
  // Consulta que não voltou não é falha do pedido: a resposta saiu, e diz o que não leu. Vermelho só quando o pedido falhou.
  const estadoDaMarca = emAndamento ? (suaVez ? 'espera' : 'vivo') : motivoDoFim === 'erro' ? 'erro' : 'parado'
  const terminouBem = !emAndamento && motivoDoFim !== 'erro' && motivoDoFim !== 'interrupted' && motivoDoFim !== 'parado'
  // As primeiras etapas com erro de uma conversa com recusa são as recusadas: aparecem neutras.
  const seqRecusados = new Set(etapas.filter((x) => x.erro).slice(0, recusadas).map((x) => x.seq))
  const titulo = emAndamento
    ? null
    : motivoDoFim === 'erro' ? <><b>Não consegui terminar</b>{n ? ` · ${nEtapas}` : ''}</>
      : motivoDoFim === 'interrupted' || motivoDoFim === 'parado' ? <><b>Parado</b> · depois de {nEtapas}</>
        : falhas ? <><b>Concluído</b> · {nEtapas} · {falhas} {falhas === 1 ? 'consulta sem resposta' : 'consultas sem resposta'}</>
          : recusadas ? <><b>Concluído</b> · você recusou {recusadas === 1 ? '1 mudança' : `${recusadas} mudanças`}</>
            : <><b>Concluído</b> · {nEtapas}</>
  // Cada item fica na última etapa do plano que já tinha começado; o de antes do plano vem primeiro.
  const daEtapa = (seq: number): number => plano.reduce((a, e, i) => (e.desde !== undefined && e.desde <= seq ? i : a), -1)
  const semLugar = etapasSemItem(naInternet, trilha)
  const dentro = (i: number) => {
    const daqui = trilha.filter((x) => daEtapa(x.seq) === i)
    const semItem = i === (iAgora >= 0 ? iAgora : plano.length - 1) ? semLugar : []
    return {
      tem: semItem.length > 0 || daqui.some((x) => (x.tipo === 'etapa' && (plano.length > 0 || x.seq !== fazendoAgora || webDeAgora !== undefined)) || x.tipo === 'passo' || x.tipo === 'mensagem'),
      lista: <OQueFez trilha={daqui} web={naInternet} semItem={semItem} agora={fazendoAgora} noTopo={plano.length === 0} viva={emAndamento} recusadas={seqRecusados} aoAbrirInternet={aoAbrirInternet} aoAbrirEtapa={aoAbrirEtapa} aoAdiantarEtapa={aoAdiantarEtapa} />,
    }
  }
  const antes = dentro(-1)
  const temLista = plano.length > 0 || antes.tem

  return (
    <div className="c5-turno-ativ">
      <div className={cn('c5-atividade', mostrar && temLista && 'c5-aberta')}>
        <Marca estado={estadoDaMarca} />
        <span className="sr-only">{emAndamento ? 'Copiloto trabalhando:' : 'Copiloto:'}</span>
        <button type="button" aria-expanded={mostrar && temLista} aria-controls={idCorpo} onClick={() => setAberto(!mostrar)}>
          {emAndamento ? (
            <>
              {passoDoPlano && !suaVez && <b className={cn('c5-passo', mostrar && naLista && 'c5-brilho')}>{passoDoPlano}</b>}
              {!(mostrar && naLista) && <span key={acao} className="c5-troca">{suaVez ? <b>{acao}</b> : <bdi className="c5-brilho">{acao}</bdi>}</span>}
              {tempo && <span className="c5-num c5-tempo">{tempo}</span>}
            </>
          ) : <span className="c5-troca">{titulo}{tempo ? ` · ${tempo}` : ''}</span>}
          {temLista && <IconeC5 nome="chev" tamanho={14} className="c5-chev" />}
        </button>
      </div>
      {temLista && (
        <Dobra id={idCorpo} aberta={mostrar}>
          {/* Sem aria-live: o andamento é anunciado uma vez só, para a conversa toda (AnunciosDaConversa). */}
          <div className="c5-etapas">
            {antes.tem && antes.lista}
            {plano.length > 0 && (
              <ul aria-label="O que o Copiloto fez">
                {plano.map((e, i) => {
                  // Terminado bem, a etapa que o modelo não marcou não é "não feito": só não foi marcada.
                  const est = e.estado === 'feito' ? 'feito' : e.estado === 'fazendo' ? 'agora' : e.estado === 'nao_feito' && !terminouBem ? 'nao-feito' : 'pendente'
                  const d = dentro(i)
                  return <EtapaNaLista key={`p${i}`} texto={e.texto} estado={est} viva={emAndamento} atraso={i * 45} tem={d.tem}>{d.lista}</EtapaNaLista>
                })}
              </ul>
            )}
          </div>
        </Dobra>
      )}
      {avisos.map((a) => <div key={a.seq} className="c5-trilha-aviso c5-entra"><IconeC5 nome="espera" /><span>{a.texto}</span></div>)}
      {revisao && !emAndamento && <div className="c5-revisao">{revisao.porOrigem ? 'Refiz a resposta: a primeira tinha valor sem origem nos dados lidos.' : 'Refiz a resposta depois de uma conferência automática.'}</div>}
    </div>
  )
}
