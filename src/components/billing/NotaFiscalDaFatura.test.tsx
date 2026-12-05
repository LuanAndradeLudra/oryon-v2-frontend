// NFS-e na fatura do cliente (ORY-80): autorizada, em emissão e sem nota.
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NotaFiscalDaFatura } from './NotaFiscalDaFatura'

const renderNota = (nota: Parameters<typeof NotaFiscalDaFatura>[0]['nota']) =>
  render(<MemoryRouter><NotaFiscalDaFatura nota={nota} /></MemoryRouter>)

describe('NotaFiscalDaFatura', () => {
  it('autorizada: número, data e os links do PDF e do XML em outra aba', () => {
    renderNota({ status: 'authorized', number: '321', pdfUrl: 'https://asaas/nf.pdf', xmlUrl: 'https://asaas/nf.xml', issuedAt: '2026-11-18T15:00:00.000Z' })
    expect(screen.getByText('Nota fiscal nº 321')).toBeInTheDocument()
    expect(screen.getByText('Emitida em 18/11/2026')).toBeInTheDocument()
    const pdf = screen.getByRole('link', { name: /Baixar nota \(PDF\)/ })
    expect(pdf).toHaveAttribute('href', 'https://asaas/nf.pdf')
    expect(pdf).toHaveAttribute('target', '_blank')
    expect(pdf).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByRole('link', { name: /XML/ })).toHaveAttribute('href', 'https://asaas/nf.xml')
  })

  it('autorizada sem links ainda: só o número, sem botões', () => {
    renderNota({ status: 'authorized', number: '9', pdfUrl: null, xmlUrl: null, issuedAt: null })
    expect(screen.getByText('Nota fiscal nº 9')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['http:', 'http://asaas/nf.pdf'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['texto solto', 'nf.pdf'],
  ])('link %s não vira botão', (_label, ruim) => {
    renderNota({ status: 'authorized', number: '7', pdfUrl: ruim, xmlUrl: ruim, issuedAt: null })
    expect(screen.getByText('Nota fiscal nº 7')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('só o link https aparece quando o outro não é', () => {
    renderNota({ status: 'authorized', number: '8', pdfUrl: 'javascript:alert(1)', xmlUrl: 'https://asaas/nf.xml', issuedAt: null })
    expect(screen.queryByRole('link', { name: /Baixar nota \(PDF\)/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /XML/ })).toHaveAttribute('href', 'https://asaas/nf.xml')
  })

  it('em emissão: só o aviso', () => {
    renderNota({ status: 'processing', number: null, pdfUrl: null, xmlUrl: null, issuedAt: null })
    expect(screen.getByText(/Nota fiscal em emissão/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('sem nota: nada', () => {
    const { container } = renderNota(null)
    expect(container).toBeEmptyDOMElement()
    const { container: c2 } = renderNota(undefined)
    expect(c2).toBeEmptyDOMElement()
  })
})
