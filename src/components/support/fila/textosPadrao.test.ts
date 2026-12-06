import { describe, expect, it } from 'vitest'
import { CAUSAS } from './modeloDaFila'
import {
  DESFECHOS, ENCERRAMENTOS, MOTIVOS_DA_OCO, TEXTO_PADRAO_POR_CAUSA, TITULO_POR_CAUSA, desfechoDoLote, desfechoDuplicado, textoDoEncerramento,
} from './textosPadrao'

// ORY-134: espelho de support/dominio/textos-padrao.ts do backend — um texto por causa, universal.
describe('textos padrão do Resolver ▾', () => {
  it('um desfecho por causa, com o texto que a empresa vai ler', () => {
    expect(DESFECHOS.map((d) => d.causa).sort()).toEqual(Object.keys(CAUSAS).sort())
    for (const d of DESFECHOS) expect(d.texto).toBe(TEXTO_PADRAO_POR_CAUSA[d.causa!])
  })

  it('ORY-131 (C): "Orientação de uso" com o mesmo texto do backend e o título "Dúvida esclarecida"', () => {
    expect(CAUSAS.usage_guidance).toBe('Orientação de uso')
    expect(TITULO_POR_CAUSA.usage_guidance).toBe('Dúvida esclarecida')
    expect(TEXTO_PADRAO_POR_CAUSA.usage_guidance)
      .toBe('Era uma dúvida de uso e já está esclarecida. Se precisar de mais alguma orientação, é só responder por aqui.')
  })

  it('nada preso a um segmento', () => {
    const textos = [
      ...Object.values(TEXTO_PADRAO_POR_CAUSA), ...MOTIVOS_DA_OCO.map((m) => m.texto), ...ENCERRAMENTOS.map((m) => m.texto),
      textoDoEncerramento('duplicado', 'SUP-0012'),
    ]
    for (const t of textos) expect(t).not.toMatch(/cl[ií]nica|paciente|exame|consulta|m[eé]dic/i)
  })
})

// ORY-131 (A e B): espelho de textoDoEncerramento do backend (é ele quem grava).
describe('encerrar sem resposta', () => {
  it('engano, teste e spam, com o texto que a empresa lê', () => {
    expect(ENCERRAMENTOS.map((d) => [d.titulo, d.texto, d.encerrar])).toEqual([
      ['Aberto por engano', 'Encerrado pela Oryon: aberto por engano. Se não for o caso, é só reabrir.', { motivo: 'engano', duplicadoDe: null }],
      ['Chamado de teste', 'Encerrado pela Oryon: chamado de teste. Se não for o caso, é só reabrir.', { motivo: 'teste', duplicadoDe: null }],
      ['Sem relação com o suporte', 'Encerrado pela Oryon: mensagem sem relação com o suporte. Se não for o caso, é só reabrir.',
        { motivo: 'spam', duplicadoDe: null }],
    ])
    for (const d of ENCERRAMENTOS) expect(d).toMatchObject({ causa: null, oco: false })
  })

  it('duplicado: o principal no título e no texto', () => {
    const d = desfechoDuplicado({ id: 'p1', numero: 'SUP-0012' })
    expect(d).toMatchObject({
      titulo: 'Duplicado de SUP-0012', causa: null, oco: false, encerrar: { motivo: 'duplicado', duplicadoDe: { id: 'p1', numero: 'SUP-0012' } },
      texto: 'Encerrado pela Oryon: duplicado de SUP-0012. O acompanhamento segue no SUP-0012. Se não for o caso, é só reabrir.',
    })
  })

  it('o desfecho como a rota de lote recebe (E)', () => {
    expect(desfechoDoLote(DESFECHOS.find((d) => d.causa === 'usage_guidance')!)).toEqual({ tipo: 'resolver', causaRaiz: 'usage_guidance' })
    expect(desfechoDoLote(MOTIVOS_DA_OCO[3])).toEqual({ tipo: 'encerrar_ocorrencia', motivo: 'Falso positivo do sinal automático.' })
    expect(desfechoDoLote(ENCERRAMENTOS[2])).toEqual({ tipo: 'encerrar', motivo: 'spam' })
    expect(desfechoDoLote(desfechoDuplicado({ id: 'p1', numero: 'SUP-0012' }))).toEqual({ tipo: 'encerrar', motivo: 'duplicado', duplicadoDe: 'p1' })
  })
})
