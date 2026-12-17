// ─── As propostas da tarefa agendada, na conversa dela (onda 6, §2.4) ────────
//
// A tarefa agendada só lê a conta. O que ela quer mudar chega aqui como proposta: a prévia do que vai acontecer, o aviso
// quando foi feita depois de ler texto de fora, e Aprovar ou Recusar. Aprovar executa na hora, com o acesso da própria
// pessoa, e o resultado vem por item. Sem a prévia inteira não há botão de aprovar.

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { IconeC5 } from './IconesDoCopiloto'
import { Marca } from './Marca'
import { DetalhesDaPrevia } from './Previa'
import { diaEHora } from './quando'
import { mensagemDoErro } from './planos'
import { ESTADO_FINAL, pendenciasApi, type PendenciaNaTela, type PreviaDaPendencia, type ResultadoDaPendencia } from './propostasDaRotina'

/** Depois de a prévia aparecer, o botão de aprovar espera este tempo: um clique logo em seguida não vale. */
export const ESPERA_PARA_APROVAR_PENDENCIA_MS = 800
const CONSULTA_MS = 2_000
/** Quantas consultas (2 s cada) a tela faz a uma proposta que ainda executa antes de mandar conferir no app. */
const CONSULTAS_ATE_DESISTIR = 90

const Alerta = ({ children }: { children: string }) => <div className="c5-alerta-d" role="alert"><IconeC5 nome="espera" /><span>{children}</span></div>

/** A prévia da Pendência no formato do cartão de aprovação (`semVolta` tem alerta próprio: "vale na hora"). */
const comoPrevia = (p: PreviaDaPendencia) => ({
  ferramenta: 'pendencia', titulo: p.titulo, efeito: p.oQueAcontece, alvo: null, campos: p.campos, mudancas: [], texto: p.texto, semVolta: false, expiraEm: null,
  itens: p.itens ? { total: p.itens.total, amostra: [], lista: p.itens.lista.map((nome) => ({ nome, detalhe: null })) } : null,
})

function Resultado({ r, nomes }: { r: ResultadoDaPendencia; nomes: string[] }) {
  const titulo = r.desfecho === 'feito' ? 'Feito' : r.desfecho === 'falhou' ? 'Não foi feito' : 'Confira no app'
  return (
    <div className="c5-pendencia-resultado">
      <p className="c5-pendencia-desfecho"><IconeC5 nome={r.desfecho === 'feito' ? 'check' : r.desfecho === 'falhou' ? 'fechar' : 'espera'} tamanho={16} className={r.desfecho === 'feito' ? 'c5-ok' : 'c5-no'} /><b>{titulo}</b>{r.mensagem && <> · <bdi>{r.mensagem}</bdi></>}</p>
      {r.itens.length > 1 && (
        <ul className="c5-resultado" aria-label="Resultado de cada item">
          {r.itens.map((i, k) => (
            <li key={k} className={i.estado === 'nao_feito' ? 'c5-resultado-nao_feita' : undefined}>
              <b>{i.estado === 'feito' ? 'Feito' : i.estado === 'nao_feito' ? `Não feito${i.motivo ? `: ${i.motivo}` : ''}` : 'Confira no app'}</b> · <bdi>{nomes[k] ?? `Item ${k + 1}`}</bdi>
            </li>
          ))}
        </ul>
      )}
      {r.itens.length === 1 && r.itens[0].motivo && r.itens[0].estado !== 'feito' && <p className="c5-efeito"><bdi>{r.itens[0].motivo}</bdi></p>}
    </div>
  )
}

