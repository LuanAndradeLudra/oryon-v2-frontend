// ─── O painel de publicar da web (28/12) ─────────────────────────────────────
//
// Publicação manual, no modelo aprovado (o mesmo do app): UM painel, tudo já preenchido, dois cliques para publicar.
// No computador ele abre junto ao botão Publicar (um `MenuC5` com papel de diálogo, que já fecha com Esc e com o clique
// fora e devolve o foco ao botão); em tela estreita vira a folha de baixo que os menus já são. O mesmo painel serve para
// publicar, para ver que está no ar, para publicar as alterações, para tirar do ar e para colocar de volta. O que é
// secundário (etiqueta, mais opções, Wi-Fi, a confirmação de tirar do ar) troca o conteúdo do painel e tem "Voltar":
// numa subtela, o Esc volta um passo; no começo, fecha.
// Só existe com o servidor novo (`usePublicacaoManual` em modo `novo`); com o antigo, o botão Publicar não chega aqui.
// A senha do Wi-Fi fica só no estado deste painel (some quando ele fecha) e vai direto ao servidor: nunca para a
// conversa, para o rascunho, para um atributo da página nem para log.

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as TeclaNoPainel, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { tagsApi } from '@/services/api'
import type { Tag } from '@/types'
import type { ArquivoDoCopiloto } from './arquivosGerados'
import { avisar } from './avisos'
import { MenuC5 } from './Camada'
import { IconeC5 } from './IconesDoCopiloto'
import { wifiCompleto, type Wifi } from './paginas'
import { PEDIDO_DE_CADASTRO, porNoCampoDePedido, type Publicacao } from './publicar'
import {
  atualizarPaginas, comecoDosLinks, conferirPagina, copiarLink, mudarSituacaoDaPagina, publicarPagina,
  type Conferencia, type DadosDaPublicacao, type PublicacaoManual, type ResultadoDaConferencia,
} from './publicacaoManual'

/** O que o servidor disse da última tentativa de publicar, para o painel mostrar no lugar certo. */
interface Falha { mensagem: string; motivos: string[]; faltaOWifi: boolean }

type Tela = 'inicio' | 'etiqueta' | 'mais' | 'wifi' | 'tirar'

/** O que a pessoa mudou no painel, por página. Fica na memória enquanto a aba está aberta; a senha do Wi-Fi NÃO entra aqui. */
interface Rascunho { nome?: string; etiquetaId?: string | null; origem?: string; mensagemFinal?: string }
const rascunhos = new Map<string, Rascunho>()

/** As cores das etiquetas criadas por aqui (as mesmas da tela do contato). */
const CORES = ['#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#D97706', '#16A34A', '#64748B']
/** A largura do painel no computador. */
const LARGURA = 400

const NOME_NO_LINK = /^[a-z0-9]+(-[a-z0-9]+)*$/
const nomeValido = (s: string) => s.length >= 3 && s.length <= 40 && NOME_NO_LINK.test(s)
/** O que a pessoa digita vira um nome de link: minúsculas, sem acento, e o espaço vira hífen. */
const paraOLink = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_.]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-').slice(0, 40)
const oQueAcertar = (s: string) => (s.replace(/-/g, '').length < 3 ? 'Use pelo menos 3 letras ou números' : /^-|-$/.test(s) ? 'Não comece nem termine com hífen' : 'Use letras minúsculas, números e hífen')

/** "Nome, telefone e aceite", a partir do que o servidor conferiu. */
function camposLegiveis(campos: Conferencia['campos']): string {
  // O nome curto do campo, e não o texto inteiro do formulário (o do aceite é uma frase comprida).
  const CURTO: Record<string, string> = { nome: 'Nome', telefone: 'Telefone', email: 'E-mail', aceite: 'Aceite', mensagens: 'Receber mensagens' }
  const nomes = [...new Set(campos.map((c) => CURTO[c.chave.trim().toLowerCase()] ?? (c.rotulo.trim() || c.chave.trim()).slice(0, 24)).filter(Boolean))]
  if (!nomes.length) return 'Nome, telefone e aceite'
  // No meio da frase, a palavra comum perde a maiúscula ("Telefone" vira "telefone"; "WhatsApp" fica).
  const visiveis = nomes.slice(0, 4).map((n, i) => (i > 0 && /^\p{Lu}\p{Ll}+$/u.test(n.split(' ')[0]) ? n.charAt(0).toLowerCase() + n.slice(1) : n))
  const resto = nomes.length - visiveis.length
  if (resto > 0) return `${visiveis.join(', ')} e mais ${resto}`
  return visiveis.length > 1 ? `${visiveis.slice(0, -1).join(', ')} e ${visiveis[visiveis.length - 1]}` : visiveis[0]
}

