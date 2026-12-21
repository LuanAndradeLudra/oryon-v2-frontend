import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { emLinha, semCaminhoTecnico } from './markdown'
import { TextoRico } from './TextoRico'

/** O caminho interno do arquivo gerado não aparece na resposta: só o nome (o cartão do arquivo continua abrindo e baixando). */

describe('itálico', () => {
  it('*frase* vira itálico; conta com asterisco e negrito seguem como eram', () => {
    const { container } = render(<p>{emLinha('*Período: novembro* e 2 * 3 * 4, 2*3*4, **forte** e *sem fecho', 'k')}</p>)
    expect(container.innerHTML).toContain('<em>Período: novembro</em> e 2 * 3 * 4, 2*3*4, <strong')
    expect(container.textContent).toContain('*sem fecho')
  })
})

describe('semCaminhoTecnico', () => {
  it('o endereço interno de um objeto sai, e o texto do link fica', () => {
    expect(semCaminhoTecnico('[Ver a campanha](oryon://campanhas/9252f3b0-ca05) e [o site](https://x.com)')).toBe('Ver a campanha e [o site](https://x.com)')
  })
  it('troca o caminho pelo nome do arquivo', () => {
    expect(semCaminhoTecnico('Salvei em /mnt/session/outputs/relatorio-novembro.pdf para você.')).toBe('Salvei em relatorio-novembro.pdf para você.')
  })
  it('não leva a pontuação da frase nem o crase junto', () => {
    expect(semCaminhoTecnico('Pronto: `/mnt/session/outputs/pasta/plano.html`, veja.')).toBe('Pronto: `plano.html`, veja.')
    expect(semCaminhoTecnico('Gerei /mnt/session/outputs/a.pdf.')).toBe('Gerei a.pdf.')
  })
  it('a linha que só aponta a pasta sai inteira: o cartão do arquivo já mostra o nome (auditoria de UX, 17/12)', () => {
    expect(semCaminhoTecnico('Pronto.\nArquivo em `/mnt/session/outputs/`:\n- relatorio.pdf')).toBe('Pronto.\n- relatorio.pdf')
    expect(semCaminhoTecnico('Os arquivos estão em /mnt/session/outputs:\n\nVeja abaixo.')).toBe('\nVeja abaixo.')
    expect(semCaminhoTecnico('Salvei em /mnt/session/outputs/a.pdf.')).toBe('Salvei em a.pdf.')
    // No meio da frase, a frase fica; sai só a pasta.
    expect(semCaminhoTecnico('O relatório de novembro está pronto em /mnt/session/outputs/')).toBe('O relatório de novembro está pronto')
    expect(semCaminhoTecnico('Gerei o PDF na pasta `/mnt/session/outputs/`.')).toBe('Gerei o PDF.')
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
