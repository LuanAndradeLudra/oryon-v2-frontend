// O CSS do kit da tela escrita (contrato §3): vai em texto dentro do `srcdoc` da caixa isolada.
// Direção A (Stripe): cartões com números grandes, variação em verde/vermelho sóbrios, linhas finas e
// muito respiro. Mesmos valores de `direcoes/direcoes.css` (tokens `--dv-*`), com nomes em português
// para o código gerado usar. Claro por padrão; escuro por `prefers-color-scheme` ou `data-tema`.
//
// Sem `color-scheme` de propósito: com o mesmo esquema do app, o fundo da caixa fica transparente e a
// tela se funde à página. Sem fonte da rede (a CSP não deixa): a família do app quando instalada, senão
// a do sistema.

const CLARO = `
  --fundo: #F6F8F9;
  --superficie: #FFFFFF; --superficie-2: #F0F3F4; --hover: #E9EEEF;
  --borda: #E2E7E9; --borda-2: #C9D1D4;
  --texto: #111717; --texto-2: #435050; --texto-3: #5E6B6B;
  --marca: #0F766E; --marca-tx: #FFFFFF;
  --bom: #15803D; --ruim: #B91C1C; --atencao: #B45309;
  --bom-bg: #DCFCE7; --bom-tx: #14532D; --ruim-bg: #FEE2E2; --ruim-tx: #7F1D1D;
  --marca-bg: #CCFBF1; --atencao-bg: #FEF3C7; --atencao-tx: #78350F;
  --sombra: 0 1px 2px rgba(16,24,40,.05), 0 6px 20px -8px rgba(16,24,40,.14);
`

const ESCURO = `
  --fundo: #0B1010;
  --superficie: #121818; --superficie-2: #1A2222; --hover: #202929;
  --borda: #212B2B; --borda-2: #334242;
  --texto: #ECEFEF; --texto-2: #B4BFBF; --texto-3: #8E9A9A;
  --marca: #2DD4BF; --marca-tx: #04201D;
  --bom: #4ADE80; --ruim: #F87171; --atencao: #F5B544;
  --bom-bg: #14532D; --bom-tx: #DCFCE7; --ruim-bg: #7F1D1D; --ruim-tx: #FEE2E2;
  --marca-bg: #134E4A; --atencao-bg: #78350F; --atencao-tx: #FEF3C7;
  --sombra: 0 1px 2px rgba(0,0,0,.35), 0 10px 28px -12px rgba(0,0,0,.6);
`

