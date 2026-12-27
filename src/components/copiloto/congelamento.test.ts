import { describe, expect, it } from 'vitest'
import { Worker } from 'node:worker_threads'
import type { EventoDaTrilha } from './api'

// ─── A aba que congelava no fim de respostas longas (homologação, 16/12) ─────
//
// O texto ao vivo chega cortado em qualquer ponto; cortado no meio de uma linha de tabela ("| Pe"), o Markdown
// não consumia a linha e girava sem fim, e a aba do navegador parava. Um laço síncrono não deixa o prazo do vitest
// disparar, por isso a tela roda numa thread à parte (com teto de memória), e o teste a derruba quando passa do prazo.

/** A raiz do app (o vitest roda nela; no jsdom, `import.meta.url` não é um caminho de arquivo). */
const RAIZ = process.cwd()

/** Roda `corpo` numa thread com os módulos da tela (`m`) e devolve o que ele devolver; rejeita se passar de `prazoMs`. */
function rodarComPrazo<T>(corpo: string, dados: unknown, prazoMs: number): Promise<T> {
  const codigo = `
    const { parentPort, workerData } = require('node:worker_threads')
    const { createRequire } = require('node:module')
    const vm = require('node:vm')
    const path = require('node:path')
    const daRaiz = createRequire(path.join(workerData.raiz, 'package.json'))
    daRaiz('esbuild').build({
      stdin: {
        contents: "module.exports = { ...require('./src/components/copiloto/Turno'), ...require('./src/components/copiloto/estado'), ...require('./src/components/copiloto/markdown'), ...require('./src/components/copiloto/TextoRico'),...require('./src/components/copiloto/leitorDeArtefatos'), h: require('react').createElement, renderToString: require('react-dom/server').renderToString, MemoryRouter: require('react-router-dom').MemoryRouter }",
        resolveDir: workerData.raiz, loader: 'ts',
      },
      bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
      alias: { '@': path.join(workerData.raiz, 'src'), 'lucide-react-original': path.join(workerData.raiz, 'node_modules/lucide-react') },
      // Só carregam quando há desenho escrito (CSS e o kit da caixa isolada): ficam fora do pacote.
      external: ['./CaixaDoDesenho', '@/components/genui/*'],
      // O desenho (DesenhoLivre) importa CSS e textos "?raw" do genui, já resolvidos pelo apelido "@", que escapam do
      // external: entram vazios (este teste mede o texto do chat, não o desenho).
      loader: { '.css': 'empty' },
      plugins: [{ name: 'texto-cru-vazio', setup(b) {
        // O worker do pdf.js da prévia de PDF vem por um endereço que só o Vite resolve: entra vazio, como os textos crus.
        b.onResolve({ filter: /[?](?:raw|url)$/ }, (a) => ({ path: a.path, namespace: 'cru' }))
        b.onLoad({ filter: /.*/, namespace: 'cru' }, () => ({ contents: '', loader: 'text' }))
      } }],
      define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{"MODE":"test"}' },
    }).then((r) => {
      const modulo = { exports: {} }
      vm.runInThisContext('(function (module, exports, require) {' + r.outputFiles[0].text + '\\n})')(modulo, modulo.exports, daRaiz)
      parentPort.postMessage({ fase: 'pronto' })
      const resultado = new Function('m', 'dados', workerData.corpo)(modulo.exports, workerData.dados)
      parentPort.postMessage({ fase: 'fim', resultado })
    }).catch((e) => parentPort.postMessage({ fase: 'erro', msg: String(e && e.stack || e) }))`
  return new Promise<T>((aceitar, rejeitar) => {
    const w = new Worker(codigo, { eval: true, workerData: { raiz: RAIZ, corpo, dados }, resourceLimits: { maxOldGenerationSizeMb: 256 } })
    let relogio: ReturnType<typeof setTimeout> | undefined
    const acabar = (fn: () => void) => { clearTimeout(relogio); void w.terminate(); fn() }
    w.on('message', (m: { fase: string; resultado?: T; msg?: string }) => {
      if (m.fase === 'pronto') relogio = setTimeout(() => acabar(() => rejeitar(new Error(`a tela travou: passou de ${prazoMs} ms`))), prazoMs)
      else if (m.fase === 'fim') acabar(() => aceitar(m.resultado as T))
      else acabar(() => rejeitar(new Error(m.msg)))
    })
    // O laço sem fim também enche a memória: o teto da thread a derruba antes do prazo.
    w.on('error', (e) => acabar(() => rejeitar(new Error(`a tela travou: ${e.message}`))))
  })
}

