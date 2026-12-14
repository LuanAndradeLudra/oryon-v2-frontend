import { describe, expect, it } from 'vitest'
import type { Message } from '@/types'
import {
  ajustarPlano, detectarIntencao, escolherModelo, escolherReceita, escolherRespostas, interpretarCampanha,
  mascararNome, mascararTelefone, passoDoAjuste, proporHorario, proximoPasso, resumirPorRegras,
} from './regras'

const AGORA = Date.parse('2026-12-14T15:00:00Z') // segunda, 12:00 em Brasília

const msg = (direction: 'inbound' | 'outbound', body: string, minAtras: number, senderKind?: Message['senderKind']): Message => ({
  id: `${direction}-${minAtras}`, conversationId: 'c1', direction, type: 'text', status: 'delivered', body,
  senderKind: senderKind ?? (direction === 'inbound' ? 'client' : 'operator'), sentAt: new Date(AGORA - minAtras * 60_000).toISOString(),
} as Message)

const catalogo = {
  etiquetas: [{ id: 't1', name: 'Retorno' }, { id: 't2', name: 'VIP' }],
  etapas: [{ key: 'lead-novo', label: 'Lead novo' }],
}

describe('resumo e intenção por regras', () => {
  it('conta quem falou, acha a última fala e diz que o contato espera', () => {
    const r = resumirPorRegras([msg('outbound', 'Olá!', 30, 'ai'), msg('inbound', 'Quero marcar uma consulta', 10), msg('outbound', 'Claro', 20)], AGORA)
    expect(r).toMatchObject({ total: 3, doContato: 1, daEquipe: 1, daIA: 1, ultimoLado: 'contato', esperandoResposta: true })
    expect(r.frase).toContain('O contato está esperando resposta')
    expect(r.ultimasDoContato.map((f) => f.texto)).toEqual(['Quero marcar uma consulta'])
  })

  it('sem mensagens não inventa nada', () => {
    expect(resumirPorRegras([], AGORA).frase).toBe('Ainda não há mensagens nesta conversa.')
  })

  it('reconhece a intenção pelas palavras, sem acento, e diz quais', () => {
    expect(detectarIntencao(['Bom dia', 'Tem horário pra consulta amanhã?'])).toMatchObject({ intencao: 'agendar' })
    expect(detectarIntencao(['Quanto custa? Aceita convênio?']).intencao).toBe('preco')
    expect(detectarIntencao(['Preciso remarcar minha consulta']).intencao).toBe('remarcar')
    expect(detectarIntencao(['ok obrigado'])).toEqual({ intencao: 'nenhuma', palavras: [] })
  })

  it('o próximo passo segue a intenção e o estado da conversa', () => {
    expect(proximoPasso({ intencao: 'agendar', esperandoResposta: true, temDono: true, janelaFechada: false }).tipo).toBe('agendar')
    expect(proximoPasso({ intencao: 'humano', esperandoResposta: true, temDono: false, janelaFechada: false }).tipo).toBe('transferir')
    expect(proximoPasso({ intencao: 'duvida', esperandoResposta: false, temDono: true, janelaFechada: true }).titulo).toContain('modelo aprovado')
    expect(proximoPasso({ intencao: 'nenhuma', esperandoResposta: false, temDono: true, janelaFechada: false }).tipo).toBe('aguardar')
  })

  it('só sugere resposta pronta que combina com a intenção', () => {
    const respostas = [{ title: 'Endereço', body: 'Rua X' }, { title: 'Horários de consulta', body: 'Temos agenda…' }]
    expect(escolherRespostas(respostas, 'agendar').map((r) => r.title)).toEqual(['Horários de consulta'])
    expect(escolherRespostas(respostas, 'nenhuma')).toEqual([])
  })
})

describe('campanha por intenção', () => {
  it('casa o texto com as etiquetas e etapas reais e lê o quando', () => {
    const p = interpretarCampanha('Convidar quem tem a etiqueta retorno, amanhã às 9h', catalogo)
    expect(p.publico.etiquetas).toEqual([{ id: 't1', nome: 'Retorno' }])
    expect(p.publico.todos).toBe(false)
    expect(p.quando).toMatchObject({ pedido: 'amanha', hora: 9 })
  })

  it('sem filtro reconhecido o público é todos que aceitam mensagens', () => {
    expect(interpretarCampanha('mandar novidades', catalogo).publico.descricao).toBe('Todos os contatos que aceitam mensagens')
  })

  it('o ajuste mexe só no passo afetado', () => {
    const p = interpretarCampanha('Convidar a etiqueta Retorno amanhã', catalogo)
    expect(passoDoAjuste('sexta às 9h')).toBe('quando')
    expect(passoDoAjuste('outra mensagem')).toBe('mensagem')
    const q = ajustarPlano(p, 'sexta às 9h', catalogo)
    expect(q.passo).toBe('quando')
    expect(q.plano.publico).toBe(p.publico)
    expect(q.plano.quando).toMatchObject({ pedido: 'dia', dia: 5, hora: 9 })
    const r = ajustarPlano(p, 'também a etiqueta VIP', catalogo)
    expect(r.passo).toBe('publico')
    expect(r.plano.publico.etiquetas.map((e) => e.nome)).toEqual(['Retorno', 'VIP'])
    expect(r.plano.quando).toBe(p.quando)
  })

  it('o horário pedido numa janela sem disparo vai para o primeiro horário livre', () => {
    // Terça (dia 2) bloqueada até as 12:00; pedido: amanhã (terça) às 9h.
    const h = proporHorario({ pedido: 'amanha', hora: 9, descricao: '' }, [{ dia: 2, de: '00:00', ate: '12:00' }], AGORA)
    expect(h.conflito).toEqual({ dia: 2, de: '00:00', ate: '12:00' })
    expect(new Date(h.pedidoEm).toISOString()).toBe('2026-12-15T12:00:00.000Z') // 09:00 em Brasília
    expect(new Date(h.propostoEm).toISOString()).toBe('2026-12-15T15:00:00.000Z') // 12:00 em Brasília
  })

  it('escolhe o modelo aprovado que mais combina com o pedido', () => {
    const modelos = [{ name: 'promo_natal', body: 'Promoção' }, { name: 'lembrete_retorno', body: 'Está na hora do seu retorno' }]
    expect(escolherModelo(modelos, ['retorno'])?.name).toBe('lembrete_retorno')
    expect(escolherModelo([], ['x'])).toBeNull()
  })
})

describe('máscara e receitas', () => {
  it('mascara nome e telefone da amostra', () => {
    expect(mascararNome('Ana Maria Ferreira')).toBe('Ana F.')
    expect(mascararNome('')).toBe('Sem nome')
    expect(mascararTelefone('5521998765412')).toBe('+55 21 9••••-••12')
  })

  it('escolhe a receita do Início pelas palavras do pedido', () => {
    expect(escolherReceita('mostre o funil e os parados')).toBe('funil')
    expect(escolherReceita('Como está a fila agora?')).toBe('fila')
    expect(escolherReceita('onde a IA errou?')).toBe('ia')
    expect(escolherReceita('previsão do tempo')).toBeNull()
  })
})
