// Gera `src/components/genui/escrita/kit/icones.ts`: os ícones que o desenho livre pode usar na caixa isolada, copiados da
// Lucide (a mesma família do app), com a licença dela. A caixa não tem rede: o documento leva só os ícones que o código usa.
// A lista é a mesma de `ICONES_DO_DESENHO` no gateway (`src/copiloto/gateway/desenhos/guia.ts`): os dois mudam juntos.
//
// Uso: node scripts/gerar-icones-da-caixa.mjs

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..')
const LUCIDE = join(RAIZ, 'node_modules', 'lucide-react')
const SAIDA = join(RAIZ, 'src', 'components', 'genui', 'escrita', 'kit', 'icones.ts')

export const NOMES = [
  'house', 'settings', 'user', 'users', 'user-plus', 'user-check', 'search', 'x', 'check', 'plus', 'minus', 'trash-2', 'pencil',
  'download', 'upload', 'file', 'file-text', 'folder', 'copy', 'refresh-cw', 'external-link', 'link', 'filter', 'sliders-horizontal',
  'arrow-right', 'arrow-left', 'arrow-up', 'arrow-down', 'chevron-right', 'chevron-down', 'corner-down-right', 'repeat',
  'calendar', 'calendar-check', 'clock', 'timer', 'hourglass', 'bell', 'mail', 'phone', 'smartphone', 'message-circle',
  'message-square', 'messages-square', 'send', 'inbox', 'megaphone', 'tag', 'bookmark', 'star', 'heart', 'thumbs-up', 'eye', 'lock',
  'shield-check', 'chart-column', 'chart-line', 'chart-pie', 'trending-up', 'trending-down', 'target', 'flag', 'gauge',
  'triangle-alert', 'info', 'circle-check', 'circle-x', 'circle-help', 'zap', 'sparkles', 'bot', 'lightbulb',
  'shopping-cart', 'shopping-bag', 'package', 'truck', 'store', 'building-2', 'map-pin', 'credit-card', 'wallet', 'receipt',
  'banknote', 'percent', 'briefcase', 'clipboard-list', 'list-checks', 'list-ordered', 'layout-dashboard', 'kanban',
  'workflow', 'git-branch', 'route', 'stethoscope', 'utensils', 'dumbbell', 'scissors', 'graduation-cap', 'car', 'wrench',
  'bed', 'paw-print', 'play', 'pause', 'circle', 'square',
]

const escapar = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** O desenho do ícone (`__iconNode` da Lucide) em SVG, sem o atributo `key`, que é só do React. */
function svgDe(nome) {
  const fonte = readFileSync(join(LUCIDE, 'dist', 'esm', 'icons', `${nome}.js`), 'utf8')
  // Nome antigo que virou apelido ("filter" → "funnel"): segue para o ícone de verdade.
  const apelido = /export \{ default \} from '\.\/([\w-]+)\.js'/.exec(fonte)?.[1]
  if (apelido) return svgDe(apelido)
  const lista = /const __iconNode = (\[[\s\S]*?\]);/.exec(fonte)?.[1]
  if (!lista) throw new Error(`ícone sem desenho: ${nome}`)
  // O arquivo é da biblioteca instalada; a lista é JSON com chaves sem aspas.
  const nos = JSON.parse(lista.replace(/([{,]\s*)([a-zA-Z][\w-]*)\s*:/g, '$1"$2":'))
  return nos.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${escapar(v)}"`).join(' ')}/>`).join('')
}

const licenca = readFileSync(join(LUCIDE, 'LICENSE'), 'utf8').trim().split('\n').map((l) => ` * ${l}`.trimEnd()).join('\n')
const versao = JSON.parse(readFileSync(join(LUCIDE, 'package.json'), 'utf8')).version
const linhas = NOMES.map((n) => `  ${JSON.stringify(n)}: ${JSON.stringify(svgDe(n))},`)

writeFileSync(SAIDA, `// GERADO por scripts/gerar-icones-da-caixa.mjs (lucide-react ${versao}). Não edite à mão: rode o script.
// Os ícones do desenho livre na caixa isolada: o conteúdo de cada <svg viewBox="0 0 24 24">, sem o contorno.
/*
 * Ícones da Lucide (https://lucide.dev), sob esta licença:
 *
${licenca}
 */

export const ICONES_DA_CAIXA: Readonly<Record<string, string>> = {
${linhas.join('\n')}
}
`)
console.log(`${NOMES.length} ícones em ${SAIDA}`)
