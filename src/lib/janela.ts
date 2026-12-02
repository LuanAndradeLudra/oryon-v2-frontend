import type { JanelaDaConversa } from '@/types'
import { formatPhoneBR } from '@/lib/utils'

// ── Janela de 24h do WhatsApp na tela (SCRUM-JANELA FJ1) ────────────────────
// O servidor decide o que abre a janela e entrega o estado pronto
// (`Conversation.janela`, também nos eventos de socket). Aqui a tela só:
//   1. conta o tempo até `fechaEm`, para a janela fechar sozinha com o chat
//      aberto — com o relógio corrigido pelo `calculadaEm` do servidor;
//   2. escreve os textos (aprovados pelo João, docs/janela-24h/PLANO.md §3).
// Nunca deduz a janela pelo autor da última mensagem: foi isso que liberou
// texto livre logo depois de um template em Petrópolis (26/10).

export const JANELA_MS = 24 * 3_600_000
/** "Fechando" nas últimas 2 h — o mesmo limite do servidor. */
export const FECHANDO_MS = 2 * 3_600_000

// ── Relógio do servidor ─────────────────────────────────────────────────────
// Computador do atendente com o relógio errado abriria ou fecharia a janela na
// hora errada. Cada `janela` que chega traz o relógio do servidor; o desvio
// fica guardado e vale para todas as contas.
let desvioMs = 0

/** Chamar quando uma `janela` acabou de chegar (resposta da API ou socket). */
export function sincronizarRelogio(janela?: Pick<JanelaDaConversa, 'calculadaEm'> | null, agoraLocal = Date.now()): void {
  if (!janela?.calculadaEm) return
  const servidor = new Date(janela.calculadaEm).getTime()
  if (Number.isFinite(servidor)) desvioMs = servidor - agoraLocal
}

export function agoraNoServidor(agoraLocal = Date.now()): number {
  return agoraLocal + desvioMs
}

/** Só para testes. */
export function zerarRelogio(): void {
  desvioMs = 0
}

// ── Estado na tela ──────────────────────────────────────────────────────────

/** `aguardando` = fechada e com template enviado depois da última entrada (`templateEnviadoEm` sempre presente). */
export type EstadoNaTela = 'aberta' | 'fechando' | 'fechada' | 'aguardando'

export interface JanelaNaTela {
  estado: EstadoNaTela
  /** Por que está fechada (também em `aguardando`); null aberta/fechando. */
  motivo: JanelaDaConversa['motivo']
  /** Quanto falta (0 quando fechada). */
  restanteMs: number
  fechaEm: Date | null
  ultimaEntradaEm: Date | null
  templateEnviadoEm: Date | null
  /** BJ7 — quem mandou o template (só em `aguardando`). */
  templateOrigem: NonNullable<JanelaDaConversa['templateOrigem']> | null
  /** BJ7 — motivo `trocou_numero`: quando e para qual número. */
  trocouNumeroEm: Date | null
  numeroNovo: string | null
  /** Quando o servidor calculou esta janela (null no backend antigo). */
  calculadaEm?: Date | null
}

const data = (iso: string | null | undefined): Date | null => {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isFinite(d.getTime()) ? d : null
}

/** A janela do servidor, com o tempo andando até `fechaEm`. */
export function estadoDaJanela(j: JanelaDaConversa, agoraLocal = Date.now()): JanelaNaTela {
  const agora = agoraNoServidor(agoraLocal)
  const fechaEm = data(j.fechaEm)
  const base = {
    fechaEm,
    ultimaEntradaEm: data(j.ultimaEntradaEm),
    templateEnviadoEm: data(j.templateAguardandoDesde),
    templateOrigem: j.templateOrigem ?? null,
    trocouNumeroEm: data(j.trocouNumeroEm),
    numeroNovo: j.numeroNovo ?? null,
    calculadaEm: data(j.calculadaEm),
  }
  if (j.estado === 'fechada') {
    return { ...base, estado: base.templateEnviadoEm ? 'aguardando' : 'fechada', motivo: j.motivo ?? 'passou_24h', restanteMs: 0 }
  }
  const restanteMs = fechaEm ? fechaEm.getTime() - agora : 0
  if (restanteMs <= 0) return { ...base, estado: 'fechada', motivo: 'passou_24h', restanteMs: 0 }
  return { ...base, estado: restanteMs <= FECHANDO_MS ? 'fechando' : 'aberta', motivo: null, restanteMs }
}

