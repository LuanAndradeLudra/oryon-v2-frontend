// ─── A caixa de pedido do Copiloto (fases 2, 7 e 10 da auditoria de UI) ───────
//
// Uma caixa só (como ChatGPT, Claude e Perplexity): o texto cresce até 8 linhas; embaixo, à
// esquerda, o "+" e o modo de mudanças; à direita, o nível, o anel da franquia e um botão que é
// "enviar" (↑) ou "parar" (■) no mesmo lugar. Enquanto o Copiloto trabalha, o pedido entra na fila.
//
// Fase 10 (N4):
//  - "/" no começo abre as TAREFAS PRONTAS; escolher põe o texto com o 1º [espaço] selecionado;
//  - "@" abre os DADOS DA CONTA (campanhas, funis, etiquetas, contatos); a escolha vira "@Nome" e
//    um chip acima do texto, e vai junto do pedido;
//  - o "+" reúne os dois e as chaves de como trabalhar (entrevistar antes; análise aprofundada),
//    que valem para o próximo pedido e aparecem como pílulas enquanto ligadas.
//  Teclado: ↑ ↓ escolhem, Enter ou Tab confirmam, Esc fecha.
//
// Fase 11: anexar pelo "+" ou arrastando o arquivo para a caixa. Cada anexo vira um chip (subindo,
// pronto ou com erro); enquanto algum sobe, o enviar espera. Decisão de 02/12: liberado com aviso.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AnexoEmMiniatura } from './AnexoEmMiniatura'
import { ACEITOS, AVISO_DOS_ANEXOS, type AnexoNaCaixa } from './anexosNaCaixa'
import { cn } from '@/lib/utils'
import { buscarDadosDaConta, filtrarTarefas, gatilhoDoTexto, primeiroEspaco, ROTULO_DA_MENCAO, type Mencao, type TarefaPronta } from './comandos'
import { MenuC5 } from './Camada'
import { IconeC5, type NomeDoIcone } from './IconesDoCopiloto'
import { IconeParar } from './Marca'
import { gravacaoDisponivel, juntarAoTexto, Microfone } from './Microfone'
import { TextoFalado } from './TextoFalado'

export const AVISO_DE_ERRO = 'O Copiloto pode errar. Confira números importantes antes de decidir.'

export interface PedidoNaFila {
  id: number | string
  texto: string
  /** Fila da tela (gateway antigo ou envio em curso): só sai quando o trabalho em andamento acabar. */
  depoisDoTurno?: boolean
}

export interface ModosDoPedido {
  entrevista: boolean
  profunda: boolean
}

type Opcao = { tipo: 'tarefa'; t: TarefaPronta } | { tipo: 'mencao'; m: Mencao }

