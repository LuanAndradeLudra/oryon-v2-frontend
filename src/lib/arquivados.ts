// ─── Cadastros arquivados (onda 5 do Copiloto, FER-19) ───────────────────────
//
// Etiqueta, campo personalizado, setor, etapa do contato, etapa do funil e resposta pronta podem ser arquivados:
// somem dos seletores e das listas de uso novo, e as ligações que já existem ficam. O servidor já deixa os
// arquivados de fora das listas; este filtro é a segunda trava, para o seletor nunca oferecer um cadastro
// arquivado mesmo que a lista venha com ele (backend de antes da mudança, ou cache velho).

export interface ComArquivo {
  archivedAt?: string | null
}

export const estaArquivado = (x: ComArquivo): boolean => Boolean(x.archivedAt)

/** Os que ainda estão em uso, na mesma ordem. */
export const emUso = <T extends ComArquivo>(lista: T[]): T[] => lista.filter((x) => !estaArquivado(x))
