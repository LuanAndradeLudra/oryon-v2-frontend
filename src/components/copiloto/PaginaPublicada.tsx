// ─── Os cartões da página publicada (26/12) ──────────────────────────────────
//
// Na aprovação: a página como vai ficar e, quando ela entrega o Wi-Fi, os campos da rede e da senha. Na resposta: a
// página no ar, com o link e o QR code para imprimir. A página é desenhada num iframe sem permissão nenhuma: não roda
// código, não envia formulário e não abre janela.

import { useEffect, useId, useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { baixarBlob } from './arquivosGerados'
import { avisar } from './avisos'
import { IconeC5 } from './IconesDoCopiloto'
import { enderecosNoTexto, lerPagina, paginasApi, type PaginaNoAr, type Wifi } from './paginas'
import { usePaginaPronta, type PaginaPronta } from './paginaPronta'
import { desenhoDoQr, imagemDoQr, qrDoTexto } from './qr'

/** O que a pessoa digitou, por arquivo; fica no cartão e vai ao servidor só ao aprovar. */
export interface WifiDoCartao {
  valores: Readonly<Record<string, Wifi>>
  aoMudar: (arquivoId: string, w: Wifi) => void
  travado: boolean
  /** A primeira página da aprovação, que começou a abrir com o cartão. */
  pagina?: PaginaPronta & { arquivoId: string | null }
  /** A página apareceu na folha: só então ela pode ser aprovada. */
  aoVer: (arquivoId: string) => void
}

/** A página em miniatura, no cartão curto: um desenho, sem foco nem toque. */
export const MiniaturaDaPagina = ({ html }: { html: string }) => (
  <span className="c5-pagina-mini" aria-hidden="true"><iframe title="Miniatura da página" sandbox="" tabIndex={-1} srcDoc={html} /></span>
)

function ComoVaiFicar({ arquivoId, pronta, aoVer }: { arquivoId: string; pronta?: WifiDoCartao['pagina']; aoVer?: (arquivoId: string) => void }) {
  const dada = pronta?.arquivoId === arquivoId ? pronta : null
  const propria = usePaginaPronta(dada ? null : arquivoId)
  const { html, erro, tentar } = dada ?? propria
  const [inteira, setInteira] = useState(false)
  useEffect(() => { if (html !== null) aoVer?.(arquivoId) }, [aoVer, arquivoId, html])
  if (erro) return <div className="c5-sem-previa"><span>Não consegui mostrar a página agora.</span><button type="button" className="c5-bt-sec" onClick={tentar}>Tentar de novo</button></div>
  return (
    <div className={cn('c5-pagina-previa', inteira && 'c5-inteira')} aria-busy={html === null}>
      {html === null ? <div className="c5-pagina-vem" role="status">Abrindo a página…</div> : <iframe title="Como a página vai ficar" sandbox="" tabIndex={inteira ? 0 : -1} srcDoc={html} />}
      {html !== null && <button type="button" className="c5-ampliar" aria-expanded={inteira} onClick={() => setInteira((x) => !x)}>{inteira ? 'Reduzir' : 'Ver inteira'}</button>}
    </div>
  )
}

function CamposDoWifi({ arquivoId, wifi }: { arquivoId: string; wifi: WifiDoCartao }) {
  const id = useId()
  const [visivel, setVisivel] = useState(false)
  const w = wifi.valores[arquivoId] ?? { rede: '', senha: '' }
  return (
    <div className="c5-wifi" role="group" aria-label="Wi-Fi que a página entrega">
      <h4>Falta preencher</h4>
      <label htmlFor={`${id}r`}>Nome da rede</label>
      <input id={`${id}r`} type="text" value={w.rede} maxLength={64} disabled={wifi.travado} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => wifi.aoMudar(arquivoId, { ...w, rede: e.target.value })} />
      <label htmlFor={`${id}s`}>Senha do Wi-Fi</label>
      <span className="c5-wifi-senha">
        <input id={`${id}s`} type={visivel ? 'text' : 'password'} value={w.senha} maxLength={128} disabled={wifi.travado} autoComplete="new-password" autoCapitalize="none" spellCheck={false} onChange={(e) => wifi.aoMudar(arquivoId, { ...w, senha: e.target.value })} />
        <button type="button" className="c5-lnk" aria-pressed={visivel} onClick={() => setVisivel((x) => !x)}>{visivel ? 'Ocultar' : 'Mostrar'}</button>
      </span>
      <small>A senha fica guardada na Oryon e não aparece nesta conversa.</small>
    </div>
  )
}

