import { describe, expect, it } from 'vitest'
import type { EventoDaTrilha } from './api'
import { aplicarEventos, estadoVazio } from './estado'

// O painel de atividade ao vivo (23/12): toda ferramenta própria vira etapa, e o fim dela chega na hora.
const ev = (seq: number, tipo: string, dados: Record<string, unknown>) => ({ seq, tipo, em: `2026-12-23T12:00:0${seq}.000Z`, ...dados }) as unknown as EventoDaTrilha

describe('as etapas ao vivo', () => {
  it('a ferramenta própria com nome entra na hora; o fim a fecha com a duração e o nome melhor', () => {
    const e = aplicarEventos(estadoVazio(), [
      ev(1, 'turno', { turnoId: 't1', pedido: 'Analise o site' }),
      ev(2, 'ferramenta_propria', { id: 'u1', nome: 'consultar_site', rotulo: 'Leu uma página do site guardado', icone: 'web' }),
      ev(3, 'ferramenta_propria', { id: 'u2', nome: 'lembrar', rotulo: 'Guardou na memória: "Horário"', icone: 'memoria' }),
    ])
    const etapas = () => e.turnos[0].itens.filter((x) => x.tipo === 'etapa')
    expect(etapas().map((x) => x.tipo === 'etapa' && [x.texto, Boolean(x.pronta)])).toEqual([['Leu uma página do site guardado', false], ['Guardou na memória: "Horário"', false]])
    const depois = aplicarEventos(e, [ev(4, 'resultado', { usoId: 'u1', erro: false, rotulo: 'Leu /plataforma/disparos' })])
    const [lida] = depois.turnos[0].itens.filter((x) => x.tipo === 'etapa')
    expect(lida).toMatchObject({ texto: 'Leu /plataforma/disparos', pronta: true, em: '2026-12-23T12:00:02.000Z', fimEm: '2026-12-23T12:00:04.000Z' })
  })
  it('a ferramenta própria sem nome (evento antigo) continua fora da lista', () => {
    const e = aplicarEventos(estadoVazio(), [ev(1, 'turno', { turnoId: 't1', pedido: 'Oi' }), ev(2, 'ferramenta_propria', { id: 'u1', nome: 'lembrar' })])
    expect(e.turnos[0].itens.some((x) => x.tipo === 'etapa')).toBe(false)
  })
})