const SOBRE_O_FORMULARIO = /formul[aá]rio|cadastro|nome|telefone|aceite/i
const cadastrosRecebidos = (n: number) => (n <= 0 ? 'Nenhum ainda' : n === 1 ? '1 cadastro' : `${n.toLocaleString('pt-BR')} cadastros`)

/** Por onde o Tab anda dentro do painel. */
const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled])'

const Pontos = () => (
  <svg className="c5-ic c5-ic-16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
)

/** Uma linha do bloco: o rótulo pequeno em cima e o valor embaixo. Com `aoClicar`, a linha inteira é o botão. */
function Linha({ rotulo, valor, aoClicar, tom, quebra }: {
  rotulo: string
  valor: ReactNode
  aoClicar?: () => void
  /** `ok`: conferido (o visto em teal). `falta`: o que falta para publicar (âmbar). */
  tom?: 'ok' | 'falta'
  /** O valor pode ocupar mais de uma linha (o motivo do servidor). */
  quebra?: boolean
}) {
  const classe = cn('c5-pub-ln', tom && `c5-pub-${tom}`, quebra && 'c5-pub-quebra')
  const miolo = (
    <>
      <span className="c5-pub-tx"><small>{rotulo}</small><b>{valor}</b></span>
      {aoClicar ? <span className="c5-pub-vai" aria-hidden="true"><IconeC5 nome="chev" tamanho={16} /></span> : tom === 'ok' ? <IconeC5 nome="check" tamanho={16} /> : null}
    </>
  )
  return aoClicar ? <button type="button" className={classe} onClick={aoClicar}>{miolo}</button> : <div className={classe}>{miolo}</div>
}

interface PropsDoPainel {
  /** Fecha o painel e devolve o foco ao botão Publicar. */
  aoFechar: () => void
  a: ArquivoDoCopiloto
  conversaId: string
  manual: PublicacaoManual
  falha: Falha | null
  /** Devolve se a página foi ao ar. */
  aoPublicar: (d: DadosDaPublicacao) => Promise<boolean>
  /** Fecha o painel e deixa o pedido na caixa, para a pessoa conferir e enviar. */
  aoPedir: (pedido: string) => void
}

