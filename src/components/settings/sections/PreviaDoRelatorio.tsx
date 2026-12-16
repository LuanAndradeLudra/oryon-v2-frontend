import type { CSSProperties } from 'react'
import { textoNoBranco, textoSobre } from './contrasteDoRelatorio'
import { CORES_NEUTRAS, type CoresDaMarca, type EstiloDaMarca, type FonteDaMarca, type RodapeDaMarca } from '@/services/marcaDaEmpresa'

/**
 * Miniatura de uma página de relatório com o kit da marca (Frente 3 do contrato
 * MARCA-E-RELATORIOS). HTML e CSS puro, sem IA: cabeçalho com o logo, título na fonte,
 * uma tabela, um gráfico de barras nas cores e o rodapé com os dados de contato.
 * Segue o PDF: cabeçalho da tabela, zebra, barras e rodapé como ele. A página é sempre clara (é papel), em qualquer tema do app. Os números são de exemplo.
 */

const SERIFADAS: ReadonlySet<FonteDaMarca> = new Set(['Source Serif 4', 'Merriweather'])
const familia = (fonte: FonteDaMarca) => `"${fonte}", ${SERIFADAS.has(fonte) ? 'Georgia, serif' : 'system-ui, sans-serif'}`

const MESES: Array<[string, number]> = [['Ago', 312], ['Set', 348], ['Out', 365], ['Nov', 402]]
const LINHAS: Array<[string, string, string]> = [['Atendimentos', '402', '+10%'], ['Agendamentos', '187', '+6%'], ['Tempo de resposta', '3 min', '−1 min']]

function linhaDoRodape(rodape: RodapeDaMarca | null): string {
  const r = rodape ?? {}
  return [r.endereco, r.telefone, r.email, r.site, r.instagram].map((x) => x?.trim()).filter(Boolean).join(' · ')
}

export function PreviaDoRelatorio({ cores, fonte, estilo, rodape, logoUrl }: {
  cores: CoresDaMarca | null
  fonte: FonteDaMarca
  estilo: EstiloDaMarca
  /** O rodapé que o Copiloto usa: o do kit por cima do Perfil da empresa (`combinarRodape`). */
  rodape: RodapeDaMarca | null
  logoUrl: string | null
}) {
  const c = cores ?? CORES_NEUTRAS
  const moderno = estilo === 'moderno'
  const classico = estilo === 'classico'
  const contato = linhaDoRodape(rodape)
  const maior = Math.max(...MESES.map(([, v]) => v))

  const logo = logoUrl
    ? <img src={logoUrl} alt="Logo da empresa" style={{ height: 22, maxWidth: 90, objectFit: 'contain' }} />
    : <span style={{ display: 'inline-flex', alignItems: 'center', height: 22, padding: '0 8px', border: '1px dashed #9CA3AF', borderRadius: 3, fontSize: 9, color: '#6B7280' }}>Seu logo</span>

  // Moderno: faixa fina na primária no topo; os outros só a linha de baixo.
  const cabecalho: CSSProperties = {
    padding: '12px 16px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    ...(moderno ? { borderTop: `4px solid ${c.primaria}` } : { borderBottom: `1px solid ${c.secundaria}` }),
  }
  const textoDaTabela = moderno ? textoSobre(c.primaria) : textoNoBranco(c.primaria)
  const cabecalhoDaTabela: CSSProperties = moderno
    ? { background: c.primaria, color: textoDaTabela }
    : { color: textoDaTabela, borderBottom: `1px solid ${c.primaria}`, ...(classico ? { borderTop: `1px solid ${c.primaria}` } : {}) }
  // Sem kit, as barras não marcadas ficam no cinza neutro; com kit, na primária.
  const corDasBarras = cores ? c.primaria : '#9CA3AF'

  return (
    <div
      data-testid="previa-do-relatorio"
      aria-label="Prévia de uma página de relatório com a sua identidade visual"
      role="img"
      style={{ background: '#FFFFFF', color: '#1F2937', fontFamily: familia(fonte), borderRadius: moderno ? 8 : 2, boxShadow: '0 1px 3px rgba(0,0,0,.18)', border: '1px solid #E5E7EB', width: '100%', maxWidth: 360, overflow: 'hidden' }}
    >
      <div style={cabecalho}>
        {logo}
        <span style={{ fontSize: 9, color: '#6B7280' }}>Relatório mensal</span>
      </div>

      <div style={{ padding: '14px 16px 12px', display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
        <div>
          <p data-testid="previa-titulo" style={{ margin: 0, fontSize: 15, fontWeight: 600, color: c.primaria, lineHeight: 1.25 }}>Relatório de atendimento</p>
          <p style={{ margin: '2px 0 0', fontSize: 9, color: '#6B7280' }}>Novembro de 2026 · exemplo</p>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9, textAlign: 'left' }}>
          <thead>
            <tr data-testid="previa-cabecalho-da-tabela" style={cabecalhoDaTabela}>
              <th style={{ padding: '4px 6px', fontWeight: 600 }}>Indicador</th>
              <th style={{ padding: '4px 6px', fontWeight: 600, textAlign: 'right' }}>Nov</th>
              <th style={{ padding: '4px 6px', fontWeight: 600, textAlign: 'right' }}>vs. out</th>
            </tr>
          </thead>
          <tbody>
            {LINHAS.map(([rotulo, valor, variacao], i) => (
              <tr key={rotulo} data-testid="previa-linha" style={!classico && i % 2 === 1 ? { background: '#F9FAFB' } : undefined}>
                <td style={{ padding: '4px 6px' }}>{rotulo}</td>
                <td style={{ padding: '4px 6px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{valor}</td>
                <td style={{ padding: '4px 6px', textAlign: 'right', color: '#6B7280' }}>{variacao}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div>
          <p style={{ margin: '0 0 6px', fontSize: 9, color: '#6B7280' }}>Atendimentos por mês</p>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 64, borderBottom: '1px solid #E5E7EB' }}>
            {MESES.map(([mes, v], i) => {
              const atual = i === MESES.length - 1
              return (
                <div key={mes} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                  <span style={{ fontSize: 8, color: '#374151' }}>{v}</span>
                  <div
                    data-testid={atual ? 'previa-barra-destaque' : 'previa-barra'}
                    style={{ width: 22, height: Math.round((v / maior) * 44), background: atual ? c.destaque : corDasBarras }}
                  />
                </div>
              )
            })}
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 2 }}>
            {MESES.map(([mes]) => <span key={mes} style={{ width: 22, textAlign: 'center', fontSize: 8, color: '#6B7280' }}>{mes}</span>)}
          </div>
        </div>
      </div>

      <div data-testid="previa-rodape" style={{ padding: '8px 16px', borderTop: '1px solid #E5E7EB', fontSize: 8, color: '#6B7280', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span>Novembro de 2026 · Atendimentos da Oryon</span>
          <span>Página 1</span>
        </div>
        <span data-testid="previa-rodape-contato">
          {contato ? `Sua empresa · ${contato}` : 'Sem dados de contato: o rodapé sai só com o período e a fonte dos números.'}
        </span>
      </div>
    </div>
  )
}
