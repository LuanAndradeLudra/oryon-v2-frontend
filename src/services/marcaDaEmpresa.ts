// ─── Kit da marca da empresa (Copiloto: relatórios com a cara da clínica) ────
//
// Backend: /workspace/marca (JWT do app). Qualquer papel da conta lê; só o papel admin grava.
// O Copiloto lê o mesmo kit por outra rota e usa em todo PDF, HTML ou apresentação que criar.
// Contrato: docs/copiloto-v2/MARCA-E-RELATORIOS.md (Frente 3).
import { api } from './api'

export const FONTES_DA_MARCA = ['Inter', 'Roboto', 'Lato', 'Montserrat', 'Source Serif 4', 'Merriweather'] as const
export type FonteDaMarca = (typeof FONTES_DA_MARCA)[number]

export const ESTILOS_DA_MARCA = ['sobrio', 'moderno', 'classico'] as const
export type EstiloDaMarca = (typeof ESTILOS_DA_MARCA)[number]

export interface CoresDaMarca { primaria: string; secundaria: string; destaque: string }

export interface RodapeDaMarca {
  endereco?: string
  telefone?: string
  site?: string
  email?: string
  instagram?: string
}

export interface MarcaDaEmpresa {
  /** null = sem cores próprias: os documentos saem no padrão neutro. */
  cores: CoresDaMarca | null
  fonte: FonteDaMarca
  estilo: EstiloDaMarca
  tom: string | null
  /** Só o que está no kit. */
  rodape: RodapeDaMarca | null
  /** O que o Perfil da empresa já dá (endereço, telefone, site, Instagram; e-mail não tem padrão). */
  rodapeDoPerfil: RodapeDaMarca | null
  logo: { mime: string; tamanho: number } | null
  atualizadoEm: string | null
}

const CAMPOS_DO_RODAPE: Array<keyof RodapeDaMarca> = ['endereco', 'telefone', 'email', 'site', 'instagram']

/**
 * O rodapé que o Copiloto usa (a mesma regra do backend): campo a campo, vale o do kit quando
 * preenchido; senão, o do Perfil da empresa.
 */
export function combinarRodape(kit: RodapeDaMarca | null, perfil: RodapeDaMarca | null): RodapeDaMarca | null {
  const rodape: RodapeDaMarca = {}
  for (const campo of CAMPOS_DO_RODAPE) {
    const valor = kit?.[campo]?.trim() || perfil?.[campo]
    if (valor) rodape[campo] = valor
  }
  return Object.keys(rodape).length ? rodape : null
}

/** O que o PUT aceita (o logo vai pela rota própria; o rodapé do perfil se muda no próprio perfil). */
export type MarcaParaSalvar = Pick<MarcaDaEmpresa, 'cores' | 'fonte' | 'estilo' | 'tom' | 'rodape'>

/** Padrão neutro Oryon (o mesmo do `oryon_doc` sem kit): cinzas e verde-petróleo só no destaque. */
export const CORES_NEUTRAS: CoresDaMarca = { primaria: '#374151', secundaria: '#9CA3AF', destaque: '#0F766E' }

export const TIPOS_DO_LOGO = ['image/png', 'image/jpeg', 'image/svg+xml'] as const
export const LOGO_MAXIMO_BYTES = 512 * 1024
export const TOM_MAXIMO = 500

export const corValida = (hex: string) => /^#[0-9A-Fa-f]{6}$/.test(hex)

/** Antes de enviar: o mesmo limite do backend, para a pessoa não esperar o upload para saber. */
export function problemaDoLogo(arquivo: { type: string; size: number }): string | null {
  if (!(TIPOS_DO_LOGO as readonly string[]).includes(arquivo.type)) return 'O logo precisa ser PNG, JPEG ou SVG.'
  if (arquivo.size > LOGO_MAXIMO_BYTES) return 'O logo passa de 512 KB. Reduza a imagem e envie de novo.'
  return null
}

/** O erro do envio do logo em português claro (413 e 415 têm texto próprio). */
export function mensagemDoErroDoLogo(e: unknown): string {
  const status = (e as { response?: { status?: number } })?.response?.status
  if (status === 413) return 'O logo passa de 512 KB. Reduza a imagem e envie de novo.'
  if (status === 415) return 'Esse tipo de arquivo não serve. Envie o logo em PNG, JPEG ou SVG.'
  const msg = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message
  return typeof msg === 'string' ? msg : 'Não deu para enviar o logo agora. Tente de novo em instantes.'
}

export const marcaDaEmpresaApi = {
  ler: () => api.get<MarcaDaEmpresa>('/workspace/marca').then((r) => r.data),
  salvar: (marca: MarcaParaSalvar) => api.put<MarcaDaEmpresa>('/workspace/marca', marca).then((r) => r.data),
  /** Corpo cru: o próprio arquivo, com o Content-Type da imagem. O contrato não fixa a resposta: a tela relê o kit. */
  enviarLogo: (arquivo: File) =>
    api.put('/workspace/marca/logo', arquivo, { headers: { 'Content-Type': arquivo.type } }).then(() => undefined),
  removerLogo: () => api.delete('/workspace/marca/logo').then(() => undefined),
  /** Os bytes do logo (a rota exige o login do app, então não dá para usar a URL direto no <img>). */
  baixarLogo: () => api.get<Blob>('/workspace/marca/logo', { responseType: 'blob' }).then((r) => r.data),
}
