import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PreviaDoRelatorio } from './PreviaDoRelatorio'
import type { EstiloDaMarca } from '@/services/marcaDaEmpresa'

const CORES = { primaria: '#1E3A8A', secundaria: '#94A3B8', destaque: '#DC2626' }

const desenhar = (estilo: EstiloDaMarca, cores: typeof CORES | null = CORES) =>
  render(<PreviaDoRelatorio cores={cores} fonte="Inter" estilo={estilo} rodape={{ telefone: '(24) 2242-0000' }} logoUrl={null} />)

describe('PreviaDoRelatorio · igual ao PDF', () => {
  it('Moderno: cabeçalho da tabela na primária com texto de contraste e faixa fina no topo', () => {
    desenhar('moderno')
    const cab = screen.getByTestId('previa-cabecalho-da-tabela')
    expect(cab.style.backgroundColor).toBe('rgb(30, 58, 138)')
    expect(cab.style.color).toBe('rgb(255, 255, 255)')
    expect(screen.getAllByTestId('previa-linha')[1].style.backgroundColor).toBe('rgb(249, 250, 251)')
  })

  it('Moderno com primária clara usa o texto escuro', () => {
    desenhar('moderno', { ...CORES, primaria: '#FDE047' })
    expect(screen.getByTestId('previa-cabecalho-da-tabela').style.color).toBe('rgb(17, 24, 39)')
  })

  it('Sóbrio: texto na primária, linha de 1 px embaixo e zebra', () => {
    desenhar('sobrio')
    const cab = screen.getByTestId('previa-cabecalho-da-tabela')
    expect(cab.style.color).toBe('rgb(30, 58, 138)')
    expect(cab.style.borderBottom).toBe('1px solid rgb(30, 58, 138)')
    expect(screen.getAllByTestId('previa-linha')[1].style.backgroundColor).toBe('rgb(249, 250, 251)')
  })

  it('Sóbrio com primária clara cai para #111827', () => {
    desenhar('sobrio', { ...CORES, primaria: '#FDE047' })
    expect(screen.getByTestId('previa-cabecalho-da-tabela').style.color).toBe('rgb(17, 24, 39)')
  })

  it('Clássico: filete acima e abaixo, sem zebra e tudo à esquerda', () => {
    desenhar('classico')
    const cab = screen.getByTestId('previa-cabecalho-da-tabela')
    expect(cab.style.borderTop).toBe('1px solid rgb(30, 58, 138)')
    expect(cab.style.borderBottom).toBe('1px solid rgb(30, 58, 138)')
    screen.getAllByTestId('previa-linha').forEach((l) => expect(l.style.backgroundColor).toBe(''))
    expect(screen.getByTestId('previa-titulo').parentElement?.parentElement?.style.textAlign).toBe('left')
  })

  it('barras: só a marcada em destaque, as outras na primária, cantos retos', () => {
    desenhar('moderno')
    expect(screen.getByTestId('previa-barra-destaque').style.backgroundColor).toBe('rgb(220, 38, 38)')
    screen.getAllByTestId('previa-barra').forEach((b) => {
      expect(b.style.backgroundColor).toBe('rgb(30, 58, 138)')
      expect(b.style.borderRadius).toBe('')
    })
  })

  it('sem kit: marcada #0F766E e as outras #9CA3AF', () => {
    desenhar('sobrio', null)
    expect(screen.getByTestId('previa-barra-destaque').style.backgroundColor).toBe('rgb(15, 118, 110)')
    screen.getAllByTestId('previa-barra').forEach((b) => expect(b.style.backgroundColor).toBe('rgb(156, 163, 175)'))
  })

  it('rodapé: linha #E5E7EB, período e fonte, página e conta com contato em #6B7280', () => {
    desenhar('sobrio')
    const rodape = screen.getByTestId('previa-rodape')
    expect(rodape.style.borderTop).toBe('1px solid rgb(229, 231, 235)')
    expect(rodape.style.color).toBe('rgb(107, 114, 128)')
    expect(rodape.textContent).toContain('Novembro de 2026 · ')
    expect(rodape.textContent).toContain('Página 1')
    expect(screen.getByTestId('previa-rodape-contato').textContent).toBe('Sua empresa · (24) 2242-0000')
  })
})
