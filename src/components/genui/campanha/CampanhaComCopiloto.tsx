// "Nova campanha com o Copiloto" (§16, direção A): um fluxo NOVO de página inteira, não o modal. A pessoa
// escreve o pedido no Copiloto ao lado e a campanha toma forma seção por seção — objetivo → público
// (contagem e amostra mascarada) → mensagem (prévia de WhatsApp) → quando (regras da empresa) → custo e
// previsão → revisão —, cada passo com o raciocínio curto, num ritmo legível e com a tela rolando até a
// seção da vez. Parar, Pular e Assumir (editar qualquer seção) a qualquer momento.
//
// A única escrita é "Salvar como rascunho", pelo clique da pessoa: cria a campanha como RASCUNHO pela
// API que já existe. Nada é agendado nem disparado aqui.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CalendarClock, CircleSlash, Coins, Flag, MessageSquareText, Pencil, ShieldCheck, Users } from 'lucide-react'
import { tagsApi } from '@/services/api'
import { useCRMConfig } from '@/contexts/CRMConfigContext'
import { useIsMobile } from '@/hooks/useIsMobile'
import { textoDaJanela } from '@/components/copiloto/regrasDaEmpresa'
import type { WhatsAppTemplate } from '@/types'
import { interpretarPedido, type Plano } from '../interpretador'
import { preferePoucoMovimento } from '../movimento'
import { bloqueado, dataHoraDeBrasilia } from '../regras'
import { CopilotoLateral } from '../painel/CopilotoLateral'
import { escolherModeloPeloAssunto, variaveisDoModelo, type PedidoDeCampanha, type SecaoDaCampanha } from './pedidoDeCampanha'
import {
  faltaParaRascunho, lerModelosAprovados, lerPrevisao, lerPublico, lerQuando, montarRascunho, salvarRascunho,
  type Leitura, type PrevisaoLida, type PublicoLido, type QuandoLido,
} from './leiturasDaCampanha'
import '../direcoes/direcoes.css'
import '../painel/painelA.css'

export const SECOES: Array<{ id: SecaoDaCampanha; titulo: string; icone: typeof Flag; fazendo: string }> = [
  { id: 'objetivo', titulo: 'Objetivo', icone: Flag, fazendo: 'Lendo o objetivo do pedido…' },
  { id: 'publico', titulo: 'Público', icone: Users, fazendo: 'Procurando quem recebe…' },
  { id: 'mensagem', titulo: 'Mensagem', icone: MessageSquareText, fazendo: 'Procurando um modelo aprovado pelo assunto…' },
  { id: 'quando', titulo: 'Quando', icone: CalendarClock, fazendo: 'Conferindo o horário com as regras de envio da empresa…' },
  { id: 'custo', titulo: 'Custo e previsão', icone: Coins, fazendo: 'Calculando a previsão de respostas…' },
  { id: 'revisao', titulo: 'Revisão', icone: ShieldCheck, fazendo: 'Montando a revisão…' },
]

export const EXEMPLOS_DE_CAMPANHA = [
  'Campanha para quem não conversa com a gente há 90 dias, convidando para voltar. Terça de manhã.',
  'Campanha para todos que aceitam mensagens sobre a novidade, amanhã às 10h',
]

/** O tempo mínimo de cada seção à vista (o João achou a prévia anterior rápida demais). */
export const MINIMO_DA_SECAO = 1200

const pct = (v: number) => `${Math.round(v * 100)}%`
const numero = (v: number) => v.toLocaleString('pt-BR')

