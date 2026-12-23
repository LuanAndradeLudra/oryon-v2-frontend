import { describe, expect, it } from 'vitest'
import { comRolagemDoVisor } from './Artefatos'

describe('a página HTML aberta ao lado ganha as barras de rolagem do Copiloto', () => {
  it('o estilo entra depois do <head>, e o doctype continua na frente (sem modo de compatibilidade)', () => {
    const html = comRolagemDoVisor('<!DOCTYPE html><html lang="pt"><head><title>R</title></head><body>oi</body></html>')
    expect(html.startsWith('<!DOCTYPE html><html lang="pt"><head><style>::-webkit-scrollbar')).toBe(true)
    expect(html).toContain('</style><title>R</title>')
  })
  it('sem <head>, entra depois do <html> ou do doctype; sem nada, na frente', () => {
    expect(comRolagemDoVisor('<html><body>x</body></html>')).toMatch(/^<html><style>/)
    expect(comRolagemDoVisor('<!doctype html><p>x</p>')).toMatch(/^<!doctype html><style>/)
    expect(comRolagemDoVisor('<p>x</p>')).toMatch(/^<style>.*<\/style><p>x<\/p>$/)
  })
})
