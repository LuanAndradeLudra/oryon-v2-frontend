// ─── O cartão da marca (onda 5, §5.4) ────────────────────────────────────────
//
// Na aprovação de `preparar_kit_da_marca`, a prévia traz `kit { antes, depois, coresDaPagina, endereco, dominioDaConta }`.
// Aqui as cores viram amostras (antes → depois), a fonte aparece pelo nome e o logo novo aparece SÓ como imagem PNG,
// JPEG ou WebP: nunca SVG, nunca HTML. A prévia traz só o id do logo; a imagem é buscada no gateway com o login da
// pessoa. Tudo vem de uma página de fora: valida o formato e tira caractere invisível.

import { useEffect, useState } from 'react'
import { copilotoApi } from './api'
import { IconeC5 } from './IconesDoCopiloto'
import { limpo } from './fontes'

export const TITULO_DO_KIT = 'Encontrei estas cores, fonte e logo — uso e guardo?'

const HEX = /^#[0-9a-f]{6}$/i
/** O id do logo vira parte do endereço: só letras, números, hífen e sublinhado. */
const ID_DO_LOGO = /^[A-Za-z0-9_-]{1,80}$/
const TIPOS_DE_IMAGEM: Record<string, 'png' | 'jpeg' | 'webp'> = { 'image/png': 'png', png: 'png', 'image/jpeg': 'jpeg', jpeg: 'jpeg', jpg: 'jpeg', 'image/webp': 'webp', webp: 'webp' }
const MAIS_CORES = 12

interface LadoLido {
  cores: { primaria: string; secundaria: string; destaque: string } | null
  fonte: string | null
  /** `id`: nulo quando o logo não pode virar imagem (formato que não vale ou id torto). */
  logo: { tipo: string; tamanho: number; id: string | null } | null
}
export interface KitLido {
  antes: LadoLido
  depois: LadoLido
  coresDaPagina: Array<{ hex: string; uso: string }>
  dominioDaConta: boolean | null
}

const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const texto = (v: unknown, max = 80) => (typeof v === 'string' ? limpo(v, max).trim() : '')

function lado(v: unknown): LadoLido {
  const o = obj(v)
  const c = obj(o.cores)
  const l = obj(o.logo)
  const cores = HEX.test(texto(c.primaria)) && HEX.test(texto(c.secundaria)) && HEX.test(texto(c.destaque))
    ? { primaria: texto(c.primaria), secundaria: texto(c.secundaria), destaque: texto(c.destaque) } : null
  const tipo = texto(l.tipo, 40).toLowerCase()
  const imagem = TIPOS_DE_IMAGEM[tipo]
  const id = typeof l.id === 'string' && ID_DO_LOGO.test(l.id) ? l.id : null
  return { cores, fonte: texto(o.fonte) || null, logo: tipo ? { tipo, tamanho: Number(l.tamanho) > 0 ? Number(l.tamanho) : 0, id: imagem ? id : null } : null }
}

/** O kit como o contrato diz; sem os dois lados, nulo (a prévia cai no formato comum). */
export function lerKit(v: unknown): KitLido | null {
  const k = obj(v)
  if (!k.antes || !k.depois) return null
  const da = Array.isArray(k.coresDaPagina) ? k.coresDaPagina : []
  return {
    antes: lado(k.antes), depois: lado(k.depois),
    coresDaPagina: da.flatMap((x) => (HEX.test(texto(obj(x).hex)) ? [{ hex: texto(obj(x).hex), uso: texto(obj(x).uso, 40) }] : [])).slice(0, MAIS_CORES),
    dominioDaConta: k.dominioDaConta === true ? true : k.dominioDaConta === false ? false : null,
  }
}

const luz = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0)
/** Preto ou branco, o que tiver mais contraste com a amostra (sempre pelo menos 4,5 para 1). */
export const corDoTextoSobre = (hex: string) => ((luz(hex) + 0.05) / 0.05 >= 1.05 / (luz(hex) + 0.05) ? '#000000' : '#ffffff')

