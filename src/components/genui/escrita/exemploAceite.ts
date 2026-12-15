// O código de exemplo do modo de desenvolvimento (sem gateway): o pedido de aceite do contrato escrito
// à mão, do jeito que o Copiloto deve escrever — `<style>` + HTML + `<script>` que só tem números pela
// ponte (`window.oryon`), sem `fetch`, sem rede, sem número literal de dado.
//
// "Um bloco dividindo dois cartões ao meio, um para volume diário de contatos e o outro para taxa de
// resolução das conversas; um gráfico de evolução semanal que mede o volume de atendimentos por dia da
// semana; e um outro tipo de gráfico para outra métrica."

export const PEDIDO_DO_ACEITE =
  'Um bloco dividindo dois cartões ao meio, um para volume diário de contatos e o outro para taxa de resolução das conversas; um gráfico de evolução semanal que mede o volume de atendimentos por dia da semana; e um outro tipo de gráfico para outra métrica.'

export const EXEMPLO_DO_ACEITE = `<style>
  .aceite-meio .cartao-sub { margin-top: -6px; }
  .aceite-meio .ory-linha { margin-top: 4px; }
  .aceite-par { align-items: stretch; }
</style>

<div class="tela">
  <header class="tela-cab">
    <span class="sobretitulo">Últimos 30 dias, comparados aos 30 anteriores</span>
    <h1>Contatos, resolução e ritmo da semana</h1>
  </header>

  <section class="secao">
    <div class="secao-cab">
      <h2 class="secao-titulo">Contatos e resolução</h2>
      <p class="secao-desc">Um bloco dividido ao meio: o volume de contatos dia a dia e quanto das conversas foi resolvido.</p>
    </div>
    <div class="cartao cartao-dividido aceite-meio">
      <div>
        <h3 class="cartao-titulo">Volume diário de contatos</h3>
        <p class="cartao-sub">Total no período e a linha de cada dia</p>
        <div id="contatos-numero" class="vaga"></div>
        <div id="contatos-linha" class="vaga"></div>
      </div>
      <div>
        <h3 class="cartao-titulo">Taxa de resolução das conversas</h3>
        <p class="cartao-sub">No período e a linha de cada dia</p>
        <div id="resolucao-numero" class="vaga"></div>
        <div id="resolucao-linha" class="vaga"></div>
      </div>
    </div>
  </section>

  <div class="grade aceite-par">
    <section class="secao col-6">
      <div class="secao-cab">
        <h2 class="secao-titulo">Evolução semanal dos atendimentos</h2>
        <p class="secao-desc">Volume de atendimentos por dia da semana, somando o período.</p>
      </div>
      <div class="cartao"><div id="semana" class="vaga"></div></div>
    </section>
    <section class="secao col-6">
      <div class="secao-cab">
        <h2 class="secao-titulo">Quando as mensagens chegam</h2>
        <p class="secao-desc">Outra métrica, outro gráfico: mensagens recebidas por dia e hora.</p>
      </div>
      <div class="cartao"><div id="mapa" class="vaga"></div></div>
    </section>
  </div>
</div>

<script>
(async function () {
  var o = window.oryon;
  var periodo = '30d';
  var cat = await o.catalogo();
  var ids = (cat.metricas || []).map(function (m) { return m.id; });
  function escolher(preferidas) {
    for (var i = 0; i < preferidas.length; i++) if (ids.indexOf(preferidas[i]) !== -1) return preferidas[i];
    return preferidas[preferidas.length - 1];
  }
  var contatos = escolher(['contacts_attended', 'new_contacts']);
  var resolucao = escolher(['attendance_resolution_rate', 'resolution_rate']);
  var atendimentos = escolher(['attendances', 'conversations_total']);
  var mensagens = escolher(['messages_received']);

  var r = await Promise.all([
    o.valores({ metricas: [contatos, resolucao], periodo: periodo, comparar: 'anterior' }),
    o.serie({ metrica: contatos, por: 'dia', periodo: periodo }),
    o.serie({ metrica: resolucao, por: 'dia', periodo: periodo }),
    o.distribuicao({ metrica: atendimentos, por: 'dia_da_semana', periodo: periodo }),
    o.distribuicao({ metrica: mensagens, por: 'dia_hora', periodo: periodo })
  ]);
  var valores = r[0];
  function item(id) { return valores.itens.filter(function (x) { return x.metrica === id; })[0]; }

  o.ui.numero('#contatos-numero', item(contatos), { comparadoCom: 'os 30 dias anteriores', semFonte: true });
  o.ui.linha('#contatos-linha', r[1], { altura: 110 });
  o.ui.numero('#resolucao-numero', item(resolucao), { comparadoCom: 'os 30 dias anteriores', sentido: 'maior_melhor', semFonte: true });
  o.ui.linha('#resolucao-linha', r[2], { altura: 110 });
  o.ui.barras('#semana', r[3], { por: 'dia_da_semana' });
  o.ui.mapaDeCalor('#mapa', r[4]);
})();
</script>
`