// ─── A sequência do caso real, com texto sintético da mesma forma ────────────

const EM = '2026-12-16T22:53:41Z'
const ev = (seq: number, tipo: string, dados: Record<string, unknown> = {}): EventoDaTrilha => ({ ...dados, tipo, seq, em: EM })
const ferramenta = (seq: number, id: string, nome: string) => ev(seq, 'ferramenta', { id, nome, fonte: 'conversas', icone: 'dados', menor: false, origem: 'mcp', rotulo: 'Leu as conversas', permissao: 'allow' })
const resultado = (seq: number, usoId: string) => ev(seq, 'resultado', { erro: false, usoId, limite: false, externo: false, caracteres: 100 })
const fontes = [{ rotulo: 'Conversas', periodo: '01/12 a 16/12', lidoEm: EM }]

const tabela = (linhas: number) => [
  '| Semana | Abertas | Resolvidas | Pela IA | Tempo médio |',
  '|--------|--------:|-----------:|--------:|------------:|',
  ...Array.from({ length: linhas }, (_, i) => `| ${String(i + 1).padStart(2, '0')}/12 | ${120 + i} | ${98 + i} | ${60 + i}% | ${4 + i} min |`),
].join('\n')
const resposta = (n: number) => [
  `**Resumo da equipe ${n}.** As conversas do período subiram e a IA resolveu a maior parte sem passar para a equipe; o tempo de espera caiu nas duas últimas semanas.`,
  '',
  '**Por semana**',
  '',
  tabela(4 + n),
  '',
  'A última semana ainda está aberta e pode mudar até sexta.',
  '',
  '**O que pesou**',
  '1. Mais pedidos de remarcação na segunda-feira, que concentram 30% do volume.',
  '2. Respostas da IA mais curtas depois da troca do roteiro.',
  '- **Atenção:** dois atendentes ficaram fora em parte do período.',
  '- Sem fila presa no fim do dia.',
  '',
  '**Próximo passo.** Quer que eu compare com o mês anterior?',
].join('\n')

/** Como o gateway (`textoAoVivo.ts`): pedaços com `bloco` e `de`, o fim segurado, e só depois a mensagem gravada. */
function aoVivo(bloco: number, texto: string, passo: number): EventoDaTrilha[] {
  const pedacos: EventoDaTrilha[] = []
  const segurado = 3
  for (let de = 0; de < texto.length - segurado;) {
    const ate = Math.min(de + passo, texto.length - segurado)
    pedacos.push({ seq: 0, tipo: 'texto_parcial', em: '', bloco, de, texto: texto.slice(de, ate) })
    de = ate
  }
  return pedacos
}

