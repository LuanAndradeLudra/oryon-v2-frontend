// ─── Formulário na conversa (onda 5, §8.1) ───────────────────────────────────────────────────────
//
// O resultado de `abrir_formulario` chega como o evento `formulario { id, tipoDoFormulario, recurso, dados, ferramentas }`,
// e o turno segue. A lista editável e a ação em massa abrem aqui, num quadro isolado: `iframe` com
// `sandbox="allow-scripts"` (sem `allow-same-origin`, sem formulários nem janelas), o documento por `srcdoc` com uma
// política que bloqueia a rede, e o hospedeiro mínimo de `hospedeiroDoFormulario.ts`. As chamadas do cartão vão sempre à
// rota do gateway (`chamarDoFormulario`), nunca direto ao backend; o Salvar do cartão é a aprovação da pessoa. Os outros
// formulários (o de agente pede `preparar_*`) ficam na prévia comum, sem quadro.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { copilotoApi, type PacoteDosCartoes } from './api'
import type { FormularioNaTela } from './estado'
import { contextoDoApp, criarHospedeiro, documentoDoCartao, FORMULARIOS_NO_QUADRO, resultadoInicial } from './hospedeiroDoFormulario'
import { IconeC5 } from './IconesDoCopiloto'

/** A rota `chamar` do formulário (a conversa já vem embutida). */
export type ChamarDoFormulario = (formularioId: string, ferramenta: string, argumentos: Record<string, unknown>, chave: string) => Promise<unknown>

/** Altura do cartão na conversa; acima disso ele abre na folha ao lado (e rola dentro dela). */
export const TETO_NA_CONVERSA = 560
const ALTURA_INICIAL = 160

const AVISO_DE_FORA = 'Os valores vieram de texto de fora da empresa (mensagem, página ou arquivo): confira cada campo antes de salvar.'

// Um pacote por versão (`uri`) na página inteira: cada formulário aberto não busca o HTML de novo.
let guardado: PacoteDosCartoes | null = null
let buscando: Promise<PacoteDosCartoes> | null = null
function pacoteDosCartoes(uri: string): Promise<PacoteDosCartoes> {
  if (guardado?.uri === uri) return Promise.resolve(guardado)
  buscando ??= copilotoApi.cartoes(guardado?.uri)
    .then((r) => {
      if (r !== 'igual') guardado = r
      if (!guardado) throw new Error('sem pacote')
      return guardado
    })
    .finally(() => { buscando = null })
  return buscando
}
/** Só para os testes: esquece o pacote guardado. */
export function esquecerPacoteDosCartoes() {
  guardado = null
  buscando = null
}

export function CartaoDoFormulario({ f, chamar }: { f: FormularioNaTela; chamar?: ChamarDoFormulario }) {
  if (f.encerrado) return <FormularioEncerrado />
  const inicial = chamar && (FORMULARIOS_NO_QUADRO as readonly string[]).includes(f.tipo) ? resultadoInicial(f.dados, f.ferramentas) : null
  if (!chamar || !inicial) return <PreviaDoFormulario f={f} />
  return <QuadroDoFormulario f={f} chamar={chamar} inicial={inicial} />
}

/** Cópia da conversa (editar um pedido, ramificar): o formulário fica à vista, mas quem o recebe é a conversa original. */
function FormularioEncerrado() {
  return (
    <div className="c5-fim-turno c5-formulario" role="status">
      <IconeC5 nome="plano" tamanho={14} />
      <span>Este formulário ficou na conversa original.</span>
    </div>
  )
}

function PreviaDoFormulario({ f }: { f: FormularioNaTela }) {
  return (
    <div className="c5-fim-turno c5-formulario" role="status">
      <IconeC5 nome="plano" tamanho={14} />
      {/* O `recurso` é o endereço interno do pacote (`ui://…`): não vai à tela (defeito 5). */}
      <span>Preparei um formulário, mas ele não abre nesta tela. Peça a mudança ao Copiloto, e ele prepara a aprovação.{f.contaminada && ` ${AVISO_DE_FORA}`}</span>
    </div>
  )
}

type Carga = { estado: 'carregando' } | { estado: 'pronto'; documento: string } | { estado: 'erro'; mensagem: string }

