/* Kit da tela escrita pelo Copiloto (contrato §2 e §3). Roda DENTRO da caixa isolada (iframe
 * sandbox="allow-scripts", sem same-origin, CSP sem rede): é o único jeito de a tela ter números.
 *
 * window.oryon.{catalogo, valores, serie, distribuicao, lista}: cada chamada vira uma mensagem ao app
 * (com o canal desta caixa e um id); o app confere contra o registro, lê a ponte do backend com a sessão
 * da pessoa e responde. Erro nunca rejeita: volta `{ erro: { codigo, mensagem } }` já no formato da
 * resposta (itens, pontos e linhas vazios), para `r.itens[0]` não quebrar a tela.
 *
 * window.oryon.ui.{numero, linha, barras, rosca, mapaDeCalor, tabela, meta, formatar, estado,
 * carregando}: JS puro + SVG, cada peça com os três estados distintos (zero, sem dado com motivo, sem
 * permissão), a falha de leitura e o rodapé de fonte. A peça entra NO FIM do elemento (o título que o
 * código escreveu no cartão fica) e substitui a peça anterior do mesmo elemento.
 *
 * Avisa o app: a altura do conteúdo (para a caixa crescer sem rolagem), os erros do código e o que a
 * CSP barrou. Texto sempre por textContent: dado nunca vira HTML. */
