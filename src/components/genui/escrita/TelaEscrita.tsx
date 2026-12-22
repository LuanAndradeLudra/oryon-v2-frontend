// A caixa isolada onde roda a tela escrita pelo Copiloto (contrato §7): iframe com sandbox só de
// scripts (origem opaca), CSP sem rede no `srcdoc`, o kit e o código. A altura acompanha o conteúdo (o
// kit avisa), o tema segue o do app e os números passam pela ponte. Erro no código vira uma linha
// legível acima da tela, sem derrubar o app.
//
// A CSP não impede a caixa de navegar a si mesma (`location = …`, um link clicado): se o documento da
// caixa carregar uma segunda vez, ela é fechada e a tela diz por quê (o verificador do gateway já recusa
// URLs no código; isto é a segunda trava).

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ShieldCheck } from 'lucide-react'
import { pedacoVisivel } from './aoVivo'
import { SANDBOX_DA_CAIXA, iconesDoCodigo, montarDocumento, novoCanal, type TemaDaCaixa } from './documento'
import { ligarPonte, type LeitorDaPonte } from './ponte'

const temaDoApp = (): TemaDaCaixa => (document.documentElement.getAttribute('data-theme') === 'light' ? 'claro' : 'escuro')

/** O tema do app (o `data-theme` do `<html>`), acompanhando a troca. */
export function useTemaDoApp(): TemaDaCaixa {
  const [tema, setTema] = useState(temaDoApp)
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return
    const mo = new MutationObserver(() => setTema(temaDoApp()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])
  return tema
}

interface Props {
  codigo: string
  leitor: LeitorDaPonte
  /** O nome da tela para leitores de tela. */
  titulo: string
  /** Pede ao Copiloto que corrija o erro que a tela deu ao abrir. */
  aoCorrigir?: (erro: string) => void
  /** No desenho do chat: os valores conferidos que o código usa (`window.oryonConferidos`). */
  conferidos?: readonly unknown[]
  /** No desenho da resposta: `oryon.pedir` manda um pedido novo ao Copiloto. Sem ela, o pedido do desenho não vai. */
  aoPedir?: (texto: string) => void
  /**
   * No desenho da resposta: o código ainda está chegando. Se a caixa nasce assim, o documento fica o mesmo até o fim e o
   * código vai por mensagem (o kit mostra o que já é desenho e roda os scripts quando acaba). Vale o valor da criação.
   */
  aoVivo?: boolean
}

/** Entre dois pedidos do mesmo desenho, no mínimo isto (o kit também segura). */
const ENTRE_PEDIDOS_MS = 2000
/** Ao vivo, um pedaço novo vai à caixa no máximo a cada isto. */
const ENTRE_PEDACOS_MS = 100