function QuadroDoFormulario({ f, chamar, inicial }: { f: FormularioNaTela; chamar: ChamarDoFormulario; inicial: NonNullable<ReturnType<typeof resultadoInicial>> }) {
  const [carga, setCarga] = useState<Carga>({ estado: 'carregando' })
  const [tentativa, setTentativa] = useState(0)
  const [altura, setAltura] = useState(ALTURA_INICIAL)
  const [aoLado, setAoLado] = useState(false)
  const jaFoiAoLado = useRef(false)
  const quadro = useRef<HTMLIFrameElement>(null)
  // As props mudam a cada evento da conversa; o hospedeiro lê sempre as de agora.
  const atuais = useRef({ f, chamar, inicial })
  atuais.current = { f, chamar, inicial }

  useEffect(() => {
    let vivo = true
    setCarga({ estado: 'carregando' })
    pacoteDosCartoes(f.recurso)
      .then((p) => { if (vivo) setCarga({ estado: 'pronto', documento: documentoDoCartao(p.text) }) })
      .catch((e: unknown) => { if (vivo) setCarga({ estado: 'erro', mensagem: e instanceof Error && 'status' in e ? e.message : 'Não consegui abrir o formulário agora. Tente de novo em instantes.' }) })
    return () => { vivo = false }
  }, [f.recurso, tentativa])

  // Antes da pintura: o cartão manda `ui/initialize` logo que o documento carrega, e o ouvinte já tem de estar lá.
  const pronto = carga.estado === 'pronto'
  useLayoutEffect(() => {
    const el = quadro.current
    if (!pronto || !el) return
    const h = criarHospedeiro({
      janela: () => el.contentWindow,
      contexto: () => contextoDoApp(el),
      inicial: atuais.current.inicial,
      ferramentas: atuais.current.f.ferramentas,
      chamar: (ferramenta, argumentos, chave) => atuais.current.chamar(atuais.current.f.id, ferramenta, argumentos, chave),
      aoPedirAltura: (pedida) => {
        setAltura(Math.min(Math.ceil(pedida), TETO_NA_CONVERSA))
        // Cartão grande abre na folha ao lado uma vez; quem o traz de volta decide depois.
        if (pedida > TETO_NA_CONVERSA && !jaFoiAoLado.current) {
          jaFoiAoLado.current = true
          setAoLado(true)
        }
      },
    })
    const aoReceber = (ev: MessageEvent) => h.receber(ev)
    // O documento do cartão carrega uma vez (`srcdoc`). Outro `load` é o quadro navegando para outro endereço: nada
    // mais vai para ele (as respostas vão com alvo "*").
    let cargas = 0
    const aoCarregar = () => {
      cargas++
      if (cargas > 1) {
        h.desligar()
        setCarga({ estado: 'erro', mensagem: 'O formulário saiu do ar. Peça o formulário de novo.' })
      }
    }
    const tema = new MutationObserver(() => h.mudouOContexto())
    window.addEventListener('message', aoReceber)
    el.addEventListener('load', aoCarregar)
    tema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      h.desligar()
      window.removeEventListener('message', aoReceber)
      el.removeEventListener('load', aoCarregar)
      tema.disconnect()
    }
  }, [pronto])

  if (carga.estado === 'carregando') {
    return <div className="c5-fim-turno c5-formulario" role="status"><IconeC5 nome="plano" tamanho={14} /><span>Abrindo o formulário…</span></div>
  }
  if (carga.estado === 'erro') {
    return (
      <div className="c5-fim-turno c5-formulario" role="status">
        <IconeC5 nome="plano" tamanho={14} />
        <span>{carga.mensagem}</span>
        <button type="button" className="c5-lnk c5-acao" onClick={() => setTentativa((n) => n + 1)}>Tentar de novo</button>
      </div>
    )
  }
  return (
    <div className="c5-formulario-quadro">
      {aoLado && (
        <div className="c5-fim-turno c5-formulario" role="status">
          <IconeC5 nome="plano" tamanho={14} />
          <span>O formulário é grande e abriu ao lado.</span>
          <button type="button" className="c5-lnk c5-acao" onClick={() => setAoLado(false)}>Trazer para a conversa</button>
        </div>
      )}
      {/* A mesma moldura muda de lugar só pelo CSS: tirar o quadro do lugar no DOM recarregaria o cartão e perderia o que a pessoa preencheu. */}
      <section aria-label="Formulário" className={cn('c5-formulario-moldura', aoLado && 'c5-ao-lado')}>
        {aoLado && (
          <div className="c5-folha-topo">
            <span className="c5-glifo"><IconeC5 nome="plano" tamanho={16} /></span>
            <span className="c5-t"><b>Formulário</b><small>Confira e salve</small></span>
            <span className="c5-dir">
              <button type="button" className="c5-icbt" aria-label="Trazer para a conversa" title="Trazer para a conversa" onClick={() => setAoLado(false)}><IconeC5 nome="fechar" tamanho={16} /></button>
            </span>
          </div>
        )}
        {f.contaminada && <div className="c5-faixa c5-formulario-aviso"><span>{AVISO_DE_FORA}</span></div>}
        <iframe
          ref={quadro}
          title="Formulário"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={carga.documento}
          style={aoLado ? undefined : { height: altura }}
        />
      </section>
    </div>
  )
}
