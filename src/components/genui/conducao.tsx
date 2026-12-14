// A campanha conduzida (desenho v2 §5.2 `preencher_fluxo` e §5.3): o Copiloto abre o assistente de
// campanha REAL e preenche o rascunho à vista, campo a campo. A pessoa assume quando quiser (mexer em
// qualquer coisa pausa) e o fim é sempre dela: o Copiloto para na Revisão e NUNCA envia, agenda ou
// salva nada sozinho.
//
// PONTO DA IA — na versão final o Copiloto devolve estas mesmas operações. Nesta prévia, regras: o
// público vem das etiquetas e etapas REAIS, o modelo dos modelos aprovados REAIS (pelo texto), o
// horário respeita as janelas sem disparo da empresa. O que não tem como mapear, ele diz.

import { useEffect, useRef, useState } from 'react'
import { Marca } from '@/components/copiloto/Marca'
import { cn } from '@/lib/utils'
import { useMontagem, type EstadoDaMontagem } from './montagem'
import { dataHoraDeBrasilia, interpretarCampanha, normalizar, proporHorario, type JanelaBloqueada } from './regras'
import '@/components/copiloto/v5.css'
import './genui.css'

export type CampoDoFluxo = 'nome' | 'modelo' | 'publico' | 'variaveis' | 'agendamento'
export type PassoDoFluxo = 1 | 2 | 3 | 4 | 5

export interface PublicoDoFluxo {
  tipo: 'tag' | 'stage' | 'filter'
  tagIds?: string[]
  stages?: string[]
  optIn?: boolean
  comConversa?: boolean
}

type Valor<C, V> = { op: 'preencher_fluxo'; campo: C; valor: V; narracao: string }

export type OperacaoDoFluxo =
  | Valor<'passo', PassoDoFluxo>
  | Valor<'nome', string>
  | Valor<'modelo', { id: string; nome: string }>
  | Valor<'publico', PublicoDoFluxo>
  | Valor<'variaveis', Array<{ posicao: number; campoDoContato: string }>>
  /** `quando` no formato do campo do assistente (AAAA-MM-DDTHH:mm, hora local do navegador). */
  | Valor<'agendamento', { quando: string }>

export interface ConducaoDoFluxo {
  /** Muda a cada pedido (a mesma condução não roda duas vezes). */
  id: string
  operacoes: OperacaoDoFluxo[]
  /** O que o Copiloto diz ao terminar (inclui o que ele não conseguiu mapear). */
  fim: string
}

export interface CatalogoDaCampanha {
  modelos: Array<{ id: string; name: string; body: string; updatedAt?: string; bodyVariables?: string[] }>
  etiquetas: Array<{ id: string; name: string }>
  etapas: Array<{ key: string; label: string }>
  /** Janelas sem disparo da empresa (horário de Brasília). */
  janelas: JanelaBloqueada[]
}

const NUMEROS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12 }

/** "quem não volta há 6 meses" → { n: 6, unidade: 'meses' }. */
function semVoltar(t: string): { n: number | null; unidade: string } | null {
  if (!/\b(nao (volta|voltam|vem|veem|vieram|aparece|aparecem|retorna|retornam)|sumi\w*|inativ\w*|faz tempo|parou de vir)\b/.test(t)) return null
  const m = /\bha (\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|doze) (mes|meses|dia|dias|ano|anos|semana|semanas)\b/.exec(t)
  if (!m) return { n: null, unidade: '' }
  return { n: /\d/.test(m[1]) ? Number(m[1]) : NUMEROS[m[1]], unidade: m[2] }
}

const PALAVRAS_DE_RETORNO = ['retorno', 'retornar', 'volta', 'voltar', 'saudade', 'sentimos', 'faz tempo', 'revisao', 'reativ', 'sumiu']

/** O modelo aprovado que mais combina com o pedido; sem nenhum casamento, o mais recente (e diz isso). */
function escolherModeloComMotivo(modelos: CatalogoDaCampanha['modelos'], palavras: string[]) {
  const pontos = modelos.map((m) => {
    const t = normalizar(`${m.name.replace(/_/g, ' ')} ${m.body}`)
    const casadas = palavras.filter((p) => t.includes(p))
    return { m, casadas }
  })
  pontos.sort((a, b) => b.casadas.length - a.casadas.length || String(b.m.updatedAt ?? '').localeCompare(String(a.m.updatedAt ?? '')))
  const melhor = pontos[0]
  return melhor ? { modelo: melhor.m, casadas: melhor.casadas } : null
}

