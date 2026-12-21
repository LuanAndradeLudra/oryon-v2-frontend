// ─── Ícones próprios do Copiloto (visual v5) ─────────────────────────────────
//
// Gerado do sprite da bancada (docs/copiloto-v2/auditoria-ui/v4/identidade-copiloto.html) por
// docs/copiloto-v2/auditoria-ui/v4/gerar-icones.cjs. Traço 1,6 e um único ponto cheio (o satélite),
// que herda --sat (padrão: a cor da marca).

import { cn } from '@/lib/utils'

const SIMBOLOS = {
  "atividade": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M10.5 5.5h9M10.5 12h9M10.5 18.5h5.5M5.5 8.4v.8M5.5 14.9v.4\"/><circle cx=\"5.5\" cy=\"5.5\" r=\"1.7\"/><circle cx=\"5.5\" cy=\"12\" r=\"1.7\"/><circle cx=\"5.5\" cy=\"18.5\" r=\"2.1\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "marca": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M19.52 9.26A8 8 0 1 1 14.74 4.48\"/><circle cx=\"12\" cy=\"12\" r=\"2.3\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"17.66\" cy=\"6.34\" r=\"2\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "nova": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M19.52 9.26A8 8 0 1 1 14.74 4.48\"/><circle cx=\"12\" cy=\"12\" r=\"1.8\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M17.66 3.7v5.3M15 6.34h5.3\" style=\"stroke:var(--sat,var(--brand))\"/>"
  },
  "buscar": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<circle cx=\"10.5\" cy=\"10.5\" r=\"6.2\"/><path d=\"m15.2 15.2 4.6 4.6\"/><circle cx=\"10.5\" cy=\"10.5\" r=\"1.6\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "espera": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M15.38 4.75A8 8 0 1 1 8.62 4.75\"/><path d=\"M12 8.6V12l2.4 1.7\"/><circle cx=\"12\" cy=\"4\" r=\"2\" style=\"fill:var(--sat,var(--warn));stroke:none\"/>"
  },
  "config": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M4 8h3M11 8h9M4 16h9M17 16h3\"/><circle cx=\"9\" cy=\"8\" r=\"2\"/><circle cx=\"15\" cy=\"16\" r=\"2.1\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "artefatos": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<rect x=\"7.5\" y=\"3.5\" width=\"12.5\" height=\"15\" rx=\"2.5\"/><path d=\"M4 7.5v10a3 3 0 0 0 3 3h9\"/><circle cx=\"16.4\" cy=\"7.4\" r=\"1.5\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "relatorio": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<rect x=\"4.5\" y=\"3.5\" width=\"15\" height=\"17\" rx=\"2.5\"/><path d=\"M8.5 16.5V14M12 16.5V11M15.5 16.5V13\"/><circle cx=\"15.5\" cy=\"7.5\" r=\"1.5\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "campanha": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M20.5 3.5 14 20.5l-4.2-6.3L3.5 10z\"/><path d=\"M20.5 3.5 9.8 14.2\"/><circle cx=\"4.6\" cy=\"19.2\" r=\"1.6\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "planilha": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"2.5\"/><path d=\"M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10\"/><circle cx=\"15.5\" cy=\"7\" r=\"1.2\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "plano": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M10.5 7h9.5M10.5 12h9.5M10.5 17h6\"/><circle cx=\"5.5\" cy=\"7\" r=\"1.7\"/><circle cx=\"5.5\" cy=\"12\" r=\"1.9\" style=\"fill:var(--sat,var(--brand));stroke:none\"/><circle cx=\"5.5\" cy=\"17\" r=\"1.7\"/>"
  },
  "conferido": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"m8.6 12.3 2.3 2.3 4.6-4.8\"/><circle cx=\"17.66\" cy=\"6.34\" r=\"1.9\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "metricas": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M4 20h16M7 16v-4M12 16V8M17 16v-6\"/><circle cx=\"17\" cy=\"5.4\" r=\"1.6\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "conversas": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M20 11.5a7.5 7.5 0 0 1-11 6.6L4.5 19.5l1.4-4.2A7.5 7.5 0 1 1 20 11.5z\"/><circle cx=\"12.5\" cy=\"11.5\" r=\"1.5\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "aprovacao": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M12 3.5 18.5 6v5.5c0 4.3-2.8 7.6-6.5 9-3.7-1.4-6.5-4.7-6.5-9V6z\"/><path d=\"m9.2 12 2 2 3.8-4\"/><circle cx=\"18.5\" cy=\"6\" r=\"1.7\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "fixar": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M9 4h6l-1 5 3 3H7l3-3z\"/><path d=\"M12 12v6\"/><circle cx=\"12\" cy=\"20\" r=\"1.5\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "anexo": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"m19.5 11.5-7.2 7.3a4.6 4.6 0 0 1-6.5-6.5l7.7-7.7a3 3 0 0 1 4.3 4.3l-7.6 7.6a1.5 1.5 0 0 1-2.1-2.1l6.9-6.9\"/><circle cx=\"19.6\" cy=\"4.4\" r=\"1.4\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "recorrente": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M4.5 12a7.5 7.5 0 0 1 12.8-5.3L19.5 9M19.5 4.5V9H15M19.5 12a7.5 7.5 0 0 1-12.8 5.3L4.5 15M4.5 19.5V15H9\"/><circle cx=\"12\" cy=\"12\" r=\"1.6\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "n-auto": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<circle cx=\"12\" cy=\"12\" r=\"8\" stroke-dasharray=\"2.4 2.7\"/><circle cx=\"12\" cy=\"12\" r=\"2.3\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"17.66\" cy=\"6.34\" r=\"2\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "n-rapido": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<circle cx=\"13.5\" cy=\"12\" r=\"5\"/><circle cx=\"13.5\" cy=\"12\" r=\"1.7\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M2.8 9.6h3.4M2.3 14.4h3.9\"/><circle cx=\"17.04\" cy=\"8.46\" r=\"1.8\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "n-avancado": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<circle cx=\"12\" cy=\"12\" r=\"4.3\"/><path d=\"M19.99 9.09A8.5 8.5 0 1 1 14.91 4.01\"/><circle cx=\"12\" cy=\"12\" r=\"1.6\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"18.01\" cy=\"5.99\" r=\"2\" style=\"fill:var(--sat,var(--brand));stroke:none\"/>"
  },
  "mais": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round"
    },
    "corpo": "<path d=\"M12 6v12M6 12h12\"/>"
  },
  "enviar": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M12 19V5M6 11l6-6 6 6\"/>"
  },
  "fechar": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round"
    },
    "corpo": "<path d=\"M6.5 6.5l11 11M17.5 6.5l-11 11\"/>"
  },
  "chev": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.8",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"m7 10 5 5 5-5\"/>"
  },
  "check": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"m5 12.5 4.5 4.5L19 7.5\"/>"
  },
  "copiar": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<rect x=\"8.5\" y=\"8.5\" width=\"11.5\" height=\"11.5\" rx=\"2.5\"/><path d=\"M15.5 8.5V6.5A2.5 2.5 0 0 0 13 4H6.5A2.5 2.5 0 0 0 4 6.5V13a2.5 2.5 0 0 0 2.5 2.5h2\"/>"
  },
  "baixar": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14\"/>"
  },
  "expandir": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5\"/>"
  },
  "externo": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M14 4h6v6M20 4l-8.5 8.5M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4\"/>"
  },
  "menu": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round"
    },
    "corpo": "<path d=\"M4 7h16M4 12h16M4 17h10\"/>"
  },
  "util": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M7.5 10.5v9h-3v-9zM7.5 10.5 11 4a2 2 0 0 1 2.6 2.4L12.8 9.5H18a2 2 0 0 1 2 2.3l-1.1 6A2 2 0 0 1 17 19.5H7.5\"/>"
  },
  "painel": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"2.5\"/><path d=\"M9.5 4.5v15\"/>"
  },
  "lua": {
    "attrs": {
      "fill": "none",
      "stroke": "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    },
    "corpo": "<path d=\"M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z\"/>"
  }
} as const

