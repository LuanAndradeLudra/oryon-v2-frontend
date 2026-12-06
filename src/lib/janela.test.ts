import { describe, it, expect, beforeEach } from 'vitest'
import {
  avisoDoComposer, dataHora, duracaoCurta, estadoDaJanela, fraseDaOrigem, janelaDaConversa, janelaLegada, janelaMaisRecente, linhaDaNovaConversa, linhaDoPerfil,
  rodapeDoComposer, sincronizarRelogio, textosDaJanela, zerarRelogio, FECHANDO_MS, JANELA_MS,
} from './janela'
import type { JanelaDaConversa } from '@/types'

// Datas no fuso LOCAL (como a tela mostra), para o teste não depender da máquina.
const AGORA = new Date(2026, 9, 26, 12, 31, 40).getTime()
const H = 3_600_000
const iso = (ms: number) => new Date(ms).toISOString()

const janela = (over: Partial<JanelaDaConversa> = {}): JanelaDaConversa => ({
  estado: 'aberta', motivo: null, fechaEm: iso(AGORA + 5 * H), ultimaEntradaEm: iso(AGORA - 19 * H),
  templateAguardandoDesde: null, calculadaEm: iso(AGORA), ...over,
})

beforeEach(() => zerarRelogio())

describe('estadoDaJanela — a tela só conta o tempo até fechaEm', () => {
  it('aberta: mostra o que falta', () => {
    const t = estadoDaJanela(janela(), AGORA)
    expect(t.estado).toBe('aberta')
    expect(t.restanteMs).toBe(5 * H)
  })

  it('o tempo anda: aberta vira fechando (2 h) e depois fechada, sem esperar o servidor', () => {
    const j = janela()
    expect(estadoDaJanela(j, AGORA + 3 * H).estado).toBe('fechando')
    expect(estadoDaJanela(j, AGORA + 5 * H - FECHANDO_MS - 1).estado).toBe('aberta')
    expect(estadoDaJanela(j, AGORA + 5 * H)).toMatchObject({ estado: 'fechada', motivo: 'passou_24h', restanteMs: 0 })
  })

  it('fechada pelo servidor vale mesmo com fechaEm no futuro (recusa da Meta)', () => {
    expect(estadoDaJanela(janela({ estado: 'fechada', motivo: 'recusada_pela_meta' }), AGORA))
      .toMatchObject({ estado: 'fechada', motivo: 'recusada_pela_meta' })
  })

  it('Petrópolis: fechada com template depois da última entrada → aguardando o contato', () => {
    const t = estadoDaJanela(janela({
      estado: 'fechada', motivo: 'passou_24h', fechaEm: iso(AGORA - 28.5 * H), ultimaEntradaEm: iso(AGORA - 52.5 * H),
      templateAguardandoDesde: iso(AGORA - 14_000),
    }), AGORA)
    expect(t.estado).toBe('aguardando')
    expect(t.templateEnviadoEm?.getTime()).toBe(AGORA - 14_000)
  })

  it('relógio do computador 10 min atrasado: a conta usa o relógio do servidor', () => {
    const atrasado = AGORA - 10 * 60_000
    const j = janela({ fechaEm: iso(AGORA + 5 * 60_000), calculadaEm: iso(AGORA) })
    sincronizarRelogio(j, atrasado)
    // Pelo relógio do computador faltariam 15 min; pelo servidor, 5.
    expect(estadoDaJanela(j, atrasado).restanteMs).toBe(5 * 60_000)
  })

  it('sem `janela` (backend antigo) devolve null; janelaLegada usa o que falta pela regra antiga', () => {
    expect(janelaDaConversa({})).toBeNull()
    expect(janelaLegada(0)).toMatchObject({ estado: 'fechada' })
    expect(janelaLegada(FECHANDO_MS)).toMatchObject({ estado: 'fechando' })
    expect(janelaLegada(JANELA_MS)).toMatchObject({ estado: 'aberta' })
  })
})

