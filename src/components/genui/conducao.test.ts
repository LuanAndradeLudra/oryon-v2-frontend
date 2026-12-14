import { describe, expect, it } from 'vitest'
import { interpretarCampanhaConduzida, paraCampoDeDataHora, type CatalogoDaCampanha } from './conducao'

// Segunda, 14/12/2026, 12:00 em Brasília.
const AGORA = Date.parse('2026-12-14T15:00:00Z')
const CATALOGO: CatalogoDaCampanha = {
  modelos: [
    { id: 't1', name: 'promo_natal', body: 'Promoção de Natal para você!', updatedAt: '2026-12-10' },
    { id: 't2', name: 'lembrete_retorno', body: 'Olá {{1}}, faz tempo que não te vemos. Que tal marcar seu retorno?', bodyVariables: ['nome'], updatedAt: '2026-11-01' },
  ],
  etiquetas: [{ id: 'e1', name: 'VIP' }],
  etapas: [{ key: 'lead', label: 'Lead' }],
  janelas: [],
}

const campos = (ops: Array<{ campo: string; valor: unknown }>) => ops.map((o) => (o.campo === 'passo' ? `passo ${String(o.valor)}` : o.campo))

describe('campanha conduzida: o pedido vira o preenchimento do assistente', () => {
  it('“quem não volta há 6 meses, terça de manhã”: preenche tudo e para na Revisão, dizendo o filtro que usou', () => {
    const { conducao } = interpretarCampanhaConduzida('Campanha para quem não volta há 6 meses, terça de manhã', CATALOGO, AGORA, () => 'c1')
    expect(conducao).not.toBeNull()
    const ops = conducao!.operacoes
    expect(campos(ops)).toEqual(['nome', 'modelo', 'passo 2', 'publico', 'passo 3', 'variaveis', 'passo 4', 'agendamento', 'passo 5'])
    expect(ops[0].valor).toBe('Retorno · sem voltar há 6 meses · 15/12')
    expect(ops[1].valor).toEqual({ id: 't2', nome: 'lembrete_retorno' })
    expect(ops[3].valor).toEqual({ tipo: 'filter', optIn: true, comConversa: true })
    expect(ops[5].valor).toEqual([{ posicao: 1, campoDoContato: 'displayName' }])
    // A próxima terça às 09:00 de Brasília, no formato do campo do assistente (hora local).
    expect(ops[7].valor).toEqual({ quando: paraCampoDeDataHora(Date.parse('2026-12-15T12:00:00Z')) })
    expect(conducao!.fim).toContain('Nada foi enviado nem agendado')
    expect(conducao!.fim).toContain('não tem filtro por “sem voltar há 6 meses”')
  })

  it('etiqueta real citada vira o público "Por tags"', () => {
    const { conducao } = interpretarCampanhaConduzida('Campanha para os VIP amanhã às 10h', CATALOGO, AGORA)
    const publico = conducao!.operacoes.find((o) => o.campo === 'publico')
    expect(publico?.valor).toEqual({ tipo: 'tag', tagIds: ['e1'] })
  })

  it('o horário pedido numa janela sem disparo vai para o primeiro horário livre, e ele diz isso', () => {
    const { conducao } = interpretarCampanhaConduzida('Campanha para quem não volta, terça de manhã', { ...CATALOGO, janelas: [{ dia: 2, de: '00:00', ate: '12:00' }] }, AGORA)
    const ag = conducao!.operacoes.find((o) => o.campo === 'agendamento')!
    expect(ag.valor).toEqual({ quando: paraCampoDeDataHora(Date.parse('2026-12-15T15:00:00Z')) })
    expect(ag.narracao).toContain('janela sem disparo')
  })

  it('variável que não tem de onde vir: para nas variáveis e pede para a pessoa escolher', () => {
    const modelos = [{ id: 't3', name: 'aviso_retorno', body: 'Seu retorno é em {{1}}', bodyVariables: ['data'] }]
    const { conducao } = interpretarCampanhaConduzida('Campanha de retorno terça 9h', { ...CATALOGO, modelos }, AGORA)
    expect(campos(conducao!.operacoes).slice(-2)).toEqual(['passo 3', 'variaveis'])
    expect(conducao!.fim).toContain('{{1}} “data” precisa de um valor')
  })

  it('sem dizer quando: para no agendamento, sem escolher pela pessoa', () => {
    const { conducao } = interpretarCampanhaConduzida('Campanha para quem nunca conversou', CATALOGO, AGORA)
    expect(campos(conducao!.operacoes).at(-1)).toBe('passo 4')
    expect(conducao!.fim).toContain('Você não disse quando')
  })

  it('sem modelo aprovado: só dá nome e diz o que falta', () => {
    const { conducao, resposta } = interpretarCampanhaConduzida('Campanha para quem não volta', { ...CATALOGO, modelos: [] }, AGORA)
    expect(campos(conducao!.operacoes)).toEqual(['nome'])
    expect(resposta).toContain('Falta um modelo aprovado')
  })
})