/** Na prévia da aprovação. `wifi` ausente: o cartão já foi decidido, então só a página. */
export function PaginaNaPrevia({ pagina, wifi }: { pagina: unknown; wifi?: WifiDoCartao }) {
  const p = lerPagina(pagina)
  if (!p) return null
  return (
    <>
      <ComoVaiFicar arquivoId={p.arquivoId} pronta={wifi?.pagina} aoVer={wifi?.aoVer} />
      {p.wifi === 'pedir' && wifi && <CamposDoWifi arquivoId={p.arquivoId} wifi={wifi} />}
    </>
  )
}

function CartaoDaPagina({ p }: { p: PaginaNoAr }) {
  const [pausada, setPausada] = useState(p.pausada)
  const [mudando, setMudando] = useState(false)
  useEffect(() => { setPausada(p.pausada) }, [p.pausada])
  // Direto no servidor, sem o Copiloto: pausar é a saída de segurança e não pode depender de nível nem de limite de uso.
  const mudar = () => {
    if (!p.id || mudando) return
    const alvo = !pausada
    setMudando(true)
    paginasApi.mudarSituacao(p.id, alvo).then(
      (ficou) => { setPausada(ficou); avisar(ficou ? 'Página pausada: o link parou de abrir' : 'Página no ar de novo') },
      () => avisar(alvo ? 'Não consegui pausar a página agora. Tente de novo.' : 'Não consegui voltar com a página ao ar agora. Tente de novo.', 'fechar', true),
    ).finally(() => setMudando(false))
  }
  const modulos = useMemo(() => qrDoTexto(p.link), [p.link])
  const qr = modulos && desenhoDoQr(modulos)
  const copiar = () => {
    const falhou = () => avisar('Não consegui copiar. Segure o link para copiar.', 'fechar', true)
    if (!navigator.clipboard) return falhou()
    navigator.clipboard.writeText(p.link).then(() => avisar('Link copiado'), falhou)
  }
  const baixar = () => { if (modulos) imagemDoQr(modulos).then((b) => baixarBlob(b, `qr-${p.endereco}.png`), () => avisar('Não consegui gerar a imagem do QR code.', 'fechar', true)) }
  return (
    <section className="c5-pagina-no-ar" data-endereco={p.endereco} tabIndex={-1} aria-label={`Página publicada: ${p.titulo}`}>
      <h5><bdi>{p.titulo}</bdi>{pausada && <small>Pausada</small>}</h5>
      <div className="c5-pagina-link">
        {qr && <svg viewBox={`0 0 ${qr.lado} ${qr.lado}`} role="img" aria-label="QR code da página" shapeRendering="crispEdges"><rect width={qr.lado} height={qr.lado} fill="#fff" /><path d={qr.d} fill="#000" /></svg>}
        <a href={p.link} target="_blank" rel="noopener noreferrer">{p.link.replace(/^https?:\/\//, '')}</a>
      </div>
      <div className="c5-pagina-acoes">
        <button type="button" className="c5-bt-sec" onClick={copiar}><IconeC5 nome="copiar" tamanho={16} />Copiar link</button>
        {qr && <button type="button" className="c5-bt-sec" onClick={baixar}><IconeC5 nome="baixar" tamanho={16} />Baixar QR code</button>}
        {p.id && <button type="button" className="c5-bt-sec" disabled={mudando} aria-busy={mudando} onClick={mudar}>{pausada ? 'Voltar ao ar' : 'Pausar'}</button>}
      </div>
    </section>
  )
}

/** As páginas que a resposta cita, conferidas no servidor; o que ele não reconhece fica só como link no texto. */
export function PaginasDaResposta({ texto }: { texto: string }) {
  const chave = enderecosNoTexto(texto).join(' ')
  const [paginas, setPaginas] = useState<PaginaNoAr[]>([])
  useEffect(() => {
    let vale = true
    if (!chave) return
    void Promise.all(chave.split(' ').map(paginasApi.noAr)).then((ps) => { if (vale) setPaginas(ps.filter((p) => p !== null)) })
    return () => { vale = false }
  }, [chave])
  return paginas.filter((p) => chave.split(' ').includes(p.endereco)).map((p) => <CartaoDaPagina key={p.endereco} p={p} />)
}