describe('textos (PLANO §3)', () => {
  it('dataHora: hoje, amanhã ou a data', () => {
    expect(dataHora(new Date(2026, 9, 26, 14, 32), AGORA)).toEqual({ texto: 'hoje às 14:32', relativo: true })
    expect(dataHora(new Date(2026, 9, 27, 9, 10), AGORA)).toEqual({ texto: 'amanhã às 09:10', relativo: true })
    expect(dataHora(new Date(2026, 9, 24, 7, 59), AGORA)).toEqual({ texto: '24/10 às 07:59', relativo: false })
  })

  it('duracaoCurta: horas inteiras ou minutos', () => {
    expect(duracaoCurta(5 * H + 59 * 60_000)).toBe('5 h')
    expect(duracaoCurta(40 * 60_000)).toBe('40 min')
    expect(duracaoCurta(10_000)).toBe('1 min')
  })

  it('composer aberto e fechando', () => {
    const aberta = estadoDaJanela(janela({ fechaEm: iso(new Date(2026, 9, 26, 17, 31, 40).getTime()) }), AGORA)
    expect(rodapeDoComposer(aberta, AGORA)).toEqual({
      rodape: 'Janela de 24 h aberta · fecha em 5 h', dica: 'Texto livre liberado até hoje às 17:31.', faixa: null,
    })
    const fechando = estadoDaJanela(janela({ fechaEm: iso(new Date(2026, 9, 26, 13, 11, 40).getTime()) }), AGORA)
    expect(rodapeDoComposer(fechando, AGORA)).toEqual({
      rodape: 'Janela fecha em 40 min',
      dica: 'Fecha hoje às 13:11. Depois, só template.',
      faixa: 'A janela fecha em 40 min (hoje às 13:11). Depois, só template até o contato responder.',
    })
  })

  it('composer fechado: passou 24 h, nunca escreveu, recusada e aguardando', () => {
    const ultima = new Date(2026, 9, 24, 7, 59).getTime()
    expect(avisoDoComposer(estadoDaJanela(janela({ estado: 'fechada', motivo: 'passou_24h', ultimaEntradaEm: iso(ultima) }), AGORA), AGORA))
      .toEqual({
        titulo: 'Janela de 24 h fechada',
        texto: 'A última mensagem do contato foi em 24/10 às 07:59. Agora o WhatsApp só aceita template.',
        botao: 'Enviar template', botaoSecundario: false,
      })
    expect(avisoDoComposer(estadoDaJanela(janela({ estado: 'fechada', motivo: 'sem_entrada', ultimaEntradaEm: null, fechaEm: null }), AGORA), AGORA))
      .toMatchObject({ titulo: 'O contato ainda não escreveu', texto: 'Para começar, envie um template. O texto livre libera quando ele responder.' })
    expect(avisoDoComposer(estadoDaJanela(janela({ estado: 'fechada', motivo: 'recusada_pela_meta' }), AGORA), AGORA).texto)
      .toBe('O WhatsApp recusou a última mensagem porque a janela já tinha fechado. Envie um template.')
    const enviado = new Date(2026, 9, 26, 12, 31).getTime()
    expect(avisoDoComposer(estadoDaJanela(janela({ estado: 'fechada', motivo: 'passou_24h', templateAguardandoDesde: iso(enviado) }), AGORA), AGORA))
      .toEqual({
        titulo: 'Template enviado · aguardando o contato',
        texto: 'Template enviado hoje às 12:31. O texto livre volta quando o contato responder.',
        botao: 'Enviar outro template', botaoSecundario: true,
      })
  })

  it('aguardando há dias mostra a data (D8: não expira)', () => {
    const enviado = new Date(2026, 9, 23, 9, 5).getTime()
    expect(avisoDoComposer(estadoDaJanela(janela({ estado: 'fechada', motivo: 'passou_24h', templateAguardandoDesde: iso(enviado) }), AGORA), AGORA).texto)
      .toBe('Template enviado em 23/10 às 09:05. O texto livre volta quando o contato responder.')
  })

  it('selo e linha do perfil', () => {
    const fecha = iso(new Date(2026, 9, 26, 17, 31, 40).getTime())
    expect(textosDaJanela(estadoDaJanela(janela({ fechaEm: fecha }), AGORA), AGORA))
      .toEqual({ selo: 'Janela aberta · 5 h', dica: 'Texto livre liberado até hoje às 17:31.' })
    const fechada = estadoDaJanela(janela({ estado: 'fechada', motivo: 'passou_24h', ultimaEntradaEm: iso(new Date(2026, 9, 24, 7, 59).getTime()) }), AGORA)
    expect(textosDaJanela(fechada, AGORA)).toEqual({ selo: 'Janela fechada', dica: 'Só template até o contato responder.' })
    expect(linhaDoPerfil(fechada, AGORA)).toBe('Só template até o contato responder. Última mensagem dele: 24/10 às 07:59.')
    expect(linhaDoPerfil(estadoDaJanela(janela({ estado: 'fechada', motivo: 'sem_entrada', ultimaEntradaEm: null }), AGORA), AGORA))
      .toBe('O contato ainda não escreveu. Só template.')
    const aguardando = estadoDaJanela(janela({ estado: 'fechada', motivo: 'passou_24h', templateAguardandoDesde: iso(new Date(2026, 9, 26, 12, 31).getTime()) }), AGORA)
    expect(textosDaJanela(aguardando, AGORA).selo).toBe('Aguardando o contato')
    expect(linhaDoPerfil(aguardando, AGORA)).toBe('Template enviado hoje às 12:31. Aguardando o contato.')
  })

  it('Nova conversa (§3.6): ativa aberta/fechada; resolvida com a janela aberta pode reabrir', () => {
    const fecha = iso(new Date(2026, 9, 26, 14, 32).getTime())
    const aberta = estadoDaJanela(janela({ fechaEm: fecha, ultimaEntradaEm: iso(new Date(2026, 9, 26, 10, 5).getTime()) }), AGORA)
    expect(linhaDaNovaConversa(aberta, true, AGORA)).toEqual({ texto: 'Conversa aberta · texto livre até hoje às 14:32', podeReabrir: false })
    const fechada = estadoDaJanela(janela({ estado: 'fechada', motivo: 'passou_24h' }), AGORA)
    expect(linhaDaNovaConversa(fechada, true, AGORA)).toEqual({ texto: 'Conversa aberta · janela fechada, só template', podeReabrir: false })
    expect(linhaDaNovaConversa(aberta, false, AGORA))
      .toEqual({ texto: 'Falou com vocês hoje às 10:05 · texto livre até hoje às 14:32', podeReabrir: true })
    expect(linhaDaNovaConversa(fechada, false, AGORA)).toEqual({ texto: null, podeReabrir: false })
    expect(linhaDaNovaConversa(null, true, AGORA)).toEqual({ texto: 'Conversa aberta', podeReabrir: false })
  })

  it('BJ7 — quem mandou o template: atendente, campanha, automação, lembrete, outra integração e sem origem', () => {
    const enviado = iso(new Date(2026, 9, 26, 12, 31).getTime())
    const com = (templateOrigem: JanelaDaConversa['templateOrigem']) =>
      fraseDaOrigem(estadoDaJanela(janela({ estado: 'fechada', motivo: 'passou_24h', templateAguardandoDesde: enviado, templateOrigem }), AGORA), AGORA)
    expect(com({ tipo: 'atendente', nome: 'Juliana' })).toBe('Juliana enviou um template hoje às 12:31')
    expect(com({ tipo: 'campanha', nome: 'Black Friday' })).toBe('Campanha “Black Friday” enviada hoje às 12:31')
    expect(com({ tipo: 'campanha', nome: null })).toBe('Campanha enviada hoje às 12:31')
    expect(com({ tipo: 'automacao', nome: 'Boas-vindas' })).toBe('Automação “Boas-vindas” enviou um template hoje às 12:31')
    expect(com({ tipo: 'integracao', nome: 'Confirmação 24h' })).toBe('Lembrete “Confirmação 24h” enviado hoje às 12:31')
    expect(com({ tipo: 'integracao', nome: 'Remarcação' })).toBe('Mensagem automática “Remarcação” enviada hoje às 12:31')
    expect(com(null)).toBe('Template enviado hoje às 12:31')
    const lembrete = estadoDaJanela(janela({ estado: 'fechada', motivo: 'passou_24h', templateAguardandoDesde: enviado,
      templateOrigem: { tipo: 'integracao', nome: 'Confirmação 24h' } }), AGORA)
    expect(avisoDoComposer(lembrete, AGORA).texto).toBe('Lembrete “Confirmação 24h” enviado hoje às 12:31. O texto livre volta quando o contato responder.')
    expect(linhaDoPerfil(lembrete, AGORA)).toBe('Lembrete “Confirmação 24h” enviado hoje às 12:31. Aguardando o contato.')
  })

  it('BJ7 — o contato trocou de número: composer sem botão, selo, perfil e Nova conversa', () => {
    const troca = estadoDaJanela(janela({
      estado: 'fechada', motivo: 'trocou_numero', trocouNumeroEm: iso(new Date(2026, 9, 24, 9, 0).getTime()), numeroNovo: '5521999990000',
    }), AGORA)
    expect(troca.estado).toBe('fechada')
    const frase = 'O contato trocou de número em 24/10. Mensagens para o número antigo não chegam. Número novo: +55 21 99999-0000.'
    expect(avisoDoComposer(troca, AGORA)).toEqual({ titulo: 'O contato trocou de número', texto: frase, botao: null, botaoSecundario: false })
    expect(textosDaJanela(troca, AGORA)).toEqual({ selo: 'Trocou de número', dica: frase })
    expect(linhaDoPerfil(troca, AGORA)).toBe(frase)
    expect(linhaDaNovaConversa(troca, true, AGORA)).toEqual({ texto: 'Conversa aberta · o contato trocou de número', podeReabrir: false })
    const semNumero = estadoDaJanela(janela({ estado: 'fechada', motivo: 'trocou_numero', trocouNumeroEm: iso(AGORA - 60_000), numeroNovo: null }), AGORA)
    expect(avisoDoComposer(semNumero, AGORA).texto).toBe('O contato trocou de número hoje. Mensagens para o número antigo não chegam.')
  })
})