/**
 * Backend antigo (sem `janela`): o composer ainda conta pela regra anterior
 * (`msRestantesDaJanela`). Só existe durante a troca de versão — sai na
 * limpeza, uma semana depois do deploy do backend.
 */
export function janelaLegada(restanteMs: number): JanelaNaTela {
  const base = { fechaEm: null, ultimaEntradaEm: null, templateEnviadoEm: null, templateOrigem: null, trocouNumeroEm: null, numeroNovo: null }
  if (restanteMs <= 0) return { ...base, estado: 'fechada', motivo: 'passou_24h', restanteMs: 0 }
  return { ...base, estado: restanteMs <= FECHANDO_MS ? 'fechando' : 'aberta', motivo: null, restanteMs }
}

/**
 * Evento fora de ordem (socket atrasado, recarga que chega depois do evento):
 * a `janela` que chega só substitui a atual se não for mais velha. Sem
 * `calculadaEm` válido em uma das duas, não há como ordenar — vale a que chegou.
 */
export function janelaMaisRecente(atual: JanelaDaConversa | null | undefined, nova: JanelaDaConversa): JanelaDaConversa {
  if (!atual) return nova
  const tAtual = new Date(atual.calculadaEm ?? '').getTime()
  const tNova = new Date(nova.calculadaEm ?? '').getTime()
  if (!Number.isFinite(tAtual) || !Number.isFinite(tNova)) return nova
  return tNova >= tAtual ? nova : atual
}

/** A conversa como a tela usa: com `janela` do servidor, ou null (backend antigo). */
export function janelaDaConversa(c: { janela?: JanelaDaConversa | null } | null | undefined, agoraLocal = Date.now()): JanelaNaTela | null {
  return c?.janela ? estadoDaJanela(c.janela, agoraLocal) : null
}

// ── Textos ──────────────────────────────────────────────────────────────────

const doisDigitos = (n: number) => String(n).padStart(2, '0')
const diaDe = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "hoje às 14:32", "amanhã às 09:10" ou "24/10 às 07:59" (relativo = sem "em"). */
export function dataHora(d: Date, agoraLocal = Date.now()): { texto: string; relativo: boolean } {
  const hora = `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`
  const hoje = diaDe(new Date(agoraNoServidor(agoraLocal)))
  const dia = diaDe(d)
  if (dia === hoje) return { texto: `hoje às ${hora}`, relativo: true }
  if (dia === hoje + 86_400_000) return { texto: `amanhã às ${hora}`, relativo: true }
  return { texto: `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)} às ${hora}`, relativo: false }
}

/** "foi hoje às 14:32" / "foi em 24/10 às 07:59". */
const comEm = (d: Date, agoraLocal: number) => {
  const { texto, relativo } = dataHora(d, agoraLocal)
  return relativo ? texto : `em ${texto}`
}

/** "hoje" / "em 24/10" — só o dia (a troca de número). */
function emDia(d: Date, agoraLocal: number): string {
  const hoje = diaDe(new Date(agoraNoServidor(agoraLocal)))
  return diaDe(d) === hoje ? 'hoje' : `em ${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}`
}

/** BJ7 — "O contato trocou de número em 24/10. Mensagens para o número antigo não chegam. Número novo: …" */
export function fraseDaTrocaDeNumero(t: JanelaNaTela, agoraLocal = Date.now()): string {
  const quando = t.trocouNumeroEm ? ` ${emDia(t.trocouNumeroEm, agoraLocal)}` : ''
  const novo = t.numeroNovo ? ` Número novo: ${formatPhoneBR(t.numeroNovo)}.` : ''
  return `O contato trocou de número${quando}. Mensagens para o número antigo não chegam.${novo}`
}

