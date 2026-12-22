// A chegada ao vivo do desenho livre (F3 de docs/ui-generativa/PROPOSTA-DESENHO-NIVEL-CLAUDE.md): enquanto o código chega,
// a caixa mostra só a parte que já é desenho. Script nenhum roda pela metade: o fechado espera o fim, e o aberto corta o
// resto. O `<style>` fechado já vale; o aberto espera fechar. A tag, o comentário e a entidade pela metade saem.

/** O pedaço do código que a caixa pode mostrar agora, sem nenhum script. */
export function pedacoVisivel(codigo: string): string {
  let t = codigo.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
  const script = t.search(/<script\b/i)
  if (script >= 0) t = t.slice(0, script)
  const estilo = t.search(/<style\b(?![\s\S]*<\/style\s*>)/i)
  if (estilo >= 0) t = t.slice(0, estilo)
  const comentario = t.lastIndexOf('<!--')
  if (comentario >= 0 && t.indexOf('-->', comentario) < 0) t = t.slice(0, comentario)
  return t.replace(/<[^>]*$/, '').replace(/&[#\w]*$/, '')
}
