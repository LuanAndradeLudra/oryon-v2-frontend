import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CartaoDeArtefato } from './Artefatos'
import type { Artefato } from './leitorDeArtefatos'

/** Título cortado com reticências: o texto inteiro fica no `title` (passar o mouse ou tocar e segurar). */

describe('títulos cortados', () => {
  it('o cartão do artefato leva o título inteiro no title', () => {
    const titulo = 'Relatório de desempenho do funil de agendamentos de novembro por unidade e por canal'
    const a: Artefato = { chave: 'k', tipo: 'relatorio', titulo, descricao: null, indicadores: [], abrir: null, campos: {}, corpo: '', seq: 1 }
    render(<CartaoDeArtefato a={a} versao={1} aberto={false} aoAbrir={() => undefined} />)
    expect(screen.getByText(titulo).getAttribute('title')).toBe(titulo)
  })
})