export function TelaEscrita({ codigo, leitor, titulo, aoCorrigir, conferidos, aoPedir, aoVivo }: Props) {
  const ref = useRef<HTMLIFrameElement>(null)
  // O pedido vai pela função de agora, sem religar a ponte a cada troca dela.
  const pedir = useRef(aoPedir)
  useEffect(() => { pedir.current = aoPedir }, [aoPedir])
  const ultimoPedido = useRef(0)
  const tema = useTemaDoApp()
  // O tema entra no documento só na criação; depois vai por mensagem (sem recarregar nem reler).
  const temaInicial = useRef(tema)
  // A caixa que nasce ao vivo guarda o documento vazio até o fim: o código vai por mensagem.
  const [vivo] = useState(aoVivo === true)
  const base = vivo ? '' : codigo
  const canal = useMemo(() => novoCanal(), [base]) // eslint-disable-line react-hooks/exhaustive-deps
  // Como o tema: entram na criação do documento, que só muda com o código.
  const [dados] = useState(conferidos)
  const srcDoc = useMemo(() => montarDocumento({ codigo: base, canal, tema: temaInicial.current, conferidos: dados, aoVivo: vivo }), [base, canal, dados, vivo])
  const [pronta, setPronta] = useState(false)
  const [altura, setAltura] = useState(160)
  const [erro, setErro] = useState<string | null>(null)
  const [bloqueios, setBloqueios] = useState(0)
  const [fechada, setFechada] = useState(false)
  const cargas = useRef(0)
  // A caixa navegou (segunda carga ou aviso de saída): a ponte para de responder e a caixa fecha.
  const navegou = useRef(false)
  const fechar = () => { navegou.current = true; setFechada(true) }

  // Antes do navegador carregar o documento novo: a escuta já está ligada e a contagem zerada.
  useLayoutEffect(() => {
    setPronta(false)
    setErro(null)
    setBloqueios(0)
    setFechada(false)
    cargas.current = 0
    navegou.current = false
    return ligarPonte({
      janela: () => (navegou.current ? null : ref.current?.contentWindow ?? null),
      canal,
      leitor,
      aoAviso: (a) => {
        if (a.tipo === 'altura') setAltura(Math.max(80, a.altura))
        else if (a.tipo === 'erro') setErro((e) => e ?? a.mensagem)
        else if (a.tipo === 'bloqueio') setBloqueios((n) => n + 1)
        else if (a.tipo === 'saindo') fechar()
        else if (a.tipo === 'carregou') setPronta(true)
        else if (a.tipo === 'mandar' && Date.now() - ultimoPedido.current >= ENTRE_PEDIDOS_MS) { ultimoPedido.current = Date.now(); pedir.current?.(a.texto) }
      },
    })
  }, [canal, leitor])

  useEffect(() => {
    if (navegou.current) return
    ref.current?.contentWindow?.postMessage({ canal, tipo: 'tema', tema }, '*')
  }, [tema, canal])

  // Ao vivo: o pedaço que já é desenho, no máximo a cada ENTRE_PEDACOS_MS; quando acaba, o código inteiro, uma vez só.
  const atual = useRef({ codigo, acabou: !aoVivo })
  const entregue = useRef(false)
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    atual.current = { codigo, acabou: !aoVivo }
    if (!vivo || !pronta || entregue.current) return
    const mandar = () => {
      espera.current = null
      const janela = navegou.current ? null : ref.current?.contentWindow
      if (!janela || entregue.current) return
      const { codigo: c, acabou } = atual.current
      if (acabou) entregue.current = true
      janela.postMessage({ canal, tipo: acabou ? 'final' : 'parcial', html: acabou ? c : pedacoVisivel(c), icones: iconesDoCodigo(c) }, '*')
    }
    if (!aoVivo) {
      if (espera.current) clearTimeout(espera.current)
      mandar()
    } else if (!espera.current) espera.current = setTimeout(mandar, ENTRE_PEDACOS_MS)
  }, [vivo, pronta, codigo, aoVivo, canal])
  useEffect(() => () => { if (espera.current) clearTimeout(espera.current); espera.current = null }, [])

  return (
    <div className="esc-tela">
      {erro && (
        <div className="esc-aviso" data-tom="erro" role="alert">
          <AlertTriangle size={15} aria-hidden />
          <span>A tela não abriu por inteiro: {erro}</span>
          {aoCorrigir && <button type="button" className="dv-link" onClick={() => aoCorrigir(erro)}>Pedir a correção ao Copiloto</button>}
        </div>
      )}
      {fechada && (
        <div className="esc-aviso" data-tom="erro" role="alert">
          <AlertTriangle size={15} aria-hidden />
          <span>A tela tentou sair da caixa isolada e foi fechada. Peça ao Copiloto para escrevê-la de novo.</span>
        </div>
      )}
      {bloqueios > 0 && (
        <p className="esc-nota"><ShieldCheck size={13} aria-hidden />A tela tentou acessar algo fora da caixa e foi barrada.</p>
      )}
      {!fechada && <iframe
        ref={ref}
        className="esc-caixa"
        title={titulo}
        sandbox={SANDBOX_DA_CAIXA}
        srcDoc={srcDoc}
        referrerPolicy="no-referrer"
        style={{ height: altura }}
        onLoad={() => { cargas.current += 1; if (cargas.current > 1) fechar() }}
      />}
    </div>
  )
}
