// ─── O plano de mudança no cartão (onda 6, §3.5) ─────────────────────────────
//
// Antes de aprovar: a lista inteira de itens (não a amostra), cada um com a validação e a origem de cada valor, e a
// pessoa marca ou desmarca o que entra. Depois de aprovado: o andamento (a tela consulta o backend a cada 2 s) e o
// resultado por item. Executado, o plano pode ser desfeito por 30 dias, com a prévia do que sai, do que fica e do que
// volta. Tudo o que vem do plano (nomes, valores, motivos) vai num <bdi>: pode ter vindo de um site ou de um arquivo.

import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { IconeC5 } from './IconesDoCopiloto'
import { diaEHora } from './quando'
import {
  andamentoDoPlano, CONSULTA_DO_PLANO_MS, ehConflito, ESTADO_DO_PLANO, estadoDoDesfazer, estadoDoItem, mensagemDoErro, nomeDoItem, origemDoValor,
  origemPedeOlhar, PODE_DESFAZER, pedidoDeDesfazer, planoDeixaDesfazer, planoEmAndamento, type EstadoDoPlano, type ItemDoDesfazer, type ItemDoPlano, type PlanoNaTela, type PreviaDoDesfazer,
} from './planos'
import { planosApi } from './planosApi'

const NIVEL: Record<ItemDoPlano['validacao']['nivel'], string> = { ok: 'Confere', aviso: 'Atenção', erro: 'Erro' }
const quantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Rodadas seguidas de "ainda não começou" que a tela espera depois da aprovação (2 s cada) antes de avisar. */
const RODADAS_SEM_COMECAR = 30
/** Aprovado o desfazer, o plano ainda pode aparecer como "executado" por um instante: espera o trabalhador pegar. */
const RODADAS_ATE_DESFAZER_COMECAR = 5
/** O que o plano era quando foi aprovado, para esperar a mudança: o `rascunho` (execução) ou o estado em que estava (desfazer). */
type Espera = 'rascunho' | 'desfazer'

// ─── A lista inteira ─────────────────────────────────────────────────────────

function ValoresDoItem({ i }: { i: ItemDoPlano }) {
  if (!i.valores.length && !i.antes) return null
  return (
    <dl className="c5-detalhes c5-plano-valores">
      {i.antes && <div className="c5-det"><dt>Como está agora</dt><dd><bdi>{i.antes}</bdi></dd></div>}
      {i.valores.map((v) => (
        <div key={v.campo} className="c5-det">
          <dt><bdi>{v.campo}</bdi></dt>
          <dd>
            <bdi className="c5-plano-valor">{v.valor}</bdi>
            <small className={cn('c5-plano-origem', origemPedeOlhar(v.origem) && 'c5-plano-olhe')}>Origem: {origemDoValor(v.origem)}{v.fonte && <> · <bdi>{v.fonte}</bdi></>}</small>
          </dd>
        </div>
      ))}
    </dl>
  )
}

function ResultadoDoItem({ i }: { i: ItemDoPlano }) {
  const d = i.resultado.desfazer
  return (
    <div className="c5-plano-resultado">
      <span className={cn('c5-plano-estado', `c5-plano-e-${i.estado}`)}>{i.marcado ? estadoDoItem(i.estado) : 'Não estava marcado'}</span>
      {i.resultado.mensagem && <span><bdi>{i.resultado.mensagem}</bdi></span>}
      {d && (
        <span className="c5-plano-desfeito">
          {estadoDoDesfazer(d.estado)}{d.motivo && <>: <bdi>{d.motivo}</bdi></>}{d.usos ? ` · em uso (${d.usos})` : ''}
        </span>
      )}
    </div>
  )
}

/**
 * A lista inteira do plano. `editar`: a caixa de cada item marca ou desmarca (um pedido por vez, `ocupado`).
 * `resultado`: o desfecho de cada item; `escolhidos` e `aoEscolher` deixam a pessoa separar o que desfazer.
 */
