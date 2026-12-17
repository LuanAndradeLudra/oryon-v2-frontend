// O bloco de métrica como painel do Dashboard: um código fixo nosso (sem IA), com o kit e a ponte da tela escrita. O
// "30 dias" do pedido continua andando com o calendário; o período escolhido em datas fica como está.

import type { BlocoDoChat, Periodo } from './tipos'

/** Um valor dentro do `<script>`: JSON, sem como fechar a etiqueta. */
const js = (v: unknown): string => JSON.stringify(v).replace(/</g, '\\u003c')
const periodo = (p: Periodo) => p.rolante ?? { de: p.de, ate: p.ate }

const pagina = (cartoes: number, linhas: string[]): string => [
  `<div class="grade">${Array.from({ length: cartoes }, (_, i) => `<div class="cartao col-${cartoes > 1 ? 12 / Math.min(cartoes, 4) : 12}" id="c${i}"></div>`).join('')}</div>`,
  '<script>',
  'function no(i) { return document.getElementById("c" + i) }',
  'var FALHA = { erro: { codigo: "sem_dado", mensagem: "Não deu para ler agora." } }',
  ...linhas,
  '</script>',
].join('\n')

/** Nulo: o bloco tem valor copiado (seria um número parado no tempo) ou não é de número. */
export function codigoDoBloco(b: BlocoDoChat): string | null {
  if (b.tipo === 'numeros') {
    const leituras = b.itens.flatMap((i) => (i.leitura ? [{ ...i.leitura, rotulo: i.rotulo }] : []))
    if (!leituras.length || leituras.length < b.itens.length) return null
    return pagina(leituras.length, leituras.map((l, i) =>
      `oryon.valores(${js({ metricas: [l.metrica], periodo: periodo(l.periodo), ...(l.comparar ? { comparar: 'anterior' } : {}) })}).then(function (r) { oryon.ui.numero(no(${i}), r.erro ? r : r.itens[0], ${js({ titulo: l.rotulo })}) }, function () { oryon.ui.numero(no(${i}), FALHA, ${js({ titulo: l.rotulo })}) })`))
  }
  if ((b.tipo !== 'barras' && b.tipo !== 'linha') || !b.leitura) return null
  const [chamada, ajudante] = b.tipo === 'linha' ? ['serie', 'linha'] : ['distribuicao', 'barras']
  const { periodo: p, ...resto } = b.leitura
  const args = { ...resto, periodo: periodo(p), ...('comparar' in resto && resto.comparar ? { comparar: 'anterior' } : {}) }
  return pagina(1, [`oryon.${chamada}(${js(args)}).then(function (r) { oryon.ui.${ajudante}(no(0), r, ${js({ titulo: b.titulo })}) }, function () { oryon.ui.${ajudante}(no(0), FALHA, ${js({ titulo: b.titulo })}) })`])
}