export const KIT_CSS = `
/* ═══ Tokens (direção A) ═══ */
:root {
  --fonte: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --mono: 'JetBrains Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace;
  --raio: 12px;
  ${CLARO}
}
@media (prefers-color-scheme: dark) { :root:not([data-tema="claro"]) { ${ESCURO} } }
:root[data-tema="escuro"] { ${ESCURO} }
/* Barras de rolagem quase invisíveis, como no resto do Copiloto (23/12): 2 px, sem trilho nem setas. */
::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
::-webkit-scrollbar-thumb { background-color: var(--borda); border: 2px solid transparent; background-clip: padding-box; border-radius: 999px; }
::-webkit-scrollbar-thumb:hover { background-color: var(--borda-2); border-width: 1px; }
/* Os nomes que o gateway promete ao modelo (contrato fixado em 15/12), sobre os mesmos valores. */
:root {
  --texto-suave: var(--texto-2);
  --positivo: var(--bom);
  --negativo: var(--ruim);
  --espaco: 16px;
}
/* As medidas do desenho livre (o guia do desenho no gateway, desenhos/guia.ts): raio, espaços e letra. */
:root {
  --raio-p: 8px;
  --e1: 4px; --e2: 8px; --e3: 12px; --e4: 16px; --e5: 24px;
  --fs-1: 12px; --fs-2: 14px; --fs-3: 16px; --fs-4: 20px; --fs-5: 28px;
}
/* A escala de dado: sólida, do fundo ao texto (cor só para estado; teal só em seleção e link). */
:root {
  --dado-0: color-mix(in oklab, var(--texto) 7%, var(--superficie));
  --dado-1: color-mix(in oklab, var(--texto) 24%, var(--superficie));
  --dado-2: color-mix(in oklab, var(--texto) 44%, var(--superficie));
  --dado-3: color-mix(in oklab, var(--texto) 66%, var(--superficie));
  --dado-4: color-mix(in oklab, var(--texto) 90%, var(--superficie));
  --dado-ant: color-mix(in oklab, var(--texto) 34%, var(--superficie));
}

/* ═══ Base ═══ */
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: transparent; }
body { color: var(--texto); font: 14px/1.5 var(--fonte); -webkit-font-smoothing: antialiased; overflow: hidden; }
#oryon-raiz { padding: 2px 2px 6px; }
h1, h2, h3, h4 { margin: 0; color: var(--texto); letter-spacing: -.01em; }
h1 { font-size: 26px; line-height: 1.2; font-weight: 700; }
h2 { font-size: 17px; line-height: 1.3; font-weight: 700; }
h3 { font-size: 13px; line-height: 1.35; font-weight: 600; color: var(--texto-2); letter-spacing: 0; }
p { margin: 0; }
a { color: var(--marca); }
small { font-size: 12px; color: var(--texto-3); }
.num, .tab { font-variant-numeric: tabular-nums; }
.mono { font-family: var(--mono); }

/* ═══ Arranjo ═══ */
.tela { max-width: 1280px; margin: 0 auto; display: flex; flex-direction: column; gap: 28px; }
.tela-cab { display: flex; flex-direction: column; gap: 4px; }
.sobretitulo { font-size: 12px; font-weight: 600; color: var(--texto-3); }
.subtitulo { font-size: 13.5px; color: var(--texto-2); max-width: 72ch; }
.secao { display: flex; flex-direction: column; gap: 12px; }
.secao-cab { display: flex; flex-direction: column; gap: 2px; }
.secao-titulo { font-size: 17px; font-weight: 700; color: var(--texto); }
.secao-desc { font-size: 13px; color: var(--texto-3); }
.grade { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.col-1 { grid-column: span 1; } .col-2 { grid-column: span 2; } .col-3 { grid-column: span 3; }
.col-4 { grid-column: span 4; } .col-5 { grid-column: span 5; } .col-6 { grid-column: span 6; }
.col-7 { grid-column: span 7; } .col-8 { grid-column: span 8; } .col-9 { grid-column: span 9; }
.col-10 { grid-column: span 10; } .col-11 { grid-column: span 11; } .col-12 { grid-column: span 12; }
.linha { display: flex; gap: 16px; flex-wrap: wrap; align-items: stretch; }
.linha > * { flex: 1 1 240px; min-width: 0; }
.pilha { display: flex; flex-direction: column; gap: 12px; }
.divisor { height: 1px; background: var(--borda); border: 0; margin: 4px 0; }
@media (max-width: 720px) {
  .grade > [class*="col-"] { grid-column: 1 / -1; }
  h1 { font-size: 22px; }
}

/* ═══ Cartão ═══ */
.cartao {
  position: relative; display: flex; flex-direction: column; gap: 10px; min-width: 0;
  padding: 18px 20px; border-radius: var(--raio); background: var(--superficie); border: 1px solid var(--borda);
}
.cartao-cab { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.cartao-titulo { margin: 0; font-size: 13px; font-weight: 600; color: var(--texto-2); }
.cartao-sub { font-size: 12.5px; color: var(--texto-3); }
.cartao-destaque { box-shadow: var(--sombra); }
.cartao-dividido { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); padding: 0; gap: 0; }
.cartao-dividido > * { padding: 18px 20px; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.cartao-dividido > * + * { border-left: 1px solid var(--borda); }
@media (max-width: 720px) {
  .cartao-dividido { grid-template-columns: minmax(0, 1fr); }
  .cartao-dividido > * + * { border-left: 0; border-top: 1px solid var(--borda); }
}
.selo { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--borda-2); font-size: 11px; font-weight: 600; color: var(--texto-2); }

/* Vaga vazia enquanto o dado chega: um esqueleto no lugar. */
.vaga:empty { min-height: 96px; border-radius: 8px; background: linear-gradient(90deg, var(--superficie-2) 0%, var(--hover) 50%, var(--superficie-2) 100%); background-size: 200% 100%; animation: ory-brilho 1.2s linear infinite; }
@keyframes ory-brilho { from { background-position: 100% 0; } to { background-position: -100% 0; } }

/* ═══ Peças do kit (prefixo ory-) ═══ */
.ory-peca { display: flex; flex-direction: column; gap: 10px; min-width: 0; flex: 1; }
.ory-entra { animation: ory-entra 240ms cubic-bezier(.2,.7,.2,1) both; }
@keyframes ory-entra { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ory-entra, .vaga:empty { animation: none; } }
.ory-titulo { margin: 0; font-size: 13px; font-weight: 600; color: var(--texto-2); }
.ory-fonte { margin-top: auto; padding-top: 6px; font-size: 11.5px; color: var(--texto-3); }
.ory-frase { font-size: 13px; color: var(--texto-2); }

/* Número com contexto */
.ory-num { display: flex; flex-direction: column; gap: 4px; }
.ory-num-linha { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.ory-num-valor { font-size: 30px; line-height: 1.1; font-weight: 650; letter-spacing: -.02em; color: var(--texto); font-variant-numeric: tabular-nums; }
.ory-num[data-destaque] .ory-num-valor { font-size: 40px; }
.ory-var { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; background: var(--superficie-2); color: var(--texto-2); }
.ory-var[data-tom="bom"] { background: var(--bom-bg); color: var(--bom-tx); }
.ory-var[data-tom="ruim"] { background: var(--ruim-bg); color: var(--ruim-tx); }
.ory-var[data-tom="sem"] { background: transparent; color: var(--texto-3); font-weight: 500; padding: 0; }
.ory-detalhe { font-size: 12.5px; color: var(--texto-3); }
.ory-zero { align-self: flex-start; }
.ory-unidades { margin: 4px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.ory-unidades li { display: flex; justify-content: space-between; gap: 8px; color: var(--texto-2); }
.ory-unidades b { color: var(--texto); font-weight: 600; font-variant-numeric: tabular-nums; }

/* Estados distintos: zero, sem dado (com motivo), sem permissão, falha */
.ory-estado { flex: 1; display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border-radius: 8px; background: var(--superficie-2); min-height: 72px; justify-content: center; }
.ory-estado p { font-size: 13px; color: var(--texto-2); }
.ory-estado-rotulo { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--texto); }
.ory-estado-rotulo svg { width: 14px; height: 14px; flex-shrink: 0; }
.ory-estado[data-estado="sem_dado"] { background: transparent; border: 1px dashed var(--borda-2); }
.ory-estado[data-estado="sem_permissao"] { background: repeating-linear-gradient(135deg, var(--superficie-2) 0 8px, var(--superficie) 8px 16px); border: 1px solid var(--borda-2); }
.ory-estado[data-estado="falha"] .ory-estado-rotulo { color: var(--ruim); }

/* Linha no tempo */
.ory-linha { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 8px; row-gap: 4px; }
.ory-eixo { display: flex; flex-direction: column; justify-content: space-between; font-size: 10.5px; color: var(--texto-3); text-align: right; font-variant-numeric: tabular-nums; }
.ory-area-graf { position: relative; }
.ory-area-graf svg { display: block; width: 100%; overflow: visible; }
.ory-base { stroke: var(--borda-2); stroke-width: 1; }
.ory-guia { stroke: var(--borda); stroke-width: 1; stroke-dasharray: 3 4; }
.ory-traco { fill: none; stroke: var(--dado-4); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.ory-traco-ant { fill: none; stroke: var(--dado-ant); stroke-width: 1.5; stroke-dasharray: 4 4; stroke-linejoin: round; }
.ory-ponto-fim { fill: var(--superficie); stroke: var(--dado-4); stroke-width: 2; }
.ory-rotulos { grid-column: 2; display: flex; justify-content: space-between; gap: 6px; font-size: 10.5px; color: var(--texto-3); white-space: nowrap; }
.ory-legenda { display: flex; flex-wrap: wrap; gap: 14px; font-size: 11.5px; color: var(--texto-3); }
.ory-legenda span { display: inline-flex; align-items: center; gap: 6px; }
.ory-marca { display: inline-block; width: 14px; height: 0; border-top: 2px solid var(--dado-4); }
.ory-marca[data-ant] { border-top: 2px dashed var(--dado-ant); }
.ory-dica { position: absolute; pointer-events: none; transform: translate(-50%, calc(-100% - 10px)); padding: 6px 8px; border-radius: 6px; background: var(--texto); color: var(--superficie); font-size: 11.5px; line-height: 1.35; white-space: nowrap; box-shadow: var(--sombra); opacity: 0; transition: opacity 80ms ease; }
.ory-dica[data-visivel] { opacity: 1; }
.ory-dica b { font-weight: 700; font-variant-numeric: tabular-nums; }
.ory-mira { stroke: var(--borda-2); stroke-width: 1; opacity: 0; }
.ory-mira[data-visivel] { opacity: 1; }

/* Barras */
.ory-barras { display: flex; flex-direction: column; gap: 6px; }
.ory-barras-area { position: relative; height: 150px; display: flex; align-items: flex-end; gap: 6px; border-bottom: 1px solid var(--borda-2); padding-top: 18px; }
.ory-barra { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; height: 100%; }
.ory-barra-corpo { display: block; width: 100%; border-radius: 4px 4px 0 0; background: var(--dado-3); min-height: 2px; transform-origin: bottom; }
.ory-barra[data-pico] .ory-barra-corpo { background: var(--dado-4); }
.ory-barra[data-vazio] .ory-barra-corpo { background: var(--dado-0); }
.ory-barra-valor { position: absolute; left: 50%; transform: translateX(-50%); margin-bottom: 3px; font-size: 11px; font-weight: 600; color: var(--texto-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ory-barras[data-densa] .ory-barras-area { gap: 2px; }
.ory-barras[data-densa] .ory-barra-corpo { border-radius: 2px 2px 0 0; }
.ory-barras-rotulos { display: flex; gap: 6px; font-size: 11px; color: var(--texto-3); }
.ory-barras[data-densa] .ory-barras-rotulos { gap: 2px; }
.ory-barras-rotulos span { flex: 1; min-width: 0; text-align: center; overflow: visible; white-space: nowrap; }
.ory-barras-h { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; }
.ory-barras-h li { display: flex; flex-direction: column; gap: 4px; }
.ory-barras-h-cab { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--texto-2); }
.ory-barras-h-cab b { color: var(--texto); font-weight: 600; font-variant-numeric: tabular-nums; }
.ory-trilho { height: 8px; border-radius: 4px; background: var(--dado-0); overflow: hidden; }
.ory-trilho span { display: block; height: 100%; border-radius: 4px; background: var(--dado-4); min-width: 2px; }

/* Rosca */
.ory-rosca { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
.ory-rosca svg { width: 136px; height: 136px; flex-shrink: 0; }
.ory-rosca-fundo { fill: none; stroke: var(--dado-0); stroke-width: 14; }
.ory-fatia { fill: none; stroke-width: 14; }
.ory-cor-0 { stroke: var(--dado-4); background: var(--dado-4); }
.ory-cor-1 { stroke: var(--dado-3); background: var(--dado-3); }
.ory-cor-2 { stroke: var(--dado-2); background: var(--dado-2); }
.ory-cor-3 { stroke: var(--dado-1); background: var(--dado-1); }
.ory-cor-4 { stroke: var(--borda-2); background: var(--borda-2); }
.ory-rosca-total { font-size: 22px; font-weight: 700; fill: var(--texto); font-family: var(--fonte); }
.ory-rosca-rotulo { font-size: 10px; fill: var(--texto-3); font-family: var(--fonte); }
.ory-rosca-legenda { flex: 1; min-width: 170px; margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 7px; font-size: 13px; }
.ory-rosca-legenda li { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto 40px; align-items: center; gap: 8px; }
.ory-ponto { width: 10px; height: 10px; border-radius: 3px; }
.ory-rosca-nome { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--texto-2); }
.ory-rosca-pct { text-align: right; color: var(--texto-3); font-variant-numeric: tabular-nums; }

/* Mapa de calor */
.ory-mapa { display: flex; flex-direction: column; gap: 8px; }
.ory-mapa-grade { display: flex; flex-direction: column; gap: 2px; }
.ory-mapa-linha { display: grid; grid-template-columns: 32px repeat(var(--colunas, 24), minmax(0, 1fr)); gap: 2px; align-items: center; }
.ory-mapa-dia, .ory-mapa-hora { font-size: 10.5px; color: var(--texto-3); white-space: nowrap; }
.ory-cel { display: block; height: var(--cel, 16px); border-radius: 3px; background: var(--dado-0); }
.ory-cel[data-nivel="1"] { background: var(--dado-1); }
.ory-cel[data-nivel="2"] { background: var(--dado-2); }
.ory-cel[data-nivel="3"] { background: var(--dado-3); }
.ory-cel[data-nivel="4"] { background: var(--dado-4); }
.ory-escala { display: flex; align-items: center; gap: 3px; font-size: 10.5px; color: var(--texto-3); }
.ory-escala .ory-cel { width: 12px; height: 10px; }
.ory-escala span:first-child { margin-right: 4px; } .ory-escala span:last-child { margin-left: 4px; }

/* Tabela */
.ory-tabela-rolo { overflow-x: auto; }
.ory-tabela { width: 100%; border-collapse: collapse; font-size: 13px; }
.ory-tabela th { text-align: left; font-size: 12px; font-weight: 600; color: var(--texto-3); padding: 6px 12px 6px 0; border-bottom: 1px solid var(--borda-2); white-space: nowrap; }
.ory-tabela td { padding: 9px 12px 9px 0; border-bottom: 1px solid var(--borda); color: var(--texto); white-space: nowrap; }
.ory-tabela [data-num] { text-align: right; font-variant-numeric: tabular-nums; }
.ory-tabela tr:last-child td { border-bottom: 0; }
.ory-mais { font-size: 12px; color: var(--texto-3); }

/* Meta e progresso */
.ory-meta { display: flex; flex-direction: column; gap: 6px; }
.ory-meta-cab { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 13px; color: var(--texto-2); }
.ory-meta-cab b { font-size: 22px; font-weight: 650; color: var(--texto); font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
.ory-progresso { height: 8px; border-radius: 4px; background: var(--dado-0); overflow: hidden; }
.ory-progresso span { display: block; height: 100%; border-radius: 4px; background: var(--atencao); }
.ory-meta[data-atingida] .ory-progresso span { background: var(--bom); }
.ory-meta-estado { font-size: 11.5px; font-weight: 600; color: var(--atencao); }
.ory-meta[data-atingida] .ory-meta-estado { color: var(--bom); }

.sr-only, .so-leitor { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

/* ═══ Controles com o estilo do app (desenho livre). Com :where, qualquer estilo do código passa por cima. ═══ */
:where(button) { font: inherit; font-size: var(--fs-2); color: var(--texto); background: transparent; border: 1px solid var(--borda-2); border-radius: var(--raio-p); padding: 6px 12px; cursor: pointer; }
:where(button):hover { background: var(--hover); }
:where(button):active { transform: scale(.98); }
:where(button, input, select, textarea):focus-visible { outline: 2px solid var(--marca); outline-offset: 1px; }
:where(input:not([type="range"]):not([type="checkbox"]):not([type="radio"]), select, textarea) { font: inherit; font-size: var(--fs-2); color: var(--texto); background: var(--superficie-2); border: 1px solid var(--borda); border-radius: var(--raio-p); padding: 0 10px; min-height: 36px; }
:where(textarea) { padding: 8px 10px; }
:where(input[type="range"], input[type="checkbox"], input[type="radio"]) { accent-color: var(--marca); }
:where([data-icone]) { display: inline-flex; vertical-align: -0.125em; line-height: 0; }
`
