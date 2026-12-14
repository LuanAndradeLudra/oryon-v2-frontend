import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CampanhaMontada } from './CampanhaMontada'
import type { BlocoDoPainel, CampanhaCarregada } from './dados'
import { PainelMontado, ordemDeLeitura } from './PainelMontado'
import { variacaoVsAnterior } from './variacao'

const blocos: BlocoDoPainel[] = [
  {
    id: 'tabela', grupo: 'agenda', faixa: 'lista', titulo: 'Parados', estado: 'zero', motivo: 'Nenhum negócio parado.', frase: 'Nenhum negócio parado.', fonte: 'Funil', passo: 'x',
  },
  {
    id: 'conversas', grupo: 'atendimento', faixa: 'numero', titulo: 'Conversas novas', estado: 'ok', frase: 'Subiu.', fonte: 'Conversas', passo: 'x',
    conteudo: { tipo: 'numero', valor: 112, anterior: 100, formato: 'numero', variacao: variacaoVsAnterior(112, 100, 'numero', 'maior_melhor') },
  },
  {
    id: 'linha', grupo: 'agenda', faixa: 'grafico', titulo: 'Agendamentos por dia', estado: 'sem_dado', motivo: 'Não há série diária de agendamentos.', frase: 'Não há série diária de agendamentos.', fonte: 'Agenda', passo: 'x',
  },
  {
    id: 'creditos', grupo: 'ia', faixa: 'numero', titulo: 'Créditos de IA usados', estado: 'sem_permissao', motivo: 'Só a gestão da empresa vê o consumo de créditos.', frase: '', fonte: 'Consumo', passo: 'x',
  },
]

describe('painel montado', () => {
  const props = {
    direcao: 'a' as const, blocos, colunas: 12, ordem: ['conversas', 'linha', 'tabela', 'creditos'], emPlanejamento: false,
    selecionado: null, aoSelecionar: vi.fn(), aoVerMontar: vi.fn(), avisoVisual: vi.fn(),
  }

  it('a ordem de leitura segue grupo e faixa, não a ordem do pedido', () => {
    expect(ordemDeLeitura(blocos, 12).map((b) => b.id)).toEqual(['conversas', 'linha', 'tabela', 'creditos'])
  })

  it('pronto: número com variação e os três estados distintos, cada um com o motivo', () => {
    render(<PainelMontado {...props} estado={{ fase: 'fim', concluidos: 6 }} />)
    expect(screen.getByText('112')).toBeTruthy()
    expect(screen.getByText(/\+12%/)).toBeTruthy()
    expect(screen.getAllByText('Não há série diária de agendamentos.')).toHaveLength(1)
    expect(screen.getByText('Só a gestão da empresa vê o consumo de créditos.')).toBeTruthy()
    expect(screen.getByText('Nenhum negócio parado.')).toBeTruthy()
  })

  it('na reprodução, a planta mostra todos os blocos em contorno e só o da vez com esqueleto', () => {
    const { container } = render(<PainelMontado {...props} estado={{ fase: 'tocando', concluidos: 1 }} />)
    const situacoes = [...container.querySelectorAll('.dv-grupo .dv-bloco')].map((b) => b.getAttribute('data-situacao'))
    expect(situacoes).toEqual(['atual', 'futuro', 'futuro', 'futuro'])
    expect(screen.queryByText('112')).toBeNull()
  })

  it('selecionar um bloco pelo botão (teclado) avisa quem vai como contexto', () => {
    const aoSelecionar = vi.fn()
    render(<PainelMontado {...props} aoSelecionar={aoSelecionar} estado={{ fase: 'fim', concluidos: 6 }} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Usar como contexto' })[0])
    expect(aoSelecionar).toHaveBeenCalledWith('conversas')
  })
})

describe('campanha montada', () => {
  const c: CampanhaCarregada = {
    pedido: 'Campanha para quem não conversa há 180 dias.', dias: 180, base: 400, publico: 97, publicoNoTeto: false,
    amostra: [{ id: '1', nome: 'Luiz F.', telefone: '+55 21 9••••-••12', ultimo: 'há 200 dias' }],
    modelo: { nome: 'retorno', categoria: 'Marketing', corpo: 'Oi {{1}}, sentimos sua falta!', botoes: ['Quero voltar'], primeiroNome: 'Luiz' },
    modelosAprovados: 3,
    quando: { pedido: 'ter., 16/12, 09:00', proposto: 'ter., 16/12, 10:00', conflito: 'Terça, 08:00 às 10:00', regras: 1 },
    previsao: null,
    nome: 'Reativação 180 dias',
  }

  it('pronta: amostra mascarada, mensagem com o primeiro nome, custo sem dado e agendar só avisa (não grava)', () => {
    const avisoVisual = vi.fn()
    render(<CampanhaMontada direcao="b" c={c} estado={{ fase: 'fim', concluidos: 6 }} assumiu={false} avisoVisual={avisoVisual} />)
    expect(screen.getByText('Luiz F.')).toBeTruthy()
    expect(screen.getByText('Oi Luiz, sentimos sua falta!')).toBeTruthy()
    expect(screen.getByText(/preço por conversa da Meta não está ligado/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Agendar campanha' }))
    expect(avisoVisual).toHaveBeenCalledWith(expect.stringContaining('nada é criado nem enviado'))
  })

  it('na reprodução, as seções seguintes ficam em contorno e o agendar fica fechado', () => {
    const { container } = render(<CampanhaMontada direcao="c" c={c} estado={{ fase: 'tocando', concluidos: 2 }} assumiu={false} avisoVisual={vi.fn()} />)
    expect([...container.querySelectorAll('.dv-secao')].map((s) => s.getAttribute('data-situacao')))
      .toEqual(['feito', 'feito', 'atual', 'futuro', 'futuro', 'futuro'])
    expect(screen.queryByRole('button', { name: 'Agendar campanha' })).toBeNull()
  })
})
