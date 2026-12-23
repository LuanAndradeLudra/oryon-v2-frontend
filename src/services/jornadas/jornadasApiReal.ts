/**
 * ORY-62 fatia 1 — implementação real de `JornadasApi` contra `/v1/journeys` e `/v1/enrollments`.
 *
 * ## Auth (gap ORY-62)
 *
 * As rotas da API pública exigem `Authorization: Bearer oryon_sess_…` (sessão
 * v1, público `oryon-dashboard`). Cookie httpOnly do `/auth/login` **não**
 * autentica `/v1/*` — o `ApiKeyGuard` só reconhece `oryon_sess_` ou chave de API.
 *
 * O login legado do painel (`POST /auth/login`) ainda **não** emite `oryon_sess_`;
 * o caminho previsto no backend é o painel como BFF (`POST /v1/sessions` + cookies
 * HttpOnly no domínio do painel, ver `PublicApiSessionsOpenController`).
 *
 * Enquanto isso não existir no fluxo de login:
 * - `tokenSessaoV1()` em `@/services/v1-session` lê o token de
 *   `oryon:v1-access-token`, campos futuros em `oryon:session`, ou
 *   `setSessaoV1()` após obter o par em `/v1/sessions`.
 * - O interceptor de `@/services/api` anexa Bearer **só** em URLs `/v1/*` quando
 *   houver token; rotas legadas continuam só com cookie.
 *
 * Reexport (fim do arquivo): `tokenSessaoV1`, `setSessaoV1`, `refreshTokenSessaoV1`.
 */
import { isAxiosError, type AxiosRequestConfig } from 'axios'
import { api } from '@/services/api'
import type {
  AlteracaoDoRascunho,
  ApoioDoEditor,
  Catalogo,
  ChecagemDeEntrada,
  Comentario,
  ConfirmacaoDeInscricao,
  ConfirmacaoNecessaria,
  ConexoesDasJornadas,
  ContatoParaInscrever,
  EntradaDoTeste,
  FiltroDeInscricoes,
  ItemDaLinhaDoTempo,
  ItemDoRegistro,
  Jornada,
  LimitesDoPlano,
  ModoDaPausa,
  PaginaDeInscricoes,
  PaginaDoRecorte,
  PaginaDoRegistro,
  PresencaNoEditor,
  PreviaDaPausa,
  PreviaDaPublicacao,
  ProblemaDoDesenho,
  PropostaDaIa,
  Receita,
  RecorteDosResultados,
  ResultadoDaSimulacao,
  ResultadoDoPasso,
  ResultadosDaJornada,
  ResumoDaJornada,
  SaudeDaJornada,
  VerificacaoDeEntrada,
  VersaoDaJornada,
  VersaoPublicada,
} from './tipos'
import type { JornadasApi, OpcoesDePublicar } from './jornadasApi'

const CONFIRMATION_HEADER = 'X-Oryon-Confirmation'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type ErroV1 = {
  error?: {
    code?: string
    message?: string
    details?: Record<string, unknown>
  }
}

function corpoErro(err: unknown): ErroV1['error'] | undefined {
  if (!isAxiosError(err)) return undefined
  const data = err.response?.data as ErroV1 | undefined
  return data?.error
}

function mensagemDoErro(err: unknown): string {
  const e = corpoErro(err)
  if (e?.code === 'not_implemented') {
    return e.message ?? 'not_implemented'
  }
  return e?.message ?? (err instanceof Error ? err.message : 'Falha na API de jornadas.')
}

function relancar(err: unknown): never {
  throw new Error(mensagemDoErro(err))
}

/** Erros H6 que a UI precisa ler crus (`confirmationToken` / prévia). */
function eConfirmacao(err: unknown): boolean {
  return extrairConfirmacao(err) != null
}