function sequenciaDoCaso(passo: number): EventoDaTrilha[] {
  const primeira = 'Agora há 12 conversas abertas:\n\n- **Com a IA:** 8\n- **Com a equipe:** 4\n\nNenhuma está parada há mais de 1 hora.'
  return [
    // Pergunta curta: não travava.
    ev(1, 'turno', { agente: 'rapido', pedido: 'Quantas conversas estão abertas?', anexos: [] }),
    ferramenta(2, 'u1', 'listar_conversas'), resultado(3, 'u1'),
    ...aoVivo(0, primeira, passo), ev(4, 'mensagem', { bloco: 0, texto: primeira }),
    ev(5, 'conferencia', { estado: 'conferida', fontes, semFonte: [], conferidos: 2 }),
    ev(6, 'fim_turno', { motivo: 'end_turn', consumo: { cobrado: true, usadoPct: 13.2, pctDoTurno: 0 } }),
    // Caso 1 (Rápido): resposta com tabela, reescrita depois da conferência (com `substitui`) e "Pontos a conferir".
    ev(7, 'turno', { agente: 'rapido', pedido: 'Como foi a equipe este mês?', anexos: [] }),
    ev(8, 'mensagem', { bloco: 0, texto: 'Vou olhar as conversas do mês e o tempo de resposta.' }),
    ev(9, 'ferramenta_propria', { id: 'p1', nome: 'atualizar_plano' }),
    ev(10, 'plano', { usoId: 'p1', etapas: [{ texto: 'Ler as conversas', estado: 'fazendo' }, { texto: 'Comparar as semanas', estado: 'pendente' }] }),
    ferramenta(11, 'u2', 'listar_conversas'), ferramenta(12, 'u3', 'consultar_metricas'), resultado(13, 'u2'), resultado(14, 'u3'),
    ...aoVivo(1, resposta(1), passo), ev(15, 'mensagem', { bloco: 1, texto: resposta(1) }),
    ev(16, 'revisao', { etapa: 'conferencia', faltam: [], motivo: 'sentido', sentido: [{ pergunta: 'contradicao', trecho: 'subiram e caíram ao mesmo tempo' }, { pergunta: 'base', trecho: 'Campo sem a base do cálculo' }], custoAntesCentavos: 1 }),
    ...aoVivo(2, resposta(2), passo), ev(17, 'mensagem', { bloco: 2, substitui: 15, texto: resposta(2) }),
    ev(18, 'conferencia', { estado: 'com_ressalva', fontes, sentido: [{ pergunta: 'base', trecho: '**30% do volume** sem o total' }], semFonte: [], conferidos: 0 }),
    ev(19, 'plano', { sistema: true, etapas: [{ texto: 'Ler as conversas', estado: 'feito' }, { texto: 'Comparar as semanas', estado: 'feito' }] }),
    ev(20, 'fim_turno', { motivo: 'end_turn', consumo: { cobrado: true, usadoPct: 13.2, pctDoTurno: 0 } }),
    // Caso 2 (Avançado): o texto ao vivo aparece, "Conferindo os valores…", e a reescrita troca o texto ao vivo.
    ev(21, 'turno', { agente: 'avancado', pedido: 'E por semana, com as causas?', anexos: [] }),
    ev(22, 'ponto', { nota: false, acoes: 0, motivo: 'nivel', pedidos: 2, recusas: 0, arquivos: 0 }),
    ...[0, 1, 2, 3].flatMap((k) => [ferramenta(23 + 2 * k, `v${k}`, 'consultar_metricas'), resultado(24 + 2 * k, `v${k}`)]),
    ...aoVivo(0, resposta(3), passo), ev(31, 'mensagem', { bloco: 0, texto: resposta(3) }),
    ev(32, 'revisao', { etapa: 'conferencia', faltam: [], motivo: 'sentido', sentido: [{ pergunta: 'causa', trecho: 'A causa não vem dos dados lidos' }], custoAntesCentavos: 15 }),
    ...aoVivo(1, resposta(4), passo), ev(33, 'mensagem', { bloco: 1, texto: resposta(4) }),
    ev(34, 'conferencia', { estado: 'nao_se_aplica', fontes, semFonte: [], conferidos: 0 }),
    ev(35, 'fim_turno', { motivo: 'end_turn', consumo: { cobrado: true, usadoPct: 13.2, pctDoTurno: 0 } }),
  ]
}

/** Aplica evento por evento e desenha a conversa inteira a cada um, como a tela faz. */
const REPRODUZIR = `
  const acoes = { decidir: async () => {}, responder: async () => {}, avaliar: async () => {}, repetir() {}, abrirArtefato() {}, versaoDoArtefato: () => 1 }
  let e = m.estadoVazio()
  let html = ''
  for (const ev of dados) {
    e = m.aplicarEvento(e, ev)
    html = m.renderToString(m.h(m.MemoryRouter, null, e.turnos.map((t, i) => m.h(m.Turno, { key: t.seq, t, ultimo: i === e.turnos.length - 1, aoVivoDesde: 0, avaliacoes: {}, acoes }))))
  }
  return { turnos: e.turnos.length, html }`

