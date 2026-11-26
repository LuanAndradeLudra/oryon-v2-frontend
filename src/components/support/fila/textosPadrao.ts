import type { CausaRaiz } from './modeloDaFila'

/**
 * ORY-134 — resolver sem escrever. Espelho de `support/dominio/textos-padrao.ts`
 * do backend: a tela manda só a causa (resumo vazio) e o BACKEND grava o texto.
 * Aqui o texto serve para a equipe ver, no menu "Resolver ▾", o que a empresa
 * vai ler. Mudou lá, muda aqui (o teste `textosPadrao.test.ts` guarda os 6).
 */
export const TEXTO_PADRAO_POR_CAUSA: Record<CausaRaiz, string> = {
  technical_defect: 'Corrigimos o problema relatado. Se voltar a acontecer, é só responder por aqui.',
  config_or_data: 'A informação vinha do cadastro da sua empresa. Ajustamos e já está certo.',
  integration_limit: 'Isso depende de um limite do sistema integrado. Deixamos registrado e explicamos o contorno acima, quando houver.',
  generative_residual: 'Foi um erro pontual da IA nesta conversa. Reforçamos a regra para não se repetir.',
  improvement_request: 'Obrigado pela sugestão! Registramos para a equipe de produto avaliar.',
  insufficient_evidence: 'Não conseguimos reproduzir. Se acontecer de novo, responda com o horário e a conversa.',
}

/** O título curto de cada desfecho no "Resolver ▾" (um por causa). */
export const TITULO_POR_CAUSA: Record<CausaRaiz, string> = {
  technical_defect: 'Corrigido',
  config_or_data: 'Ajustado no cadastro',
  integration_limit: 'Limite da integração',
  generative_residual: 'Erro pontual da IA',
  improvement_request: 'Registrado como sugestão',
  insufficient_evidence: 'Não reproduzido',
}

/** Um desfecho pronto: o que a empresa lê (ou o motivo interno) + a causa que vai junto. */
export interface Desfecho { id: string; titulo: string; causa: CausaRaiz | null; texto: string; oco: boolean }

export const DESFECHOS: Desfecho[] = (Object.keys(TEXTO_PADRAO_POR_CAUSA) as CausaRaiz[]).map((causa) => ({
  id: causa, titulo: TITULO_POR_CAUSA[causa], causa, texto: TEXTO_PADRAO_POR_CAUSA[causa], oco: false,
}))

/** Motivos prontos para encerrar uma ocorrência interna (só a equipe vê; vão para o histórico). */
export const MOTIVOS_DA_OCO: Desfecho[] = [
  { id: 'esperado', titulo: 'Esperado pela regra de negócio', causa: null, oco: true,
    texto: 'Esperado: os encaminhamentos seguem a regra de negócio (ex.: resposta ao lembrete vai para a equipe).' },
  { id: 'feriado', titulo: 'Feriado ou fim de semana', causa: null, oco: true,
    texto: 'Falso alarme: a média de comparação caiu com feriado ou fim de semana.' },
  { id: 'corrigido', titulo: 'Já corrigido', causa: null, oco: true, texto: 'Já corrigido; o padrão não deve voltar.' },
  { id: 'falso', titulo: 'Falso positivo', causa: null, oco: true, texto: 'Falso positivo do sinal automático.' },
]