export type NomeDoIcone = 'atividade' | 'marca' | 'nova' | 'buscar' | 'espera' | 'config' | 'artefatos' | 'relatorio' | 'campanha' | 'planilha' | 'plano' | 'conferido' | 'metricas' | 'conversas' | 'aprovacao' | 'fixar' | 'anexo' | 'recorrente' | 'n-auto' | 'n-rapido' | 'n-avancado' | 'mais' | 'enviar' | 'fechar' | 'chev' | 'check' | 'copiar' | 'baixar' | 'expandir' | 'externo' | 'menu' | 'util' | 'painel' | 'lua'

export function IconeC5({ nome, tamanho = 18, className }: { nome: NomeDoIcone; tamanho?: 14 | 16 | 18 | 20 | 26; className?: string }) {
  const s = SIMBOLOS[nome]
  const a = s.attrs as Record<string, string>
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn('c5-ic', tamanho !== 18 && `c5-ic-${tamanho}`, className)}
      fill={a.fill}
      stroke={a.stroke}
      strokeWidth={a['stroke-width']}
      strokeLinecap={a['stroke-linecap'] as 'round' | undefined}
      strokeLinejoin={a['stroke-linejoin'] as 'round' | undefined}
      dangerouslySetInnerHTML={{ __html: s.corpo }}
    />
  )
}