(function () {
  'use strict'

  // Saídas que a CSP não barra (WebRTC, clique em link): somem ANTES de o código gerado rodar, e não voltam.
  ;['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel'].forEach(function (nome) {
    try { delete window[nome] } catch (e) { /* segue */ }
    try { Object.defineProperty(window, nome, { value: undefined, writable: false, configurable: false }) } catch (e) { /* segue */ }
  })
  try {
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', { value: function () {}, writable: false, configurable: false })
  } catch (e) { /* segue */ }

  var raiz = document.documentElement
  var canal = raiz.getAttribute('data-canal') || ''
  var PRAZO_MS = 30000
  var pendentes = {}
  var contador = 0

  function avisar(msg) {
    msg.canal = canal
    try { window.parent.postMessage(msg, '*') } catch (e) { /* sem app em volta: nada a avisar */ }
  }

  // ─── A ponte ────────────────────────────────────────────────────────────────

  function vazioCom(chamada, args, erro) {
    var a = args && typeof args === 'object' ? args : {}
    if (chamada === 'valores') {
      var ids = Array.isArray(a.metricas) ? a.metricas : []
      return { erro: erro, itens: ids.map(function (m) { return { metrica: String(m), nome: '', unidade: 'count', valor: null, anterior: null, variacao: null, erro: erro } }) }
    }
    if (chamada === 'serie') return { erro: erro, metrica: a.metrica, nome: '', unidade: 'count', pontos: [] }
    if (chamada === 'distribuicao') return { erro: erro, metrica: a.metrica, nome: '', unidade: 'count', por: a.por, itens: [] }
    if (chamada === 'lista') return { erro: erro, colunas: [], linhas: [], total: 0 }
    return { erro: erro, metricas: [], quebras: [], conjuntos: [] }
  }

  /** Cada item de `valores` leva a fonte da resposta (o rodapé não se perde em `r.itens[0]`). */
  function comFonte(chamada, dados) {
    if (chamada === 'valores' && dados && Array.isArray(dados.itens)) {
      dados.itens.forEach(function (i) {
        if (i && typeof i === 'object') {
          if (i.fonte === undefined) i.fonte = dados.fonte
          if (i.lidoEm === undefined) i.lidoEm = dados.lidoEm
        }
      })
    }
    return dados
  }

  function pedir(chamada, args) {
    return new Promise(function (resolver) {
      var copia
      try { copia = args === undefined ? {} : JSON.parse(JSON.stringify(args)) } catch (e) {
        resolver(vazioCom(chamada, args, { codigo: 'invalido', mensagem: 'Os parâmetros da leitura não são válidos.' }))
        return
      }
      var id = 'p' + (++contador)
      var prazo = setTimeout(function () {
        delete pendentes[id]
        resolver(vazioCom(chamada, args, { codigo: 'falha', mensagem: 'A leitura demorou demais.' }))
      }, PRAZO_MS)
      pendentes[id] = function (m) {
        clearTimeout(prazo)
        if (m.ok && m.dados && typeof m.dados === 'object') resolver(comFonte(chamada, m.dados))
        else resolver(vazioCom(chamada, args, m.erro && m.erro.codigo ? m.erro : { codigo: 'falha', mensagem: 'A leitura não deu certo.' }))
      }
      avisar({ tipo: 'pedido', id: id, chamada: chamada, args: copia })
    })
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return
    var m = e.data
    if (!m || typeof m !== 'object' || m.canal !== canal) return
    if (m.tipo === 'resposta' && typeof m.id === 'string' && pendentes[m.id]) {
      var f = pendentes[m.id]
      delete pendentes[m.id]
      f(m)
    } else if (m.tipo === 'tema' && (m.tema === 'claro' || m.tema === 'escuro')) {
      raiz.setAttribute('data-tema', m.tema)
    } else if ((m.tipo === 'parcial' || m.tipo === 'final') && typeof m.html === 'string') {
      receberAoVivo(m)
    }
  })

  // ─── Formatação ─────────────────────────────────────────────────────────────

  var MENOS = '−'
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  var DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
  var DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

  function ehNumero(v) { return typeof v === 'number' && isFinite(v) }
  function dec(v, casas) { return v.toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: 0 }) }

  function tempo(segundos) {
    var s = Math.max(0, Math.round(segundos))
    if (s < 60) return s + ' s'
    var min = Math.floor(s / 60)
    if (min < 10) return s % 60 ? min + ' min ' + (s % 60) + ' s' : min + ' min'
    if (min < 60) return min + ' min'
    var h = Math.floor(min / 60)
    if (h < 48) return h + ' h ' + String(min % 60).padStart(2, '0') + ' min'
    return dec(h / 24, 1) + ' dias'
  }

  function reais(v) {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 })
  }

  /** O número no texto da tela, pela unidade da ponte. Taxas vêm de 0 a 100. */
  function formatar(valor, unidade) {
    if (!ehNumero(valor)) return '—'
    switch (unidade) {
      case 'percent': return dec(valor, 1) + '%'
      case 'seconds': return tempo(valor)
      case 'currency': return reais(valor)
      case 'currency_cents': return reais(valor / 100)
      case 'credits': return dec(valor, 1)
      default: return Number.isInteger(valor) ? valor.toLocaleString('pt-BR') : dec(valor, 1)
    }
  }

  /** Curto para eixo e rótulo de barra: 1,2 mil; 3,4 mi. */
  function compacto(valor, unidade) {
    if (!ehNumero(valor)) return '—'
    if (unidade && unidade !== 'count' && unidade !== 'credits') return formatar(valor, unidade)
    var a = Math.abs(valor)
    if (a >= 1e6) return dec(valor / 1e6, 1) + ' mi'
    if (a >= 1e4) return dec(valor / 1e3, 0) + ' mil'
    if (a >= 1e3) return dec(valor / 1e3, 1) + ' mil'
    return formatar(valor, unidade)
  }

  function rotuloDoX(x, por) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(x))
    if (!m) return String(x)
    if (por === 'mes') return MESES[Number(m[2]) - 1] + '/' + m[1].slice(2)
    return m[3] + '/' + m[2]
  }

  function hora(iso) {
    var d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    try { return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) } catch (e) { return '' }
  }

  // ─── DOM ────────────────────────────────────────────────────────────────────

  var SVG = 'http://www.w3.org/2000/svg'
  var serial = 0

  function h(tag, attrs, filhos) {
    var el = document.createElement(tag)
    aplicar(el, attrs)
    juntar(el, filhos)
    return el
  }
  function s(tag, attrs, filhos) {
    var el = document.createElementNS(SVG, tag)
    aplicar(el, attrs)
    juntar(el, filhos)
    return el
  }
  function aplicar(el, attrs) {
    if (!attrs) return
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]
      if (v === undefined || v === null || v === false) return
      if (k === 'texto') el.textContent = String(v)
      else if (k === 'classe') el.setAttribute('class', v)
      else el.setAttribute(k, v === true ? '' : String(v))
    })
  }
  function juntar(el, filhos) {
    if (filhos === undefined || filhos === null) return
    ;[].concat(filhos).forEach(function (f) {
      if (f === null || f === undefined || f === false) return
      el.appendChild(typeof f === 'string' ? document.createTextNode(f) : f)
    })
  }

  function alvo(el, nome) {
    var e = typeof el === 'string' ? document.querySelector(el) : el
    if (!e || typeof e.appendChild !== 'function') throw new Error('oryon.ui.' + nome + ': não achei o elemento ' + (typeof el === 'string' ? el : '(vazio)'))
    return e
  }

  /** A peça entra no fim do elemento e troca a peça anterior dele (o título do cartão fica). */
  function peca(el, nome, opcoes) {
    var e = alvo(el, nome)
    var velha = e.querySelector(':scope > .ory-peca')
    if (velha) e.removeChild(velha)
    var p = h('div', { classe: 'ory-peca ory-entra', 'data-peca': nome })
    if (opcoes && opcoes.titulo) p.appendChild(h('h3', { classe: 'ory-titulo', texto: opcoes.titulo }))
    e.appendChild(p)
    medirLogo()
    return p
  }

  function rodape(p, dados, opcoes) {
    var o = opcoes || {}
    if (o.semFonte) return
    var fonte = o.fonte || (dados && dados.fonte) || 'Fonte não informada'
    var lido = dados && dados.lidoEm ? hora(dados.lidoEm) : ''
    p.appendChild(h('footer', { classe: 'ory-fonte', texto: fonte + (lido ? ' · lido às ' + lido : '') }))
  }

  // ─── Os estados ─────────────────────────────────────────────────────────────

  var ICONES = {
    zero: [['circle', { cx: 12, cy: 12, r: 9 }]],
    sem_dado: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M8.5 15.5l7-7' }]],
    sem_permissao: [['rect', { x: 5, y: 10.5, width: 14, height: 9.5, rx: 2 }], ['path', { d: 'M8 10.5V8a4 4 0 0 1 8 0v2.5' }]],
    falha: [['path', { d: 'M12 4l9 16H3z' }], ['path', { d: 'M12 10v4.5M12 17.2v.1' }]],
  }
  var ESTADOS = {
    zero: { rotulo: 'Zero no período', motivo: 'Nenhum registro no período: é zero de verdade, não falta de dado.' },
    sem_dado: { rotulo: 'Sem dado', motivo: 'Não há registro deste número no período.' },
    sem_permissao: { rotulo: 'Sem permissão', motivo: 'O seu papel não permite ver este número. Fale com quem administra a conta.' },
    falha: { rotulo: 'Não deu para ler', motivo: 'Tente de novo em instantes.' },
  }

  function codigoDoEstado(codigo) {
    if (codigo === 'sem_permissao' || codigo === 'sem_dado' || codigo === 'zero') return codigo
    return 'falha'
  }

  function caixaDeEstado(codigo, mensagem) {
    var c = codigoDoEstado(codigo)
    var def = ESTADOS[c]
    var icone = s('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      ICONES[c].map(function (x) { return s(x[0], x[1]) }))
    return h('div', { classe: 'ory-estado', 'data-estado': c, role: 'status' }, [
      h('span', { classe: 'ory-estado-rotulo' }, [icone, def.rotulo]),
      h('p', { texto: mensagem || def.motivo }),
    ])
  }

  /** O estado inteiro no lugar da peça (com o rodapé de fonte quando houver). */
  function estadoNaPeca(p, codigo, mensagem, dados, opcoes) {
    p.setAttribute('data-estado', codigoDoEstado(codigo))
    p.appendChild(caixaDeEstado(codigo, mensagem))
    rodape(p, dados, opcoes)
    medirLogo()
    return p
  }

  function erroDe(x) {
    if (!x || typeof x !== 'object' || !x.erro) return null
    return { codigo: String(x.erro.codigo || 'falha'), mensagem: typeof x.erro.mensagem === 'string' ? x.erro.mensagem : '' }
  }

  function estado(el, codigo, mensagem, opcoes) {
    var p = peca(el, 'estado', opcoes)
    return estadoNaPeca(p, codigo, mensagem, null, Object.assign({ semFonte: !(opcoes && opcoes.fonte) }, opcoes))
  }

  function carregando(el) {
    var e = alvo(el, 'carregando')
    var velha = e.querySelector(':scope > .ory-peca')
    if (velha) e.removeChild(velha)
    e.appendChild(h('div', { classe: 'ory-peca vaga', 'aria-busy': 'true' }))
    medirLogo()
  }

  // ─── Variação contra o período anterior ─────────────────────────────────────

  function sentidoDe(item, opcoes, unidade) {
    var s0 = (opcoes && opcoes.sentido) || (item && (item.sentido || item.direcao))
    if (s0 === 'menor_melhor' || s0 === 'down') return 'menor_melhor'
    if (s0 === 'neutro' || s0 === 'neutral') return 'neutro'
    if (s0 === 'maior_melhor' || s0 === 'up') return 'maior_melhor'
    return unidade === 'seconds' ? 'menor_melhor' : 'maior_melhor'
  }

  /** Taxa: diferença em p.p.; contagem, tempo e valor: %. Base zero não tem % honesto. */
  function variacao(item, unidade, sentido) {
    var v = item.valor, a = item.anterior
    if (!ehNumero(v)) return null
    var delta, emPontos = unidade === 'percent'
    if (ehNumero(a)) {
      if (emPontos) delta = v - a
      else if (a <= 0) return v === 0 ? { texto: 'igual', tom: 'neutro', direcao: 'igual' } : { texto: 'antes era zero', tom: 'sem', direcao: 'igual' }
      else delta = ((v - a) / a) * 100
    } else if (ehNumero(item.variacao)) {
      delta = item.variacao
    } else {
      return { texto: 'sem comparação', tom: 'sem', direcao: 'igual' }
    }
    var limiar = emPontos ? 0.1 : 0.5
    var direcao = Math.abs(delta) < limiar ? 'igual' : delta > 0 ? 'sobe' : 'desce'
    var tom = direcao === 'igual' || sentido === 'neutro' ? 'neutro' : (direcao === 'sobe') === (sentido === 'maior_melhor') ? 'bom' : 'ruim'
    var texto = direcao === 'igual' ? 'igual' : (direcao === 'sobe' ? '↑ +' : '↓ ' + MENOS) + dec(Math.abs(delta), 1) + (emPontos ? ' p.p.' : '%')
    return { texto: texto, tom: tom, direcao: direcao }
  }

  // ─── numero ─────────────────────────────────────────────────────────────────

  function escolherItem(x, opcoes) {
    if (x && Array.isArray(x.itens) && x.valor === undefined) {
      var i = opcoes && opcoes.metrica ? x.itens.filter(function (y) { return y && y.metrica === opcoes.metrica })[0] : x.itens[0]
      if (!i) return x.erro ? x : null
      if (i.fonte === undefined) i.fonte = x.fonte
      if (i.lidoEm === undefined) i.lidoEm = x.lidoEm
      return i
    }
    return x
  }

  function numero(el, item, opcoes) {
    var o = opcoes || {}
    var p = peca(el, 'numero', o)
    var it = escolherItem(item, o)
    var erro = erroDe(it)
    if (erro) return estadoNaPeca(p, erro.codigo, erro.mensagem, it, o)
    if (!it || !ehNumero(it.valor)) return estadoNaPeca(p, 'sem_dado', o.motivoSemDado || 'Sem registro deste número no período.', it, o)
    var unidade = o.unidade || it.unidade
    var v = o.semComparacao ? null : variacao(it, unidade, sentidoDe(it, o, unidade))
    var num = h('div', { classe: 'ory-num', 'data-destaque': !!o.destaque })
    var linhaNum = h('div', { classe: 'ory-num-linha' }, [h('span', { classe: 'ory-num-valor', texto: formatar(it.valor, unidade) })])
    if (v) linhaNum.appendChild(h('span', { classe: 'ory-var', 'data-tom': v.tom, texto: v.texto }))
    num.appendChild(linhaNum)
    if (it.valor === 0) num.appendChild(h('span', { classe: 'selo ory-zero', texto: 'zero real' }))
    var comparado = o.comparadoCom || 'o período anterior'
    var detalhe = o.detalhe !== undefined ? o.detalhe : ehNumero(it.anterior) ? 'antes: ' + formatar(it.anterior, unidade) + ' · comparado com ' + comparado : ''
    if (detalhe) num.appendChild(h('span', { classe: 'ory-detalhe', texto: detalhe }))
    if (o.porUnidade !== false && Array.isArray(it.porUnidade) && it.porUnidade.length > 1) {
      num.appendChild(h('ul', { classe: 'ory-unidades' }, it.porUnidade.slice(0, 6).map(function (u) {
        return h('li', null, [h('span', { texto: String(u.unidade) }), h('b', { texto: formatar(u.valor, unidade) })])
      })))
    }
    p.appendChild(num)
    if (o.frase) p.appendChild(h('p', { classe: 'ory-frase', texto: o.frase }))
    rodape(p, it, o)
    medirLogo()
    return p
  }

  // ─── linha ──────────────────────────────────────────────────────────────────

  /** Um teto "redondo" para o eixo (1, 2, 2,5, 5 × 10^n). */
  function teto(max) {
    if (max <= 0) return 1
    var e = Math.pow(10, Math.floor(Math.log10(max)))
    var passos = [1, 2, 2.5, 5, 10]
    for (var i = 0; i < passos.length; i++) if (passos[i] * e >= max) return passos[i] * e
    return 10 * e
  }

  var observador = typeof ResizeObserver === 'function' ? new ResizeObserver(function (entradas) {
    entradas.forEach(function (e) { var f = e.target.__oryRedesenhar; if (f) f() })
  }) : null

  function linha(el, serie, opcoes) {
    var o = opcoes || {}
    var p = peca(el, 'linha', o)
    var erro = erroDe(serie)
    if (erro) return estadoNaPeca(p, erro.codigo, erro.mensagem, serie, o)
    var pontos = serie && Array.isArray(serie.pontos) ? serie.pontos : []
    var validos = pontos.filter(function (q) { return q && ehNumero(q.y) })
    if (!validos.length) return estadoNaPeca(p, 'sem_dado', o.motivoSemDado || 'Sem pontos para desenhar neste período.', serie, o)
    var unidade = o.unidade || serie.unidade
    var por = o.por || serie.por
    var anterior = Array.isArray(serie.anterior) ? serie.anterior : null
    var rot = typeof o.rotulo === 'function' ? o.rotulo : function (x) { return rotuloDoX(x, por) }
    var ys = validos.map(function (q) { return q.y }).concat(anterior ? anterior.filter(function (q) { return q && ehNumero(q.y) }).map(function (q) { return q.y }) : [])
    var max = teto(Math.max.apply(null, ys))
    var zero = validos.every(function (q) { return q.y === 0 })
    var A = o.altura || 150

    if (zero) p.appendChild(h('span', { classe: 'selo ory-zero', texto: 'zero no período' }))
    if (anterior) {
      p.appendChild(h('div', { classe: 'ory-legenda', 'aria-hidden': 'true' }, [
        h('span', null, [h('i', { classe: 'ory-marca' }), o.rotuloAtual || 'Período atual']),
        h('span', null, [h('i', { classe: 'ory-marca', 'data-ant': true }), o.rotuloAnterior || 'Período anterior']),
      ]))
    }
    var eixo = h('div', { classe: 'ory-eixo', 'aria-hidden': 'true', style: 'height:' + A + 'px' }, [
      h('span', { texto: compacto(max, unidade) }), h('span', { texto: compacto(max / 2, unidade) }), h('span', { texto: compacto(0, unidade) }),
    ])
    var area = h('div', { classe: 'ory-area-graf' })
    var dica = h('div', { classe: 'ory-dica', 'aria-hidden': 'true' })
    var rotulos = h('div', { classe: 'ory-rotulos', 'aria-hidden': 'true' })
    var n = pontos.length
    var passo = Math.max(1, Math.ceil(n / 6))
    pontos.forEach(function (q, i) { if (i % passo === 0 || i === n - 1) rotulos.appendChild(h('span', { texto: rot(q.x) })) })
    var min = validos.reduce(function (m, q) { return q.y < m.y ? q : m })
    var maior = validos.reduce(function (m, q) { return q.y > m.y ? q : m })
    var grafico = h('div', {
      classe: 'ory-linha', role: 'img',
      'aria-label': 'Linha de ' + rot(pontos[0].x) + ' a ' + rot(pontos[n - 1].x) + ': menor ' + formatar(min.y, unidade) + ' em ' + rot(min.x) + ', maior ' + formatar(maior.y, unidade) + ' em ' + rot(maior.x),
    }, [eixo, area, rotulos])
    p.appendChild(grafico)
    var id = 'ory-g' + (++serial)

    function caminho(lista, L) {
      var d = '', aberto = false
      lista.forEach(function (q, i) {
        if (!q || !ehNumero(q.y)) { aberto = false; return }
        var x = n < 2 ? L / 2 : (i / (n - 1)) * L
        var y = A - 4 - (q.y / max) * (A - 14)
        d += (aberto ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1) + ' '
        aberto = true
      })
      return d.trim()
    }

    function desenhar() {
      var L = Math.max(120, Math.round(area.clientWidth || 600))
      if (area.__largura === L) return
      area.__largura = L
      var velho = area.querySelector('svg')
      if (velho) area.removeChild(velho)
      var d = caminho(pontos, L)
      var base = A - 4
      var ultimoI = -1
      pontos.forEach(function (q, i) { if (q && ehNumero(q.y)) ultimoI = i })
      var ux = n < 2 ? L / 2 : (ultimoI / (n - 1)) * L
      var uy = base - (pontos[ultimoI].y / max) * (A - 14)
      var primeiroI = pontos.findIndex(function (q) { return q && ehNumero(q.y) })
      var px = n < 2 ? L / 2 : (primeiroI / (n - 1)) * L
      var mira = s('line', { classe: 'ory-mira', x1: 0, x2: 0, y1: 0, y2: base })
      var svg = s('svg', { viewBox: '0 0 ' + L + ' ' + A, width: L, height: A, 'aria-hidden': 'true' }, [
        s('defs', null, [s('linearGradient', { id: id, x1: 0, y1: 0, x2: 0, y2: 1 }, [
          s('stop', { offset: 0, 'stop-color': 'var(--dado-4)', 'stop-opacity': 0.18 }),
          s('stop', { offset: 1, 'stop-color': 'var(--dado-4)', 'stop-opacity': 0 }),
        ])]),
        s('line', { classe: 'ory-guia', x1: 0, x2: L, y1: base - (A - 14) / 2, y2: base - (A - 14) / 2 }),
        s('line', { classe: 'ory-guia', x1: 0, x2: L, y1: base - (A - 14), y2: base - (A - 14) }),
        s('line', { classe: 'ory-base', x1: 0, x2: L, y1: base, y2: base }),
        anterior ? s('path', { classe: 'ory-traco-ant', d: caminho(anterior, L) }) : null,
        s('path', { d: d + ' L' + ux.toFixed(1) + ',' + base + ' L' + px.toFixed(1) + ',' + base + ' Z', fill: 'url(#' + id + ')' }),
        s('path', { classe: 'ory-traco', d: d }),
        mira,
        s('circle', { classe: 'ory-ponto-fim', cx: ux.toFixed(1), cy: uy.toFixed(1), r: 3.5 }),
      ])
      area.insertBefore(svg, area.firstChild)
      if (!dica.parentNode) area.appendChild(dica)
      // A dica do ponto mais perto do cursor (mouse e toque).
      svg.addEventListener('pointermove', function (ev) {
        var r = svg.getBoundingClientRect()
        var i = n < 2 ? 0 : Math.round(((ev.clientX - r.left) / Math.max(1, r.width)) * (n - 1))
        i = Math.max(0, Math.min(n - 1, i))
        var q = pontos[i]
        var x = n < 2 ? L / 2 : (i / (n - 1)) * L
        mira.setAttribute('x1', x.toFixed(1)); mira.setAttribute('x2', x.toFixed(1)); mira.setAttribute('data-visivel', '')
        dica.textContent = ''
        dica.appendChild(document.createTextNode(rot(q.x) + ': '))
        dica.appendChild(h('b', { texto: formatar(q.y, unidade) }))
        var qa = anterior && anterior[i]
        if (qa && ehNumero(qa.y)) dica.appendChild(document.createTextNode(' · antes ' + formatar(qa.y, unidade)))
        dica.style.left = ((x / L) * r.width) + 'px'
        dica.style.top = (ehNumero(q.y) ? base - (q.y / max) * (A - 14) : base) + 'px'
        dica.setAttribute('data-visivel', '')
      })
      svg.addEventListener('pointerleave', function () { dica.removeAttribute('data-visivel'); mira.removeAttribute('data-visivel') })
      medirLogo()
    }
    area.__oryRedesenhar = desenhar
    if (observador) observador.observe(area)
    desenhar()
    if (o.frase) p.appendChild(h('p', { classe: 'ory-frase', texto: o.frase }))
    rodape(p, serie, o)
    medirLogo()
    return p
  }

  // ─── barras ─────────────────────────────────────────────────────────────────

  /** Série, distribuição ou lista simples → [{ rotulo, valor, chave }]. Dia da semana de segunda a domingo. */
  function itensDe(dados, opcoes) {
    var por = (opcoes && opcoes.por) || (dados && dados.por)
    var brutos
    if (Array.isArray(dados)) brutos = dados.map(function (d) { return { chave: d.chave, rotulo: d.rotulo, valor: ehNumero(d.valor) ? d.valor : ehNumero(d.y) ? d.y : null } })
    else if (dados && Array.isArray(dados.pontos)) brutos = dados.pontos.map(function (q) { return { chave: q.x, rotulo: rotuloDoX(q.x, por), valor: ehNumero(q.y) ? q.y : null } })
    else if (dados && Array.isArray(dados.itens)) brutos = dados.itens.map(function (i) { return { chave: i.chave, rotulo: i.rotulo, valor: ehNumero(i.valor) ? i.valor : null } })
    else brutos = []
    if (por === 'dia_da_semana' && brutos.length && brutos.every(function (b) { return /^[0-6]$/.test(String(b.chave)) })) {
      return [1, 2, 3, 4, 5, 6, 0].map(function (d) {
        var b = brutos.filter(function (x) { return Number(x.chave) === d })[0]
        return { chave: String(d), rotulo: (b && b.rotulo) || DIAS_CURTOS[d], valor: b ? b.valor : 0, longo: DIAS_LONGOS[d] }
      })
    }
    if (por === 'hora' && brutos.length && brutos.every(function (b) { return /^([01]?\d|2[0-3])$/.test(String(b.chave)) })) {
      var porHora = []
      for (var hh = 0; hh < 24; hh++) {
        var b = brutos.filter(function (x) { return Number(x.chave) === hh })[0]
        porHora.push({ chave: String(hh), rotulo: (b && b.rotulo) || hh + 'h', valor: b ? b.valor : 0 })
      }
      return porHora
    }
    return brutos.map(function (b) { return { chave: b.chave, rotulo: b.rotulo === undefined || b.rotulo === null ? String(b.chave) : String(b.rotulo), valor: b.valor } })
  }

  function barras(el, dados, opcoes) {
    var o = opcoes || {}
    var p = peca(el, 'barras', o)
    var erro = erroDe(dados)
    if (erro) return estadoNaPeca(p, erro.codigo, erro.mensagem, dados, o)
    var itens = itensDe(dados, o)
    if (!itens.length || itens.every(function (i) { return i.valor === null })) return estadoNaPeca(p, 'sem_dado', o.motivoSemDado || 'Sem valores para desenhar neste período.', dados, o)
    var unidade = o.unidade || (dados && dados.unidade)
    var max = Math.max(0, Math.max.apply(null, itens.map(function (i) { return i.valor || 0 })))
    var zero = max === 0
    if (zero) p.appendChild(h('span', { classe: 'selo ory-zero', texto: 'zero no período' }))
    var resumo = itens.map(function (i) { return i.rotulo + ' ' + formatar(i.valor, unidade) }).join(', ')
    var horizontal = o.horizontal !== undefined ? !!o.horizontal : (dados && (dados.por === 'etapa' || dados.por === 'unidade'))
    if (horizontal) {
      var lista = h('ul', { classe: 'ory-barras-h', role: 'img', 'aria-label': 'Barras: ' + resumo })
      var ordenados = o.ordenar === false ? itens : itens.slice().sort(function (a, b) { return (b.valor || 0) - (a.valor || 0) })
      ordenados.slice(0, o.limite || 12).forEach(function (i) {
        lista.appendChild(h('li', null, [
          h('div', { classe: 'ory-barras-h-cab' }, [h('span', { texto: i.rotulo }), h('b', { texto: formatar(i.valor, unidade) })]),
          h('div', { classe: 'ory-trilho', 'aria-hidden': 'true' }, [h('span', { style: 'width:' + (max ? ((i.valor || 0) / max) * 100 : 0) + '%' })]),
        ]))
      })
      p.appendChild(lista)
    } else {
      var densa = itens.length > 14
      var picoValor = zero ? null : max
      var areaB = h('div', { classe: 'ory-barras-area', style: o.altura ? 'height:' + o.altura + 'px' : null })
      var rotulos = h('div', { classe: 'ory-barras-rotulos', 'aria-hidden': 'true' })
      var passo = densa ? Math.ceil(itens.length / 8) : 1
      itens.forEach(function (i, k) {
        var pct = max ? Math.max(1.5, ((i.valor || 0) / max) * 100) : 1.5
        var barra = h('div', {
          classe: 'ory-barra', 'data-vazio': !i.valor, 'data-pico': i.valor !== null && i.valor === picoValor,
          title: (i.longo || i.rotulo) + ': ' + formatar(i.valor, unidade),
        }, [h('span', { classe: 'ory-barra-corpo', style: 'height:' + pct + '%' })])
        if (!densa && o.valores !== false) {
          var rv = h('span', { classe: 'ory-barra-valor', texto: compacto(i.valor, unidade), style: 'bottom:' + pct + '%' })
          barra.appendChild(rv)
        }
        areaB.appendChild(barra)
        rotulos.appendChild(h('span', { texto: k % passo === 0 ? i.rotulo : '' }))
      })
      p.appendChild(h('div', { classe: 'ory-barras', 'data-densa': densa, role: 'img', 'aria-label': 'Barras: ' + resumo }, [areaB, rotulos]))
    }
    if (o.frase) p.appendChild(h('p', { classe: 'ory-frase', texto: o.frase }))
    rodape(p, dados, o)
    medirLogo()
    return p
  }

  // ─── rosca ──────────────────────────────────────────────────────────────────

  function rosca(el, dados, opcoes) {
    var o = opcoes || {}
    var p = peca(el, 'rosca', o)
    var erro = erroDe(dados)
    if (erro) return estadoNaPeca(p, erro.codigo, erro.mensagem, dados, o)
    var itens = itensDe(dados, o).filter(function (i) { return i.valor !== null && i.valor >= 0 })
    if (!itens.length) return estadoNaPeca(p, 'sem_dado', o.motivoSemDado || 'Sem partes para desenhar neste período.', dados, o)
    var unidade = o.unidade || (dados && dados.unidade)
    var total = itens.reduce(function (t, i) { return t + i.valor }, 0)
    if (total === 0) return estadoNaPeca(p, 'zero', null, dados, o)
    // As 4 maiores e o resto junto: mais que isso a rosca vira ruído.
    var ord = itens.slice().sort(function (a, b) { return b.valor - a.valor })
    var vis = ord.length > 5 ? ord.slice(0, 4).concat([{ rotulo: o.outras || 'Outros', valor: ord.slice(4).reduce(function (t, i) { return t + i.valor }, 0) }]) : ord
    var R = 42, C = 2 * Math.PI * R, acumulado = 0
    var fatias = vis.map(function (f, i) {
      var parte = (f.valor / total) * C
      var el2 = s('circle', { classe: 'ory-fatia ory-cor-' + i, cx: 60, cy: 60, r: R, 'stroke-dasharray': Math.max(0, parte - (vis.length > 1 ? 1.5 : 0)).toFixed(2) + ' ' + C.toFixed(2), 'stroke-dashoffset': (-acumulado).toFixed(2), transform: 'rotate(-90 60 60)' },
        [s('title', { texto: f.rotulo + ': ' + formatar(f.valor, unidade) })])
      acumulado += parte
      return el2
    })
    var svg = s('svg', { viewBox: '0 0 120 120', style: o.altura ? 'width:' + o.altura + 'px;height:' + o.altura + 'px' : null, role: 'img', 'aria-label': 'Rosca: ' + vis.map(function (f) { return f.rotulo + ' ' + formatar(f.valor, unidade) }).join(', ') },
      [s('circle', { classe: 'ory-rosca-fundo', cx: 60, cy: 60, r: R })].concat(fatias).concat([
        s('text', { x: 60, y: 60, 'text-anchor': 'middle', classe: 'ory-rosca-total', texto: compacto(total, unidade) }),
        s('text', { x: 60, y: 76, 'text-anchor': 'middle', classe: 'ory-rosca-rotulo', texto: o.centro || 'no total' }),
      ]))
    var legenda = h('ul', { classe: 'ory-rosca-legenda' }, vis.map(function (f, i) {
      return h('li', null, [
        h('span', { classe: 'ory-ponto ory-cor-' + i, 'aria-hidden': 'true' }),
        h('span', { classe: 'ory-rosca-nome', texto: f.rotulo, title: f.rotulo }),
        h('span', { classe: 'num', texto: formatar(f.valor, unidade) }),
        h('span', { classe: 'ory-rosca-pct', texto: Math.round((f.valor / total) * 100) + '%' }),
      ])
    }))
    p.appendChild(h('div', { classe: 'ory-rosca' }, [svg, legenda]))
    if (o.frase) p.appendChild(h('p', { classe: 'ory-frase', texto: o.frase }))
    rodape(p, dados, o)
    medirLogo()
    return p
  }

  // ─── mapaDeCalor ────────────────────────────────────────────────────────────

  /** Nível 0–4 da célula (0 = nada), proporcional ao maior valor. */
  function nivel(v, max) {
    if (!ehNumero(v) || v <= 0 || max <= 0) return 0
    return Math.min(4, Math.max(1, Math.ceil((v / max) * 4)))
  }

  function mapaDeCalor(el, dados, opcoes) {
    var o = opcoes || {}
    var p = peca(el, 'mapaDeCalor', o)
    var erro = erroDe(dados)
    if (erro) return estadoNaPeca(p, erro.codigo, erro.mensagem, dados, o)
    var itens = dados && Array.isArray(dados.itens) ? dados.itens : []
    if (!itens.length) return estadoNaPeca(p, 'sem_dado', o.motivoSemDado || 'Sem registros para desenhar neste período.', dados, o)
    var unidade = o.unidade || dados.unidade
    var grade = {}
    var porDiaHora = itens.every(function (i) { return /^[0-6]-([01]?\d|2[0-3])$/.test(String(i.chave)) })
    var linhas, colunas
    if (porDiaHora) {
      itens.forEach(function (i) { grade[String(i.chave).replace(/-0(\d)$/, '-$1')] = i.valor })
      linhas = [1, 2, 3, 4, 5, 6, 0].map(function (d) { return { rotulo: DIAS_CURTOS[d], longo: DIAS_LONGOS[d], chave: d } })
      colunas = []
      for (var hh = 0; hh < 24; hh++) colunas.push({ rotulo: hh % 6 === 0 ? hh + 'h' : '', chave: hh })
    } else {
      // Sem dia × hora: uma faixa só, na ordem que veio.
      linhas = [{ rotulo: '', longo: '', chave: 'unica' }]
      colunas = itens.map(function (i, k) { grade['unica-' + k] = i.valor; return { rotulo: String(i.rotulo || i.chave), chave: k } })
    }
    var valores = itens.map(function (i) { return ehNumero(i.valor) ? i.valor : 0 })
    var max = Math.max.apply(null, valores.concat([0]))
    if (max === 0) p.appendChild(h('span', { classe: 'selo ory-zero', texto: 'zero no período' }))
    // Com `altura`, a grade inteira cabe nela (7 linhas + a das horas).
    var cel = o.altura ? Math.max(8, Math.floor((o.altura - 24) / (linhas.length + 1)) - 2) : null
    var corpo = h('div', { classe: 'ory-mapa-grade', style: '--colunas:' + colunas.length + (cel ? ';--cel:' + cel + 'px' : '') })
    linhas.forEach(function (l) {
      var ln = h('div', { classe: 'ory-mapa-linha' }, [h('span', { classe: 'ory-mapa-dia', texto: l.rotulo })])
      colunas.forEach(function (c) {
        var v = grade[l.chave + '-' + c.chave]
        var nome = porDiaHora ? l.longo + ', ' + c.chave + ' h' : c.rotulo
        ln.appendChild(h('span', { classe: 'ory-cel', 'data-nivel': nivel(v, max), title: nome + ': ' + formatar(ehNumero(v) ? v : 0, unidade) }))
      })
      corpo.appendChild(ln)
    })
    if (porDiaHora) {
      var horas = h('div', { classe: 'ory-mapa-linha', 'aria-hidden': 'true' }, [h('span', { classe: 'ory-mapa-dia' })])
      colunas.forEach(function (c) { horas.appendChild(h('span', { classe: 'ory-mapa-hora', texto: c.rotulo })) })
      corpo.appendChild(horas)
    }
    var pico = itens.reduce(function (m, i) { return (i.valor || 0) > (m.valor || 0) ? i : m }, itens[0])
    var descPico = porDiaHora && pico && max > 0
      ? (function () { var pr = String(pico.chave).split('-'); return 'pico ' + DIAS_LONGOS[Number(pr[0])] + ', ' + Number(pr[1]) + ' h (' + formatar(pico.valor, unidade) + ')' })()
      : 'maior ' + formatar(max, unidade)
    p.appendChild(h('div', { classe: 'ory-mapa', role: 'img', 'aria-label': 'Mapa de calor: ' + descPico }, [
      corpo,
      h('div', { classe: 'ory-escala', 'aria-hidden': 'true' }, [h('span', { texto: 'menos' })]
        .concat([0, 1, 2, 3, 4].map(function (n) { return h('span', { classe: 'ory-cel', 'data-nivel': n }) }))
        .concat([h('span', { texto: 'mais' })])),
    ]))
    if (o.frase) p.appendChild(h('p', { classe: 'ory-frase', texto: o.frase }))
    rodape(p, dados, o)
    medirLogo()
    return p
  }

  // ─── tabela ─────────────────────────────────────────────────────────────────

  var NUMERICOS = { count: 1, numero: 1, number: 1, integer: 1, percent: 1, seconds: 1, currency: 1, currency_cents: 1, credits: 1 }

  function celula(v, tipo) {
    if (v === null || v === undefined || v === '') return '—'
    if (NUMERICOS[tipo] && ehNumero(v)) return formatar(v, tipo === 'numero' || tipo === 'number' || tipo === 'integer' ? 'count' : tipo)
    if ((tipo === 'data' || tipo === 'date' || tipo === 'datahora' || tipo === 'datetime') && typeof v === 'string') {
      var d = new Date(v)
      if (!isNaN(d.getTime())) {
        var comHora = tipo === 'datahora' || tipo === 'datetime'
        try { return d.toLocaleString('pt-BR', comHora ? { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' } : { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }) } catch (e) { return v }
      }
    }
    return String(v)
  }

  function tabela(el, lista, opcoes) {
    var o = opcoes || {}
    var p = peca(el, 'tabela', o)
    var erro = erroDe(lista)
    if (erro) return estadoNaPeca(p, erro.codigo, erro.mensagem, lista, o)
    var colunas = lista && Array.isArray(lista.colunas) ? lista.colunas : []
    var linhas = lista && Array.isArray(lista.linhas) ? lista.linhas : []
    if (!colunas.length) return estadoNaPeca(p, 'sem_dado', o.motivoSemDado || 'A lista veio sem colunas.', lista, o)
    if (!linhas.length) return estadoNaPeca(p, 'zero', o.motivoZero || 'Nenhum registro no período.', lista, o)
    var mostrar = o.colunas ? colunas.filter(function (c) { return o.colunas.indexOf(c.id) !== -1 }) : colunas
    var limite = Math.min(linhas.length, o.limite || 50)
    var cab = h('tr', null, mostrar.map(function (c) { return h('th', { scope: 'col', 'data-num': !!NUMERICOS[c.tipo], texto: c.rotulo || c.id }) }))
    var corpo = h('tbody', null, linhas.slice(0, limite).map(function (l) {
      return h('tr', null, mostrar.map(function (c, k) {
        var v = Array.isArray(l) ? l[colunas.indexOf(c)] : l ? l[c.id] : null
        return h('td', { 'data-num': !!NUMERICOS[c.tipo], texto: celula(v, c.tipo) })
      }))
    }))
    p.appendChild(h('div', { classe: 'ory-tabela-rolo' }, [h('table', { classe: 'ory-tabela' }, [h('thead', null, [cab]), corpo])]))
    var total = ehNumero(lista.total) ? lista.total : linhas.length
    if (total > limite) p.appendChild(h('p', { classe: 'ory-mais', texto: 'Mostrando ' + limite.toLocaleString('pt-BR') + ' de ' + total.toLocaleString('pt-BR') + '.' }))
    rodape(p, lista, o)
    medirLogo()
    return p
  }

  // ─── meta ───────────────────────────────────────────────────────────────────

  function meta(el, item, opcoes) {
    var o = opcoes || {}
    var p = peca(el, 'meta', o)
    var it = escolherItem(item, o)
    var erro = erroDe(it)
    if (erro) return estadoNaPeca(p, erro.codigo, erro.mensagem, it, o)
    if (!it || !ehNumero(it.valor)) return estadoNaPeca(p, 'sem_dado', o.motivoSemDado || 'Sem registro deste número no período.', it, o)
    var alvoV = ehNumero(o.alvo) ? o.alvo : it.meta && ehNumero(it.meta.valor) ? it.meta.valor : ehNumero(it.meta) ? it.meta : null
    if (alvoV === null) return estadoNaPeca(p, 'sem_dado', 'Sem meta definida para este número.', it, o)
    var unidade = o.unidade || it.unidade
    var menor = sentidoDe(it, o, unidade) === 'menor_melhor'
    var atingida = menor ? it.valor <= alvoV : it.valor >= alvoV
    var progresso = menor ? (it.valor <= 0 ? 1 : Math.min(1, alvoV / it.valor)) : (alvoV <= 0 ? 1 : Math.min(1, Math.max(0, it.valor / alvoV)))
    var rotulo = o.rotulo || it.nome || ''
    p.appendChild(h('div', { classe: 'ory-meta', 'data-atingida': atingida }, [
      h('div', { classe: 'ory-meta-cab' }, [h('span', { texto: rotulo }), h('b', { texto: formatar(it.valor, unidade) })]),
      h('div', { classe: 'ory-progresso', role: 'progressbar', 'aria-label': rotulo || 'Progresso da meta', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(progresso * 100) },
        [h('span', { style: 'width:' + (progresso * 100).toFixed(1) + '%' })]),
      h('div', { classe: 'ory-meta-cab' }, [
        h('span', { classe: 'ory-meta-estado', texto: atingida ? 'No alvo' : menor ? 'Acima do limite' : 'Abaixo do alvo' }),
        h('span', { classe: 'ory-detalhe', texto: (menor ? 'limite: ' : 'meta: ') + formatar(alvoV, unidade) }),
      ]),
    ]))
    rodape(p, it, o)
    medirLogo()
    return p
  }

  // ─── Altura, erros e o que a CSP barrou ─────────────────────────────────────

  var ultimaAltura = -1
  var agendado = false
  function medir() {
    agendado = false
    var r = document.getElementById('oryon-raiz')
    var alt = Math.ceil(r ? r.getBoundingClientRect().height : document.body ? document.body.scrollHeight : 0)
    if (alt !== ultimaAltura) {
      ultimaAltura = alt
      avisar({ tipo: 'altura', altura: alt })
    }
  }
  function medirLogo() {
    if (agendado) return
    agendado = true
    setTimeout(medir, 30)
  }

  window.addEventListener('error', function (e) {
    var m = e && e.message ? String(e.message) : 'erro no código da tela'
    avisar({ tipo: 'erro', mensagem: m.slice(0, 300) })
  })
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason
    var m = r && r.message ? String(r.message) : String(r || 'promessa recusada')
    avisar({ tipo: 'erro', mensagem: m.slice(0, 300) })
  })
  document.addEventListener('securitypolicyviolation', function (e) {
    avisar({ tipo: 'bloqueio', diretiva: String(e.effectiveDirective || e.violatedDirective || '').slice(0, 60) })
  })
  document.addEventListener('DOMContentLoaded', function () {
    var r = document.getElementById('oryon-raiz')
    if (r && typeof ResizeObserver === 'function') new ResizeObserver(medirLogo).observe(r)
    medirLogo()
    avisar({ tipo: 'carregou' })
  })
  window.addEventListener('load', medirLogo)
  // Avisa o app quando o documento está saindo (a caixa navegou): ele para de responder e fecha a caixa.
  window.addEventListener('beforeunload', function () { avisar({ tipo: 'saindo' }) })
  window.addEventListener('pagehide', function () { avisar({ tipo: 'saindo' }) })

  // ─── Ícones do desenho livre ────────────────────────────────────────────────
  // `<i data-icone="calendar">` vira o desenho da Lucide (a família do app), do tamanho e da cor do texto em volta. O
  // documento só traz os ícones que o código usa (`window.oryonIcones`); nome que não veio fica vazio.
  var NS = 'http://www.w3.org/2000/svg'
  function desenharIcone(el) {
    var icones = window.oryonIcones || iconesQueChegam
    var nome = el.getAttribute('data-icone') || ''
    if (el.getAttribute('data-icone-pronto') === nome || !Object.prototype.hasOwnProperty.call(icones, nome)) return
    var svg = document.createElementNS(NS, 'svg')
    var attrs = { viewBox: '0 0 24 24', width: '1em', height: '1em', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' }
    Object.keys(attrs).forEach(function (k) { svg.setAttribute(k, attrs[k]) })
    // O desenho vem do arquivo gerado da Lucide, e não do código do modelo.
    svg.innerHTML = icones[nome]
    el.textContent = ''
    el.appendChild(svg)
    el.setAttribute('data-icone-pronto', nome)
  }
  function desenharIcones(raiz) {
    if (!raiz || raiz.nodeType !== 1) return
    if (raiz.hasAttribute('data-icone')) desenharIcone(raiz)
    ;[].forEach.call(raiz.querySelectorAll('[data-icone]'), desenharIcone)
  }
  document.addEventListener('DOMContentLoaded', function () {
    desenharIcones(document.body)
    // O que o script do desenho cria depois também ganha o ícone.
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function (mudancas) {
        mudancas.forEach(function (m) {
          if (m.type === 'attributes') desenharIcone(m.target)
          else [].forEach.call(m.addedNodes, desenharIcones)
        })
      }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-icone'] })
    }
  })

  // ─── A chegada ao vivo do desenho da resposta ───────────────────────────────
  // No documento `data-ao-vivo`, o app manda o código aos poucos. `parcial` traz só o que já é desenho, sem script: a raiz é
  // ajustada no lugar, sem refazer o que já estava (nada pisca, e o que a pessoa mexeu fica). `final` vem uma vez, com o
  // código inteiro: a raiz fica igual a ele e os scripts rodam na ordem, como no documento pronto.
  var iconesQueChegam = {}
  var vivoAcabou = false
  function igualarAtributos(velho, novo) {
    var i
    for (i = velho.attributes.length - 1; i >= 0; i--) {
      var nome = velho.attributes[i].name
      if (nome !== 'data-icone-pronto' && !novo.hasAttribute(nome)) velho.removeAttribute(nome)
    }
    for (i = 0; i < novo.attributes.length; i++) {
      var a = novo.attributes[i]
      if (velho.getAttribute(a.name) !== a.value) velho.setAttribute(a.name, a.value)
    }
  }
  function igualar(destino, origem) {
    var de = destino.childNodes
    var para = origem.childNodes
    for (var i = 0; i < para.length; i++) {
      var novo = para[i]
      var velho = de[i]
      if (!velho) { destino.appendChild(document.importNode(novo, true)); continue }
      if (velho.nodeType !== novo.nodeType || velho.nodeName !== novo.nodeName) { destino.replaceChild(document.importNode(novo, true), velho); continue }
      if (novo.nodeType !== 1) { if (velho.nodeValue !== novo.nodeValue) velho.nodeValue = novo.nodeValue; continue }
      igualarAtributos(velho, novo)
      // O ícone já desenhado guarda o SVG dele; o resto desce.
      if (!(velho.hasAttribute('data-icone') && velho.getAttribute('data-icone-pronto') === velho.getAttribute('data-icone'))) igualar(velho, novo)
    }
    while (de.length > para.length) destino.removeChild(destino.lastChild)
  }
  // O documento já carregou quando o script chega: quem espera `DOMContentLoaded` ou `load` (ou põe `window.onload`) roda
  // logo depois, como rodaria no documento pronto.
  function rodarComoNoComeco(rodar) {
    var onloadAntes = window.onload
    var tarde = function (alvo, original) {
      return function (tipo, f, o) {
        if ((tipo === 'DOMContentLoaded' || tipo === 'load') && typeof f === 'function') {
          setTimeout(function () { f.call(alvo, new Event(tipo)) }, 0)
          return
        }
        return original.call(this, tipo, f, o)
      }
    }
    document.addEventListener = tarde(document, EventTarget.prototype.addEventListener)
    window.addEventListener = tarde(window, EventTarget.prototype.addEventListener)
    try { rodar() } finally {
      delete document.addEventListener
      delete window.addEventListener
    }
    if (window.onload !== onloadAntes && typeof window.onload === 'function') {
      var f = window.onload
      setTimeout(function () { f.call(window, new Event('load')) }, 0)
    }
  }
  function receberAoVivo(m) {
    if (vivoAcabou || raiz.getAttribute('data-ao-vivo') !== '1') return
    var alvo = document.getElementById('oryon-raiz')
    if (!alvo) return
    if (m.icones && typeof m.icones === 'object') {
      Object.keys(m.icones).forEach(function (k) { if (typeof m.icones[k] === 'string') iconesQueChegam[k] = m.icones[k] })
    }
    var modelo = document.createElement('template')
    modelo.innerHTML = m.html
    var scripts = [].slice.call(modelo.content.querySelectorAll('script'))
    scripts.forEach(function (s) { s.parentNode.removeChild(s) })
    igualar(alvo, modelo.content)
    if (m.tipo === 'final') {
      vivoAcabou = true
      rodarComoNoComeco(function () {
        scripts.forEach(function (s) {
          var novo = document.createElement('script')
          for (var i = 0; i < s.attributes.length; i++) novo.setAttribute(s.attributes[i].name, s.attributes[i].value)
          novo.text = s.textContent
          alvo.appendChild(novo)
        })
      })
    }
    medirLogo()
  }

  // ─── oryon.pedir: um pedido novo ao Copiloto, só a partir de um clique ou tecla da pessoa ───────────────
  // O desenho da conversa usa para o próximo passo ("Montar a escala com 4 pessoas"). Sem um gesto da pessoa logo antes, ou
  // repetido em menos de 2 s, não manda nada: o código do desenho não gasta pedidos sozinho. O app confere de novo.
  var ultimoGesto = 0
  var ultimoPedido = 0
  ;['pointerdown', 'keydown'].forEach(function (t) {
    window.addEventListener(t, function (e) { if (e.isTrusted) ultimoGesto = Date.now() }, true)
  })
  function mandarPedido(texto) {
    var agora = Date.now()
    if (typeof texto !== 'string' || !texto.trim()) return false
    if (agora - ultimoGesto > 1500 || agora - ultimoPedido < 2000) return false
    ultimoPedido = agora
    avisar({ tipo: 'mandar', texto: texto.replace(/\s+/g, ' ').trim().slice(0, 600) })
    return true
  }

  // ─── Em window.oryon (só leitura) ───────────────────────────────────────────

  var ui = Object.freeze({
    numero: numero, linha: linha, barras: barras, rosca: rosca, mapaDeCalor: mapaDeCalor, tabela: tabela, meta: meta,
    formatar: formatar, compacto: compacto, estado: estado, carregando: carregando,
  })
  var oryon = Object.freeze({
    versaoDoKit: 1,
    catalogo: function () { return pedir('catalogo', {}) },
    valores: function (a) { return pedir('valores', a) },
    serie: function (a) { return pedir('serie', a) },
    distribuicao: function (a) { return pedir('distribuicao', a) },
    lista: function (a) { return pedir('lista', a) },
    pedir: mandarPedido,
    ui: ui,
  })
  Object.defineProperty(window, 'oryon', { value: oryon, writable: false, configurable: false, enumerable: true })
})()
