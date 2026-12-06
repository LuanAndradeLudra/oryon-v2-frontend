import type { ComponentType } from 'react'
import { Building2, MessageSquare, Monitor, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react'
import type { ChamadoDaEquipe, ItemDaFila, ProximoPrazo } from '@/types/support'
import { CATEGORIAS, ORIGENS_DO_PROBLEMA, TIPOS_DE_PEDIDO } from '../supportModel'
import { RELOGIOS } from './modeloDaFila'

/**
 * FILA ENXUTA (ORY-131) — o TIPO do chamado: como ele chegou. É a 1ª coisa
 * que a equipe reconhece, na lista e na tela do chamado. A ocorrência interna
 * (OCO) é "Interno": a empresa não vê.
 */
export type TipoDoChamado = 'conversa' | 'plataforma' | 'whatsapp' | 'verificar' | 'interno' | 'da_ocorrencia'

export const TIPOS: Record<TipoDoChamado, { nome: string; ajuda: string; icone: ComponentType<{ className?: string }>; classe: string }> = {
  conversa: {
    nome: 'Conversa', icone: MessageSquare, classe: 'bg-[var(--fila-tipo-msg-bg)] text-[var(--fila-tipo-msg-fg)]',
    ajuda: 'A empresa abriu pelo Inbox, a partir de uma conversa com o contato.',
  },
  plataforma: {
    nome: 'Plataforma', icone: Monitor, classe: 'bg-[var(--fila-tipo-conv-bg)] text-[var(--fila-tipo-conv-fg)]',
    ajuda: 'A empresa abriu pela página Suporte ou pelo menu, sem conversa: tela, dúvida, sugestão ou cobrança.',
  },
  whatsapp: {
    nome: 'WhatsApp de suporte', icone: Smartphone, classe: 'bg-[var(--fila-tipo-conv-bg)] text-[var(--fila-tipo-conv-fg)]',
    ajuda: 'Veio pelo número de suporte da Oryon; a equipe converteu a conversa em chamado.',
  },
  verificar: {
    nome: 'Verificar', icone: ShieldCheck, classe: 'bg-[var(--fila-tipo-msg-bg)] text-[var(--fila-tipo-msg-fg)]',
    ajuda: 'Um bloqueio da IA na fila Verificar que a empresa promoveu a chamado.',
  },
  interno: {
    nome: 'Interno', icone: ShieldAlert, classe: 'bg-[var(--fila-tipo-int-bg)] text-[var(--fila-tipo-int-fg)]',
    ajuda: 'Ocorrência aberta pelo robô de sinais. A empresa não vê: encerre ou abra um chamado para a empresa.',
  },
  da_ocorrencia: {
    nome: 'Aberto pela Oryon', icone: Building2, classe: 'bg-[var(--fila-tipo-plat-bg)] text-[var(--fila-tipo-plat-fg)]',
    ajuda: 'A equipe abriu este chamado para a empresa a partir de uma ocorrência interna.',
  },
}

type ComTipo = Pick<ItemDaFila, 'kind' | 'origem' | 'entrada' | 'origemDoProblema'>

export function tipoDe(c: ComTipo): TipoDoChamado {
  if (c.kind === 'oco') return 'interno'
  if (c.origem === 'whatsapp_suporte') return 'whatsapp'
  if (c.origem === 'sinal_automatico') return c.entrada === 'conversa' ? 'verificar' : 'da_ocorrencia'
  if (c.origemDoProblema === 'plataforma') return 'plataforma'
  return 'conversa'
}

export const fechado = (c: Pick<ItemDaFila, 'status'>) => c.status === 'resolved' || c.status === 'closed'

/** "1ª resposta vencida há 2 h" / "Solução em 3 h": o prazo que vence primeiro, com o tom. */
export function prazoEmTexto(p: ProximoPrazo | null, agora: number): { texto: string; curto: string; tom: 'neutro' | 'atencao' | 'perigo' } | null {
  if (!p) return null
  const ms = new Date(p.ate).getTime() - agora
  const min = Math.round(Math.abs(ms) / 60000)
  const t = min < 60 ? `${min} min` : min < 1440 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`
  const nome = RELOGIOS[p.relogio]
  const curto = nome.replace('1ª resposta', '1ª resp.')
  if (ms < 0) {
    const vencida = p.relogio === 'contorno' ? 'vencido' : 'vencida'
    return { texto: `${nome} ${vencida} há ${t}`, curto: `${curto} ${vencida} há ${t}`, tom: 'perigo' }
  }
  return { texto: `${nome} em ${t}`, curto: `${curto} em ${t}`, tom: p.perto ? 'atencao' : 'neutro' }
}

/**
 * CLASSIFICAÇÃO com nome em cada pedaço: Tipo; Pedido e Tela (sem conversa);
 * ou Origem e Problema (com conversa).
 */
export function classificacaoDe(c: ChamadoDaEquipe): Array<[string, string]> {
  const linhas: Array<[string, string]> = [['Tipo', TIPOS[tipoDe(c)].nome]]
  if (c.kind === 'oco') return [...linhas, ['Origem', 'Sinal automático']]
  if (c.tipoDePedido) linhas.push(['Pedido', TIPOS_DE_PEDIDO[c.tipoDePedido].nome])
  else linhas.push(['Origem', c.origemDoProblema === 'ia' ? 'Agente IA' : c.origemNome ?? ORIGENS_DO_PROBLEMA[c.origemDoProblema]], ['Problema', CATEGORIAS[c.categoria]])
  if (c.ondeAconteceu) linhas.push(['Tela', c.ondeAconteceu])
  return linhas
}

const VIU: Record<string, string> = { info_errada: 'Recebeu a informação errada', sem_resposta: 'Ficou sem resposta', nao_viu: 'Não chegou a ver', nao_sei: 'Não sabe' }
const QUEM: Record<string, string> = { so_eu: 'Só quem abriu', outras_pessoas: 'Outras pessoas também', nao_sei: 'Não sabe' }
const IMPEDE: Record<string, string> = {
  responder: 'Responder contatos', agendar: 'Agendar', campanhas: 'Enviar campanhas', relatorios: 'Ver relatórios', configurar: 'Configurar', nada_urgente: 'Nada urgente',
}
const CONTORNOU: Record<string, string> = { sim: 'Sim', nao: 'Não', nao_tentei: 'Não tentou' }
const CORRIGIRAM: Record<string, string> = { sim: 'Sim', ainda_nao: 'Ainda não', nao_precisa: 'Não precisa' }
const DESDE: Record<string, string> = { hoje: 'Hoje', ontem: 'Ontem', dias: 'Há alguns dias', nao_sei: 'Não sabe' }

/** "Impacto informado pelo cliente": as perguntas que ele respondeu, como pergunta → resposta. */
export function perguntasDosFatos(c: ChamadoDaEquipe): Array<[string, string]> {
  const f = c.fatos ?? {}
  const r: Array<[string, string]> = []
  const plataforma = !!c.tipoDePedido
  if (f.contatoViu) r.push(['O que o contato viu', VIU[f.contatoViu] ?? f.contatoViu])
  if (f.quemMais) r.push(['Quem é afetado', QUEM[f.quemMais] ?? f.quemMais])
  else if (c.alcance) {
    const alcance: Record<string, string> = {
      esta_conversa: plataforma ? 'Só quem abriu' : 'Só esta conversa',
      outras_conversas: plataforma ? 'Outras pessoas também' : 'Outras conversas também',
      parando_agora: 'O atendimento está parando agora',
    }
    r.push(['Quem é afetado', alcance[c.alcance] ?? c.alcance])
  }
  if (f.impede?.length) r.push(['O que travou', f.impede.map((i) => IMPEDE[i] ?? i).join(', ')])
  if (f.contornou) r.push(['Conseguiu contornar', CONTORNOU[f.contornou] ?? f.contornou])
  if (f.jaCorrigiram) r.push(['Já corrigiram com o contato', CORRIGIRAM[f.jaCorrigiram] ?? f.jaCorrigiram])
  if (c.desdeQuando) r.push(['Desde quando', DESDE[c.desdeQuando] ?? c.desdeQuando])
  if (c.conversasAfetadas?.length) r.push(['Outras conversas', c.conversasAfetadas.map((x) => x.contatoNome).join(', ')])
  return r
}