export function ListaDoPlano({ plano, modo, ocupado = false, aoMarcar, escolhidos, aoEscolher }: {
  plano: PlanoNaTela
  modo: 'editar' | 'resultado'
  ocupado?: boolean
  aoMarcar?: (chave: string, marcar: boolean) => void
  escolhidos?: ReadonlySet<string>
  aoEscolher?: (chave: string, escolher: boolean) => void
}) {
  return (
    <ol className="c5-plano-itens" aria-label="Todos os itens do plano">
      {plano.itens.map((i) => {
        const nome = nomeDoItem(i)
        const rotulo = <><bdi>{i.titulo}</bdi>{nome && <>: <bdi>{nome}</bdi></>}</>
        const desfazivel = modo === 'resultado' && Boolean(aoEscolher) && i.estado === 'feito'
        return (
          <li key={i.chave} className={cn('c5-plano-item', modo === 'editar' && !i.marcado && 'c5-plano-fora')}>
            <div className="c5-plano-linha">
              {modo === 'editar' ? (
                <label className="c5-plano-marca">
                  <input type="checkbox" checked={i.marcado} disabled={ocupado} aria-label={`Incluir no plano: ${i.titulo}${nome ? `: ${nome}` : ''}`} onChange={(e) => aoMarcar?.(i.chave, e.target.checked)} />
                  <span className="c5-txt"><b>{rotulo}</b></span>
                </label>
              ) : desfazivel ? (
                <label className="c5-plano-marca">
                  <input type="checkbox" checked={escolhidos?.has(i.chave) ?? false} aria-label={`Desfazer só este: ${i.titulo}${nome ? `: ${nome}` : ''}`} onChange={(e) => aoEscolher?.(i.chave, e.target.checked)} />
                  <span className="c5-txt"><b>{rotulo}</b></span>
                </label>
              ) : (
                <span className="c5-plano-marca"><span className="c5-txt"><b>{rotulo}</b></span></span>
              )}
              {modo === 'editar' && <span className={cn('c5-plano-valid', `c5-plano-${i.validacao.nivel}`)}>{NIVEL[i.validacao.nivel]}</span>}
            </div>
            {modo === 'resultado' && <ResultadoDoItem i={i} />}
            {i.validacao.mensagens.length > 0 && (modo === 'editar' || i.validacao.nivel !== 'ok') && (
              <ul className={cn('c5-plano-msgs', `c5-plano-m-${i.validacao.nivel}`)}>{i.validacao.mensagens.map((m, k) => <li key={k}><bdi>{m}</bdi></li>)}</ul>
            )}
            {modo === 'editar' && !i.marcado && <small className="c5-plano-depende">Fora do plano: não vai acontecer.</small>}
            {modo === 'editar' && i.dependeDe.length > 0 && <small className="c5-plano-depende">Depende de {i.dependeDe.join(', ')}</small>}
            <ValoresDoItem i={i} />
          </li>
        )
      })}
    </ol>
  )
}

// ─── O plano lido do backend ─────────────────────────────────────────────────

/**
 * Lê o plano e, com `acompanhar`, consulta a cada 2 s até ele sair de "na fila" e "executando" (ou "desfazendo"). Três
 * falhas seguidas param a consulta e deixam o erro à vista, com "Tentar de novo".
 */
function usePlano(id: string, acompanhar: boolean, espera: Espera = 'rascunho') {
  const [plano, setPlano] = useState<PlanoNaTela | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [volta, setVolta] = useState(0)
  const [semComecar, setSemComecar] = useState(false)
  useEffect(() => {
    let vivo = true
    let relogio: ReturnType<typeof setTimeout> | undefined
    let falhas = 0
    let paradas = 0
    let primeiro: EstadoDoPlano | null = null
    const ler = async () => {
      try {
        const p = await planosApi.ler(id)
        if (!vivo) return
        setPlano(p)
        setErro(null)
        falhas = 0
        if (!acompanhar) return
        // Aprovado, mas o trabalhador ainda não pegou: espera um tempo, e depois só avisa.
        primeiro ??= p.estado
        const parado = espera === 'rascunho' ? p.estado === 'rascunho' : p.estado === primeiro && PODE_DESFAZER.includes(p.estado)
        paradas = parado ? paradas + 1 : 0
        const limite = espera === 'rascunho' ? RODADAS_SEM_COMECAR : RODADAS_ATE_DESFAZER_COMECAR
        setSemComecar(espera === 'rascunho' && paradas > limite)
        if (planoEmAndamento(p.estado) || (parado && paradas <= limite)) relogio = setTimeout(() => void ler(), CONSULTA_DO_PLANO_MS)
      } catch (e) {
        if (!vivo) return
        falhas += 1
        if (acompanhar && falhas < 3) relogio = setTimeout(() => void ler(), CONSULTA_DO_PLANO_MS)
        else setErro(mensagemDoErro(e, 'Não consegui abrir o plano agora.'))
      }
    }
    void ler()
    return () => { vivo = false; if (relogio) clearTimeout(relogio) }
  }, [id, acompanhar, espera, volta])
  const recarregar = useCallback(() => { setErro(null); setVolta((v) => v + 1) }, [])
  return { plano, setPlano, erro, recarregar, semComecar }
}