/** O conteúdo do painel. Nasce quando ele abre e some quando fecha (e a senha do Wi-Fi vai junto). */
function Miolo({ aoFechar, a, conversaId, manual, falha, aoPublicar, aoPedir }: PropsDoPainel) {
  const { pagina, alterada, publicando } = manual
  const id = useId()
  const [tela, setTela] = useState<Tela>('inicio')
  const [conf, setConf] = useState<ResultadoDaConferencia | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [etiquetas, setEtiquetas] = useState<Tag[] | 'erro' | null>(null)
  const [lerEtiquetas, setLerEtiquetas] = useState(0)
  const chaveDoRascunho = `${conversaId}\n${a.nome}`
  const [rascunho, setRascunho] = useState<Rascunho>(() => rascunhos.get(chaveDoRascunho) ?? {})
  // A rede e a senha vivem só aqui: somem quando o painel fecha e nunca vão para o rascunho, para a conversa nem para log.
  const [wifi, setWifi] = useState<Wifi>({ rede: '', senha: '' })
  const [senhaVisivel, setSenhaVisivel] = useState(false)
  const [nova, setNova] = useState<{ nome: string; criando: boolean } | null>(null)
  const [menu, setMenu] = useState(false)
  const [mudando, setMudando] = useState(false)
  const refPainel = useRef<HTMLDivElement>(null)
  const refMenu = useRef<HTMLButtonElement>(null)
  const refOpcoes = useRef<HTMLDivElement>(null)
  const refNome = useRef<HTMLInputElement>(null)
  const refVolta = useRef<HTMLButtonElement>(null)
  /** O primeiro campo da subtela (Wi-Fi e mais opções): é ele que ganha o foco. */
  const refCampo = useRef<HTMLInputElement>(null)

  const mudar = (x: Partial<Rascunho>) => { const novo = { ...rascunho, ...x }; rascunhos.set(chaveDoRascunho, novo); setRascunho(novo) }
  const voltar = () => { setNova(null); setSenhaVisivel(false); setTela('inicio') }

  // Ao abrir: a situação e os cadastros de agora.
  useEffect(() => { atualizarPaginas(conversaId) }, [conversaId])

  // A conferência do servidor só importa quando o botão principal publica: a página nova ou as alterações.
  const precisaConferir = !pagina || alterada
  useEffect(() => {
    if (!precisaConferir) return
    let vale = true
    setConf(null)
    void conferirPagina(a.id).then((x) => { if (vale) setConf(x) })
    return () => { vale = false }
  }, [a.id, precisaConferir, tentativa])

  useEffect(() => {
    let vale = true
    setEtiquetas(null)
    tagsApi.list().then(({ data }) => { if (vale) setEtiquetas(Array.isArray(data) ? data : 'erro') }, () => { if (vale) setEtiquetas('erro') })
    return () => { vale = false }
  }, [lerEtiquetas])

  // Numa subtela, o Esc volta ao começo; com o menu "⋯" aberto, fecha só ele. O painel escuta no documento; este vem antes.
  useEffect(() => {
    if (tela === 'inicio' && !menu) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (menu) { setMenu(false); refMenu.current?.focus({ preventScroll: true }); return }
      setNova(null); setSenhaVisivel(false); setTela('inicio')
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [tela, menu])
  // O menu "⋯" fica dentro do painel (outro menu flutuante fecharia o painel no clique): o foco vai para a opção, e o clique fora fecha.
  useEffect(() => {
    if (!menu) return
    refOpcoes.current?.querySelector<HTMLElement>('.c5-opcao')?.focus({ preventScroll: true })
    const fora = (e: PointerEvent) => {
      const t = e.target as Node
      if (refOpcoes.current?.contains(t) || refMenu.current?.contains(t)) return
      setMenu(false)
    }
    document.addEventListener('pointerdown', fora, true)
    return () => document.removeEventListener('pointerdown', fora, true)
  }, [menu])
  // Começou a publicar numa subtela (não deveria): o progresso aparece no começo.
  useEffect(() => { if (publicando) setTela('inicio') }, [publicando])
  const idDaPagina = pagina?.id
  const situacaoDaPagina = pagina?.situacao
  // O menu "⋯" só existe com a página no ar, no começo do painel: fora disso ele não fica aberto por trás.
  useEffect(() => { if (situacaoDaPagina !== 'no_ar' || tela !== 'inicio' || publicando) setMenu(false) }, [situacaoDaPagina, tela, publicando])
  // O foco fica no painel: ao abrir, ao trocar de tela e quando o botão que o tinha some (publicou, tirou do ar).
  useEffect(() => {
    const el = refPainel.current
    if (!el) return
    if (tela !== 'inicio') { (refCampo.current ?? refVolta.current)?.focus({ preventScroll: true }); return }
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [tela, publicando, idDaPagina, situacaoDaPagina])
  // O Tab dá a volta dentro do painel: ele está no fim da página, e o foco cairia fora da tela.
  const prenderOTab = (e: TeclaNoPainel<HTMLDivElement>) => {
    const el = refPainel.current
    if (e.key !== 'Tab' || !el) return
    const focaveis = [...el.querySelectorAll<HTMLElement>(FOCAVEIS)]
    if (!focaveis.length) { e.preventDefault(); return }
    const [primeiro, ultimo] = [focaveis[0], focaveis[focaveis.length - 1]]
    if (e.shiftKey && (document.activeElement === primeiro || document.activeElement === el)) { e.preventDefault(); ultimo.focus() }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus() }
  }

  const c = conf?.tipo === 'pronta' ? conf.conferencia : null
  const recusa = conf?.tipo === 'recusada' ? conf.motivos : falha?.motivos.length ? falha.motivos : null
  const lista = Array.isArray(etiquetas) ? etiquetas : []
  const nomeNoLink = rascunho.nome ?? (c && nomeValido(c.nomeNoLink) ? c.nomeNoLink : paraOLink(a.nome.replace(/\.[a-z0-9]{2,5}$/i, '')).replace(/^-+|-+$/g, ''))
  const origem = rascunho.origem ?? c?.origem ?? ''
  const mensagemFinal = rascunho.mensagemFinal ?? c?.mensagemFinal ?? ''
  const etiqueta = lista.find((t) => t.id === rascunho.etiquetaId) ?? null
  const pedeWifi = Boolean(c?.pedeWifi) || Boolean(falha?.faltaOWifi)
  const faltaOWifi = pedeWifi && !pagina?.temEntrega
  const wifiPronto = !faltaOWifi || wifiCompleto(wifi)
  const comeco = c?.comecoDoLink || comecoDosLinks() || '…/p/'

  const publicar = () => {
    if (publicando) return
    if (!pagina && !nomeValido(nomeNoLink)) { avisar('Acerte o endereço para publicar', 'fechar'); refNome.current?.focus(); return }
    if (!wifiPronto) { setTela('wifi'); return }
    const dados: DadosDaPublicacao = pagina
      ? { conversaId, arquivo: a, paginaId: pagina.id }
      : { conversaId, arquivo: a, nomeNoLink, etiquetaIds: etiqueta ? [etiqueta.id] : [], origem, mensagemFinal }
    if (faltaOWifi) dados.entrega = wifi
    void aoPublicar(dados).then((foi) => { if (foi) setWifi({ rede: '', senha: '' }) })
  }
  const pedir = () => {
    const motivo = recusa?.[0] ?? ''
    aoPedir(!motivo || SOBRE_O_FORMULARIO.test(motivo) ? PEDIDO_DE_CADASTRO : `Ajuste a página para eu poder publicar. O que falta: ${motivo}`)
  }
  const mudarSituacao = (situacao: 'no_ar' | 'pausada') => {
    if (!pagina || mudando) return
    setMudando(true)
    void mudarSituacaoDaPagina(conversaId, pagina, situacao).then((foi) => {
      setMudando(false)
      if (!foi) { avisar(situacao === 'pausada' ? 'Não consegui tirar a página do ar agora. Tente de novo.' : 'Não consegui colocar a página no ar agora. Tente de novo.', 'fechar', true); return }
      avisar(situacao === 'pausada' ? 'Página fora do ar' : 'Página no ar de novo')
      setTela('inicio')
    })
  }
  const escolherEtiqueta = (etiquetaId: string | null) => { mudar({ etiquetaId }); setNova(null); setTela('inicio') }
  const criarEtiqueta = async () => {
    const n = nova?.nome.trim()
    if (!n || nova?.criando) return
    const igual = lista.find((t) => t.name.trim().toLowerCase() === n.toLowerCase())
    if (igual) { escolherEtiqueta(igual.id); return }
    setNova({ nome: n, criando: true })
    try {
      const { data } = await tagsApi.create(n, CORES[lista.length % CORES.length])
      if (typeof data?.id !== 'string') throw new Error('etiqueta_torta')
      setEtiquetas((l) => (Array.isArray(l) ? [...l, data] : [data]))
      escolherEtiqueta(data.id)
    } catch {
      setNova({ nome: n, criando: false })
      avisar('Não consegui criar a etiqueta. Tente de novo.', 'fechar', true)
    }
  }
  // Onde o navegador tem o compartilhar (celular, alguns computadores), o botão compartilha; nos outros, copia o link.
  const aparelho = navigator as unknown as { share?: (d: { title: string; url: string }) => Promise<void> }
  const podeCompartilhar = typeof aparelho.share === 'function'
  const compartilhar = (link: string) => {
    const copiar = () => copiarLink(link, 'Link copiado para compartilhar')
    if (typeof aparelho.share !== 'function') { copiar(); return }
    // Quem desiste de compartilhar não recebe aviso nenhum.
    aparelho.share({ title: pagina?.titulo || a.nome, url: link }).catch((e: unknown) => { if ((e as { name?: string } | null)?.name !== 'AbortError') copiar() })
  }

  // ── As linhas que se repetem ──
  const linhaDaConferencia = recusa
    ? <Linha rotulo="A página ainda não pode ser publicada" valor={recusa[0]} tom="falta" quebra />
    : !conf ? <Linha rotulo="Formulário" valor="Conferindo a página…" />
      : !c ? <Linha rotulo="Não consegui conferir a página" valor="Clique em Tentar de novo" tom="falta" />
        : <Linha rotulo="Formulário conferido" valor={camposLegiveis(c.campos)} tom="ok" />
  // Lidos fora da pergunta `wifiCompleto`: ela estreita o tipo, e no "não" o compilador deixa de enxergar os campos.
  const temRede = wifi.rede.trim().length > 0
  const temSenha = wifi.senha.trim().length > 0
  const linhaDoWifi = faltaOWifi && (
    <Linha rotulo="Wi-Fi dos visitantes" tom={wifiCompleto(wifi) ? undefined : 'falta'} aoClicar={() => setTela('wifi')}
      valor={temRede && temSenha ? <bdi>{wifi.rede.trim()}</bdi> : !temRede && !temSenha ? 'Falta a rede e a senha' : !temRede ? 'Falta o nome da rede' : 'Falta a senha'} />
  )
  // O botão principal de quem vai publicar: publica, pede o que falta ao Copiloto ou tenta conferir de novo.
  const botaoDePublicar = (rotulo: string) => (
    recusa ? <button type="button" className="c5-bt-pri c5-pub-bt" onClick={pedir}>{SOBRE_O_FORMULARIO.test(recusa[0] ?? '') ? 'Pedir ao Copiloto para incluir' : 'Pedir ao Copiloto para ajustar'}</button>
      : conf?.tipo === 'falhou' ? <button type="button" className="c5-bt-pri c5-pub-bt" onClick={() => setTentativa((n) => n + 1)}>Tentar de novo</button>
        : <button type="button" className="c5-bt-pri c5-pub-bt" disabled={!c || !wifiPronto} onClick={publicar}>{rotulo}</button>
  )
  const falhaNaTela = falha && !falha.motivos.length && <p className="c5-pub-aviso" role="alert">{falha.mensagem}</p>
  const avisosDaPagina = c?.avisos.slice(0, 2).map((t) => <p key={t} className="c5-pub-aviso">{t}</p>)
  const etiquetasDaPagina = !pagina?.etiquetaIds.length ? 'Sem etiqueta'
    : etiquetas === null ? 'Carregando…'
      : pagina.etiquetaIds.flatMap((x) => { const t = lista.find((e) => e.id === x); return t ? [t.name] : [] }).join(', ') || (pagina.etiquetaIds.length === 1 ? '1 etiqueta' : `${pagina.etiquetaIds.length} etiquetas`)

  let titulo: string
  let sub: string = a.nome
  let corpo: ReactNode
  if (tela === 'etiqueta') {
    titulo = 'Etiqueta do contato'
    sub = 'Quem preencher a página ganha esta etiqueta'
    corpo = (
      <>
        <div className="c5-pub-chips" role="group" aria-label="Etiqueta do contato">
          <button type="button" className="c5-op" aria-pressed={!etiqueta && !nova} onClick={() => escolherEtiqueta(null)}><span>Sem etiqueta</span></button>
          {lista.map((t) => <button key={t.id} type="button" className="c5-op" aria-pressed={etiqueta?.id === t.id && !nova} onClick={() => escolherEtiqueta(t.id)}><span><bdi>{t.name}</bdi></span></button>)}
          <button type="button" className="c5-op" aria-pressed={Boolean(nova)} onClick={() => setNova(nova ? null : { nome: '', criando: false })}><IconeC5 nome="mais" tamanho={14} /><span>Nova</span></button>
        </div>
        {etiquetas === null && <p className="c5-pub-nota" role="status">Carregando as etiquetas…</p>}
        {etiquetas === 'erro' && <p className="c5-pub-nota" role="alert">Não consegui carregar as etiquetas. <button type="button" className="c5-lnk" onClick={() => setLerEtiquetas((n) => n + 1)}>Tentar de novo</button></p>}
        {nova && (
          <>
            <input className="c5-pub-campo" type="text" aria-label="Nome da etiqueta nova" placeholder="Nome da etiqueta nova" value={nova.nome} maxLength={40} disabled={nova.criando} autoFocus
              onChange={(e) => setNova({ nome: e.target.value, criando: false })} onKeyDown={(e) => { if (e.key === 'Enter') void criarEtiqueta() }} />
            <div className="c5-pub-bs"><button type="button" className="c5-bt-pri c5-pub-bt" disabled={!nova.nome.trim() || nova.criando} aria-busy={nova.criando || undefined} onClick={() => void criarEtiqueta()}>Criar e usar esta etiqueta</button></div>
          </>
        )}
        <p className="c5-pub-nota">Quem já é contato não perde o nome nem as etiquetas: só ganha esta.</p>
      </>
    )
  } else if (tela === 'mais') {
    titulo = 'Mais opções'
    sub = 'Já vêm preenchidas; mude só se quiser'
    corpo = (
      <>
        <label className="c5-pub-rot" htmlFor={`${id}o`}>Origem que fica no contato</label>
        <input ref={refCampo} id={`${id}o`} className="c5-pub-campo" type="text" value={origem} maxLength={50} placeholder="De onde veio este contato" onChange={(e) => mudar({ origem: e.target.value })} />
        <label className="c5-pub-rot" htmlFor={`${id}m`}>Mensagem depois do envio</label>
        <textarea id={`${id}m`} className="c5-pub-campo" rows={3} value={mensagemFinal} maxLength={500} placeholder="O que a pessoa lê ao terminar" onChange={(e) => mudar({ mensagemFinal: e.target.value })} />
        <div className="c5-pub-bs"><button type="button" className="c5-bt-pri c5-pub-bt" onClick={voltar}>Concluir</button></div>
      </>
    )
  } else if (tela === 'wifi') {
    titulo = 'Wi-Fi dos visitantes'
    sub = 'A página mostra a rede e a senha a quem se cadastra'
    corpo = (
      <>
        <label className="c5-pub-rot" htmlFor={`${id}r`}>Nome da rede</label>
        <input ref={refCampo} id={`${id}r`} className="c5-pub-campo" type="text" value={wifi.rede} maxLength={64} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => setWifi({ ...wifi, rede: e.target.value })} />
        <label className="c5-pub-rot" htmlFor={`${id}s`}>Senha do Wi-Fi</label>
        <span className="c5-pub-senha">
          <input id={`${id}s`} className="c5-pub-campo" type={senhaVisivel ? 'text' : 'password'} value={wifi.senha} maxLength={128} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => setWifi({ ...wifi, senha: e.target.value })} />
          <button type="button" className="c5-lnk" aria-pressed={senhaVisivel} aria-label={senhaVisivel ? 'Ocultar a senha' : 'Mostrar a senha'} onClick={() => setSenhaVisivel((v) => !v)}>{senhaVisivel ? 'Ocultar' : 'Mostrar'}</button>
        </span>
        <p className="c5-pub-nota">A senha fica guardada na Oryon e não aparece na conversa.</p>
        <div className="c5-pub-bs"><button type="button" className="c5-bt-pri c5-pub-bt" onClick={voltar}>Concluir</button></div>
      </>
    )
  } else if (tela === 'tirar') {
    titulo = 'Tirar a página do ar?'
    corpo = (
      <>
        <p className="c5-pub-texto">O link para de funcionar na hora. A página continua guardada, e você pode publicar de novo quando quiser.</p>
        <div className="c5-pub-bs">
          <button type="button" className="c5-bt-pri c5-perigo c5-pub-bt" disabled={mudando} aria-busy={mudando || undefined} onClick={() => mudarSituacao('pausada')}>Tirar do ar</button>
          <button type="button" className="c5-bt-sec c5-pub-bt" onClick={voltar}>Cancelar</button>
        </div>
      </>
    )
  } else if (publicando) {
    titulo = pagina ? 'Publicando as alterações' : 'Publicando a página'
    corpo = (
      <>
        <div className="c5-pub-prog" role="status" aria-label={titulo}><i /></div>
        <p className="c5-pub-nota">Leva poucos segundos. Você pode fechar e continuar a conversa.</p>
      </>
    )
  } else if (pagina) {
    const noAr = pagina.situacao === 'no_ar'
    const link = pagina.link
    titulo = noAr ? 'Sua página está no ar' : 'Página fora do ar'
    corpo = (
      <>
        <div className={cn('c5-pub-link', !noAr && 'c5-pub-apagada')}>
          <span className="c5-pub-tx"><small>Endereço</small><b>{link ? link.replace(/^https?:\/\//, '') : pagina.endereco}</b></span>
          {noAr && link && <button type="button" className="c5-icbt" aria-label="Copiar o link" title="Copiar o link" onClick={() => copiarLink(link)}><IconeC5 nome="copiar" tamanho={16} /></button>}
          {noAr && <button ref={refMenu} type="button" className="c5-icbt" aria-label="Mais opções da publicação" title="Mais opções" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}><Pontos /></button>}
          {noAr && menu && (
            <div ref={refOpcoes} className="c5-pub-menu" role="menu" aria-label="Mais opções da publicação">
              <button type="button" className="c5-opcao c5-perigo" role="menuitem" onClick={() => { setMenu(false); setTela('tirar') }}>
                <span className="c5-txt"><span className="c5-nm">Tirar do ar</span><span className="c5-ds">O link para de funcionar. Dá para publicar de novo.</span></span>
              </button>
            </div>
          )}
        </div>
        {!noAr && <p className="c5-pub-nota">O link não abre enquanto a página está fora do ar. Ela continua guardada.</p>}
        {noAr && !link && <p className="c5-pub-nota">Este ambiente ainda não tem um endereço para as páginas.</p>}
        {alterada && <p className="c5-pub-aviso">{noAr ? 'A página mudou depois de ir ao ar. Quem abre o link ainda vê a versão anterior.' : 'A página mudou depois de ir ao ar. Ao voltar, o link mostra a versão anterior; depois é só publicar as alterações.'}</p>}
        <div className="c5-pub-gr">
          <Linha rotulo="Etiqueta de quem preencher" valor={etiquetasDaPagina} />
          <Linha rotulo="Cadastros recebidos" valor={cadastrosRecebidos(pagina.envios.total)} />
          {noAr && alterada && linhaDoWifi}
          {noAr && alterada && (recusa || conf?.tipo === 'falhou') && linhaDaConferencia}
        </div>
        {noAr && alterada && avisosDaPagina}
        {falhaNaTela}
        <div className="c5-pub-bs">
          {!noAr && <button type="button" className="c5-bt-pri c5-pub-bt" disabled={mudando} aria-busy={mudando || undefined} onClick={() => mudarSituacao('no_ar')}>Colocar no ar de novo</button>}
          {noAr && alterada && botaoDePublicar('Publicar alterações')}
          {noAr && <button type="button" className={cn(alterada ? 'c5-bt-sec' : 'c5-bt-pri', 'c5-pub-bt')} disabled={!link} onClick={() => { if (link) window.open(link, '_blank', 'noopener,noreferrer') }}>Abrir a página</button>}
          {noAr && <button type="button" className="c5-bt-sec c5-pub-bt" disabled={!link} onClick={() => { if (link) compartilhar(link) }}>{podeCompartilhar ? 'Compartilhar' : 'Copiar link'}</button>}
        </div>
      </>
    )
  } else {
    const valido = nomeValido(nomeNoLink)
    titulo = 'Publicar página'
    corpo = (
      <>
        <div className="c5-pub-end">
          <span id={`${id}c`}>{comeco}</span>
          <input ref={refNome} type="text" aria-label="Nome da página no link" aria-describedby={`${id}c ${id}e`} value={nomeNoLink} maxLength={40} placeholder="nome-da-pagina" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            onChange={(e) => mudar({ nome: paraOLink(e.target.value) })} />
        </div>
        <p id={`${id}e`} className={cn('c5-pub-st', !valido && 'c5-pub-falta')}>{valido && <IconeC5 nome="check" tamanho={16} />}<span>{valido ? 'Endereço válido' : oQueAcertar(nomeNoLink)}</span></p>
        <p className="c5-pub-nota">O final do link é criado ao publicar.</p>
        <div className="c5-pub-gr">
          <Linha rotulo="Etiqueta de quem preencher" valor={etiqueta ? <bdi>{etiqueta.name}</bdi> : 'Sem etiqueta'} aoClicar={() => setTela('etiqueta')} />
          {linhaDoWifi}
          {linhaDaConferencia}
          <Linha rotulo="Mais opções" valor="Origem do contato e mensagem final" aoClicar={() => setTela('mais')} />
        </div>
        {avisosDaPagina}
        {falhaNaTela}
        <div className="c5-pub-bs">{botaoDePublicar('Publicar')}</div>
        <p className="c5-pub-nota c5-pub-centro">
          {!recusa ? 'Você pode tirar do ar quando quiser.'
            : SOBRE_O_FORMULARIO.test(recusa[0] ?? '') ? 'Sem o formulário, quem abre a página não vira contato, e por isso ela não é publicada.'
              : 'O Copiloto ajusta a página, e depois é só publicar.'}
        </p>
      </>
    )
  }

  return (
    <div ref={refPainel} className="c5-pub-in" tabIndex={-1} onKeyDown={prenderOTab}>
      <div className="c5-pub-topo">
        {tela !== 'inicio' && <button ref={refVolta} type="button" className="c5-icbt" aria-label="Voltar" title="Voltar" onClick={voltar}><span className="c5-pub-volta"><IconeC5 nome="chev" tamanho={16} /></span></button>}
        <span className="c5-pub-t"><b>{titulo}</b><small><bdi>{sub}</bdi></small></span>
        <button type="button" className="c5-icbt" aria-label="Fechar" title="Fechar" onClick={aoFechar}><IconeC5 nome="fechar" tamanho={16} /></button>
      </div>
      <div key={publicando ? 'publicando' : tela} className="c5-pub-corpo">{corpo}</div>
    </div>
  )
}

