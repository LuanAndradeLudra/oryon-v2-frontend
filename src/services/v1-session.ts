import axios from 'axios'
import { aoSairDaSessao } from '@/lib/limpezaDaSessao'
import { apiBaseUrl, isNativePlatform } from '@/config/env'
import { getAccessToken } from './auth-storage'

/**
 * Tokens da API pública v1 (`oryon_sess_…` / `oryon_rfsh_…`).
 *
 * O painel legado autentica com cookies httpOnly (`/auth/login`); as rotas
 * `/v1/*` exigem Bearer de sessão v1. Na web os tokens ficam só em memória;
 * a reemissão usa `POST /auth/v1-session` com o cookie httpOnly do painel.
 */

const SESSION_KEY = 'oryon:session'
const KEY_V1_ACCESS = 'oryon:v1-access-token'
const KEY_V1_REFRESH = 'oryon:v1-refresh-token'

const SESS_PREFIX = 'oryon_sess_'

/** Cliente isolado — não passa pelos interceptors globais do `axios`. */
const v1SessionHttp = axios.create({ withCredentials: true })

let accessCache: string | null = null
let ownerUserId: string | null = null
let sessionEpoch = 0

function userIdFromSession(): string | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as { user?: { id?: string } }
    return typeof s.user?.id === 'string' ? s.user.id : null
  } catch {
    return null
  }
}

function limparMemoriaV1(): void {
  accessCache = null
  ownerUserId = null
}

function removerChavesLegadasLocalStorage(): void {
  localStorage.removeItem(KEY_V1_ACCESS)
  localStorage.removeItem(KEY_V1_REFRESH)
}

export function hydrateV1Session(): void {
  // Tokens v1 nunca persistem em localStorage (nem web nem native): reemite via POST /auth/v1-session.
  removerChavesLegadasLocalStorage()
  limparMemoriaV1()
}

function tokenFromSessionPayload(): string | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Record<string, unknown>
    const nested = s.publicApiSession as { accessToken?: string } | undefined
    const candidates = [
      s.v1AccessToken,
      s.publicApiAccessToken,
      nested?.accessToken,
      s.accessToken,
    ]
    for (const c of candidates) {
      if (typeof c === 'string' && c.startsWith(SESS_PREFIX)) return c
    }
  } catch { /* sessão corrompida — ignora */ }
  return null
}

/** Token de acesso v1 para `Authorization: Bearer …`, ou null se o painel ainda não emitiu. */
export function tokenSessaoV1(): string | null {
  const uid = userIdFromSession()
  if (!uid || ownerUserId !== uid) {
    limparMemoriaV1()
    return null
  }

  if (typeof accessCache === 'string' && accessCache.startsWith(SESS_PREFIX)) return accessCache
  return tokenFromSessionPayload()
}

export function refreshTokenSessaoV1(): string | null {
  // Mantido por compatibilidade de export; renovação usa POST /auth/v1-session.
  return null
}

export function setSessaoV1(accessToken: string, _refreshToken?: string, expectedUid?: string): void {
  if (!accessToken.startsWith(SESS_PREFIX)) return
  const uid = userIdFromSession()
  if (!uid || (expectedUid !== undefined && uid !== expectedUid)) {
    limparMemoriaV1()
    return
  }
  accessCache = accessToken
  ownerUserId = uid
}

export function clearSessaoV1(): void {
  sessionEpoch++
  garantirSessaoPromise = null

  const tok = accessCache
  accessCache = null
  ownerUserId = null
  removerChavesLegadasLocalStorage()

  if (tok) {
    const base = apiBaseUrl()
    v1SessionHttp
      .delete(`${base}/v1/sessions`, {
        headers: { Authorization: `Bearer ${tok}` },
      })
      .catch(() => { /* best-effort */ })
  }
}

aoSairDaSessao(clearSessaoV1)

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== SESSION_KEY) return
    sessionEpoch++
    garantirSessaoPromise = null
    limparMemoriaV1()
  })
}

type RespostaSessaoV1 = { accessToken: string; refreshToken?: string }

let garantirSessaoPromise: Promise<string | null> | null = null

/** Evita loop no interceptor ao renovar a sessão v1. */
export function isV1SessionEndpoint(url: string | undefined): boolean {
  const u = url ?? ''
  return /\/v1\/sessions\/refresh(?:\/|$|\?)/.test(u) || /\/auth\/v1-session(?:\/|$|\?)/.test(u)
}

/**
 * Garante um `oryon_sess_…` válido para `/v1/*` via `POST /auth/v1-session`
 * (cookie httpOnly na web, Bearer do app no native). Fila única (single-flight).
 */
export function garantirSessaoV1(): Promise<string | null> {
  if (!garantirSessaoPromise) {
    const p = executarGarantirSessaoV1().finally(() => {
      if (garantirSessaoPromise === p) garantirSessaoPromise = null
    })
    garantirSessaoPromise = p
  }
  return garantirSessaoPromise
}

async function executarGarantirSessaoV1(): Promise<string | null> {
  const startUid = userIdFromSession()
  if (!startUid) return null
  const epoch = sessionEpoch

  const gravarSeValido = (accessToken: string): string | null => {
    if (epoch !== sessionEpoch) return null
    if (userIdFromSession() !== startUid) return null
    if (!accessToken.startsWith(SESS_PREFIX)) return null
    setSessaoV1(accessToken, undefined, startUid)
    return accessToken
  }

  try {
    const headers: Record<string, string> = {}
    if (isNativePlatform()) {
      const painelToken = getAccessToken()
      if (painelToken) headers.Authorization = `Bearer ${painelToken}`
    }
    const res = await v1SessionHttp.post<RespostaSessaoV1>(
      `${apiBaseUrl()}/auth/v1-session`,
      {},
      { headers },
    )
    const tok = gravarSeValido(res.data.accessToken)
    if (tok) return tok
  } catch { /* limpa abaixo */ }

  if (epoch === sessionEpoch) {
    limparMemoriaV1()
    removerChavesLegadasLocalStorage()
  }
  return null
}

function expectedApiOrigin(): string {
  return new URL(
    apiBaseUrl(),
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
  ).origin
}

/** Caminho HTTP da requisição (relativo ao host), para decidir auth v1 vs legado. */
export function caminhoPareceV1(url: string | undefined, baseURL?: string): boolean {
  const u = url ?? ''
  const base = baseURL || apiBaseUrl()
  let resolved: URL
  try {
    resolved = new URL(u, base)
  } catch {
    return false
  }
  if (resolved.origin !== expectedApiOrigin()) return false
  const p = resolved.pathname
  return p === '/v1' || p.includes('/v1/')
}