function Amostra({ hex, rotulo }: { hex: string; rotulo?: string }) {
  return (
    <span className="c5-amostra" style={{ background: hex, color: corDoTextoSobre(hex), display: 'inline-flex', alignItems: 'center', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--bd, rgba(128,128,128,.4))', fontSize: 12, fontFamily: 'monospace' }}>
      {rotulo ? `${rotulo} ` : ''}{hex}
    </span>
  )
}

const KB = (b: number) => `${Math.max(1, Math.round(b / 1024))} KB`
const nomeDoTipo = (t: string) => (TIPOS_DE_IMAGEM[t] ? TIPOS_DE_IMAGEM[t].toUpperCase() : t.replace('image/', '').replace('+xml', '').toUpperCase())

/** O logo novo como imagem: busca com o login da pessoa (o `<img src>` não leva credencial) e solta o endereço ao sair. */
function ImagemDoLogo({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    let url: string | null = null
    copilotoApi.logo(id).then((blob) => {
      if (!vivo) return
      url = URL.createObjectURL(blob)
      setSrc(url)
    }).catch(() => undefined)
    return () => {
      vivo = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id])
  return src ? <img src={src} alt="Logo encontrado" style={{ maxHeight: 48, maxWidth: 160, objectFit: 'contain', background: '#fff', borderRadius: 4, border: '1px solid var(--bd, rgba(128,128,128,.4))' }} /> : null
}

function LogoDoLado({ l, novo }: { l: LadoLido['logo']; novo: boolean }) {
  if (!l) return <span>{novo ? 'sem logo novo' : 'Sem logo'}</span>
  const resumo = `${nomeDoTipo(l.tipo)}${l.tamanho ? ` · ${KB(l.tamanho)}` : ''}`
  // Só PNG, JPEG e WebP viram imagem, e só a do logo novo; o resto é só o nome do tipo.
  return novo && l.id
    ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><ImagemDoLogo id={l.id} /><small>{resumo}</small></span>
    : <span>{resumo}</span>
}

const PAPEIS = [['primaria', 'Principal'], ['secundaria', 'Secundária'], ['destaque', 'Destaque']] as const

export function KitDaMarca({ kit, atencao }: { kit: KitLido; atencao: string }) {
  const { antes, depois } = kit
  const aviso = kit.dominioDaConta === true ? '' : atencao || (kit.dominioDaConta === false ? 'Esta página não é do site da empresa: confira se a marca é mesmo dela.' : 'A empresa não tem site nem Instagram cadastrado para comparar: confira se a página é dela.')
  return (
    <>
      {aviso && <div className="c5-alerta-d" role="alert"><IconeC5 nome="espera" /><span><bdi>{aviso}</bdi></span></div>}
      <dl className="c5-detalhes">
        {depois.cores && (
          <div className="c5-det c5-det-longo">
            <dt>Cores</dt>
            {PAPEIS.map(([k, nome]) => (
              <dd key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <small>{nome}</small>
                {antes.cores ? <Amostra hex={antes.cores[k]} /> : <span>cor padrão</span>}
                <span className="c5-seta" aria-hidden="true">→</span>
                <Amostra hex={depois.cores![k]} />
              </dd>
            ))}
          </div>
        )}
        <div className="c5-det">
          <dt>Fonte</dt>
          <dd><span className="c5-de"><bdi>{antes.fonte ?? 'A padrão'}</bdi></span><span className="c5-seta" aria-hidden="true">→</span><bdi>{depois.fonte ?? 'A padrão'}</bdi></dd>
        </div>
        <div className="c5-det">
          <dt>Logo</dt>
          <dd><LogoDoLado l={antes.logo} novo={false} /><span className="c5-seta" aria-hidden="true">→</span><LogoDoLado l={depois.logo} novo /></dd>
        </div>
        {kit.coresDaPagina.length > 0 && (
          <div className="c5-det c5-det-longo">
            <dt>Cores que achei na página</dt>
            <dd style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {kit.coresDaPagina.map((c, i) => <Amostra key={i} hex={c.hex} rotulo={c.uso} />)}
            </dd>
          </div>
        )}
      </dl>
    </>
  )
}