/** "AAAA-MM-DDTHH:mm" na hora local (o campo de data e hora). */
function paraCampo(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

interface Controle { id: number; ativo: boolean; pausado: boolean; pular: boolean; encerrar: boolean; acordar: Set<() => void> }
const novoControle = (id: number): Controle => ({ id, ativo: false, pausado: false, pular: false, encerrar: false, acordar: new Set() })

interface Passo { id: string; fazendo: string; feito: string | null; rodape?: string }

function SemDado({ children, estado = 'sem_dado' }: { children: ReactNode; estado?: 'sem_dado' | 'zero' | 'sem_permissao' | 'erro' }) {
  const rotulo = { sem_dado: 'Sem dado', zero: 'Zero', sem_permissao: 'Sem permissão', erro: 'Falhou' }[estado]
  return <div className="dv-estado" data-estado={estado}><span className="dv-estado-rotulo">{estado === 'sem_dado' && <CircleSlash size={14} aria-hidden="true" />}{rotulo}</span><p>{children}</p></div>
}

export function CampanhaComCopiloto({ minimoDaSecao = MINIMO_DA_SECAO }: { minimoDaSecao?: number }) {
  const celular = useIsMobile()
  const { stages } = useCRMConfig()
  const [etiquetas, setEtiquetas] = useState<Array<{ id: string; name: string }>>([])
  useEffect(() => { void tagsApi.list().then((r) => setEtiquetas(Array.isArray(r.data) ? r.data : [])).catch(() => setEtiquetas([])) }, [])
  const etapas = useMemo(() => (stages ?? []).map((s) => ({ key: s.key, label: s.label })), [stages])

  // ─── O que a campanha tem ───
  const [pedido, setPedido] = useState<PedidoDeCampanha | null>(null)
  const [publico, setPublico] = useState<Leitura<PublicoLido> | null>(null)
  const [modelos, setModelos] = useState<Leitura<WhatsAppTemplate[]> | null>(null)
  // Os modelos lidos uma vez servem ao pedido à IA (nome e corpo) e à seção da mensagem.
  const modelosLidos = useRef<Leitura<WhatsAppTemplate[]> | null>(null)
  const lerModelos = useCallback(async () => {
    const r = modelosLidos.current?.ok ? modelosLidos.current : await lerModelosAprovados()
    modelosLidos.current = r
    setModelos(r)
    return r
  }, [])
  const [modeloId, setModeloId] = useState<string | null>(null)
  const [casadas, setCasadas] = useState<string[]>([])
  const [quando, setQuando] = useState<QuandoLido | null>(null)
  const [quandoCampo, setQuandoCampo] = useState('')
  const [previsao, setPrevisao] = useState<Leitura<PrevisaoLida | null> | null>(null)
  const [nome, setNome] = useState('')
  const [literais, setLiterais] = useState<Record<number, string>>({})
  const [diasCampo, setDiasCampo] = useState('')

  // ─── A condução ───
  const ctl = useRef<Controle>(novoControle(0))
  const [fase, setFase] = useState<'parado' | 'lendo' | 'montando' | 'pausado'>('parado')
  const [texto, setTexto] = useState<string | null>(null)
  const [passos, setPassos] = useState<Passo[]>([])
  const [atual, setAtual] = useState(0)
  const [secaoDaVez, setSecaoDaVez] = useState<SecaoDaCampanha | null>(null)
  const [prontas, setProntas] = useState<Set<SecaoDaCampanha>>(new Set())
  const [resposta, setResposta] = useState<{ texto: string; tom: 'ok' | 'aviso' } | null>(null)
  const [assumiu, setAssumiu] = useState(false)
  const [salvo, setSalvo] = useState<{ estado: 'salvando' } | { estado: 'ok'; nome: string } | { estado: 'erro'; motivo: string } | null>(null)

  const refs = useRef<Partial<Record<SecaoDaCampanha, HTMLElement | null>>>({})
  // A tela rola até a seção que está sendo preenchida.
  useEffect(() => {
    if (!secaoDaVez) return
    refs.current[secaoDaVez]?.scrollIntoView?.({ behavior: preferePoucoMovimento() ? 'auto' : 'smooth', block: 'start' })
  }, [secaoDaVez])

  const modelo = modelos?.ok ? modelos.dado.find((m) => m.id === modeloId) ?? null : null
  const variaveis = modelo ? variaveisDoModelo(modelo) : []
  const publicoLido = publico?.ok ? publico.dado : null
  const dadosDoRascunho = { nome, modelo, publico: publicoLido, literais }
  const falta = faltaParaRascunho(dadosDoRascunho)

  const acordar = (c: Controle) => { for (const f of c.acordar) f(); c.acordar.clear() }
  const dormir = (c: Controle, ms: number) => new Promise<void>((r) => {
    if (c.pular || ms <= 0) { r(); return }
    const fim = () => { clearTimeout(t); r() }
    const t = setTimeout(() => { c.acordar.delete(fim); r() }, ms)
    c.acordar.add(fim)
  })
  const seguir = async (c: Controle) => { while (c.pausado && !c.encerrar) await new Promise<void>((r) => c.acordar.add(r)) }
  const concluir = (i: number, feito: string) => setPassos((ps) => ps.map((p, k) => (k === i ? { ...p, feito } : p)))

  /** Lê e preenche uma seção; devolve o raciocínio curto do passo. */
  const preencher = useCallback(async (s: SecaoDaCampanha, p: PedidoDeCampanha): Promise<string> => {
    switch (s) {
      case 'objetivo':
        setNome((n) => (n && assumiu ? n : p.nome))
        return `Entendi o objetivo: ${p.objetivo.replace(/\.$/, '')}. Tipo: ${p.tipo.toLowerCase()}, pelo WhatsApp com modelo aprovado.`
      case 'publico': {
        const r = await lerPublico(p.publico)
        setPublico(r)
        if (p.publico.tipo === 'sumidos') setDiasCampo(String(p.publico.dias))
        if (!r.ok) return `Não consegui ler o público: ${r.motivo}`
        const d = r.dado
        const semDias = p.publico.tipo === 'sumidos' && !p.publico.diasDito ? ' Você não disse há quanto tempo: usei 90 dias.' : ''
        if (!d.total) return `Procurei ${d.descricao}: ninguém.${semDias}`
        return `Procurei ${d.descricao}: ${d.noTeto ? 'pelo menos ' : ''}${numero(d.total)} ${d.total === 1 ? 'contato' : 'contatos'}${d.base !== null ? `, de ${numero(d.base)} que aceitam mensagens` : ''}.${semDias}`
      }
      case 'mensagem': {
        const r = await lerModelos()
        if (!r.ok) return `Não consegui ler os modelos aprovados: ${r.motivo}`
        if (!r.dado.length) { setModeloId(null); return 'Não há modelo aprovado pela Meta nesta conta: sem modelo, o WhatsApp não deixa começar a conversa.' }
        const e = escolherModeloPeloAssunto(r.dado, p.assunto)
        if (!e) {
          setModeloId(null)
          setCasadas([])
          return `Nenhum dos ${r.dado.length} modelos aprovados fala de “${p.assunto.slice(0, 3).join(', ') || 'o assunto do pedido'}”: não escolhi um sem relação. Escolha um na lista ou peça “use um modelo sobre …”.`
        }
        setModeloId(e.modelo.id)
        setCasadas(e.casadas)
        setLiterais({})
        return `Escolhi “${e.modelo.name}” entre ${r.dado.length} ${r.dado.length === 1 ? 'modelo aprovado' : 'modelos aprovados'}: ele fala de ${e.casadas.slice(0, 3).join(', ')}.`
      }
      case 'quando': {
        const q = await lerQuando(p.quando)
        setQuando(q)
        setQuandoCampo(paraCampo(q.propostoEm))
        const semQuando = p.quandoDito ? '' : 'Você não disse quando: '
        if (!q.conferido) return `${semQuando}propus ${dataHoraDeBrasilia(q.propostoEm)}, mas não consegui ler as regras de envio da empresa: confira o horário.`
        if (q.conflito) return `${semQuando}${p.quando.descricao} cai em “${textoDaJanela(q.conflito)}”: propus ${dataHoraDeBrasilia(q.propostoEm)}, o primeiro horário livre.`
        return `${semQuando}${p.quandoDito ? `${p.quando.descricao.charAt(0).toUpperCase()}${p.quando.descricao.slice(1)}` : 'O próximo horário'} respeita ${q.regras ? `as ${q.regras} janelas sem disparo` : 'as regras (a empresa não tem janelas sem disparo)'}: ${dataHoraDeBrasilia(q.propostoEm)}.`
      }
      case 'custo': {
        const r = await lerPrevisao()
        setPrevisao(r)
        const semPreco = 'Sem o preço por conversa da Meta ligado ao app, não estimei custo.'
        if (!r.ok) return `Não consegui ler as campanhas enviadas: ${r.motivo} ${semPreco}`
        if (!r.dado) return `Não há campanha enviada com entrega para comparar: não previ respostas. ${semPreco}`
        return `As últimas ${r.dado.campanhas} campanhas tiveram ${pct(r.dado.taxa)} de resposta. ${semPreco}`
      }
      case 'revisao':
        return 'Pronto para você revisar. Nada foi criado: o rascunho só é salvo quando você clicar.'
    }
  }, [assumiu, lerModelos])

  const pedir = useCallback(async (pedidoTexto: string) => {
    if (ctl.current.ativo) return
    const c = novoControle(ctl.current.id + 1)
    c.ativo = true
    ctl.current = c
    setResposta(null)
    setTexto(pedidoTexto)
    setFase('lendo')
    setPassos([{ id: 'ler', fazendo: 'Lendo o pedido…', feito: null }])
    setAtual(0)
    const t0 = Date.now()
    const lidos = await lerModelos()
    const plano = await interpretarPedido(pedidoTexto, {
      tela: 'campanha', spec: null, selecionado: null, catalogo: [],
      campanha: { etiquetas, etapas, atual: pedido, modelos: lidos.ok ? lidos.dado : [] },
    }).catch((): Plano => ({ tipo: 'nada', resposta: 'Não consegui ler o pedido agora. Tente de novo.', entendeu: false }))
    await dormir(c, minimoDaSecao - (Date.now() - t0))
    const rodape = plano.origem?.linha
    if (rodape) setPassos((ps) => ps.map((p, k) => (k === 0 ? { ...p, rodape } : p)))
    if (plano.tipo !== 'campanha') {
      concluir(0, 'Não consegui transformar o pedido em campanha.')
      setAtual(1)
      c.ativo = false
      setFase('parado')
      setResposta({ texto: plano.resposta, tom: 'aviso' })
      return
    }
    const novo = plano.pedido
    const tudo = plano.secoes.length === SECOES.length
    concluir(0, tudo ? `Entendi: ${novo.tipo.toLowerCase()} — ${novo.publico.tipo === 'sumidos' ? `quem não conversa há ${novo.publico.dias} dias` : novo.publico.tipo === 'filtro' ? 'um segmento da base' : 'todos que aceitam mensagens'}, ${novo.quando.descricao}.` : plano.resposta)
    setPedido(novo)
    if (tudo) { setProntas(new Set()); setSalvo(null); setAssumiu(false) } else setProntas((x) => { const n = new Set(x); for (const s of plano.secoes) n.delete(s); return n })
    setPassos((ps) => [...ps, ...plano.secoes.map((s) => ({ id: s, fazendo: SECOES.find((x) => x.id === s)!.fazendo, feito: null }))])
    setFase('montando')

    let feitas = 0
    for (let i = 0; i < plano.secoes.length; i++) {
      await seguir(c)
      if (c.encerrar || ctl.current !== c) break
      const s = plano.secoes[i]
      setAtual(i + 1)
      setSecaoDaVez(s)
      const t = Date.now()
      const feito = await preencher(s, novo)
      await dormir(c, minimoDaSecao - (Date.now() - t))
      concluir(i + 1, feito)
      setProntas((x) => new Set(x).add(s))
      feitas++
    }
    setSecaoDaVez(null)
    setAtual(Number.MAX_SAFE_INTEGER)
    c.ativo = false
    setFase('parado')
    if (c.encerrar && feitas < plano.secoes.length) {
      setPassos((ps) => ps.filter((p) => p.feito !== null))
      setResposta({ texto: 'Parei aqui. O que já está preenchido fica; peça de novo para continuar ou edite as seções.', tom: 'aviso' })
    } else setResposta({ texto: plano.resposta, tom: 'ok' })
  }, [etiquetas, etapas, pedido, preencher, lerModelos, minimoDaSecao])

  const pausar = () => { const c = ctl.current; if (c.ativo && !c.pular) { c.pausado = true; setFase('pausado') } }
  const continuar = () => { const c = ctl.current; if (c.pausado) { c.pausado = false; acordar(c); setFase('montando') } }
  const pular = () => { const c = ctl.current; if (c.ativo) { c.pular = true; c.pausado = false; acordar(c); setFase('montando') } }
  const encerrar = () => { const c = ctl.current; if (c.ativo) { c.encerrar = true; c.pausado = false; acordar(c) } }
  /** Assumir: o Copiloto termina as leituras de uma vez e todas as seções ficam editáveis. */
  const assumir = () => { setAssumiu(true); if (ctl.current.ativo) pular() }

  const relerPublico = async () => {
    if (!pedido || pedido.publico.tipo !== 'sumidos') return
    const dias = Math.max(1, Math.min(730, Number(diasCampo) || pedido.publico.dias))
    const p: PedidoDeCampanha = { ...pedido, publico: { tipo: 'sumidos', dias, diasDito: true }, objetivo: `Trazer de volta quem não conversa com a gente há ${dias} dias.` }
    setPedido(p)
    setPublico(null)
    setPublico(await lerPublico(p.publico))
  }

  const salvar = async () => {
    const dto = montarRascunho(dadosDoRascunho)
    if (!dto || salvo?.estado === 'salvando' || salvo?.estado === 'ok') return
    setSalvo({ estado: 'salvando' })
    try {
      const c = await salvarRascunho(dto)
      setSalvo({ estado: 'ok', nome: c?.name ?? dto.name })
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
      setSalvo({ estado: 'erro', motivo: Array.isArray(msg) ? msg.join(' ') : msg ?? 'Não foi possível salvar o rascunho agora.' })
    }
  }

  // ─── Desenho ───
  const ocupado = fase !== 'parado'
  const situacao = (s: SecaoDaCampanha): 'feito' | 'atual' | 'futuro' => (secaoDaVez === s ? 'atual' : prontas.has(s) ? 'feito' : 'futuro')
  const tudoPronto = !ocupado && SECOES.every((s) => prontas.has(s.id))
  const conflitoEditado = quando && quandoCampo ? bloqueado(new Date(quandoCampo).getTime(), quando.janelas) : null
  const respostas = previsao?.ok && previsao.dado && publicoLido ? Math.round(publicoLido.total * previsao.dado.taxa) : null

  const corpoDaPrevia = (corpo: string) => corpo.replace(/\{\{(\d+)\}\}/g, (_, k) => {
    const v = variaveis.find((x) => x.posicao === Number(k))
    if (v?.campo === 'displayName') return publicoLido?.primeiroNome ?? '[primeiro nome]'
    return (literais[Number(k)] ?? '').trim() || `[${v?.nome ?? `variável ${k}`}]`
  })

  const secao = (id: SecaoDaCampanha, corpo: ReactNode) => {
    const s = SECOES.find((x) => x.id === id)!
    const sit = situacao(id)
    const Icone = s.icone
    return (
      <section key={id} ref={(el) => { refs.current[id] = el }} className="dv-secao" data-situacao={sit} aria-busy={sit === 'atual'} aria-labelledby={`camp-s-${id}`}>
        <header className="dv-secao-cab">
          <span className="dv-secao-num" aria-hidden="true"><Icone size={16} /></span>
          <h2 id={`camp-s-${id}`} className="dv-secao-titulo">{s.titulo}</h2>
          <span className="dv-secao-estado">{sit === 'feito' ? (assumiu ? 'com você' : 'pronto') : sit === 'atual' ? 'o Copiloto está preenchendo' : pedido ? 'a seguir' : ''}</span>
          {sit === 'feito' && !assumiu && id !== 'revisao' && <button type="button" className="dv-bt dv-secao-editar" onClick={assumir}><Pencil size={13} />Editar</button>}
        </header>
        <div className="dv-secao-corpo">
          {sit === 'futuro' ? <div className="dv-planta-vazia" aria-hidden="true" /> : <div className="dv-entra">{corpo}</div>}
        </div>
      </section>
    )
  }

  if (celular) {
    return (
      <div className="dv dv-a flex-1 overflow-y-auto">
        <div className="dv-camp-inicio">
          <span className="dv-sobretitulo">Campanhas · nova</span>
          <h1 className="dv-titulo">Nova campanha com o Copiloto</h1>
          <p className="dv-sub">A campanha montada pelo Copiloto abre no computador: no celular a tela fica apertada demais para acompanhar seção por seção.</p>
          <Link to="/campaigns" className="dv-link">Voltar para Campanhas</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="dv dv-a dv-camp-pagina flex-1 min-w-0 overflow-hidden">
      <div className="dv-camp-topo">
        <Link to="/campaigns" className="dv-icbt" aria-label="Voltar para Campanhas" title="Voltar para Campanhas"><ArrowLeft size={16} /></Link>
        <span className="dv-sobretitulo">Campanhas · nova com o Copiloto</span>
      </div>
      <div className="dv-corpo">
        <div className="dv-conteudo">
          <div className="dv-camp">
            <header className="dv-painel-cab">
              <div className="dv-painel-tit">
                <h1 className="dv-titulo">Nova campanha com o Copiloto</h1>
                <p className="dv-sub">Escreva o pedido no Copiloto ao lado: a campanha toma forma aqui, seção por seção. Você pode parar ou assumir a qualquer momento. Nada é criado até você clicar em “Salvar como rascunho”.</p>
              </div>
            </header>

            {texto && (
              <div className="dv-camp-pedido">
                <span className="dv-sobretitulo">Pedido</span>
                <p>“{texto}”</p>
              </div>
            )}

            <div className="dv-secoes">
              {secao('objetivo', pedido && (
                <>
                  <p className="dv-campo-grande">{pedido.objetivo}</p>
                  <dl className="dv-pares">
                    <div><dt>Tipo</dt><dd>{pedido.tipo}</dd></div>
                    <div><dt>Canal</dt><dd>WhatsApp, com modelo aprovado</dd></div>
                    <div>
                      <dt><label htmlFor="camp-nome">Nome</label></dt>
                      <dd>{assumiu ? <input id="camp-nome" className="dv-input" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} /> : <span id="camp-nome">{nome}</span>}</dd>
                    </div>
                  </dl>
                </>
              ))}

              {secao('publico', !publico ? <div className="dv-esq" aria-hidden="true"><span style={{ width: '40%' }} /><span style={{ width: '80%' }} /></div> : !publico.ok
                ? <SemDado estado={publico.semPermissao ? 'sem_permissao' : 'erro'}>{publico.motivo}</SemDado>
                : (
                  <>
                    <div className="dv-publico-num">
                      <span className="dv-num-valor dv-num-tab">{publico.dado.noTeto ? '≥ ' : ''}{numero(publico.dado.total)}</span>
                      <span className="dv-detalhe">{publico.dado.total === 1 ? 'contato' : 'contatos'}{publico.dado.base !== null ? `, de ${numero(publico.dado.base)} que aceitam mensagens` : ''}</span>
                    </div>
                    <div className="dv-chips">{publico.dado.chips.map((c) => <span key={c} className="dv-chip">{c}</span>)}</div>
                    {publico.dado.total ? (
                      <table className="dv-tabela dv-amostra-tab">
                        <caption>Amostra (nomes e telefones mascarados)</caption>
                        <thead><tr><th scope="col">Contato</th><th scope="col">Telefone</th><th scope="col" data-num>{pedido?.publico.tipo === 'sumidos' ? 'Último contato' : 'Etapa'}</th></tr></thead>
                        <tbody>{publico.dado.amostra.map((a) => <tr key={a.id}><td>{a.nome}</td><td className="dv-num-tab">{a.telefone}</td><td data-num>{a.detalhe ?? '—'}</td></tr>)}</tbody>
                      </table>
                    ) : <SemDado estado="zero">Ninguém em: {publico.dado.descricao}.</SemDado>}
                    {assumiu && pedido?.publico.tipo === 'sumidos' && (
                      <div className="dv-campo-editavel">
                        <label htmlFor="camp-dias">Sem conversar há mais de (dias)</label>
                        <span className="flex gap-2 items-center">
                          <input id="camp-dias" className="dv-input" type="number" min={1} max={730} value={diasCampo} onChange={(e) => setDiasCampo(e.target.value)} style={{ width: 110 }} />
                          <button type="button" className="dv-bt" onClick={() => { void relerPublico() }}>Reler o público</button>
                        </span>
                      </div>
                    )}
                    {assumiu && pedido?.publico.tipo !== 'sumidos' && <p className="dv-nota">Para mudar o público, peça ao Copiloto (“só quem tem a etiqueta X”, “quem não conversa há 180 dias”).</p>}
                  </>
                ))}

              {secao('mensagem', !modelos ? null : !modelos.ok
                ? <SemDado estado={modelos.semPermissao ? 'sem_permissao' : 'erro'}>{modelos.motivo}</SemDado>
                : !modelos.dado.length ? <SemDado>Não há modelo aprovado pela Meta nesta conta. Sem modelo, o WhatsApp não deixa iniciar a conversa.</SemDado>
                  : (
                    <div className="dv-msg">
                      <div>
                        {!modelo && (
                          <div className="dv-estado" data-estado="sem_dado">
                            <span className="dv-estado-rotulo"><CircleSlash size={14} aria-hidden="true" />Nenhum modelo sobre o assunto</span>
                            <p>Nenhum modelo aprovado fala de “{pedido?.assunto.slice(0, 3).join(', ')}”. Escolha um abaixo ou peça ao Copiloto um modelo sobre outro assunto.</p>
                          </div>
                        )}
                        <div className="dv-campo-editavel" style={{ marginTop: 10 }}>
                          <label htmlFor="camp-modelo">Modelo aprovado</label>
                          <select id="camp-modelo" className="dv-select" value={modeloId ?? ''} onChange={(e) => { setModeloId(e.target.value || null); setCasadas([]); setLiterais({}) }} disabled={ocupado}>
                            <option value="">Escolha um modelo…</option>
                            {modelos.dado.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                          </select>
                        </div>
                        {modelo && (
                          <dl className="dv-pares" style={{ marginTop: 10 }}>
                            <div><dt>Categoria</dt><dd>{modelo.category === 'MARKETING' ? 'Marketing' : modelo.category === 'UTILITY' ? 'Utilidade' : 'Autenticação'} · aprovado pela Meta</dd></div>
                            {casadas.length > 0 && <div><dt>Por que este</dt><dd>fala de {casadas.slice(0, 3).join(', ')}</dd></div>}
                          </dl>
                        )}
                        {variaveis.map((v) => (
                          <div key={v.posicao} className="dv-campo-editavel" style={{ marginTop: 8 }}>
                            <label htmlFor={`camp-var-${v.posicao}`}>{`{{${v.posicao}}}`} · {v.nome}</label>
                            {v.campo
                              ? <span id={`camp-var-${v.posicao}`} className="dv-detalhe">vem do {v.rotulo}</span>
                              : <input id={`camp-var-${v.posicao}`} className="dv-input" placeholder="Texto fixo para todos" value={literais[v.posicao] ?? ''} onChange={(e) => setLiterais((x) => ({ ...x, [v.posicao]: e.target.value }))} />}
                          </div>
                        ))}
                      </div>
                      {modelo && (
                        <figure className="dv-wpp" aria-label="Prévia da mensagem no WhatsApp">
                          <figcaption>Prévia no WhatsApp</figcaption>
                          <div className="dv-wpp-balao">
                            {modelo.headerType === 'TEXT' && modelo.headerText && <b className="dv-wpp-cab">{modelo.headerText}</b>}
                            <p>{corpoDaPrevia(modelo.body)}</p>
                            {modelo.footer && <small>{modelo.footer}</small>}
                            <span className="dv-wpp-hora">{quando ? new Date(quando.propostoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '09:00'}</span>
                          </div>
                          {(modelo.buttons ?? []).length > 0 && <div className="dv-wpp-botoes">{(modelo.buttons ?? []).map((b, i) => <span key={i}>{b.text}</span>)}</div>}
                        </figure>
                      )}
                    </div>
                  ))}

              {secao('quando', quando && pedido && (
                <>
                  <dl className="dv-pares">
                    <div><dt>Pedido</dt><dd>{pedido.quandoDito ? `${pedido.quando.descricao} (${dataHoraDeBrasilia(quando.pedidoEm)})` : 'não dito: o próximo horário permitido'}</dd></div>
                    <div><dt>Regras da empresa</dt><dd>{!quando.conferido ? 'não consegui ler; confira' : quando.regras ? `${quando.regras} ${quando.regras === 1 ? 'janela' : 'janelas'} sem disparo conferidas` : 'nenhuma janela sem disparo'}</dd></div>
                    {quando.conflito && <div><dt>Conflito</dt><dd className="dv-atencao">{textoDaJanela(quando.conflito)}</dd></div>}
                  </dl>
                  <div className="dv-quando" data-conflito={!!(conflitoEditado ?? quando.conflito)}>
                    <label htmlFor="camp-quando" className="dv-sobretitulo">{quando.conflito ? 'Proposto (primeiro horário livre)' : 'Proposto'}</label>
                    {assumiu
                      ? <input id="camp-quando" className="dv-input" type="datetime-local" value={quandoCampo} onChange={(e) => setQuandoCampo(e.target.value)} />
                      : <span id="camp-quando" className="dv-campo-grande">{dataHoraDeBrasilia(quando.propostoEm)}</span>}
                    {assumiu && conflitoEditado && <span className="dv-atencao">Este horário cai em “{textoDaJanela(conflitoEditado)}”.</span>}
                  </div>
                  <p className="dv-nota">O horário fica anotado na revisão: o rascunho não agenda. Agendar fica fora desta prévia; na versão final passa pelo cartão de aprovação.</p>
                </>
              ))}

              {secao('custo', (
                <div className="dv-custo">
                  <div className="dv-custo-item"><span className="dv-sobretitulo">Contatos</span><span className="dv-num-valor dv-num-tab">{publicoLido ? numero(publicoLido.total) : '—'}</span></div>
                  <div className="dv-custo-item">
                    <span className="dv-sobretitulo">Respostas previstas</span>
                    {!previsao ? null : !previsao.ok ? <SemDado estado="erro">{previsao.motivo}</SemDado>
                      : previsao.dado && respostas !== null
                        ? <><span className="dv-num-valor dv-num-tab">~{numero(respostas)}</span><span className="dv-detalhe">média de {pct(previsao.dado.taxa)} nas últimas {previsao.dado.campanhas} campanhas</span></>
                        : <SemDado>Nenhuma campanha enviada com entrega para comparar.</SemDado>}
                  </div>
                  <div className="dv-custo-item"><span className="dv-sobretitulo">Custo estimado</span><SemDado>O preço por conversa da Meta não está ligado ao app; o valor não é estimado.</SemDado></div>
                </div>
              ))}

              {secao('revisao', (
                <>
                  <ul className="dv-revisao">
                    <li><span>Nome</span><b>{nome || '—'}</b></li>
                    <li><span>Público</span><b>{publicoLido ? `${publicoLido.noTeto ? 'pelo menos ' : ''}${numero(publicoLido.total)} contatos: ${publicoLido.descricao}` : '—'}</b></li>
                    <li><span>Mensagem</span><b>{modelo?.name ?? 'falta escolher um modelo aprovado'}</b></li>
                    <li><span>Quando</span><b>{quando ? (assumiu && quandoCampo ? new Date(quandoCampo).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : dataHoraDeBrasilia(quando.propostoEm)) : '—'} (anotado; o rascunho não agenda)</b></li>
                  </ul>
                  {salvo?.estado === 'ok' ? (
                    <div className="dv-sucesso" role="status">Rascunho salvo: “{salvo.nome}”. Nada foi agendado nem enviado. <Link to="/campaigns?status=draft">Ver em Campanhas</Link></div>
                  ) : (
                    <div className="dv-revisao-acoes">
                      <button type="button" className="dv-bt dv-bt-pri" disabled={!tudoPronto || falta.length > 0 || salvo?.estado === 'salvando'} onClick={() => { void salvar() }}>
                        {salvo?.estado === 'salvando' ? 'Salvando…' : 'Salvar como rascunho'}
                      </button>
                    </div>
                  )}
                  {salvo?.estado === 'erro' && <p className="dv-erro" role="alert">{salvo.motivo}</p>}
                  {falta.length > 0 && tudoPronto && <p className="dv-nota">Para salvar falta: {falta.join(', ')}.</p>}
                  <p className="dv-nota">“Agendar” fica fora desta prévia: na versão final ele passa pelo cartão de aprovação. Aqui o Copiloto só prepara, e o rascunho só é criado pelo seu clique.</p>
                </>
              ))}
            </div>
          </div>
        </div>

        <div className="dv-lateral">
          <CopilotoLateral
            fase={fase}
            pedido={texto}
            passos={passos}
            atual={atual}
            resposta={resposta}
            aoFecharResposta={() => setResposta(null)}
            contexto={null}
            aoLimparContexto={() => undefined}
            aoPedir={(t) => { void pedir(t) }}
            aoPausar={pausar}
            aoContinuar={continuar}
            aoPular={pular}
            aoEncerrar={encerrar}
            exemplos={pedido ? ['quinta às 14h', 'use um modelo sobre retorno'] : EXEMPLOS_DE_CAMPANHA}
            placeholder={pedido ? 'Peça um ajuste (público, modelo, horário, nome)…' : 'Peça a campanha: para quem, sobre o quê e quando…'}
            extra={ocupado ? <button type="button" className="dv-bt" onClick={assumir}><Pencil size={13} />Assumir daqui</button>
              : assumiu ? <p className="dv-nota">Você assumiu: as seções ficaram editáveis.</p> : null}
          />
        </div>
      </div>
    </div>
  )
}
