import { describe, expect, it } from 'vitest'
import { CAUSAS } from './modeloDaFila'
import { DESFECHOS, MOTIVOS_DA_OCO, TEXTO_PADRAO_POR_CAUSA } from './textosPadrao'

// ORY-134: espelho de support/dominio/textos-padrao.ts do backend — um texto por causa, universal.
describe('textos padrão do Resolver ▾', () => {
  it('um desfecho por causa, com o texto que a empresa vai ler', () => {
    expect(DESFECHOS.map((d) => d.causa).sort()).toEqual(Object.keys(CAUSAS).sort())
    for (const d of DESFECHOS) expect(d.texto).toBe(TEXTO_PADRAO_POR_CAUSA[d.causa!])
  })

  it('nada preso a um segmento', () => {
    for (const t of [...Object.values(TEXTO_PADRAO_POR_CAUSA), ...MOTIVOS_DA_OCO.map((m) => m.texto)]) {
      expect(t).not.toMatch(/cl[ií]nica|paciente|exame|consulta|m[eé]dic/i)
    }
  })
})
