import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ProvedorDeAprovacao } from './AprovacaoDaPrevia'
import { BlocoGerado } from './BlocoGerado'
import { Horarios, Metrica, ProximoPasso, Publico } from './catalogo'
import { CHAVE_DOS_FIXADOS, lerFixados } from './fixados'
import type { Bloco } from './tipos'

const bloco: Bloco = { id: 'b', tipo: 'metrica', titulo: 'O mês até agora', dados: { consulta: 'metricas.mes' } }
const comRotas = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('BlocoGerado: estados e proveniência', () => {
  it('carregando = esqueleto ocupado, sem texto inventado', () => {
    const { container } = comRotas(<BlocoGerado bloco={bloco} />)
    expect(container.querySelector('section')?.getAttribute('aria-busy')).toBe('true')
    expect(container.textContent).toBe('O mês até agora')
  })

  it('ok mostra a fonte, a hora de Brasília e o selo Conferido', () => {
    comRotas(<BlocoGerado bloco={bloco} estado={{ estado: 'ok', props: { itens: [{ rotulo: 'Resolvidas no mês', valor: 120 }] }, proveniencia: { fonte: 'GET /home/stats?range=month', lidoEm: Date.parse('2026-12-14T17:05:00Z'), conferido: true } }} />)
    expect(screen.getByText('GET /home/stats?range=month')).toBeInTheDocument()
    expect(screen.getByText('lido às 14:05')).toBeInTheDocument()
    expect(screen.getByText('Conferido')).toBeInTheDocument()
  })

  it('dado por regra não ganha o selo', () => {
    comRotas(<BlocoGerado bloco={bloco} estado={{ estado: 'ok', props: { itens: [] }, proveniencia: { fonte: 'regras', lidoEm: 0, conferido: false } }} />)
    expect(screen.queryByText('Conferido')).toBeNull()
  })

  it('sem permissão e erro com "Tentar de novo"', () => {
    const tentar = vi.fn()
    const { rerender } = comRotas(<BlocoGerado bloco={bloco} estado={{ estado: 'sem_permissao' }} />)
    expect(screen.getByText('Seu papel não permite ver este dado.')).toBeInTheDocument()
    rerender(<MemoryRouter><BlocoGerado bloco={bloco} estado={{ estado: 'erro', mensagem: 'Não foi possível ler este dado agora.' }} onRecarregar={tentar} /></MemoryRouter>)
    fireEvent.click(screen.getByText('Tentar de novo'))
    expect(tentar).toHaveBeenCalled()
  })
})

describe('componentes do catálogo', () => {
  it('Métrica sem fonte diz "[sem dado nesta prévia]" em vez de zero', () => {
    comRotas(<Metrica itens={[{ rotulo: 'Custo estimado', valor: null, detalhe: 'preço por conversa da Meta não ligado' }]} />)
    expect(screen.getByText('[sem dado nesta prévia]')).toBeInTheDocument()
    expect(screen.queryByText('0')).toBeNull()
  })

  it('Público mostra a contagem e só a amostra mascarada', () => {
    render(<Publico total={312} descricao="Contatos com a etiqueta “Retorno”" amostra={[{ nome: 'Ana F.', telefone: '+55 21 9••••-••12', etapa: 'Lead novo' }]} />)
    expect(screen.getByText('312')).toBeInTheDocument()
    expect(screen.getByText('Ana F.')).toBeInTheDocument()
    expect(screen.getByText('Amostra (mascarada)')).toBeInTheDocument()
  })

  it('Horários livres diz com clareza que a agenda não está ligada', () => {
    render(<Horarios ligada={false} profissionais={['Dra. Ana · Pediatria']} />)
    expect(screen.getByText('Agenda não ligada nesta prévia')).toBeInTheDocument()
  })

  it('a ação abre o cartão de aprovação e nada é enviado', () => {
    render(
      <ProvedorDeAprovacao>
        <ProximoPasso titulo="Preparar agendamento" porque="As últimas mensagens falam de horário." acao={{ id: 'ag', rotulo: 'Preparar agendamento', principal: true, ferramenta: 'preparar_agendamento', resumo: 'Preparar o agendamento de Ana.' }} />
      </ProvedorDeAprovacao>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Preparar agendamento' }))
    expect(screen.getByText('Prévia: nada foi enviado.')).toBeInTheDocument()
    expect(screen.getByText('Preparar o agendamento de Ana.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }))
    expect(screen.getByText('Aprovado na prévia. Nada foi enviado nem gravado.')).toBeInTheDocument()
  })
})

describe('fixados', () => {
  it('lê só specs válidas do armazenamento (catálogo fechado)', () => {
    localStorage.setItem(CHAVE_DOS_FIXADOS, JSON.stringify([
      { id: 'a', tipo: 'metrica', titulo: 'Fila', dados: { consulta: 'fila.agora' } },
      { id: 'b', tipo: 'script', titulo: 'X', dados: { consulta: 'fila.agora' } },
      'lixo',
    ]))
    expect(lerFixados().map((b) => b.id)).toEqual(['a'])
  })
})