/**
 * O botão Publicar com o servidor novo: diz em que pé a página está ("Publicar", "No ar", "Fora do ar") e o clique abre o
 * painel junto dele. Com alterações para publicar, ganha um ponto âmbar. Não depende de o Copiloto estar livre.
 */
export function PublicarNaWeb({ a, manual, publicacao, depois }: {
  a: ArquivoDoCopiloto
  manual: PublicacaoManual
  publicacao: Publicacao
  /** Na tela estreita a folha do arquivo cobre a conversa: ela fecha quando a pessoa precisa ver a conversa (o pedido ao Copiloto). */
  depois?: () => void
}) {
  const [aberta, setAberta] = useState(false)
  const [falha, setFalha] = useState<Falha | null>(null)
  const refBotao = useRef<HTMLButtonElement>(null)
  const estaAberta = useRef(false)
  estaAberta.current = aberta
  const vivo = useRef(true)
  useEffect(() => { vivo.current = true; return () => { vivo.current = false } }, [])
  const atual = useRef({ publicacao, depois })
  atual.current = { publicacao, depois }
  const fechar = useCallback(() => setAberta(false), [])
  const { conversaId, pagina, alterada } = manual
  if (!conversaId) return null

  const publicar = async (d: DadosDaPublicacao): Promise<boolean> => {
    setFalha(null)
    const r = await publicarPagina(d)
    if (r.tipo === 'publicada') return true
    if (r.tipo === 'antigo') {
      // O servidor deixou de ter a publicação manual no meio do caminho: vale o pedido ao Copiloto, como antes.
      setAberta(false)
      const { publicacao: p, depois: fecharAFolha } = atual.current
      if (p.ocupada) avisar('Não deu para publicar por aqui. Quando o Copiloto terminar, clique em Publicar de novo.', 'fechar', true)
      else { fecharAFolha?.(); p.pedir(a, Boolean(d.paginaId)) }
      return false
    }
    setFalha({ mensagem: r.mensagem, motivos: r.tipo === 'recusada' ? r.motivos : [], faltaOWifi: r.tipo === 'recusada' && r.faltaOWifi })
    // Com o painel fechado, a pessoa fica sabendo por um aviso.
    if (!vivo.current || !estaAberta.current) avisar(r.mensagem, 'fechar', true)
    return false
  }
  const pedir = (pedido: string) => {
    setAberta(false)
    depois?.()
    porNoCampoDePedido(pedido)
  }
  const fecharPeloPainel = () => { setAberta(false); refBotao.current?.focus({ preventScroll: true }) }

  const noAr = pagina?.situacao === 'no_ar'
  const rotulo = manual.publicando ? 'Publicando…' : !pagina ? 'Publicar' : noAr ? 'No ar' : 'Fora do ar'
  const nomeAcessivel = manual.publicando ? `Publicando ${a.nome}`
    : !pagina ? `Publicar ${a.nome}`
      : !noAr ? `${a.nome} está fora do ar. Ver as opções`
        : alterada ? `${a.nome} está no ar, com alterações para publicar` : `${a.nome} está no ar. Ver o link`
  return (
    <>
      <button ref={refBotao} type="button" className={cn(pagina ? 'c5-bt-sec' : 'c5-bt-pri', 'c5-publicar')} aria-haspopup="dialog" aria-expanded={aberta} aria-label={nomeAcessivel} onClick={() => setAberta((x) => !x)}>
        {rotulo}{noAr && alterada && !manual.publicando && <i className="c5-pub-pto" aria-hidden="true" />}
      </button>
      <MenuC5 aberto={aberta} aoFechar={fechar} ancora={refBotao} lado="baixo" alinhar="esquerda" largura={LARGURA} rotulo={`Publicar ${a.nome}`} papel="dialog" manterFoco className="c5-pub">
        <Miolo aoFechar={fecharPeloPainel} a={a} conversaId={conversaId} manual={manual} falha={falha} aoPublicar={publicar} aoPedir={pedir} />
      </MenuC5>
    </>
  )
}