describe('janelaMaisRecente — evento fora de ordem não volta o estado', () => {
  const velha = janela({ estado: 'aberta', calculadaEm: iso(AGORA - 60_000) })
  const nova = janela({ estado: 'fechada', motivo: 'recusada_pela_meta', calculadaEm: iso(AGORA) })

  it('a mais nova substitui; a mais velha (evento atrasado) é ignorada; empate vale a que chegou', () => {
    expect(janelaMaisRecente(velha, nova)).toBe(nova)
    expect(janelaMaisRecente(nova, velha)).toBe(nova)
    const mesmaHora = janela({ estado: 'aberta', calculadaEm: iso(AGORA) })
    expect(janelaMaisRecente(nova, mesmaHora)).toBe(mesmaHora)
  })

  it('sem janela atual, ou sem `calculadaEm` válido em uma das duas: vale a que chegou', () => {
    expect(janelaMaisRecente(undefined, velha)).toBe(velha)
    expect(janelaMaisRecente(null, velha)).toBe(velha)
    const semHora = { ...velha, calculadaEm: undefined } as unknown as JanelaDaConversa
    expect(janelaMaisRecente(nova, semHora)).toBe(semHora)
    expect(janelaMaisRecente(semHora, velha)).toBe(velha)
  })

  it('estadoDaJanela leva o `calculadaEm` para a tela; a regra antiga não tem', () => {
    expect(estadoDaJanela(nova, AGORA).calculadaEm?.getTime()).toBe(AGORA)
    expect(janelaLegada(0).calculadaEm ?? null).toBeNull()
  })
})
