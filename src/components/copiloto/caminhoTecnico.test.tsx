import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { semCaminhoTecnico } from './markdown'
import { TextoRico } from './TextoRico'

/** O caminho interno do arquivo gerado não aparece na resposta: só o nome (o cartão do arquivo continua abrindo e baixando). */

describe('semCaminhoTecnico', () => {
  it('troca o caminho pelo nome do arquivo', () => {
    expect(semCaminhoTecnico('Salvei em /mnt/session/outputs/relatorio-novembro.pdf para você.')).toBe('Salvei em relatorio-novembro.pdf para você.')
  })
  it('não leva a pontuação da frase nem o crase junto', () => {
    expect(semCaminhoTecnico('Pronto: `/mnt/session/outputs/pasta/plano.html`, veja.')).toBe('Pronto: `plano.html`, veja.')
    expect(semCaminhoTecnico('Gerei /mnt/session/outputs/a.pdf.')).toBe('Gerei a.pdf.')
  })
  it('deixa em paz o texto sem esse caminho', () => {
    expect(semCaminhoTecnico('Veja /mnt/outro/a.pdf e o resumo.')).toBe('Veja /mnt/outro/a.pdf e o resumo.')
  })
})

describe('TextoRico', () => {
  it('mostra só o nome do arquivo na resposta', () => {
    render(<TextoRico texto={'O relatório está em **/mnt/session/outputs/vendas.pdf** e em /mnt/session/outputs/x/vendas.xlsx'} />)
    expect(document.body.textContent).not.toContain('/mnt/session')
    expect(screen.getByText('vendas.pdf')).toBeTruthy()
    expect(document.body.textContent).toContain('e em vendas.xlsx')
  })
})
