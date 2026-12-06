import { describe, it, expect } from 'vitest'
import { visibleSettingsNav, firstVisibleSection, MULTI_PIPELINE_SECTIONS, papelAlcancaSecao } from './SettingsLayout'

const sectionsOf = (role: string, opts?: { multiPipeline?: boolean }) =>
  visibleSettingsNav(role, opts).flatMap((d) => d.clusters.flatMap((c) => c.items.map((i) => i.section)))

// SCRUM-498 — seções de múltiplos funis só aparecem com o flag do tenant.
describe('visibleSettingsNav · gate de múltiplos funis', () => {
  it('identifica as seções gateadas a partir da própria navegação', () => {
    expect([...MULTI_PIPELINE_SECTIONS].sort()).toEqual(['pipeline-routing', 'pipeline-stages'])
  })

  it('esconde as seções de funil por padrão (sem opts) — desligado é o default', () => {
    const sections = sectionsOf('admin')
    expect(sections).not.toContain('pipeline-stages')
    expect(sections).not.toContain('pipeline-routing')
    // O resto do cluster CRM continua lá.
    expect(sections).toContain('crm-products')
    expect(sections).toContain('crm-practitioners')
  })

  it('esconde as seções de funil com multiPipeline=false explícito', () => {
    const sections = sectionsOf('admin', { multiPipeline: false })
    expect(sections).not.toContain('pipeline-stages')
    expect(sections).not.toContain('pipeline-routing')
  })

  it('mostra as seções de funil para admin com multiPipeline=true', () => {
    const sections = sectionsOf('admin', { multiPipeline: true })
    expect(sections).toContain('pipeline-stages')
    // F11-888: o roteamento saiu do menu (rota direta mantida), mas 'Estágios do funil' segue.
    expect(sections).not.toContain('pipeline-routing')
    expect(sections).toContain('pipeline-stages')
  })

  it('o flag não sobrepõe o papel: agente não vê seções adminOnly mesmo com o flag', () => {
    const sections = sectionsOf('agent', { multiPipeline: true })
    expect(sections).not.toContain('pipeline-stages')
    expect(sections).not.toContain('pipeline-routing')
  })

  it('firstVisibleSection continua estável com e sem o flag', () => {
    expect(firstVisibleSection('admin')).toBe(firstVisibleSection('admin', { multiPipeline: true }))
  })
})

// Revisão do épico ORY-94 (18/11, 3ª rodada): "Aplicativos conectados" (de todos os papéis) não
// pode virar a seção de entrada do atendente.
describe('Aplicativos conectados (ORY-98)', () => {
  it('o atendente continua entrando em "Minha conta"; o supervisor, no perfil da empresa', () => {
    expect(firstVisibleSection('agent')).toBe('account')
    expect(firstVisibleSection('supervisor')).toBe('company')
  })

  it('fica em Conta, logo depois de Minha conta e Notificações, para todos os papéis', () => {
    for (const papel of ['agent', 'supervisor', 'admin']) {
      const conta = visibleSettingsNav(papel).find((d) => d.domain === 'Conta')
      const secoes = conta?.clusters.flatMap((c) => c.items.map((i) => i.section)) ?? []
      expect(secoes.slice(0, 3)).toEqual(['account', 'notifications', 'connected-apps'])
    }
  })
})

// ORY-199/200 — "Avisos do Copiloto" só nas contas do piloto (`copilot: true`), para todos os papéis.
describe('Avisos do Copiloto (piloto)', () => {
  it('fora do piloto não aparece; no piloto aparece logo depois de Notificações', () => {
    expect(sectionsOf('admin')).not.toContain('copilot-alerts')
    for (const papel of ['agent', 'supervisor', 'admin']) {
      const s = visibleSettingsNav(papel, { copiloto: true }).flatMap((d) => d.clusters.flatMap((c) => c.items.map((i) => i.section)))
      expect(s.indexOf('copilot-alerts')).toBe(s.indexOf('notifications') + 1)
    }
  })
})

