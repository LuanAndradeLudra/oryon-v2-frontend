import { beforeEach, describe, expect, it } from 'vitest'
import { contarUso, dicaJaVista, marcarDicaVista, tarefasDoMomento } from './comecoPessoal'

/** Auditoria de UX de 17/12, lote L6: o começo de cada pessoa. */

beforeEach(() => localStorage.clear())
const comandos = (agora: Date, usos?: Record<string, number>) => tarefasDoMomento(agora, usos).map((t) => t.comando)

describe('as tarefas prontas na ordem de quem usa', () => {
  it('de manhã, o resumo do dia e a fila; na segunda, a semana; na virada do mês, o relatório', () => {
    expect(comandos(new Date(2026, 11, 16, 8, 0)).slice(0, 2)).toEqual(['resumo-do-dia', 'fila'])
    expect(comandos(new Date(2026, 11, 14, 15, 0))[0]).toBe('semana')
    expect(comandos(new Date(2026, 11, 29, 15, 0))[0]).toBe('relatorio')
  })
  it('o que a pessoa mais pede sobe; são sempre 4', () => {
    const tarde = new Date(2026, 11, 16, 15, 0)
    for (let i = 0; i < 4; i++) contarUso('revisar-agente')
    expect(comandos(tarde)[0]).toBe('revisar-agente')
    expect(comandos(tarde)).toHaveLength(4)
  })
  it('a dica das formas novas aparece uma vez', () => {
    expect(dicaJaVista()).toBe(false)
    marcarDicaVista()
    expect(dicaJaVista()).toBe(true)
  })
})