const ehLembrete = (rotulo: string) => /lembrete|confirma/i.test(rotulo)

/** BJ7 — quem mandou o template que aguarda resposta (PLANO, "Aguardando o contato diz quem mandou"). */
export function fraseDaOrigem(t: JanelaNaTela, agoraLocal = Date.now()): string {
  const quando = t.templateEnviadoEm ? comEm(t.templateEnviadoEm, agoraLocal) : ''
  const o = t.templateOrigem
  const nome = o?.nome?.trim() || null
  switch (o?.tipo) {
    case 'atendente':
      return `${nome ?? 'Um atendente'} enviou um template ${quando}`
    case 'campanha':
      return nome ? `Campanha “${nome}” enviada ${quando}` : `Campanha enviada ${quando}`
    case 'automacao':
      return nome ? `Automação “${nome}” enviou um template ${quando}` : `Uma automação enviou um template ${quando}`
    case 'integracao':
      if (nome && ehLembrete(nome)) return `Lembrete “${nome}” enviado ${quando}`
      return nome ? `Mensagem automática “${nome}” enviada ${quando}` : `Mensagem automática enviada ${quando}`
    default:
      return `Template enviado ${quando}`
  }
}

/** "5 h" / "40 min" — o que falta para fechar. */
export function duracaoCurta(ms: number): string {
  if (ms >= 3_600_000) return `${Math.floor(ms / 3_600_000)} h`
  return `${Math.max(1, Math.ceil(ms / 60_000))} min`
}

export interface TextosDaJanela {
  /** Selo do cabeçalho, do perfil e do painel do contato. */
  selo: string
  /** Ao passar o mouse no selo / linha embaixo dele no perfil. */
  dica: string
}

export function textosDaJanela(t: JanelaNaTela, agoraLocal = Date.now()): TextosDaJanela {
  const fecha = t.fechaEm ? dataHora(t.fechaEm, agoraLocal).texto : ''
  switch (t.estado) {
    case 'aberta':
      return { selo: `Janela aberta · ${duracaoCurta(t.restanteMs)}`, dica: `Texto livre liberado até ${fecha}.` }
    case 'fechando':
      return { selo: `Janela fecha em ${duracaoCurta(t.restanteMs)}`, dica: `Fecha ${fecha}. Depois, só template.` }
    case 'aguardando':
      return {
        selo: 'Aguardando o contato',
        dica: `${fraseDaOrigem(t, agoraLocal)}. O texto livre volta quando o contato responder.`,
      }
    default:
      if (t.motivo === 'trocou_numero') return { selo: 'Trocou de número', dica: fraseDaTrocaDeNumero(t, agoraLocal) }
      return { selo: 'Janela fechada', dica: 'Só template até o contato responder.' }
  }
}

/** Linha embaixo do selo no perfil e no painel do contato. */
export function linhaDoPerfil(t: JanelaNaTela, agoraLocal = Date.now()): string {
  if (t.estado === 'aberta' || t.estado === 'fechando') return textosDaJanela(t, agoraLocal).dica
  if (t.estado === 'aguardando') return `${fraseDaOrigem(t, agoraLocal)}. Aguardando o contato.`
  if (t.motivo === 'trocou_numero') return fraseDaTrocaDeNumero(t, agoraLocal)
  if (t.motivo === 'sem_entrada') return 'O contato ainda não escreveu. Só template.'
  return t.ultimaEntradaEm
    ? `Só template até o contato responder. Última mensagem dele: ${dataHora(t.ultimaEntradaEm, agoraLocal).texto}.`
    : 'Só template até o contato responder.'
}

/**
 * "Nova conversa" (PLANO §3.6): o complemento da linha do contato. `podeReabrir`
 * = sem conversa ativa, mas com a janela aberta — dá para voltar a falar com
 * texto livre, sem gastar template (D6).
 */