/** Uma proposta da tarefa. `id`: a Pendência (o evento `proposta_de_acao` a traz). */
export function PendenciaDaRotina({ id }: { id: string }) {
  const [p, setP] = useState<PendenciaNaTela | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregou, setCarregou] = useState(false)
  const [enviando, setEnviando] = useState<'aprovar' | 'recusar' | null>(null)
  const [volta, setVolta] = useState(0)
  const [armado, setArmado] = useState(false)
  const [desisti, setDesisti] = useState(false)
  const cartao = useRef<HTMLElement>(null)

  // Lê a proposta e, enquanto ela executa, consulta a cada 2 s. Falha de leitura não vira "nada": mostra o erro.
  useEffect(() => {
    let vivo = true
    let relogio: ReturnType<typeof setTimeout> | undefined
    let consultas = 0
    const ler = async () => {
      try {
        const lida = await pendenciasApi.ler(id)
        if (!vivo) return
        setP(lida)
        setErro(null)
        consultas += 1
        if (lida.estado === 'executando') {
          if (consultas > CONSULTAS_ATE_DESISTIR) setDesisti(true)
          else relogio = setTimeout(() => void ler(), CONSULTA_MS)
        }
      } catch (e) {
        if (vivo) setErro(mensagemDoErro(e, 'Não consegui abrir esta proposta agora.'))
      } finally {
        if (vivo) setCarregou(true)
      }
    }
    void ler()
    return () => { vivo = false; if (relogio) clearTimeout(relogio) }
  }, [id, volta])

  const aberta = p?.estado === 'aberta' && p.previa !== null
  useEffect(() => {
    if (!aberta) { setArmado(false); return }
    const espera = window.setTimeout(() => setArmado(true), ESPERA_PARA_APROVAR_PENDENCIA_MS)
    return () => window.clearTimeout(espera)
  }, [aberta, p?.id])

  const decidir = async (como: 'aprovar' | 'recusar') => {
    if (!p || enviando) return
    setEnviando(como)
    setErro(null)
    try {
      if (como === 'recusar') {
        await pendenciasApi.recusar(p.id)
        setP({ ...p, estado: 'recusada' })
      } else {
        const r = await pendenciasApi.aprovar(p.id)
        setP({ ...p, estado: r.estado, resultado: r.resultado })
        // `executando`: a resposta ainda não traz o desfecho; a leitura passa a acompanhar.
        if (r.estado === 'executando') setVolta((v) => v + 1)
      }
    } catch (e) {
      // Já decidida (outra aba) ou sem o papel: o servidor diz o porquê; a tela relê o estado de agora.
      setErro(mensagemDoErro(e, 'Não deu para registrar a decisão agora. Tente de novo.'))
      setVolta((v) => v + 1)
    } finally {
      setEnviando(null)
    }
  }

  if (!p) {
    if (carregou) return <div className="c5-sem-previa" role="alert"><span>{erro ?? 'Não consegui abrir esta proposta agora.'}</span><button type="button" className="c5-bt-sec" onClick={() => { setCarregou(false); setVolta((v) => v + 1) }}>Tentar de novo</button></div>
    return <div className="c5-esqueleto" aria-busy="true" aria-label="Abrindo a proposta"><div className="c5-esq-l" style={{ width: '70%' }} /><div className="c5-esq-l" style={{ width: '50%' }} /></div>
  }

  const previa = p.previa
  const nomes = previa?.itens?.lista ?? []

  // Decidida (ou executando): uma linha com o desfecho.
  if (p.estado !== 'aberta') {
    const fim = ESTADO_FINAL[p.estado]
    return (
      <section ref={cartao} aria-label={`Proposta: ${p.titulo}`} className="c5-decisao c5-feita c5-pendencia c5-pendencia-decidida">
        <p className="c5-txt"><b>{p.estado === 'executando' ? 'Executando' : p.estado === 'executada' ? 'Aprovada' : p.estado === 'falhou' ? 'Aprovada, mas não foi feita' : fim ?? ''}</b> · <bdi>{previa?.titulo ?? p.titulo}</bdi></p>
        {p.estado === 'executando' && <p role="status" className="c5-efeito">{desisti ? 'Ainda está executando. Confira no app daqui a pouco.' : 'Fazendo agora. Isto atualiza sozinho.'}</p>}
        {p.resultado && <Resultado r={p.resultado} nomes={nomes} />}
        {erro && <p role="alert" className="c5-sem-previa">{erro}</p>}
      </section>
    )
  }

  if (!previa) {
    return <div className="c5-sem-previa" role="alert"><span>Não consegui os detalhes completos desta proposta. Sem eles, não dá para aprovar.</span><button type="button" className="c5-bt-sec" onClick={() => setVolta((v) => v + 1)}>Tentar de novo</button></div>
  }
  return (
    <section ref={cartao} aria-label={`Proposta: ${previa.titulo}`} className="c5-decisao c5-com-previa c5-pendencia">
      <div>
        <div className="c5-sobre"><Marca estado="espera" tamanho={14} /><span>Proposta de uma tarefa agendada · precisa da sua aprovação</span></div>
        <h4><bdi>{previa.titulo}</bdi></h4>
        <p className="c5-efeito"><bdi>{previa.oQueAcontece}</bdi></p>
        <p className="c5-nada-feito">Nada foi feito ainda.{p.prazo && ` Vale até ${diaEHora(p.prazo)}.`}</p>
      </div>
      {p.contaminada && <Alerta>Esta proposta foi feita depois de ler texto de fora: confira antes de aprovar.</Alerta>}
      {p.porque && <p className="c5-efeito">Por quê: <bdi>{p.porque}</bdi></p>}
      <DetalhesDaPrevia p={comoPrevia(previa)} />
      {previa.semVolta && <Alerta>Vale na hora: não dá para desfazer depois.</Alerta>}
      {erro && <p role="alert" className="c5-sem-previa">{erro}</p>}
      <div className="c5-acoes-d">
        <button type="button" className={cn('c5-bt-pri', enviando === 'aprovar' && 'c5-carregando')} disabled={Boolean(enviando) || !armado} onClick={() => void decidir('aprovar')}>{previa.semVolta ? 'Aprovar e fazer agora' : 'Aprovar'}</button>
        <button type="button" className="c5-bt-sec" disabled={Boolean(enviando)} onClick={() => void decidir('recusar')}>Recusar</button>
        <span className="c5-rodape-d">Só a sua aprovação faz a tarefa mudar algo.</span>
      </div>
    </section>
  )
}

/** As propostas que a tarefa deixou neste turno (a lista vem do evento `proposta_de_acao`). */
export function PendenciasDaRotina({ ids }: { ids: string[] }) {
  if (!ids.length) return null
  return (
    <div className="c5-pendencias-rotina" role="group" aria-label="Propostas desta tarefa agendada">
      {ids.map((id) => <PendenciaDaRotina key={id} id={id} />)}
    </div>
  )
}

/** O selo do turno que uma tarefa agendada fez (ninguém pediu na hora). */
export function SeloDaRotina() {
  return <div className="c5-selo-rotina" role="note"><Marca estado="vivo" tamanho={12} /><span>Feito por uma tarefa agendada</span></div>
}