/** Corpo de publish alinhado ao hash H6 do backend (`note`/`endsAt`/`inFlight`/`backfill`). */
function corpoPublicar(mode: 'shadow' | 'active', opcoes?: OpcoesDePublicar) {
  const note = opcoes?.note?.trim() ? opcoes.note.trim() : null
  return {
    mode,
    note,
    endsAt: opcoes?.endsAt ?? null,
    inFlight: opcoes?.inFlight ?? null,
    backfill: opcoes?.backfill ?? false,
    // Fora do hash H6 hoje; mantido p/ quando o CRUD agendar existir.
    ...(opcoes?.scheduleAt != null ? { scheduleAt: opcoes.scheduleAt } : {}),
  }
}

/** Extrai prévia + token de um 422/409 `confirmation_required` | `confirmation_stale`. */
export function extrairConfirmacao(err: unknown): {
  confirmationToken: string
  expiresAt: string
  preview: unknown
} | null {
  if (!isAxiosError(err)) return null
  const status = err.response?.status
  if (status !== 422 && status !== 409) return null
  const e = corpoErro(err)
  if (e?.code !== 'confirmation_required' && e?.code !== 'confirmation_stale') return null
  const d = e.details ?? {}
  const token = typeof d.confirmationToken === 'string' ? d.confirmationToken : null
  const expiresAt = typeof d.expiresAt === 'string' ? d.expiresAt : new Date(Date.now() + 10 * 60_000).toISOString()
  if (!token) return null
  return { confirmationToken: token, expiresAt, preview: d.preview }
}

function comoPreviaPublicacao(preview: unknown, fallbackMode: 'shadow' | 'active' = 'active'): PreviaDaPublicacao {
  const p = (preview && typeof preview === 'object' ? preview : {}) as Record<string, unknown>
  return {
    mode: (p.mode === 'shadow' || p.mode === 'active' ? p.mode : fallbackMode),
    fromVersion: typeof p.fromVersion === 'number' ? p.fromVersion : null,
    toVersion: typeof p.toVersion === 'number' ? p.toVersion : 1,
    wouldEnterToday: typeof p.wouldEnterToday === 'number' ? p.wouldEnterToday : 0,
    messagesPerDay: typeof p.messagesPerDay === 'number' ? p.messagesPerDay : 0,
    whatsappNumbers: Array.isArray(p.whatsappNumbers) ? p.whatsappNumbers.map(String) : [],
    estimatedCreditsPerEnrollment: typeof p.estimatedCreditsPerEnrollment === 'number' ? p.estimatedCreditsPerEnrollment : 0,
    changes: Array.isArray(p.changes) ? p.changes.map(String) : [],
    enrolledInPreviousVersions: typeof p.enrolledInPreviousVersions === 'number'
      ? p.enrolledInPreviousVersions
      : typeof p.enrolledNow === 'number' ? p.enrolledNow : 0,
    warnings: Array.isArray(p.warnings) ? p.warnings.map(String) : [],
    backfill: (p.backfill as PreviaDaPublicacao['backfill']) ?? null,
  }
}

function comoConfirmacaoNecessaria(
  raw: { confirmationToken: string; expiresAt: string; preview: unknown },
  mode: 'shadow' | 'active' = 'active',
): ConfirmacaoNecessaria {
  return {
    confirmationToken: raw.confirmationToken,
    expiresAt: raw.expiresAt,
    preview: comoPreviaPublicacao(raw.preview, mode),
  }
}

function comoConfirmacaoDeInscricao(
  raw: { confirmationToken: string; expiresAt: string; preview: unknown },
  contactIds: string[],
): ConfirmacaoDeInscricao {
  const p = (raw.preview && typeof raw.preview === 'object' ? raw.preview : {}) as Record<string, unknown>
  return {
    confirmationToken: raw.confirmationToken,
    expiresAt: raw.expiresAt,
    preview: {
      journeyId: String(p.journeyId ?? ''),
      contacts: typeof p.contacts === 'number' ? p.contacts : contactIds.length,
      willEnter: typeof p.willEnter === 'number' ? p.willEnter : 0,
      blocked: Array.isArray(p.blocked) ? p.blocked as ConfirmacaoDeInscricao['preview']['blocked'] : [],
      sendsMessages: p.sendsMessages !== false,
    },
  }
}