export function linhaDaNovaConversa(t: JanelaNaTela | null, temConversaAtiva: boolean, agoraLocal = Date.now()): { texto: string | null; podeReabrir: boolean } {
  const aberta = t?.estado === 'aberta' || t?.estado === 'fechando'
  const ate = aberta && t?.fechaEm ? dataHora(t.fechaEm, agoraLocal).texto : null
  if (temConversaAtiva) {
    if (!t) return { texto: 'Conversa aberta', podeReabrir: false }
    if (t.motivo === 'trocou_numero') return { texto: 'Conversa aberta · o contato trocou de número', podeReabrir: false }
    return { texto: aberta ? `Conversa aberta · texto livre até ${ate}` : 'Conversa aberta · janela fechada, só template', podeReabrir: false }
  }
  if (!aberta || !t) return { texto: null, podeReabrir: false }
  const falou = t.ultimaEntradaEm ? `Falou com vocês ${dataHora(t.ultimaEntradaEm, agoraLocal).texto} · ` : ''
  return { texto: `${falou}texto livre até ${ate}`, podeReabrir: true }
}

export interface AvisoDoComposer {
  titulo: string
  texto: string
  /** Rótulo do botão que abre a escolha de template; null = sem botão (trocou de número). */
  botao: string | null
  /** O botão é secundário quando já há template aguardando resposta. */
  botaoSecundario: boolean
}

/** O cartão que toma o lugar do campo com a janela fechada (PLANO §3.1). */
export function avisoDoComposer(t: JanelaNaTela, agoraLocal = Date.now()): AvisoDoComposer {
  if (t.motivo === 'trocou_numero') {
    // Template para o número antigo também não chega: sem botão.
    return { titulo: 'O contato trocou de número', texto: fraseDaTrocaDeNumero(t, agoraLocal), botao: null, botaoSecundario: false }
  }
  if (t.estado === 'aguardando') {
    return {
      titulo: 'Template enviado · aguardando o contato',
      texto: `${fraseDaOrigem(t, agoraLocal)}. O texto livre volta quando o contato responder.`,
      botao: 'Enviar outro template',
      botaoSecundario: true,
    }
  }
  if (t.motivo === 'sem_entrada') {
    return {
      titulo: 'O contato ainda não escreveu',
      texto: 'Para começar, envie um template. O texto livre libera quando ele responder.',
      botao: 'Enviar template',
      botaoSecundario: false,
    }
  }
  if (t.motivo === 'recusada_pela_meta') {
    return {
      titulo: 'Janela de 24 h fechada',
      texto: 'O WhatsApp recusou a última mensagem porque a janela já tinha fechado. Envie um template.',
      botao: 'Enviar template',
      botaoSecundario: false,
    }
  }
  return {
    titulo: 'Janela de 24 h fechada',
    texto: t.ultimaEntradaEm
      ? `A última mensagem do contato foi ${comEm(t.ultimaEntradaEm, agoraLocal)}. Agora o WhatsApp só aceita template.`
      : 'O contato não escreve há mais de 24 h. Agora o WhatsApp só aceita template.',
    botao: 'Enviar template',
    botaoSecundario: false,
  }
}

/** Rodapé do campo aberto e faixa âmbar quando está fechando (PLANO §3.1). */
export function rodapeDoComposer(t: JanelaNaTela, agoraLocal = Date.now()): { rodape: string; dica: string; faixa: string | null } {
  const fecha = t.fechaEm ? dataHora(t.fechaEm, agoraLocal).texto : null
  if (t.estado === 'fechando') {
    return {
      rodape: `Janela fecha em ${duracaoCurta(t.restanteMs)}`,
      dica: fecha ? `Fecha ${fecha}. Depois, só template.` : 'Depois, só template.',
      faixa: `A janela fecha em ${duracaoCurta(t.restanteMs)}${fecha ? ` (${fecha})` : ''}. Depois, só template até o contato responder.`,
    }
  }
  return {
    rodape: `Janela de 24 h aberta · fecha em ${duracaoCurta(t.restanteMs)}`,
    dica: fecha ? `Texto livre liberado até ${fecha}.` : 'Texto livre liberado.',
    faixa: null,
  }
}