const ErroDoPlano = ({ texto, aoTentar }: { texto: string; aoTentar: () => void }) => (
  <div className="c5-sem-previa" role="alert">
    <span>{texto} Sem a lista inteira, não dá para decidir.</span>
    <button type="button" className="c5-bt-sec" onClick={aoTentar}>Tentar de novo</button>
  </div>
)

// ─── Antes de aprovar ────────────────────────────────────────────────────────

/** O estado da lista para o cartão: só com ela à vista (`pronto`) e na versão da prévia o botão de aprovar vale. */
export type ListaVista = 'carregando' | 'erro' | 'pronto' | 'mudou'

/**
 * A lista inteira do plano que a aprovação vai executar. Marcar ou desmarcar grava uma versão nova no backend; a prévia
 * que o Copiloto preparou fica velha, e `aoVer('mudou')` tira o botão de aprovar (a pessoa pede o preparo de novo).
 */
export function PlanoParaAprovar({ id, versaoDaPrevia, aoVer }: { id: string; versaoDaPrevia: number; aoVer: (v: ListaVista) => void }) {
  const { plano, setPlano, erro, recarregar } = usePlano(id, false)
  const [salvando, setSalvando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const aoVerRef = useRef(aoVer)
  aoVerRef.current = aoVer
  const vista: ListaVista = erro ? 'erro' : !plano ? 'carregando' : plano.versao === versaoDaPrevia ? 'pronto' : 'mudou'
  useEffect(() => { aoVerRef.current(vista) }, [vista])

  const marcar = async (chave: string, marcado: boolean) => {
    if (!plano || salvando) return
    setSalvando(true)
    setAviso(null)
    try {
      setPlano(await planosApi.editar(plano.id, { versao: plano.versao, ...(marcado ? { marcar: [chave] } : { desmarcar: [chave] }) }))
    } catch (e) {
      if (ehConflito(e)) {
        // O plano mudou desde que a pessoa o viu (outra aba, outra pessoa, ou já foi executado): relê e avisa.
        setAviso('O plano mudou desde que você o viu. Atualizei a lista: confira de novo antes de decidir.')
        try { setPlano(await planosApi.ler(plano.id)) } catch { recarregar() }
      } else setAviso(mensagemDoErro(e, 'Não deu para salvar a sua escolha agora. Tente de novo.'))
    } finally {
      setSalvando(false)
    }
  }

  if (erro) return <ErroDoPlano texto={erro} aoTentar={recarregar} />
  if (!plano) return <div className="c5-esqueleto" aria-busy="true" aria-label="Abrindo a lista do plano"><div className="c5-esq-l" style={{ width: '80%' }} /><div className="c5-esq-l" style={{ width: '55%' }} /></div>
  const marcados = plano.itens.filter((i) => i.marcado)
  const comErro = marcados.filter((i) => i.validacao.nivel === 'erro').length
  const comAviso = marcados.filter((i) => i.validacao.nivel === 'aviso').length
  return (
    <section className="c5-plano" aria-label="Itens do plano de mudança">
      <p className="c5-plano-topo" role="status">
        <b>{marcados.length} de {quantos(plano.itens.length, 'item', 'itens')} marcados</b>
        {comAviso > 0 && <span> · {quantos(comAviso, 'com aviso', 'com aviso')}</span>}
        {comErro > 0 && <span className="c5-plano-erro-n"> · {quantos(comErro, 'com erro', 'com erro')}</span>}
      </p>
      <p className="c5-plano-ajuda">Desmarque o que não deve acontecer. Cada item mostra de onde veio o valor.</p>
      {aviso && <div className="c5-alerta-d" role="alert"><IconeC5 nome="espera" /><span>{aviso}</span></div>}
      {comErro > 0 && <div className="c5-alerta-d" role="alert"><IconeC5 nome="espera" /><span>{comErro === 1 ? 'Um item marcado tem erro' : `${comErro} itens marcados têm erro`}. Desmarque, ou peça ao Copiloto para corrigir, antes de confirmar.</span></div>}
      {plano.versao !== versaoDaPrevia && <div className="c5-alerta-d" role="alert"><IconeC5 nome="espera" /><span>Você mudou o plano depois da prévia. Peça ao Copiloto para preparar a execução de novo.</span></div>}
      <ListaDoPlano plano={plano} modo="editar" ocupado={salvando} aoMarcar={(c, m) => void marcar(c, m)} />
    </section>
  )
}

// ─── Depois de aprovar ───────────────────────────────────────────────────────

function Barra({ feitos, total }: { feitos: number; total: number }) {
  const pct = total ? Math.round((feitos / total) * 100) : 0
  return <div className="c5-barra-plano" role="progressbar" aria-label="Andamento do plano" aria-valuemin={0} aria-valuemax={total} aria-valuenow={feitos}><i style={{ width: `${pct}%` }} /></div>
}

function ResumoDoResultado({ plano }: { plano: PlanoNaTela }) {
  const conta = (f: (i: ItemDoPlano) => boolean) => plano.itens.filter(f).length
  const feitos = conta((i) => i.estado === 'feito' || i.estado === 'ja_existia')
  const desfeitos = conta((i) => i.estado === 'desfeito')
  const falhas = conta((i) => i.marcado && ['falhou', 'conflito', 'nao_feito', 'pulado'].includes(i.estado))
  const partes = [feitos && quantos(feitos, 'feito', 'feitos'), desfeitos && quantos(desfeitos, 'desfeito', 'desfeitos'), falhas && `${falhas} não ${falhas === 1 ? 'feito' : 'feitos'}`].filter(Boolean)
  return partes.length ? <p className="c5-plano-resumo">{partes.join(', ')}</p> : null
}

/**
 * O que aconteceu depois da aprovação: o andamento, o resultado de cada item e o Desfazer (30 dias). `aoPedir` manda um
 * pedido ao Copiloto, que prepara o desfazer e mostra a prévia como aprovação, na conversa.
 */
export function AndamentoDoPlano({ id, acao = 'executar', aoPedir, bloqueado = false }: { id: string; acao?: 'executar' | 'desfazer'; aoPedir?: (pedido: string) => void; /** Há outro cartão aberto na conversa: o pedido viraria recusa dele, então o Desfazer espera. */ bloqueado?: boolean }) {
  const { plano, erro, recarregar, semComecar } = usePlano(id, true, acao === 'desfazer' ? 'desfazer' : 'rascunho')
  const [escolhidos, setEscolhidos] = useState<ReadonlySet<string>>(new Set())
  const [pedido, setPedido] = useState(false)
  if (erro) return <div className="c5-sem-previa" role="alert"><span>{erro}</span><button type="button" className="c5-bt-sec" onClick={recarregar}>Tentar de novo</button></div>
  if (!plano) return <div className="c5-esqueleto" aria-busy="true" aria-label="Abrindo o plano"><div className="c5-esq-l" style={{ width: '70%' }} /></div>
  const { feitos, total } = andamentoDoPlano(plano)
  const andando = planoEmAndamento(plano.estado)
  const podeDesfazer = planoDeixaDesfazer(plano)
  const escolher = (chave: string, sim: boolean) => setEscolhidos((s) => { const n = new Set(s); if (sim) n.add(chave); else n.delete(chave); return n })
  const chaves = plano.itens.filter((i) => escolhidos.has(i.chave)).map((i) => i.chave)
  return (
    <section className="c5-plano" aria-label="Resultado do plano de mudança">
      <p className="c5-plano-topo" role="status">
        <b>{ESTADO_DO_PLANO[plano.estado]}</b>
        {total > 0 && (andando || plano.estado === 'rascunho') && <span> · {feitos} de {total}</span>}
      </p>
      {andando && <Barra feitos={feitos} total={total} />}
      {semComecar && <div className="c5-alerta-d" role="alert"><IconeC5 nome="espera" /><span>Ainda não começou. Se demorar, peça ao Copiloto para conferir o plano.</span></div>}
      <ResumoDoResultado plano={plano} />
      <ListaDoPlano plano={plano} modo="resultado" escolhidos={podeDesfazer && aoPedir ? escolhidos : undefined} aoEscolher={podeDesfazer && aoPedir ? escolher : undefined} />
      {podeDesfazer && aoPedir && (
        <div className="c5-plano-desfazer">
          <button type="button" className="c5-bt-sec" disabled={pedido || bloqueado} onClick={() => { setPedido(true); aoPedir(pedidoDeDesfazer(plano.id, chaves)) }}>
            {chaves.length ? `Desfazer ${quantos(chaves.length, 'item', 'itens')}` : 'Desfazer o plano'}
          </button>
          <small>{pedido ? 'Pedi ao Copiloto. A prévia do que sai, fica e volta aparece na conversa para você conferir.' : bloqueado ? 'Decida o cartão aberto antes de pedir para desfazer.' : `Dá para desfazer até ${diaEHora(plano.desfazerAte!)}. Nada é apagado.`}</small>
        </div>
      )}
      {!podeDesfazer && plano.desfazerAte && (plano.estado === 'executado' || plano.estado === 'executado_com_falhas' || plano.estado === 'parcialmente_desfeito') && Date.parse(plano.desfazerAte) <= Date.now() && (
        <small className="c5-plano-ajuda">O prazo para desfazer terminou em {diaEHora(plano.desfazerAte)}.</small>
      )}
    </section>
  )
}

// ─── A prévia do desfazer ────────────────────────────────────────────────────

const GRUPOS: Array<{ acao: ItemDoDesfazer['acao']; titulo: string; ajuda: string }> = [
  { acao: 'sai', titulo: 'Sai de uso', ajuda: 'O que o plano criou e ninguém usa. Nada é apagado: fica arquivado.' },
  { acao: 'volta', titulo: 'Volta ao que era', ajuda: 'O que o plano mudou volta ao valor de antes.' },
  { acao: 'fica', titulo: 'Fica como está', ajuda: 'Em uso, já existia antes do plano ou mudou depois dele.' },
]

/**
 * O que o desfazer vai fazer, item a item. O conflito (mudou depois do plano) fica como está, a não ser que a pessoa
 * escolha desfazer mesmo assim: isso muda o que o Copiloto prepara, então vale por um pedido de preparo novo.
 */
export function PreviaDoDesfazerNaTela({ d, aoPreparar }: { d: PreviaDoDesfazer; aoPreparar: (mesmoAssim: string[]) => void }) {
  const [querMesmoAssim, setQuerMesmoAssim] = useState<ReadonlySet<string>>(new Set())
  const alternar = (chave: string, sim: boolean) => setQuerMesmoAssim((s) => { const n = new Set(s); if (sim) n.add(chave); else n.delete(chave); return n })
  return (
    <section className="c5-plano" aria-label="O que o desfazer faz">
      {GRUPOS.map((g) => {
        const itens = d.itens.filter((i) => i.acao === g.acao)
        if (!itens.length) return null
        return (
          <div key={g.acao} className="c5-plano-grupo">
            <h5>{g.titulo} <span className="c5-plano-n">({itens.length})</span></h5>
            <small>{g.ajuda}</small>
            <ul className="c5-plano-itens" aria-label={g.titulo}>
              {itens.map((i) => (
                <li key={i.chave} className="c5-plano-item">
                  <b><bdi>{i.titulo}</bdi>{i.cadastro && <>: <bdi>{i.cadastro}</bdi></>}</b>
                  {i.usos > 0 && <small>Em uso ({i.usos}): fica.</small>}
                  {i.motivo && i.usos === 0 && <small><bdi>{i.motivo}</bdi></small>}
                  {i.conflito && i.acao === 'fica' && (
                    <label className="c5-plano-marca">
                      <input type="checkbox" checked={querMesmoAssim.has(i.chave)} aria-label={`Desfazer mesmo assim: ${i.titulo}${i.cadastro ? `: ${i.cadastro}` : ''}`} onChange={(e) => alternar(i.chave, e.target.checked)} />
                      <span>Desfazer mesmo assim (mudou depois do plano)</span>
                    </label>
                  )}
                  {i.conflito && i.acao !== 'fica' && <small className="c5-plano-olhe">Mudou depois do plano: você escolheu desfazer mesmo assim.</small>}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {querMesmoAssim.size > 0 && (
        <div className="c5-plano-desfazer">
          <button type="button" className="c5-bt-sec" onClick={() => aoPreparar([...querMesmoAssim])}>Preparar de novo com {querMesmoAssim.size === 1 ? 'este item' : `estes ${querMesmoAssim.size} itens`}</button>
          <small>O Copiloto prepara o desfazer de novo e você confere antes de confirmar.</small>
        </div>
      )}
    </section>
  )
}