describe('a aba não congela no fim de respostas longas', () => {
  it('a sequência do caso real (texto ao vivo cortado na tabela, reescrita da conferência, pontos a conferir) termina rápido', async () => {
    const eventos = sequenciaDoCaso(37)
    // O caso precisa de pedaços que acabam no meio de uma linha de tabela, como o gateway manda a cada 150 ms.
    expect(eventos.some((x) => x.tipo === 'texto_parcial' && /\n\|[^\n]*$/.test(String(x.texto)) && !/\|\s*$/.test(String(x.texto)))).toBe(true)
    const r = await rodarComPrazo<{ turnos: number; html: string }>(REPRODUZIR, eventos, 5_000)
    expect(r.turnos).toBe(3)
    expect(r.html).toContain('Refiz a resposta')
    expect(r.html).toContain('Quer que eu compare com o mês anterior?')
  }, 60_000)

  it('linha que começa com barra e não fecha a tabela vira texto, sem girar', async () => {
    const r = await rodarComPrazo<string[]>(`
      const casos = ['| Pe', 'Antes\\n\\n| Semana | Abertas', '|', '  | só abre', '| a | b |\\n| c', 'Texto\\n| meio da frase']
      return casos.map((c) => m.renderToString(m.h(m.TextoRico, { texto: c })))`, null, 2_000)
    expect(r[0]).toContain('| Pe')
    expect(r[1]).toContain('| Semana | Abertas')
    expect(r[4]).toContain('<table')
  }, 60_000)

  it('regra 19: Markdown e artefatos sobre o maior texto ao vivo (200 mil caracteres, torto) ficam no prazo', async () => {
    const r = await rodarComPrazo<number>(`
      const pedaco = '| linha sem fim ' + '\`a'.repeat(20) + ' **b'.repeat(20) + '\\n| x | y |\\n|---|\\n- item\\n\`\`\`artefato\\ntitulo: T\\n'
      const texto = pedaco.repeat(Math.ceil(200000 / pedaco.length)).slice(0, 200000)
      let n = 0
      for (const sg of m.segmentosDaMensagem(texto, 0)) if (sg.tipo === 'texto') n += m.blocosDoTexto(sg.texto).length
      n += m.blocosDoTexto(texto).length
      // Cercas de artefato sem fecho: a expressão antiga relia o texto até o fim a cada uma (~0,6 s por pedaço).
      const cercas = 'x\`\`\`artefato\\n'.repeat(15400).slice(0, 200000)
      const t0 = Date.now()
      n += m.segmentosDaMensagem(cercas, 0).length + m.textoLegivel(cercas).length
      if (Date.now() - t0 > 100) throw new Error('cercas sem fecho custaram ' + (Date.now() - t0) + ' ms')
      return n`, null, 3_000)
    expect(r).toBeGreaterThan(0)
  }, 60_000)

  it('a cerca `bloco` cortada em qualquer ponto não trava nem mostra o JSON, e cercas sem fecho ficam no prazo', async () => {
    const cerca = ['```bloco', JSON.stringify({ tipo: 'numeros', itens: [{ rotulo: 'Agendamentos', valor: 213, fonte: 'F1' }] }), '```'].join('\n')
    const r = await rodarComPrazo<{ comJson: string[]; fim: string }>(`
      const antes = 'Foram 213 agendamentos.\\n\\n'
      const texto = antes + dados + '\\n\\nQuer ver por semana?'
      const acoes = { decidir: async () => {}, responder: async () => {}, avaliar: async () => {}, repetir() {}, abrirArtefato() {}, versaoDoArtefato: () => 1 }
      const desenhar = (evs) => {
        let e = m.estadoVazio()
        for (const ev of evs) e = m.aplicarEvento(e, ev)
        return m.renderToString(m.h(m.MemoryRouter, null, e.turnos.map((t) => m.h(m.Turno, { key: t.seq, t, ultimo: true, aoVivoDesde: 0, avaliacoes: {}, acoes }))))
      }
      const turno = { seq: 1, em: '2026-12-17T12:00:00Z', tipo: 'turno', agente: 'avancado', pedido: 'E agora?', anexos: [] }
      const comJson = []
      let fim = ''
      for (let ate = antes.length; ate <= texto.length; ate++) {
        fim = desenhar([turno, { seq: 0, tipo: 'texto_parcial', em: '', bloco: 0, de: 0, texto: texto.slice(0, ate) }])
        if (/tipo&quot;|rotulo&quot;/.test(fim)) comJson.push(texto.slice(0, ate).slice(-30))
      }
      const cercas = 'x\\n\`\`\`bloco\\n{'.repeat(14000).slice(0, 200000)
      const t0 = Date.now()
      desenhar([turno, { seq: 0, tipo: 'texto_parcial', em: '', bloco: 0, de: 0, texto: cercas }])
      if (Date.now() - t0 > 3000) throw new Error('cercas sem fecho custaram ' + (Date.now() - t0) + ' ms')
      return { comJson, fim }`, cerca, 15_000)
    expect(r.comJson).toEqual([])
    expect(r.fim).toContain('Quer ver por semana?')
  }, 60_000)
})