export function CaixaDePedido({
  texto, aoMudar, aoEnviar, aoAjustarAgora, motivoSemAjuste, aoFazerComoTarefa, aoFocar, aoParar, aoCancelarEspera, aviso, ocupado, podeParar, desligado, placeholder, fila, aoTirarDaFila, esquerda, direita,
  mencoes = [], aoMudarMencoes, modos, aoMudarModos, paletaAbaixo, anexos = [], aoAnexar, aoTirarAnexo, doca, contexto, semAviso, aoTranscrever, aoAbrirVozAoVivo,
}: {
  texto: string
  aoMudar: (t: string) => void
  aoEnviar: () => void
  /** Onda 5, §2.2: com o Copiloto trabalhando, "Ajustar agora" manda o texto ao mesmo trabalho (o Enter é "Depois": entra na fila). */
  aoAjustarAgora?: () => void
  /** Por que o ajuste não vale agora (por exemplo, há arquivo anexado); o botão fica desligado com esta dica. */
  motivoSemAjuste?: string | null
  /** Onda 5, §4: "Fazer como tarefa" no "+"; a tela confirma o custo antes (só com texto na caixa). */
  aoFazerComoTarefa?: () => void
  /** Onda 4, §4.2: a caixa ganhou o foco (a tela aquece o Copiloto). */
  aoFocar?: () => void
  aoParar: () => void
  /** Onda 3, §2.6: a vez é da pessoa; sem texto na caixa, o enviar vira Cancelar (fecha a espera, nada é feito). */
  aoCancelarEspera?: () => void
  /** Onda 3, §5: o aviso de consumo antes de enviar um pedido caro. */
  aviso?: string | null
  /** O Copiloto está trabalhando: enviar vira "pôr na fila". */
  ocupado: boolean
  /** Mostra o "parar" (falso quando a vez é da pessoa: pergunta ou aprovação aberta). */
  podeParar: boolean
  desligado?: boolean
  placeholder: string
  fila: PedidoNaFila[]
  aoTirarDaFila: (id: number | string) => void
  /** Fase 7 (N9): embaixo do texto, à esquerda (o modo) e à direita (nível e franquia, antes do enviar). */
  esquerda?: ReactNode
  direita?: ReactNode
  /** Fase 10: os dados da conta citados com "@" e as chaves do "+". */
  mencoes?: Mencao[]
  aoMudarMencoes?: (m: Mencao[]) => void
  modos?: ModosDoPedido
  aoMudarModos?: (m: ModosDoPedido) => void
  /** A caixa está no centro da tela (estado vazio): a lista abre para baixo, sem cobrir a saudação. */
  paletaAbaixo?: boolean
  /** Fase 11: os arquivos anexados a este pedido. */
  anexos?: AnexoNaCaixa[]
  aoAnexar?: (arquivos: File[]) => void
  aoTirarAnexo?: (chave: string) => void
  /** Visual v5: a decisão pendente (aprovação ou pergunta) encaixada no topo da caixa. */
  doca?: ReactNode
  /** "Vendo: tela" — a tela do app que vai como contexto do pedido. */
  contexto?: { texto: string; aoTirar?: () => void } | null
  /** Tela inicial: o aviso de que o Copiloto pode errar fica no rodapé da página, e não entre a caixa e as sugestões. */
  semAviso?: boolean
  /** A digitação por voz (23/12): o áudio gravado vira texto, que entra na caixa sem enviar. */
  aoTranscrever?: (audio: Blob, opcoes?: { aoVivo?: boolean }) => Promise<string>
  /** A transcrição ao vivo: as palavras aparecem na caixa enquanto a pessoa fala. */
  aoAbrirVozAoVivo?: () => Promise<{ segredo: string }>
}) {
  const campo = useRef<HTMLTextAreaElement>(null)
  /** Falando: a caixa mostra as palavras ao vivo (só leitura) e a linha de baixo vira as ondas. */
  const [falando, setFalando] = useState(false)
  const antesDaVoz = useRef('')
  const [falado, setFalado] = useState('')
  /** O texto final chegou: a camada fica mais um instante, com as palavras passando do cinza à cor normal. */
  const [assentando, setAssentando] = useState(false)
  useEffect(() => {
    if (!assentando) return
    const t = window.setTimeout(() => setAssentando(false), 420)
    return () => window.clearTimeout(t)
  }, [assentando])
  const comVoz = falando || assentando
  const idLista = useId()
  const [cursor, setCursor] = useState(0)
  const [forcada, setForcada] = useState(false)
  const [dispensadoEm, setDispensadoEm] = useState<string | null>(null)
  const [ativo, setAtivo] = useState(0)
  const [achados, setAchados] = useState<{ busca: string; itens: Mencao[] } | null>(null)
  const [maisAberto, setMaisAberto] = useState(false)
  const seletor = useRef<HTMLInputElement>(null)
  const [arrastando, setArrastando] = useState(false)
  const subindo = anexos.some((a) => a.estado === 'subindo')

  // Estado vazio no computador: a caixa já abre com o cursor (como no ChatGPT). No celular, não: o
  // teclado cobriria a tela sem a pessoa pedir.
  useEffect(() => {
    if (paletaAbaixo && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches) campo.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cresce com o texto até ~8 linhas (24 px cada).
  useEffect(() => {
    const el = campo.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 8 * 24 + 8)}px`
  }, [texto])

  const gatilho = forcada ? { tipo: 'comando' as const, busca: '' } : dispensadoEm === texto ? null : gatilhoDoTexto(texto, cursor)
  const buscaDaMencao = gatilho?.tipo === 'mencao' ? gatilho.busca : null

  // Os dados da conta chegam da API; a busca espera 150 ms entre as teclas.
  useEffect(() => {
    if (buscaDaMencao === null) return
    let vivo = true
    const t = window.setTimeout(() => {
      buscarDadosDaConta(buscaDaMencao).then((itens) => { if (vivo) setAchados({ busca: buscaDaMencao, itens }) }).catch(() => undefined)
    }, 150)
    return () => { vivo = false; window.clearTimeout(t) }
  }, [buscaDaMencao])

  const opcoes: Opcao[] = !gatilho ? []
    : gatilho.tipo === 'comando' ? filtrarTarefas(gatilho.busca).map((t) => ({ tipo: 'tarefa' as const, t }))
      : (achados?.itens ?? []).map((m) => ({ tipo: 'mencao' as const, m }))
  const aberta = Boolean(gatilho) && (opcoes.length > 0 || gatilho?.tipo === 'mencao')
  const indice = Math.min(ativo, Math.max(0, opcoes.length - 1))

  const focarEm = (inicio: number, fim = inicio) => {
    window.requestAnimationFrame(() => {
      const el = campo.current
      if (!el) return
      el.focus()
      el.setSelectionRange(inicio, fim)
      setCursor(fim)
    })
  }

  const escolher = (o: Opcao) => {
    setForcada(false)
    setAtivo(0)
    if (o.tipo === 'tarefa') {
      aoMudar(o.t.texto)
      const espaco = primeiroEspaco(o.t.texto)
      focarEm(espaco?.[0] ?? o.t.texto.length, espaco?.[1] ?? o.t.texto.length)
      return
    }
    if (gatilho?.tipo !== 'mencao') return
    const novo = `${texto.slice(0, gatilho.inicio)}@${o.m.nome} ${texto.slice(cursor)}`
    aoMudar(novo)
    if (!mencoes.some((m) => m.tipo === o.m.tipo && m.id === o.m.id)) aoMudarMencoes?.([...mencoes, o.m])
    focarEm(gatilho.inicio + o.m.nome.length + 2)
  }

  const inserir = (sinal: '/' | '@') => {
    setMaisAberto(false)
    if (sinal === '/') {
      if (texto.trim()) setForcada(true)
      else aoMudar('/')
      focarEm(texto.trim() ? texto.length : 1)
      return
    }
    const el = campo.current
    const pos = el ? el.selectionStart : texto.length
    const antes = texto.slice(0, pos)
    const separador = antes && !/\s$/.test(antes) ? ' ' : ''
    aoMudar(`${antes}${separador}@${texto.slice(pos)}`)
    focarEm(pos + separador.length + 1)
  }

  const temTexto = texto.trim().length > 0
  const mostrarParar = ocupado && podeParar && !temTexto
  const ligados = modos ? (Object.keys(modos) as Array<keyof ModosDoPedido>).filter((k) => modos[k]) : []
  const maisRef = useRef<HTMLButtonElement>(null)

  return (
    <div className="c5-caixa-envolve">
      {aberta && (
        <div
          id={idLista}
          role="listbox"
          aria-label={gatilho?.tipo === 'comando' ? 'Tarefas prontas' : 'Dados da conta'}
          className="c5-menu c5-paleta"
          style={paletaAbaixo ? { top: 'calc(100% + 8px)', bottom: 'auto', transformOrigin: 'top left' } : undefined}
        >
          <div className="c5-menu-rot">
            {gatilho?.tipo === 'comando' ? 'Tarefas prontas' : opcoes.length ? 'Dados da conta' : 'Nada encontrado com esse nome'}
          </div>
          {opcoes.map((o, i) => {
            const sel = i === indice
            return (
              <button
                key={o.tipo === 'tarefa' ? o.t.comando : `${o.m.tipo}-${o.m.id}`}
                type="button"
                role="option"
                id={`${idLista}-${i}`}
                aria-selected={sel}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setAtivo(i)}
                onClick={() => escolher(o)}
                className={cn('c5-opcao', o.tipo === 'mencao' && 'c5-uma', sel && 'c5-ativa')}
              >
                <span className="c5-ico"><IconeC5 nome={o.tipo === 'tarefa' ? 'plano' : ICONE_DA_MENCAO[o.m.tipo]} tamanho={16} /></span>
                {o.tipo === 'tarefa' ? (
                  <span className="c5-txt"><span className="c5-nm">/{o.t.comando}</span><span className="c5-ds">{o.t.descricao}</span></span>
                ) : (
                  <>
                    <span className="c5-txt"><span className="c5-nm">{o.m.nome}</span>{o.m.detalhe && <span className="c5-ds">{o.m.detalhe}</span>}</span>
                    <kbd>{ROTULO_DA_MENCAO[o.m.tipo].grupo.replace(/s$/, '')}</kbd>
                  </>
                )}
              </button>
            )
          })}
        </div>
      )}
      <div
        onDragOver={(e) => { if (aoAnexar && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setArrastando(true) } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false) }}
        onDrop={(e) => {
          if (!aoAnexar || !e.dataTransfer.files.length) return
          e.preventDefault()
          setArrastando(false)
          aoAnexar([...e.dataTransfer.files])
        }}
        className={cn('c5-caixa', doca && 'c5-com-doca', desligado && 'c5-desligada')}
      >
        {doca && <div className="c5-doca">{doca}</div>}
        {arrastando && <div className="c5-soltar"><IconeC5 nome="anexo" tamanho={16} /> Solte para anexar</div>}
        {contexto && (
          <span className="c5-contexto">Vendo: {contexto.texto}{contexto.aoTirar && (
            <button type="button" aria-label="Não usar esta tela como contexto" title="Não usar esta tela como contexto" onClick={contexto.aoTirar}><IconeC5 nome="fechar" tamanho={14} /></button>
          )}</span>
        )}
        {fila.length > 0 && (
          <ul className="c5-fila" aria-label="Pedidos na fila">
            {fila.map((p) => (
              <li key={p.id} className="c5-fila-it c5-entra">
                <small>Na fila</small><span className="c5-t" title={p.texto}>{p.texto}</span>
                <button type="button" className="c5-icbt" style={{ width: 24, height: 24 }} aria-label={`Tirar da fila: ${p.texto}`} onClick={() => aoTirarDaFila(p.id)}><IconeC5 nome="fechar" tamanho={14} /></button>
              </li>
            ))}
          </ul>
        )}
        {/* 26/12: o anexo aparece como miniatura já na caixa. O que não pôde ser anexado fica em linha, com o motivo. */}
        {anexos.some((a) => a.estado !== 'erro') && (
          <div className="c5-anexos" role="list" aria-label="Arquivos anexados">
            {anexos.filter((a) => a.estado !== 'erro').map((a) => <AnexoEmMiniatura key={a.chave} chave={a.chave} nome={a.nome} tamanho={a.tamanho} subindo={a.estado === 'subindo'} aoTirar={() => aoTirarAnexo?.(a.chave)} />)}
          </div>
        )}
        {(anexos.some((a) => a.estado === 'erro') || mencoes.length > 0 || ligados.length > 0) && (
          <div className="c5-chips">
            {anexos.filter((a) => a.estado === 'erro').map((a) => (
              <span key={a.chave} className="c5-chip c5-erro" title={a.erro}>
                <IconeC5 nome="anexo" />{a.nome}{` · ${a.erro}`}
                <button type="button" aria-label={`Tirar o anexo ${a.nome}`} onClick={() => aoTirarAnexo?.(a.chave)}><IconeC5 nome="fechar" tamanho={14} /></button>
              </span>
            ))}
            {mencoes.map((m) => (
              <span key={`${m.tipo}-${m.id}`} className="c5-chip">
                <IconeC5 nome={ICONE_DA_MENCAO[m.tipo]} />{ROTULO_DA_MENCAO[m.tipo].grupo.replace(/s$/, '')}: {m.nome}
                <button type="button" aria-label={`Tirar ${m.nome}`} onClick={() => aoMudarMencoes?.(mencoes.filter((x) => x !== m))}><IconeC5 nome="fechar" tamanho={14} /></button>
              </span>
            ))}
            {ligados.map((k) => (
              <span key={k} className="c5-chip" title={NOME_DO_MODO[k].dica}>
                <IconeC5 nome={k === 'profunda' ? 'n-avancado' : 'conversas'} />{NOME_DO_MODO[k].nome}
                <button type="button" aria-label={`Desligar ${NOME_DO_MODO[k].nome}`} onClick={() => modos && aoMudarModos?.({ ...modos, [k]: false })}><IconeC5 nome="fechar" tamanho={14} /></button>
              </span>
            ))}
          </div>
        )}
        {anexos.length > 0 && <p className="c5-aviso-anexo">{AVISO_DOS_ANEXOS}</p>}
        {aviso && <p className="c5-aviso-anexo" role="status">{aviso}</p>}
        <label htmlFor="copiloto-pedido" className="sr-only">Seu pedido</label>
        <div className={cn('c5-campo-voz', comVoz && 'c5-com-voz')}>
        <textarea
          ref={campo}
          id="copiloto-pedido"
          rows={1}
          value={texto}
          role="combobox"
          aria-expanded={aberta}
          aria-controls={aberta ? idLista : undefined}
          aria-autocomplete="list"
          aria-activedescendant={aberta && opcoes.length ? `${idLista}-${indice}` : undefined}
          onChange={(e) => {
            aoMudar(e.target.value)
            setCursor(e.target.selectionStart)
            setForcada(false)
            setAtivo(0)
          }}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
          onFocus={aoFocar}
          onKeyDown={(e) => {
            if (aberta && opcoes.length) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                setAtivo((indice + (e.key === 'ArrowDown' ? 1 : -1) + opcoes.length) % opcoes.length)
                return
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                escolher(opcoes[indice])
                return
              }
            }
            if (aberta && e.key === 'Escape') {
              e.preventDefault()
              setForcada(false)
              setDispensadoEm(texto)
              return
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (!subindo && !falando) aoEnviar()
            }
          }}
          placeholder={falando ? 'Fale: as palavras aparecem aqui' : placeholder}
          disabled={desligado}
          readOnly={falando}
        />
        {comVoz && <TextoFalado antes={antesDaVoz.current} falado={falado} fim={assentando} />}
        </div>
        <div className={cn('c5-linha-caixa', falando && 'c5-falando')}>
          <div className="c5-esq">
            {aoMudarModos && modos && (
              <>
                <button ref={maisRef} type="button" className="c5-mais" aria-label="Mais opções do pedido" title="Anexar, dados da conta (@), tarefas prontas (/)" aria-haspopup="menu" aria-expanded={maisAberto} disabled={desligado} onClick={() => setMaisAberto((m) => !m)}>
                  <IconeC5 nome="mais" tamanho={16} />
                </button>
                <MenuC5 aberto={maisAberto} aoFechar={() => setMaisAberto(false)} ancora={maisRef} largura={320} rotulo="Mais opções">
                  {aoAnexar && (
                    <button type="button" className="c5-opcao c5-uma" role="menuitem" onClick={() => { setMaisAberto(false); seletor.current?.click() }}>
                      <span className="c5-ico"><IconeC5 nome="anexo" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">Anexar arquivo</span></span><kbd>até 10 MB</kbd>
                    </button>
                  )}
                  <button type="button" className="c5-opcao c5-uma" role="menuitem" onClick={() => inserir('@')}>
                    <span className="c5-ico"><IconeC5 nome="conversas" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">Usar um dado da conta</span></span><kbd>@</kbd>
                  </button>
                  <button type="button" className="c5-opcao c5-uma" role="menuitem" onClick={() => inserir('/')}>
                    <span className="c5-ico"><IconeC5 nome="plano" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">Tarefas prontas</span></span><kbd>/</kbd>
                  </button>
                  {aoFazerComoTarefa && (
                    <button type="button" className="c5-opcao c5-uma" role="menuitem" disabled={!temTexto} onClick={() => { setMaisAberto(false); aoFazerComoTarefa() }}>
                      <span className="c5-ico"><IconeC5 nome="recorrente" tamanho={16} /></span><span className="c5-txt"><span className="c5-nm">Fazer como tarefa</span><span className="c5-ds">{temTexto ? 'Trabalho longo, com aviso no fim' : 'Escreva o pedido primeiro'}</span></span>
                    </button>
                  )}
                  <div className="c5-sep" />
                  <div className="c5-menu-rot">No próximo pedido</div>
                  {(Object.keys(NOME_DO_MODO) as Array<keyof ModosDoPedido>).map((k) => (
                    <button key={k} type="button" className="c5-opcao" role="menuitemcheckbox" aria-checked={modos[k]} onClick={() => aoMudarModos({ ...modos, [k]: !modos[k] })}>
                      <span className="c5-ico"><IconeC5 nome={k === 'profunda' ? 'n-avancado' : 'conversas'} tamanho={16} /></span>
                      <span className="c5-txt"><span className="c5-nm">{NOME_DO_MODO[k].nome}</span><span className="c5-ds">{NOME_DO_MODO[k].dica}</span></span>
                      <span className="c5-chave" />
                    </button>
                  ))}
                </MenuC5>
              </>
            )}
            {aoAnexar && (
              <input
                ref={seletor}
                type="file"
                multiple
                accept={ACEITOS}
                hidden
                aria-hidden="true"
                tabIndex={-1}
                onChange={(e) => {
                  const lista = [...(e.target.files ?? [])]
                  e.target.value = ''
                  if (lista.length) aoAnexar(lista)
                }}
              />
            )}
            {esquerda}
          </div>
          <div className="c5-dir2">
            {direita}
            {ocupado && temTexto && aoAjustarAgora && !desligado && (
              <button
                type="button"
                className="c5-bt-sec c5-ajustar"
                onClick={aoAjustarAgora}
                disabled={Boolean(motivoSemAjuste)}
                title={motivoSemAjuste ?? 'Manda agora ao que estou fazendo: vale a partir do próximo passo'}
              >
                Ajustar agora
              </button>
            )}
            {aoTranscrever && !desligado && gravacaoDisponivel() && (
              <Microfone
                aoTranscrever={aoTranscrever}
                aoAbrirAoVivo={aoAbrirVozAoVivo}
                aoGravando={setFalando}
                aoComecar={() => { antesDaVoz.current = campo.current?.value ?? texto; setFalado('') }}
                aoParcial={(parcial) => { setFalado(parcial); aoMudar(juntarAoTexto(antesDaVoz.current, parcial)) }}
                aoDescartar={() => aoMudar(antesDaVoz.current)}
                aoTexto={(final) => {
                  setFalado(final)
                  setAssentando(true)
                  aoMudar(juntarAoTexto(antesDaVoz.current, final))
                  requestAnimationFrame(() => {
                    const c = campo.current
                    if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length) }
                  })
                }}
              />
            )}
            {aoCancelarEspera && !temTexto && !desligado ? (
              <button type="button" className="c5-bt-sec" onClick={aoCancelarEspera} title="Cancela o que espera você: nada é feito">Cancelar</button>
            ) : mostrarParar ? (
              <button type="button" className="c5-enviar c5-parar" onClick={aoParar} aria-label="Parar" title="Parar"><IconeParar /></button>
            ) : (
              <button
                type="button"
                className={cn('c5-enviar', temTexto && !desligado && !subindo && 'c5-pronto')}
                onClick={aoEnviar}
                disabled={!temTexto || desligado || subindo}
                aria-label={ocupado ? 'Pôr na fila' : 'Enviar'}
                title={subindo ? 'Esperando o anexo subir' : ocupado ? 'Depois: entra na fila e sai quando eu terminar (Enter)' : 'Enviar (Enter)'}
              >
                <IconeC5 nome="enviar" tamanho={16} />
              </button>
            )}
          </div>
        </div>
      </div>
      {!semAviso && <p className="c5-aviso">{AVISO_DE_ERRO}</p>}
    </div>
  )
}

const ICONE_DA_MENCAO: Record<Mencao['tipo'], NomeDoIcone> = { campanha: 'campanha', funil: 'metricas', etiqueta: 'fixar', contato: 'conversas' }
const NOME_DO_MODO: Record<keyof ModosDoPedido, { nome: string; dica: string }> = {
  entrevista: { nome: 'Entrevistar antes', dica: 'Pergunto o que faltar antes de montar' },
  profunda: { nome: 'Análise aprofundada', dica: 'Uso o nível Avançado e cruzo mais dados' },
}