function normalizarRespostaInscricao(body: unknown, contactIds: string[]): { enrolled: number } {
  let r: unknown = body
  if (r && typeof r === 'object' && (r as { data?: unknown }).data != null && typeof (r as { data?: unknown }).data === 'object') {
    r = (r as { data: unknown }).data
  }
  if (!r || typeof r !== 'object') return { enrolled: 1 }
  const o = r as Record<string, unknown>
  if (typeof o.enrolled === 'number') return { enrolled: o.enrolled }
  if (o.id != null && String(o.id) !== '') {
    return { enrolled: contactIds.length > 1 ? contactIds.length : 1 }
  }
  return { enrolled: 1 }
}

async function get<T>(path: string, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await api.get<T>(path, config)
    return r.data
  } catch (err) {
    if (eConfirmacao(err)) throw err
    relancar(err)
  }
}

async function post<T>(path: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await api.post<T>(path, body, config)
    return r.data
  } catch (err) {
    if (eConfirmacao(err)) throw err
    relancar(err)
  }
}

async function patch<T>(path: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await api.patch<T>(path, body, config)
    return r.data
  } catch (err) {
    if (eConfirmacao(err)) throw err
    relancar(err)
  }
}

async function del<T>(path: string, config?: AxiosRequestConfig): Promise<T> {
  try {
    const r = await api.delete<T>(path, config)
    return r.data
  } catch (err) {
    if (eConfirmacao(err)) throw err
    relancar(err)
  }
}

async function getTexto(path: string, params?: Record<string, string | number | undefined>): Promise<string> {
  try {
    const r = await api.get<string>(path, { params, responseType: 'text' as const, transformResponse: [(d) => d] })
    return typeof r.data === 'string' ? r.data : String(r.data ?? '')
  } catch (err) {
    relancar(err)
  }
}

function paginaDe<T>(body: unknown): T[] {
  if (Array.isArray(body)) return body as T[]
  if (body && typeof body === 'object' && Array.isArray((body as { data?: unknown }).data)) {
    return (body as { data: T[] }).data
  }
  return []
}

function mascararTelefone(phone: string | null | undefined): string {
  const digitos = String(phone ?? '').replace(/\D/g, '')
  if (digitos.length < 4) return '+55 ••••'
  const fim = digitos.slice(-4)
  if (digitos.length >= 12) return `+${digitos.slice(0, 2)} ${digitos.slice(2, 4)} •••• ${fim}`
  if (digitos.length >= 10) return `+55 ${digitos.slice(0, 2)} •••• ${fim}`
  return `•••• ${fim}`
}

async function criticaComPrevia<T>(
  chamar: (headers?: Record<string, string>) => Promise<T>,
  confirmationToken: string | undefined,
  mode: 'shadow' | 'active' = 'active',
): Promise<ConfirmacaoNecessaria | T> {
  try {
    const headers = confirmationToken ? { [CONFIRMATION_HEADER]: confirmationToken } : undefined
    return await chamar(headers)
  } catch (err) {
    const conf = extrairConfirmacao(err)
    // Sem token: 422 required. Com token: 409 stale → UI atualiza prévia/token.
    if (conf) return comoConfirmacaoNecessaria(conf, mode)
    relancar(err)
  }
}

