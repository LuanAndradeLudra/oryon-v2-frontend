import type { DesfechoDoLote } from '@/types/support'
import { MOTIVOS_DO_ENCERRAMENTO, type CausaRaiz, type MotivoDoEncerramento } from './modeloDaFila'

/**
 * ORY-134 — resolver sem escrever. Espelho de `support/dominio/textos-padrao.ts`
 * do backend: a tela manda só a causa (resumo vazio) e o BACKEND grava o texto.
 * Aqui o texto serve para a equipe ver, no menu "Resolver ▾", o que a empresa
 * vai ler. Mudou lá, muda aqui (o teste `textosPadrao.test.ts` guarda os textos).
 */
export const TEXTO_PADRAO_POR_CAUSA: Record<CausaRaiz, string> = {
  technical_defect: 'Corrigimos o problema relatado. Se voltar a acontecer, é só responder por aqui.',
  config_or_data: 'A informação vinha do cadastro da sua empresa. Ajustamos e já está certo.',
  integration_limit: 'Isso depende de um limite do sistema integrado. Deixamos registrado e explicamos o contorno acima, quando houver.',
  generative_residual: 'Foi um erro pontual da IA nesta conversa. Reforçamos a regra para não se repetir.',
  improvement_request: 'Obrigado pela sugestão! Registramos para a equipe de produto avaliar.',
  insufficient_evidence: 'Não conseguimos reproduzir. Se acontecer de novo, responda com o horário e a conversa.',
  usage_guidance: 'Era uma dúvida de uso e já está esclarecida. Se precisar de mais alguma orientação, é só responder por aqui.',
}

/** O título curto de cada desfecho no "Resolver ▾" (um por causa). */
export const TITULO_POR_CAUSA: Record<CausaRaiz, string> = {
  technical_defect: 'Corrigido',
  config_or_data: 'Ajustado no cadastro',
  integration_limit: 'Limite da integração',
  generative_residual: 'Erro pontual da IA',
  improvement_request: 'Registrado como sugestão',
  insufficient_evidence: 'Não reproduzido',
  usage_guidance: 'Dúvida esclarecida',
}

/**
 * ORY-131 (A e B) — o texto que a empresa lê quando a equipe encerra sem
 * resposta. Espelho de `textoDoEncerramento` do backend (que é quem grava).
 */
export function textoDoEncerramento(motivo: MotivoDoEncerramento, principal?: string | null): string {
  const fim = 'Se não for o caso, é só reabrir.'
  switch (motivo) {
    case 'engano': return `Encerrado pela Oryon: aberto por engano. ${fim}`
    case 'teste': return `Encerrado pela Oryon: chamado de teste. ${fim}`
    case 'spam': return `Encerrado pela Oryon: mensagem sem relação com o suporte. ${fim}`
    case 'duplicado': {
      const p = principal ?? 'outro chamado'
      return `Encerrado pela Oryon: duplicado de ${p}. O acompanhamento segue no ${p}. ${fim}`
    }
  }
}

/**
 * Um desfecho pronto: o que a empresa lê (ou o motivo interno) + a causa que vai junto.
 * `encerrar` (ORY-131): encerra o chamado da empresa sem resposta, com o motivo fixo.
 */
export interface Desfecho {
  id: string
  titulo: string
  causa: CausaRaiz | null
  texto: string
  oco: boolean
  encerrar?: { motivo: MotivoDoEncerramento; duplicadoDe: { id: string; numero: string } | null }
}

export const DESFECHOS: Desfecho[] = (Object.keys(TEXTO_PADRAO_POR_CAUSA) as CausaRaiz[]).map((causa) => ({
  id: causa, titulo: TITULO_POR_CAUSA[causa], causa, texto: TEXTO_PADRAO_POR_CAUSA[causa], oco: false,
}))

/** "Encerrar sem resposta" no "Resolver ▾" do chamado (o duplicado tem a escolha do principal à parte). */
export const ENCERRAMENTOS: Desfecho[] = (['engano', 'teste', 'spam'] as const).map((motivo) => ({
  id: `encerrar-${motivo}`, titulo: MOTIVOS_DO_ENCERRAMENTO[motivo], causa: null, texto: textoDoEncerramento(motivo), oco: false,
  encerrar: { motivo, duplicadoDe: null },
}))

/** O desfecho "duplicado de SUP-0012", depois que a equipe escolhe o principal. */
export function desfechoDuplicado(principal: { id: string; numero: string }): Desfecho {
  return {
    id: `duplicado-${principal.id}`, titulo: `Duplicado de ${principal.numero}`, causa: null, oco: false,
    texto: textoDoEncerramento('duplicado', principal.numero), encerrar: { motivo: 'duplicado', duplicadoDe: principal },
  }
}

/** O desfecho como a rota de lote recebe (ORY-131, E). */
export function desfechoDoLote(d: Desfecho): DesfechoDoLote {
  if (d.encerrar) {
    return { tipo: 'encerrar', motivo: d.encerrar.motivo, ...(d.encerrar.duplicadoDe ? { duplicadoDe: d.encerrar.duplicadoDe.id } : {}) }
  }
  if (d.oco || !d.causa) return { tipo: 'encerrar_ocorrencia', motivo: d.texto }
  return { tipo: 'resolver', causaRaiz: d.causa }
}

/** Motivos prontos para encerrar uma ocorrência interna (só a equipe vê; vão para o histórico). */
export const MOTIVOS_DA_OCO: Desfecho[] = [
  { id: 'esperado', titulo: 'Esperado pela regra de negócio', causa: null, oco: true,
    texto: 'Esperado: os encaminhamentos seguem a regra de negócio (ex.: resposta ao lembrete vai para a equipe).' },
  { id: 'feriado', titulo: 'Feriado ou fim de semana', causa: null, oco: true,
    texto: 'Falso alarme: a média de comparação caiu com feriado ou fim de semana.' },
  { id: 'corrigido', titulo: 'Já corrigido', causa: null, oco: true, texto: 'Já corrigido; o padrão não deve voltar.' },
  { id: 'falso', titulo: 'Falso positivo', causa: null, oco: true, texto: 'Falso positivo do sinal automático.' },
]