// F13-903 — a situação do contato ganhou seção própria em Configurações → CRM.
// Não é do módulo de funis: vale com ou sem FF_MULTI_PIPELINE.
describe('visibleSettingsNav · situação do contato (F13-903)', () => {
  it('aparece para admin mesmo sem o flag de múltiplos funis', () => {
    expect(sectionsOf('admin')).toContain('stages')
    expect(sectionsOf('admin', { multiPipeline: false })).toContain('stages')
    expect(sectionsOf('admin', { multiPipeline: true })).toContain('stages')
  })

  it('não entrou por engano na lista de seções gateadas pelo flag', () => {
    expect(MULTI_PIPELINE_SECTIONS.has('stages')).toBe(false)
  })

  it('fica ao lado de "Estágios do funil" — os dois eixos, lado a lado, com o flag ligado', () => {
    const crm = sectionsOf('admin', { multiPipeline: true })
    expect(crm.indexOf('stages')).toBeLessThan(crm.indexOf('pipeline-stages'))
  })

  it('é só para admin (mesma regra do resto do cluster CRM)', () => {
    expect(sectionsOf('agent')).not.toContain('stages')
  })
})

// Revisão 02/10 — a URL direta e a busca não podem abrir seção de administrador.
describe('papelAlcancaSecao', () => {
  it('supervisor e atendente não alcançam seção de administrador; admin alcança', () => {
    expect(papelAlcancaSecao('numbers', 'supervisor')).toBe(false)
    expect(papelAlcancaSecao('audit', 'agent')).toBe(false)
    expect(papelAlcancaSecao('numbers', 'admin')).toBe(true)
    expect(papelAlcancaSecao('account', 'agent')).toBe(true)
  })

  it('seção de dono exige o dono', () => {
    expect(papelAlcancaSecao('billing', 'admin')).toBe(false)
    expect(papelAlcancaSecao('billing', 'business_admin')).toBe(true)
  })
})

describe('Contexto da IA (company-brain)', () => {
  it('é só de administrador: supervisor não vê nem abre por URL', () => {
    expect(papelAlcancaSecao('company-brain', 'supervisor')).toBe(false)
    expect(papelAlcancaSecao('company-brain', 'admin')).toBe(true)
    expect(sectionsOf('supervisor')).not.toContain('company-brain')
  })
})

// Política de Privacidade (A2): quem liga o perfil com IA é o administrador do
// Cliente (controlador) — a seção não aparece nem abre para supervisor/atendente.
describe('visibleSettingsNav · Perfil com IA', () => {
  it('aparece para os papéis de administrador', () => {
    for (const role of ['admin', 'business_admin', 'super_admin']) {
      expect(sectionsOf(role)).toContain('ai-contact-profile')
      expect(papelAlcancaSecao('ai-contact-profile', role)).toBe(true)
    }
  })

  it('não aparece nem abre por URL para supervisor e atendente', () => {
    for (const role of ['supervisor', 'agent']) {
      expect(sectionsOf(role)).not.toContain('ai-contact-profile')
      expect(papelAlcancaSecao('ai-contact-profile', role)).toBe(false)
    }
  })
})

// Kit da marca do Copiloto (06/12): admin edita, supervisor só lê; o atendente fica fora do menu
// (e continua entrando em "Minha conta").
describe('Identidade visual (brand)', () => {
  it('aparece para admin e supervisor, logo depois do perfil da empresa; não para o atendente', () => {
    for (const papel of ['admin', 'supervisor']) {
      const s = sectionsOf(papel)
      expect(s.indexOf('brand')).toBe(s.indexOf('company') + 1)
      expect(papelAlcancaSecao('brand', papel)).toBe(true)
    }
    expect(sectionsOf('agent')).not.toContain('brand')
    expect(papelAlcancaSecao('brand', 'agent')).toBe(false)
    expect(firstVisibleSection('agent')).toBe('account')
  })
})