export const jornadasApiReal: JornadasApi = {
  async listar(opcoes) {
    return get<ResumoDaJornada[]>('/v1/journeys', {
      params: opcoes?.apagadas ? { deleted: 'true' } : undefined,
    })
  },

  async duplicar(id) {
    return post<Jornada>(`/v1/journeys/${id}/duplicate`)
  },

  async apagar(ids) {
    return post<{ deleted: number; blocked: { id: string; reason: string }[] }>('/v1/journeys/bulk', {
      ids,
      action: 'delete',
    })
  },

  async restaurar(id) {
    return post<Jornada>(`/v1/journeys/${id}/restore`)
  },

  async etiquetar(ids, mudanca) {
    await post('/v1/journeys/bulk', {
      ids,
      action: 'label',
      add: mudanca.add,
      remove: mudanca.remove,
    })
  },

  async tratarAlerta(id, kind, acao, nota) {
    return post<Jornada>(`/v1/journeys/${id}/alerts/${encodeURIComponent(kind)}`, {
      action: acao,
      note: nota,
    })
  },

  async configurarAlertas(id, cfg) {
    return patch<Jornada>(`/v1/journeys/${id}`, { alertRecipients: cfg })
  },

  async ver(id) {
    return get<Jornada>(`/v1/journeys/${id}`)
  },

  async catalogo() {
    return get<Catalogo>('/v1/journeys/catalog')
  },

  async apoio() {
    const [templates, numbers, tags, stages, users, departments, customFields, pipelines, connectors, segments] =
      await Promise.all([
        get<unknown>('/v1/templates', { params: { limit: 100 } }).catch(() => ({ data: [] })),
        get<unknown>('/v1/whatsapp-numbers').catch(() => ({ data: [] })),
        get<unknown>('/v1/tags', { params: { limit: 100 } }).catch(() => ({ data: [] })),
        get<unknown>('/v1/stages').catch(() => ({ data: [] })),
        get<unknown>('/v1/users').catch(() => ({ data: [] })),
        get<unknown>('/v1/departments').catch(() => ({ data: [] })),
        get<unknown>('/settings/custom-fields').catch(() => []),
        get<unknown>('/settings/pipelines').catch(() => []),
        get<unknown>('/connectors').catch(() => []),
        get<unknown>('/v1/journeys/segments').catch(() => []),
      ])

    const tpl = paginaDe<Record<string, unknown>>(templates)
    const nums = paginaDe<Record<string, unknown>>(numbers)
    const tgs = paginaDe<Record<string, unknown>>(tags)
    const stgs = paginaDe<Record<string, unknown>>(stages)
    const us = paginaDe<Record<string, unknown>>(users)
    const deps = paginaDe<Record<string, unknown>>(departments)
    const cfs = Array.isArray(customFields)
      ? customFields as Array<Record<string, unknown>>
      : paginaDe<Record<string, unknown>>(customFields)
    const pipes = Array.isArray(pipelines) ? pipelines as Array<Record<string, unknown>> : paginaDe<Record<string, unknown>>(pipelines)
    const dealStages: ApoioDoEditor['dealStages'] = []
    for (const p of pipes) {
      const stagesPipe = Array.isArray(p.stages) ? p.stages as Array<Record<string, unknown>> : []
      for (const s of stagesPipe) {
        if (typeof s.id === 'string' && typeof s.name === 'string') dealStages.push({ id: s.id, name: s.name })
      }
    }
    const segs = Array.isArray(segments) ? segments as Array<Record<string, unknown>> : paginaDe<Record<string, unknown>>(segments)
    const conns = Array.isArray(connectors) ? connectors as Array<Record<string, unknown>> : paginaDe<Record<string, unknown>>(connectors)
    const ligado = conns.find((c) => c.installed === true || c.status === 'connected' || c.status === 'active')
      ?? conns[0]
      ?? null

    const apoio: ApoioDoEditor = {
      templates: tpl.map((t) => ({
        id: String(t.id),
        name: String(t.name ?? ''),
        category: (t.category === 'MARKETING' || t.category === 'AUTHENTICATION' ? t.category : 'UTILITY') as 'UTILITY' | 'MARKETING' | 'AUTHENTICATION',
        status: (t.status === 'PENDING' || t.status === 'REJECTED' ? t.status : 'APPROVED') as 'APPROVED' | 'PENDING' | 'REJECTED',
        whatsappNumberId: (t.lineId ?? t.whatsappNumberId ?? null) as string | null,
        body: String(t.body ?? ''),
        variableCount: Array.isArray(t.bodyVariables) ? t.bodyVariables.length : Number(t.variableCount ?? 0),
        buttons: Array.isArray(t.buttons)
          ? t.buttons.map((b) => (typeof b === 'string' ? b : String((b as { text?: string }).text ?? '')))
          : [],
      })),
      whatsappNumbers: nums.map((n) => ({
        id: String(n.id),
        name: String(n.label || n.verifiedName || n.displayPhoneNumber || n.id),
        phoneMasked: mascararTelefone(String(n.displayPhoneNumber ?? n.phone ?? '')),
      })),
      tags: tgs.map((t) => ({ id: String(t.id), name: String(t.name ?? '') })),
      stages: stgs.map((s) => ({ id: String(s.id ?? s.key ?? s.name), name: String(s.name ?? s.label ?? '') })),
      dealStages,
      users: us.map((u) => ({
        id: String(u.id),
        name: [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || String(u.name ?? u.email ?? u.id),
      })),
      departments: deps.map((d) => ({ id: String(d.id), name: String(d.name ?? '') })),
      customFields: cfs.map((f) => ({
        id: String(f.id ?? f.key ?? ''),
        name: String(f.name ?? f.label ?? f.key ?? ''),
        type: (['text', 'number', 'date', 'list'].includes(String(f.type)) ? f.type : 'text') as 'text' | 'number' | 'date' | 'list',
        options: Array.isArray(f.options) ? f.options.map(String) : undefined,
      })),
      segments: segs.map((s) => ({
        id: String(s.id),
        name: String(s.name ?? ''),
        size: Number(s.size) || 0,
      })),
      connector: ligado
        ? {
            name: String(ligado.name ?? ligado.displayName ?? 'Sistema do cliente'),
            logoUrl: (ligado.logoUrl ?? ligado.iconUrl ?? null) as string | null,
          }
        : null,
    }
    return apoio
  },

  async receitas() {
    return get<Receita[]>('/v1/journeys/recipes')
  },

  async criar(input) {
    return post<Jornada>('/v1/journeys', {
      name: input.name,
      recipeId: input.recipeId ?? undefined,
      door: input.door,
    })
  },

  async proporComIa(pedido) {
    return post<PropostaDaIa>('/v1/journeys/ai/propose', {
      description: pedido.descricao,
      ...(pedido.journeyId ? { journeyId: pedido.journeyId } : {}),
      ...(pedido.draft ? { draft: pedido.draft } : {}),
    })
  },

  async criarDaProposta(proposta: PropostaDaIa) {
    return post<Jornada>('/v1/journeys', {
      name: proposta.name,
      description: proposta.description,
      draft: proposta.version,
    })
  },

  async salvarRascunho(id, draft, input) {
    return patch<Jornada>(`/v1/journeys/${id}/draft`, {
      draft,
      expectedVersion: draft.version,
      ...(input?.name !== undefined ? { name: input.name } : {}),
      ...(input?.description !== undefined ? { description: input.description } : {}),
    })
  },

  async validar(id, draft) {
    const r = await post<{ problems?: ProblemaDoDesenho[] } | ProblemaDoDesenho[]>(`/v1/journeys/${id}/validate`, { draft })
    if (Array.isArray(r)) return r
    return r.problems ?? []
  },

  async simular(id, draft, opcoes) {
    return post<ResultadoDaSimulacao>(`/v1/journeys/${id}/simulate`, {
      draft,
      days: opcoes?.dias ?? 1,
    })
  },

  async publicar(id, mode, confirmationToken, opcoes?: OpcoesDePublicar) {
    const body = corpoPublicar(mode, opcoes)
    return criticaComPrevia(
      (headers) => post<Jornada>(`/v1/journeys/${id}/publish`, body, { headers }),
      confirmationToken,
      mode,
    )
  },

  async pedirAprovacao(id, pedido) {
    return post<Jornada>(`/v1/journeys/${id}/publish-requests`, pedido)
  },

  async recusarAprovacao(id, motivo) {
    return del<Jornada>(`/v1/journeys/${id}/publish-requests`, { data: { reason: motivo } })
  },

  async cancelarAgendamento(id) {
    return del<Jornada>(`/v1/journeys/${id}/scheduled-publish`)
  },

  async restaurarComoRascunho(id, version) {
    return post<Jornada>(`/v1/journeys/${id}/versions/${version}/restore-draft`)
  },

  async historicoDoRascunho(id) {
    const r = await get<AlteracaoDoRascunho[] | { data: AlteracaoDoRascunho[] }>(`/v1/journeys/${id}/draft-history`)
    return paginaDe<AlteracaoDoRascunho>(r)
  },

  async previaDaPausa(id) {
    return get<PreviaDaPausa>(`/v1/journeys/${id}/pause-preview`)
  },

  async pausar(id, opcoes) {
    const inFlight: ModoDaPausa = opcoes?.inFlight ?? 'continue'
    return post<Jornada>(`/v1/journeys/${id}/pause`, { inFlight })
  },

  async retomar(id, confirmationToken) {
    return criticaComPrevia(
      (headers) => post<Jornada>(`/v1/journeys/${id}/resume`, {}, { headers }),
      confirmationToken,
      'active',
    )
  },

  async inscricoes(id, filtro?: FiltroDeInscricoes) {
    return get<PaginaDeInscricoes>(`/v1/journeys/${id}/enrollments`, {
      params: {
        situation: filtro?.situacao,
        status: filtro?.status,
        node: filtro?.passo ?? undefined,
        version: filtro?.versao ?? undefined,
        search: filtro?.busca,
        page: filtro?.pagina,
        perPage: filtro?.porPagina,
      },
    })
  },

  async tirarVarias(id, enrollmentIds) {
    return post<{ removed: number }>(`/v1/journeys/${id}/enrollments/remove`, { ids: enrollmentIds })
  },

  async exportarInscricoes(id, filtro?: FiltroDeInscricoes) {
    return getTexto(`/v1/journeys/${id}/enrollments.csv`, {
      situation: filtro?.situacao ?? undefined,
      status: filtro?.status ?? undefined,
      node: filtro?.passo ?? undefined,
      version: filtro?.versao ?? undefined,
      search: filtro?.busca,
    })
  },

  async registro(id, filtro) {
    return get<PaginaDoRegistro>(`/v1/journeys/${id}/actions`, {
      params: {
        errorsOnly: filtro?.soErros ? 'true' : undefined,
        node: filtro?.passo ?? undefined,
        search: filtro?.busca,
        page: filtro?.pagina,
        perPage: filtro?.porPagina,
      },
    })
  },

  async tentarDeNovo(id, actionId) {
    return post<ItemDoRegistro>(`/v1/journeys/${id}/actions/${actionId}/retry`)
  },

  async exportarRegistro(id, filtro) {
    return getTexto(`/v1/journeys/${id}/actions.csv`, {
      errorsOnly: filtro?.soErros ? 'true' : undefined,
      node: filtro?.passo ?? undefined,
      search: filtro?.busca,
    })
  },

  async linhaDoTempo(_journeyId, enrollmentId) {
    return get<ItemDaLinhaDoTempo[]>(`/v1/enrollments/${enrollmentId}/timeline`)
  },

  async tirarDaJornada(_journeyId, enrollmentId) {
    await del(`/v1/enrollments/${enrollmentId}`)
  },

  async porQueNaoEntrou(id, busca) {
    const q = busca.trim()
    if (!q) return null
    let contactId = UUID_RE.test(q) ? q : null
    if (!contactId) {
      const page = await get<unknown>('/v1/contacts', { params: { search: q, limit: 5 } })
      const first = paginaDe<Record<string, unknown>>(page)[0]
      contactId = first?.id ? String(first.id) : null
    }
    if (!contactId) return null
    return get<{ contact: { name: string; phoneMasked: string }; checks: VerificacaoDeEntrada[] } | null>(
      `/v1/journeys/${id}/why-not`,
      { params: { contactId } },
    )
  },

  async resultados(id, filtro) {
    return get<ResultadosDaJornada>(`/v1/journeys/${id}/analytics`, {
      params: { days: filtro?.dias ?? 30 },
    })
  },

  async pessoasDoRecorte(id, recorte: RecorteDosResultados, filtro) {
    return get<PaginaDoRecorte>(`/v1/journeys/${id}/analytics/people`, {
      params: { days: filtro?.dias ?? 30, cut: JSON.stringify(recorte) },
    })
  },

  async exportarRecorte(id, recorte, filtro) {
    return getTexto(`/v1/journeys/${id}/analytics/people.csv`, {
      days: filtro?.dias ?? 30,
      cut: JSON.stringify(recorte),
    })
  },

  async saude() {
    return get<SaudeDaJornada[]>('/v1/journeys/health')
  },

  async conexoes() {
    return get<ConexoesDasJornadas>('/v1/journeys/connections')
  },

  async limites() {
    return get<LimitesDoPlano>('/v1/journeys/limits')
  },

  async versoes(id) {
    return get<VersaoPublicada[]>(`/v1/journeys/${id}/versions`)
  },

  async versao(id, version) {
    return get<VersaoDaJornada>(`/v1/journeys/${id}/versions/${version}`)
  },

  async voltarParaVersao(id, version, confirmationToken) {
    return criticaComPrevia(
      (headers) => post<Jornada>(`/v1/journeys/${id}/versions/${version}/republish`, {}, { headers }),
      confirmationToken,
      'active',
    )
  },

  async buscarContatos(busca) {
    const page = await get<unknown>('/v1/contacts', {
      params: { search: busca.trim() || undefined, limit: 30 },
    })
    return paginaDe<Record<string, unknown>>(page).map((c) => ({
      id: String(c.id),
      name: String(c.name ?? ''),
      phoneMasked: mascararTelefone(typeof c.phone === 'string' ? c.phone : null),
    } satisfies ContatoParaInscrever))
  },

  async inscrever(id, contactIds, confirmationToken) {
    if (!contactIds.length) return { enrolled: 0 }

    // Contrato v1: 1 contactId por POST e token H6 amarra só esse id.
    // Esta chamada trata só `contactIds[0]`; a UI itera o restante.
    const contactId = contactIds[0]
    const headers = confirmationToken ? { [CONFIRMATION_HEADER]: confirmationToken } : undefined
    try {
      const resposta = await post<unknown>(`/v1/journeys/${id}/enrollments`, { contactId }, { headers })
      return normalizarRespostaInscricao(resposta, contactIds)
    } catch (err) {
      const conf = extrairConfirmacao(err)
      if (conf) {
        const base = comoConfirmacaoDeInscricao(conf, [contactId])
        return {
          ...base,
          preview: {
            ...base.preview,
            // Contagem da fila na UI; willEnter vem do servidor (este contato).
            contacts: contactIds.length,
          },
        }
      }
      relancar(err)
    }
  },

  async enviarTeste(id, nodeId, entrada?: EntradaDoTeste) {
    return post<{ to: string }>(`/v1/journeys/${id}/test-send`, {
      nodeId,
      contactId: entrada?.contactId ?? undefined,
      valores: entrada?.valores,
    })
  },

  async contextoDoContato(id, contactId) {
    return get<Record<string, string>>(`/v1/journeys/${id}/test-context`, {
      params: contactId ? { contactId } : undefined,
    })
  },

  async checarEntrada(id, entrada: EntradaDoTeste) {
    return post<ChecagemDeEntrada[]>(`/v1/journeys/${id}/test-run/checks`, {
      contactId: entrada.contactId ?? undefined,
      valores: entrada.valores,
    })
  },

  async testarPasso(id, nodeId, entrada: EntradaDoTeste) {
    return post<ResultadoDoPasso>(`/v1/journeys/${id}/nodes/${encodeURIComponent(nodeId)}/test`, {
      contactId: entrada.contactId ?? undefined,
      valores: entrada.valores,
    })
  },

  async presenca(id, meuPasso) {
    return post<PresencaNoEditor[]>(`/v1/journeys/${id}/presence`, { nodeId: meuPasso ?? null })
  },

  async comentarios(id) {
    const r = await get<Comentario[] | { data: Comentario[] }>(`/v1/journeys/${id}/comments`)
    return paginaDe<Comentario>(r)
  },

  async comentar(id, c) {
    return post<Comentario>(`/v1/journeys/${id}/comments`, c)
  },

  async resolverComentario(id, commentId, resolved) {
    return patch<Comentario>(`/v1/journeys/${id}/comments/${commentId}`, { resolved })
  },
}

export { tokenSessaoV1, setSessaoV1, refreshTokenSessaoV1 } from '@/services/v1-session'