const CAMPO_DA_VARIAVEL: Array<{ re: RegExp; campo: string; rotulo: string }> = [
  { re: /nome|name|paciente|cliente|contato|primeiro/, campo: 'displayName', rotulo: 'nome do contato' },
  { re: /e-?mail/, campo: 'email', rotulo: 'e-mail' },
  { re: /cidade|city/, campo: 'city', rotulo: 'cidade' },
  { re: /empresa|company/, campo: 'company', rotulo: 'empresa do contato' },
  { re: /cargo|job/, campo: 'jobTitle', rotulo: 'cargo' },
]

/** "AAAA-MM-DDTHH:mm" na hora local do navegador (o formato do campo de data e hora do assistente). */
export function paraCampoDeDataHora(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

const DDMM = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

/** O pedido → as operações de preenchimento do assistente (ou só a resposta, se não dá para começar). */
export function interpretarCampanhaConduzida(
  texto: string,
  catalogo: CatalogoDaCampanha,
  agora = Date.now(),
  novoId: () => string = () => `c-${agora.toString(36)}`,
): { conducao: ConducaoDoFluxo | null; resposta: string } {
  const original = texto.normalize('NFC').replace(/\s+/g, ' ').trim()
  const t = normalizar(original)
  if (!t) return { conducao: null, resposta: 'Diga para quem é a campanha e quando: “Campanha para quem não volta há 6 meses, terça de manhã”.' }
  const plano = interpretarCampanha(original, { etiquetas: catalogo.etiquetas, etapas: catalogo.etapas })
  const sumidos = semVoltar(t)
  const ops: OperacaoDoFluxo[] = []
  const avisos: string[] = []
  const temQuando = plano.quando.pedido !== 'livre' || plano.quando.hora !== undefined
  const horario = temQuando ? proporHorario(plano.quando, catalogo.janelas, agora) : null

  // Nome
  const tempo = sumidos?.n ? `${sumidos.n} ${sumidos.unidade}` : null
  const base = sumidos
    ? `Retorno${tempo ? ` · sem voltar há ${tempo}` : ''}`
    : plano.publico.etiquetas.length ? `Campanha · ${plano.publico.etiquetas.map((e) => e.nome).join(', ')}`
      : plano.publico.etapas.length ? `Campanha · ${plano.publico.etapas.map((e) => e.rotulo).join(', ')}`
        : `Campanha · ${original.split(' ').slice(0, 5).join(' ')}`
  const nome = `${base}${horario ? ` · ${DDMM.format(new Date(horario.propostoEm))}` : ''}`.slice(0, 80)
  ops.push({ op: 'preencher_fluxo', campo: 'nome', valor: nome, narracao: `Dando nome: “${nome}”…` })

  // Modelo
  const palavras = [...new Set([...plano.mensagem.palavras, ...(sumidos ? PALAVRAS_DE_RETORNO : [])])]
  const escolha = escolherModeloComMotivo(catalogo.modelos, palavras)
  if (!escolha) {
    return {
      conducao: { id: novoId(), operacoes: ops, fim: 'Parei no modelo: esta conta não tem modelo aprovado pela Meta. Crie ou sincronize um na aba Templates.' },
      resposta: 'Abri a criação de campanha. Falta um modelo aprovado pela Meta para seguir.',
    }
  }
  const { modelo, casadas } = escolha
  ops.push({
    op: 'preencher_fluxo', campo: 'modelo', valor: { id: modelo.id, nome: modelo.name },
    narracao: casadas.length
      ? `Escolhendo o modelo “${modelo.name}”: ele fala de ${casadas.slice(0, 2).map((p) => `“${p}”`).join(' e ')}…`
      : `Nenhum modelo aprovado fala disso; escolhi o mais recente, “${modelo.name}”. Troque se quiser…`,
  })

  // Público
  ops.push({ op: 'preencher_fluxo', campo: 'passo', valor: 2, narracao: 'Indo para o público…' })
  const { etiquetas, etapas, semConversa } = plano.publico
  let publico: PublicoDoFluxo
  let comoFoi: string
  if (!sumidos && !semConversa && etiquetas.length && !etapas.length) {
    publico = { tipo: 'tag', tagIds: etiquetas.map((e) => e.id) }
    comoFoi = `quem tem a etiqueta ${etiquetas.map((e) => `“${e.nome}”`).join(' ou ')}`
  } else if (!sumidos && !semConversa && etapas.length && !etiquetas.length) {
    publico = { tipo: 'stage', stages: etapas.map((e) => e.key) }
    comoFoi = `quem está em ${etapas.map((e) => `“${e.rotulo}”`).join(' ou ')}`
  } else {
    publico = {
      tipo: 'filter',
      optIn: true,
      ...(etiquetas.length ? { tagIds: etiquetas.map((e) => e.id) } : {}),
      ...(etapas.length ? { stages: etapas.map((e) => e.key) } : {}),
      ...(sumidos ? { comConversa: true } : semConversa ? { comConversa: false } : {}),
    }
    const partes = [
      ...(etiquetas.length ? [`com a etiqueta ${etiquetas.map((e) => `“${e.nome}”`).join(' ou ')}`] : []),
      ...(etapas.length ? [`em ${etapas.map((e) => `“${e.rotulo}”`).join(' ou ')}`] : []),
      ...(sumidos ? ['que já conversaram'] : semConversa ? ['que nunca conversaram'] : []),
    ]
    comoFoi = `quem aceita mensagens${partes.length ? `, ${partes.join(', ')}` : ''}`
  }
  if (sumidos) {
    avisos.push(`O assistente não tem filtro por “sem voltar${tempo ? ` há ${tempo}` : ''}”: usei ${comoFoi}. Para pegar só quem sumiu, escolha uma etiqueta ou etapa no Público.`)
  }
  ops.push({ op: 'preencher_fluxo', campo: 'publico', valor: publico, narracao: `Público: ${comoFoi}…` })

  // Variáveis
  ops.push({ op: 'preencher_fluxo', campo: 'passo', valor: 3, narracao: 'Indo para as variáveis…' })
  const variaveis = modelo.bodyVariables ?? []
  const mapeadas: Array<{ posicao: number; campoDoContato: string }> = []
  const faltam: string[] = []
  const ditas: string[] = []
  variaveis.forEach((v, i) => {
    const achado = CAMPO_DA_VARIAVEL.find((c) => c.re.test(normalizar(v)))
    if (achado) { mapeadas.push({ posicao: i + 1, campoDoContato: achado.campo }); ditas.push(`{{${i + 1}}} ← ${achado.rotulo}`) }
    else faltam.push(`{{${i + 1}}} “${v}”`)
  })
  ops.push({
    op: 'preencher_fluxo', campo: 'variaveis', valor: mapeadas,
    narracao: variaveis.length ? (ditas.length ? `Preenchendo as variáveis: ${ditas.join(', ')}…` : 'Olhando as variáveis do modelo…') : 'O modelo não tem variáveis…',
  })
  if (faltam.length) {
    return {
      conducao: { id: novoId(), operacoes: ops, fim: [`Parei nas variáveis: ${faltam.join(' e ')} ${faltam.length === 1 ? 'precisa' : 'precisam'} de um valor que só você sabe. Escolha e siga.`, ...avisos].join(' ') },
      resposta: 'Abri a criação de campanha e preenchi o que deu. Falta você escolher uma variável.',
    }
  }

  // Agendamento
  ops.push({ op: 'preencher_fluxo', campo: 'passo', valor: 4, narracao: 'Indo para o agendamento…' })
  if (!horario) {
    return {
      conducao: { id: novoId(), operacoes: ops, fim: ['Você não disse quando: escolha entre enviar agora ou agendar.', ...avisos].join(' ') },
      resposta: 'Abri a criação de campanha e preenchi o que deu. Falta você dizer quando.',
    }
  }
  const quando = dataHoraDeBrasilia(horario.propostoEm)
  ops.push({
    op: 'preencher_fluxo', campo: 'agendamento', valor: { quando: paraCampoDeDataHora(horario.propostoEm) },
    narracao: horario.conflito
      ? `O horário pedido cai numa janela sem disparo da empresa; agendando no primeiro livre: ${quando}…`
      : `Agendando para ${quando} (Brasília)…`,
  })

  ops.push({ op: 'preencher_fluxo', campo: 'passo', valor: 5, narracao: 'Abrindo a revisão…' })
  return {
    conducao: {
      id: novoId(),
      operacoes: ops,
      fim: ['Pronto para você conferir. Nada foi enviado nem agendado: o botão “Agendar campanha” é seu.', ...avisos].join(' '),
    },
    resposta: 'Abri a criação de campanha e estou preenchendo à vista.',
  }
}

/**
 * Roda a condução no assistente: começa quando ele está pronto (modelos carregados), aplica uma a uma
 * e destaca o campo atual. `pausar` é o "a pessoa assumiu".
 */
export function useConducaoNoFluxo(conducao: ConducaoDoFluxo | undefined, pronto: boolean, aplicar: (op: OperacaoDoFluxo) => void) {
  const [campo, setCampo] = useState<CampoDoFluxo | null>(null)
  const [fim, setFim] = useState<string | null>(null)
  const atual = useRef(conducao)
  atual.current = conducao
  const montagem = useMontagem<OperacaoDoFluxo>({
    narrar: (op) => op.narracao,
    aplicar: (op) => {
      if (op.campo !== 'passo') setCampo(op.campo)
      aplicar(op)
    },
    aoTerminar: (interrompida) => {
      setCampo(null)
      setFim(interrompida ? 'Parei. Daqui em diante é com você; nada foi enviado nem agendado.' : atual.current?.fim ?? null)
    },
  })
  const iniciada = useRef<string | null>(null)
  const { iniciar, parar } = montagem
  // O assistente fechou (ou a condução saiu): nada mais é preenchido.
  useEffect(() => { if (!conducao) parar() }, [conducao, parar])
  useEffect(() => {
    if (!conducao || !pronto || iniciada.current === conducao.id) return
    iniciada.current = conducao.id
    setFim(null)
    iniciar(conducao.operacoes)
  }, [conducao, pronto, iniciar])
  return {
    ...montagem,
    campo: montagem.estado === 'pausada' ? null : campo,
    fim,
    /** Qualquer toque ou tecla da pessoa no assistente pausa a condução (fora da faixa do Copiloto). */
    assumir: (alvo: EventTarget | null) => {
      if (montagem.estado !== 'montando') return
      if (alvo instanceof Element && alvo.closest('[data-conducao-controle]')) return
      montagem.pausar()
    },
  }
}

/** A faixa do Copiloto dentro do assistente: a narração, a pausa e a palavra final. */
export function FaixaDaConducao({ estado, narracao, fim, aoContinuar, aoParar }: {
  estado: EstadoDaMontagem
  narracao: string | null
  fim: string | null
  aoContinuar: () => void
  aoParar: () => void
}) {
  const texto = estado === 'pausada' ? 'Pausei: o que você mudou vale. Continuar?' : estado === 'montando' ? narracao ?? 'Começando…' : fim
  if (!texto) return null
  return (
    <div className="c5 genui-pedido genui-faixa-conducao" data-conducao-controle>
      <div className={cn('genui-fala')} role="status" aria-live="polite">
        <Marca estado={estado === 'montando' ? 'vivo' : estado === 'pausada' ? 'espera' : 'parado'} tamanho={18} />
        <span className="genui-fala-texto">{texto}</span>
        {estado === 'pausada' && (
          <span className="genui-fala-acoes">
            <button type="button" className="genui-bt genui-bt-forte" onClick={aoContinuar}>Continuar</button>
            <button type="button" className="genui-bt" onClick={aoParar}>Parar aqui</button>
          </span>
        )}
        {estado === 'montando' && (
          <span className="genui-fala-acoes">
            <button type="button" className="genui-bt" onClick={aoParar}>Parar</button>
          </span>
        )}
      </div>
    </div>
  )
}
