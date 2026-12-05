import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import {
  AlertTriangle, Archive, BarChart3, Building2, CircleDot, Clock, Flag, Layers, Link2, Scale, Shapes, Sparkles, Stethoscope, Tag,
  User as UserIcon, UserRound,
} from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { Input } from '@/components/ui/Input'
import { useAuth } from '@/contexts/AuthContext'
import { showToast } from '@/hooks/useToast'
import { cn, getApiErrorMessage } from '@/lib/utils'
import { adminSupportApi, type MudancaNaFila } from '@/services/supportApi'
import type { ChamadoDaEquipe, SugestoesDoChamado } from '@/types/support'
import { CATEGORIAS, tituloDoChamado, type Categoria } from '../supportModel'
import {
  CAUSAS, MOTIVOS_DO_ENCERRAMENTO, PRIORIDADES, RELOGIOS, STATUS_DA_EQUIPE, STATUS_NA_FILA, ehConflito, textoDaCalibracao,
  type CausaRaiz, type Prioridade, type Relogio,
} from './modeloDaFila'
import { IconeDoTipo, PontoDaSituacao, SeloP } from './PecasDaFila'
import { ProblemaDoChamado } from './ProblemaDoChamado'
import { ReabrirDoChamado, podeReabrir } from './ReabrirDoChamado'
import { ResolverDaFila } from './ResolverDaFila'
import { TIPOS, fechado, prazoEmTexto, tipoDe } from './tipoDoChamado'
import type { Desfecho } from './textosPadrao'

/**
 * Uma LINHA do painel: ícone + rótulo à esquerda, o valor à direita. Com menu,
 * clicar no valor abre o menu (Dropdown) — nada de caixa de seleção. A ajuda
 * aparece ao passar o mouse (`ajuda`), nunca como frase fixa.
 */
function Linha({ icone: Icone, rotulo, ajuda, children, menu, aberto, onAbrir, onFechar, nomeDoValor }: {
  icone: ComponentType<{ className?: string }>; rotulo: string; ajuda?: string; children: ReactNode
  menu?: ReactNode; aberto?: boolean; onAbrir?: () => void; onFechar?: () => void
  /** Nome acessível do botão do valor ("Prioridade: P1 · Alta"). */
  nomeDoValor?: string
}) {
  const valor = menu ? (
    <button type="button" onClick={onAbrir} aria-haspopup="menu" aria-expanded={!!aberto} aria-label={nomeDoValor}
      className="w-full min-h-[30px] px-2 -mx-2 rounded-[6px] flex items-center gap-1.5 text-left text-[13px] text-surface-100 hover:bg-[var(--rowhover)] min-w-0">
      {children}
    </button>
  ) : <div className="min-h-[30px] flex items-center gap-1.5 text-[13px] text-surface-100 min-w-0">{children}</div>
  return (
    <div className="grid grid-cols-[108px_1fr] items-center gap-2">
      <span className="flex items-center gap-1.5 text-[12.5px] text-surface-400" title={ajuda}><Icone className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />{rotulo}</span>
      {menu ? <Dropdown open={!!aberto} onClose={onFechar ?? (() => {})} anchor={valor} align="right" wrapperClassName="min-w-0" className="max-h-[60vh] overflow-y-auto">{menu}</Dropdown> : valor}
    </div>
  )
}

/**
 * ORY-131 (A e B) — "Encerrado sem resposta: Aberto por engano"; no duplicado,
 * o link para o chamado principal, que segue com o acompanhamento.
 */
export function EncerradoSemResposta({ encerramento, onAbrir }: {
  encerramento: NonNullable<ChamadoDaEquipe['encerramento']>
  onAbrir: (id: string) => void
}) {
  const principal = encerramento.duplicadoDe
  return (
    <p className="flex items-start gap-1.5 text-[12.5px] text-surface-300 leading-snug py-1">
      <Archive className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-surface-400" aria-hidden />
      <span>
        Encerrado sem resposta:{' '}
        {encerramento.motivo === 'duplicado' ? (
          <>duplicado de {principal
            ? <button type="button" className="font-mono text-surface-50 hover:underline" onClick={() => onAbrir(principal.id)}>{principal.numero}</button>
            : 'um chamado que não existe mais'}</>
        ) : MOTIVOS_DO_ENCERRAMENTO[encerramento.motivo].toLowerCase()}
      </span>
    </p>
  )
}

const COLUNA_ATE: Record<Relogio, 'primeiraRespostaAte' | 'triagemAte' | 'contornoAte' | 'solucaoAte'> = {
  primeiraResposta: 'primeiraRespostaAte', triagem: 'triagemAte', contorno: 'contornoAte', solucao: 'solucaoAte',
}
const COLUNA_EM: Record<Relogio, 'primeiraRespostaEm' | 'triagemEm' | 'contornoEm' | 'solucaoEm'> = {
  primeiraResposta: 'primeiraRespostaEm', triagem: 'triagemEm', contorno: 'contornoEm', solucao: 'solucaoEm',
}

/** Os 4 prazos numa frase, para o "passar o mouse" da linha Prazo. */
function osQuatroPrazos(c: ChamadoDaEquipe, agora: number): string {
  return (Object.keys(RELOGIOS) as Relogio[]).map((r) => {
    if (c.sla[COLUNA_EM[r]]) return `${RELOGIOS[r]}: feito`
    const ate = c.sla[COLUNA_ATE[r]]
    if (!ate) return `${RELOGIOS[r]}: —`
    return prazoEmTexto({ relogio: r, ate, vencido: new Date(ate).getTime() < agora, perto: false }, agora)?.texto ?? RELOGIOS[r]
  }).join(' · ')
}

/**
 * PAINEL DO CHAMADO (ORY-142), 272 px, em linhas editáveis:
 *  • BLOCO DE ESTADO no topo, com fundo: Responsável · Situação · Prioridade
 *    (ao mudar, pede o motivo na própria linha) · Prazo (o próximo; os 4 ao
 *    passar o mouse) · Assumir e Resolver ▾;
 *  • as decisões: Categoria · Causa · Problema (o parecido sugerido) · Jira;
 *  • o contexto: Empresa (atalho para a Qualidade) · Relatos · Contato · Aberto
 *    por · Tipo · o vínculo entre a ocorrência e o chamado da empresa.
 * Toda mudança vai com a versão da tela, uma de cada vez; 409 recarrega.
 */
export function PainelDoChamado({ c, agora, onAtualizar, onRecarregar, onAbrir, onDesfecho, onEscrever, onQualidade }: {
  c: ChamadoDaEquipe
  agora: number
  onAtualizar: (c: ChamadoDaEquipe) => void
  onRecarregar: () => void
  onAbrir: (id: string) => void
  /** Resolver/encerrar com o desfecho pronto: a fila cuida do Desfazer e do avanço. */
  onDesfecho: (d: Desfecho) => void
  /** "Escrever a resposta…" do Resolver ▾: leva ao compositor. */
  onEscrever: () => void
  /** Atalho da empresa para a página Qualidade. */
  onQualidade?: (tenantId: string) => void
}) {
  const { user } = useAuth()
  const meu = !!user && c.responsavelId === user.id
  const [menu, setMenu] = useState<string | null>(null)
  const fechar = () => setMenu(null)
  const [prioridadeNova, setPrioridadeNova] = useState<{ de: Prioridade; para: Prioridade } | null>(null)
  const pedindoMotivo = prioridadeNova?.de === c.prioridade ? prioridadeNova.para : null
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [rascunhoJira, setRascunhoJira] = useState<{ de: string; texto: string } | null>(null)
  const jira = rascunhoJira?.de === (c.jiraRef ?? '') ? rascunhoJira.texto : (c.jiraRef ?? '')
  const [verProblema, setVerProblema] = useState(false)

  // Sugestões (parecidos e problemas): de novo quando o vínculo muda — o problema atual não é sugerido.
  const problemaAtual = c.problema?.id ?? null
  const [sugestoes, setSugestoes] = useState<{ chave: string; s: SugestoesDoChamado } | null>(null)
  const chaveDasSugestoes = `${c.id}:${problemaAtual}`
  useEffect(() => {
    let vivo = true
    adminSupportApi.sugestoes(c.id).then((s) => { if (vivo) setSugestoes({ chave: `${c.id}:${problemaAtual}`, s }) }).catch(() => {})
    return () => { vivo = false }
  }, [c.id, problemaAtual])
  const atuais = sugestoes?.chave === chaveDasSugestoes ? sugestoes.s : null
  const sugeridos = atuais?.problemas ?? []
  const parecidos = atuais?.parecidos ?? []

  // Revisão do Portão 3: as mudanças saem uma de cada vez, cada uma com a versão devolvida pela anterior.
  const fila = useRef<Promise<unknown>>(Promise.resolve())
  const ultima = useRef<{ id: string; version: number } | null>(null)
  const mudar = (mudanca: MudancaNaFila, aviso: string): Promise<boolean> => {
    fechar()
    const id = c.id
    const versaoDaTela = c.version
    const executar = async () => {
      setSalvando(true)
      try {
        const versao = ultima.current?.id === id ? Math.max(ultima.current.version, versaoDaTela) : versaoDaTela
        const novo = await adminSupportApi.atualizar(id, versao, mudanca)
        ultima.current = { id, version: novo.version }
        onAtualizar(novo)
        showToast(aviso, 'success')
        return true
      } catch (err) {
        showToast(getApiErrorMessage(err, 'Não foi possível salvar. Tente de novo.'), 'error')
        if (ehConflito(err)) onRecarregar()
        return false
      } finally {
        setSalvando(false)
      }
    }
    const vez = fila.current.then(executar, executar)
    fila.current = vez
    return vez
  }
  const salvarPrioridade = async () => {
    if (!pedindoMotivo) return
    if (await mudar({ prioridade: pedindoMotivo, motivo: motivo.trim() }, `Prioridade ${pedindoMotivo}. O motivo ficou no histórico.`)) {
      setMotivo(''); setPrioridadeNova(null)
    }
  }
  const salvarJira = () => {
    const ref = jira.trim()
    if ((c.jiraRef ?? '') === ref) return
    void mudar({ jiraRef: ref || null }, ref ? 'Card do Jira ligado ao chamado.' : 'Card do Jira desligado.')
  }

  const interno = c.kind === 'oco'
  const encerrado = fechado(c)
  const prazo = encerrado ? null : prazoEmTexto(c.proximoPrazo, agora)
  const statusEditavel = c.status === 'received' || STATUS_DA_EQUIPE.includes(c.status)
  const situacao = STATUS_NA_FILA[c.status].replace(' · falta a confirmação', '')
  const motivosDaPrioridade = [...c.motivosDaPrioridade, ...(c.prioridadeManual ? [`decidida pela equipe (a regra sugeriu ${c.prioridadeDaRegra})`] : [])]

  return (
    <div className="px-4 py-4 flex flex-col gap-0.5">
      {/* ── Estado: o que a equipe decide agora ── */}
      <div className="rounded-[10px] bg-surface-900 px-3 py-2 mb-3 flex flex-col gap-0.5" role="group" aria-label="Estado do chamado">
        <Linha icone={UserIcon} rotulo="Responsável" aberto={menu === 'dono'} onAbrir={() => setMenu('dono')} onFechar={fechar}
          nomeDoValor={`Responsável: ${c.responsavel ?? 'sem dono'}`} menu={(
            <>
              {!meu && <DropdownItem icon={UserRound} onClick={() => void mudar({ assumir: true }, 'Chamado atribuído a você.')}>Atribuir a mim</DropdownItem>}
              {c.responsavelId && <DropdownItem onClick={() => void mudar({ assumir: false }, meu ? 'Você soltou o chamado.' : 'Chamado sem dono.')}>Deixar sem dono</DropdownItem>}
            </>
          )}>
          {c.responsavel
            ? <><Avatar name={c.responsavel} size="2xs" kind="operator" /><span className="truncate">{c.responsavel}</span></>
            : <span className="text-surface-400">Sem dono</span>}
        </Linha>

        <Linha icone={CircleDot} rotulo="Situação" ajuda="Resolvido só pela resposta à empresa (Resolver ▾ ou o compositor)."
          nomeDoValor={`Situação: ${situacao}`}
          {...(statusEditavel ? {
            aberto: menu === 'status', onAbrir: () => setMenu('status'), onFechar: fechar,
            menu: (
              <>{[...(c.status === 'received' ? ['received' as const] : []), ...STATUS_DA_EQUIPE].map((s) => (
                <DropdownItem key={s} active={c.status === s} onClick={() => { if (s !== c.status) void mudar({ status: s }, `Situação: ${STATUS_NA_FILA[s]}.`); else fechar() }}>
                  <span className="flex items-center gap-2"><PontoDaSituacao status={s} />{STATUS_NA_FILA[s]}</span>
                </DropdownItem>
              ))}</>
            ),
          } : {})}>
          <PontoDaSituacao status={c.status} /><span className="truncate">{situacao}</span>
        </Linha>
        {c.encerramento && <EncerradoSemResposta encerramento={c.encerramento} onAbrir={onAbrir} />}

        <Linha icone={Flag} rotulo="Prioridade" ajuda={motivosDaPrioridade.length ? `Por quê: ${motivosDaPrioridade.join('; ')}` : undefined}
          aberto={menu === 'prio'} onAbrir={() => setMenu('prio')} onFechar={fechar}
          nomeDoValor={`Prioridade: ${c.prioridade} · ${PRIORIDADES[c.prioridade].nome}`} menu={(
            <>{(Object.keys(PRIORIDADES) as Prioridade[]).map((p) => (
              <DropdownItem key={p} active={c.prioridade === p} onClick={() => { fechar(); if (p !== c.prioridade) { setPrioridadeNova({ de: c.prioridade, para: p }); setMotivo('') } }}>
                <span className="flex items-center gap-2"><SeloP p={p} sempre />{p} · {PRIORIDADES[p].nome}</span>
              </DropdownItem>
            ))}</>
          )}>
          <SeloP p={c.prioridade} sempre /><span>{PRIORIDADES[c.prioridade].nome}</span>
          {c.prioridadeManual && <span className="text-[11px] text-surface-400">· manual</span>}
        </Linha>
        {pedindoMotivo && (
          <form className="flex flex-col gap-1.5 pb-1.5" onSubmit={(e) => { e.preventDefault(); if (motivo.trim().length >= 5) void salvarPrioridade() }}>
            <Input size="sm" autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500}
              placeholder={`Por que ${pedindoMotivo}? (a regra sugeriu ${c.prioridadeDaRegra})`} aria-label="Motivo da mudança de prioridade"
              onKeyDown={(e) => { if (e.key === 'Escape') setPrioridadeNova(null) }} />
            <div className="flex gap-1.5">
              <Button size="sm" type="submit" disabled={motivo.trim().length < 5} loading={salvando}>Salvar</Button>
              <Button size="sm" variant="ghost" onClick={() => setPrioridadeNova(null)}>Cancelar</Button>
            </div>
          </form>
        )}

        <Linha icone={Clock} rotulo="Prazo" ajuda={osQuatroPrazos(c, agora)}>
          <span title={osQuatroPrazos(c, agora)}
            className={cn('truncate', prazo?.tom === 'perigo' ? 'text-danger' : prazo?.tom === 'atencao' ? 'text-warning' : 'text-surface-100')}>
            {encerrado ? 'Cumprido' : c.sla.pausadoDesde ? 'Parado: a vez é da empresa' : prazo?.texto ?? 'Sem prazo'}
          </span>
        </Linha>

        {!encerrado && (
          <div className="flex gap-1.5 mt-1.5 mb-1">
            {!c.responsavelId && (
              <Button size="sm" variant="neutral" className="flex-1" disabled={salvando} aria-label="Assumir (A)"
                onClick={() => void mudar({ assumir: true }, 'Chamado atribuído a você.')}>Assumir</Button>
            )}
            {!(interno && c.status === 'closed') && (
              <span className="flex-1 min-w-0"><ResolverDaFila interno={interno} largo onEscolher={onDesfecho} onEscrever={onEscrever}
                duplicado={interno ? undefined : { tenantId: c.tenantId, tenantNome: c.tenantNome, excluir: [c.id] }} /></span>
            )}
          </div>
        )}
        {/* Revisão de 02/12 — a equipe desfaz o próprio encerramento (sem resposta ou ocorrência interna). */}
        {podeReabrir(c) && <ReabrirDoChamado key={c.id} c={c} onAtualizar={onAtualizar} onRecarregar={onRecarregar} />}
      </div>

      {/* ── Decisões ── */}
      {!interno && (
        <Linha icone={Shapes} rotulo="Categoria" aberto={menu === 'cat'} onAbrir={() => setMenu('cat')} onFechar={fechar}
          nomeDoValor={`Categoria: ${CATEGORIAS[c.categoria]}`} menu={(
            <>{(Object.keys(CATEGORIAS) as Categoria[]).map((k) => (
              <DropdownItem key={k} active={c.categoria === k} onClick={() => { if (k !== c.categoria) void mudar({ categoria: k }, `Categoria: ${CATEGORIAS[k]}.`); else fechar() }}>{CATEGORIAS[k]}</DropdownItem>
            ))}</>
          )}>
          <span className="truncate">{CATEGORIAS[c.categoria]}</span>
        </Linha>
      )}

      {!c.problema && !interno && (
        <>
          <Linha icone={Stethoscope} rotulo="Causa" ajuda="A causa é obrigatória para resolver: ela alimenta a Qualidade."
            aberto={menu === 'causa'} onAbrir={() => setMenu('causa')} onFechar={fechar}
            nomeDoValor={`Causa: ${c.causaRaiz ? CAUSAS[c.causaRaiz] : 'não definida'}`} menu={(
              <>
                {(Object.keys(CAUSAS) as CausaRaiz[]).map((k) => (
                  <DropdownItem key={k} active={c.causaRaiz === k} onClick={() => { if (k !== c.causaRaiz) void mudar({ causaRaiz: k }, 'Causa registrada.'); else fechar() }}>{CAUSAS[k]}</DropdownItem>
                ))}
                {c.causaRaiz && <><DropdownSeparator /><DropdownItem onClick={() => void mudar({ causaRaiz: null }, 'Causa retirada.')}>Limpar</DropdownItem></>}
              </>
            )}>
            {c.causaRaiz ? <span className="truncate">{CAUSAS[c.causaRaiz]}</span> : <span className="text-surface-400">Definir ao resolver</span>}
          </Linha>
          {c.assistente?.causa && <div className="pl-[116px] pb-1"><SugestaoDeCausa key={c.id} c={c} usar={(causa) => mudar({ causaRaiz: causa }, 'Causa registrada.')} /></div>}
        </>
      )}

      {!interno && (
        <>
          <Linha icone={Link2} rotulo="Problema" ajuda="Vários chamados com o mesmo defeito. Vincular é manual e fica no histórico.">
            <button type="button" onClick={() => setVerProblema((v) => !v)} aria-expanded={verProblema || !!c.problema}
              className="w-full min-h-[30px] px-2 -mx-2 rounded-[6px] flex items-center gap-1.5 text-left hover:bg-[var(--rowhover)] min-w-0">
              {c.problema
                ? <span className="truncate">{c.problema.numero} · {c.problema.chamados} {c.problema.chamados === 1 ? 'chamado' : 'chamados'}</span>
                : sugeridos.length
                  ? <span className="text-[var(--fila-tipo-msg-fg)] truncate">{sugeridos.length} {sugeridos.length === 1 ? 'parecido sugerido' : 'parecidos sugeridos'}</span>
                  : <span className="text-surface-400">Nenhum</span>}
            </button>
          </Linha>
          {(verProblema || c.problema) && (
            <div className="pb-2 flex flex-col gap-2">
              <ProblemaDoChamado c={c} sugeridos={atuais?.problemas ?? null} onAtualizar={onAtualizar} onRecarregar={onRecarregar} onAbrir={onAbrir} />
              {parecidos.length > 0 && (
                <div className="flex flex-col gap-0.5">
                  <p className="text-[11.5px] text-surface-400 flex items-center gap-1.5"><Layers className="w-3.5 h-3.5" aria-hidden />Parecidos nos últimos 7 dias</p>
                  {parecidos.map((p) => (
                    <button key={p.id} type="button" onClick={() => onAbrir(p.id)} className="text-left rounded-[6px] px-2 py-1 hover:bg-[var(--rowhover)] flex flex-col min-w-0">
                      <span className="text-xs text-surface-100 truncate"><span className="font-mono text-surface-400">{p.numero}</span> · {p.tenantNome}</span>
                      <span className="text-[11px] text-surface-400 truncate">{tituloDoChamado(p)} · {STATUS_NA_FILA[p.status]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {!c.problema && (
            <Linha icone={Tag} rotulo="Jira">
              <input value={jira} onChange={(e) => setRascunhoJira({ de: c.jiraRef ?? '', texto: e.target.value })} onBlur={salvarJira} maxLength={40}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                placeholder="Adicionar (ex.: ORY-123)" aria-label="Card no Jira"
                className="w-full h-[30px] -ml-2 px-2 rounded-[6px] bg-transparent text-[13px] text-surface-100 placeholder:text-surface-400 hover:bg-[var(--rowhover)] focus:bg-surface-800 focus:outline-none" />
            </Linha>
          )}
        </>
      )}

      <div className="h-px bg-surface-800 my-3" />

      {/* ── Contexto ── */}
      <Linha icone={Building2} rotulo="Empresa">
        <span className="truncate">{c.tenantNome}</span>
        {onQualidade && (
          <button type="button" onClick={() => onQualidade(c.tenantId)} title="Qualidade desta empresa" aria-label={`Qualidade de ${c.tenantNome}`}
            className="ml-auto w-6 h-6 rounded-[5px] flex items-center justify-center text-surface-400 hover:text-surface-100 hover:bg-[var(--rowhover)] flex-shrink-0">
            <BarChart3 className="w-3.5 h-3.5" aria-hidden />
          </button>
        )}
      </Linha>
      {/* SCRUM-1392 — quanto o relato desta empresa se confirma na triagem (só a equipe vê). */}
      {c.calibracao && (
        <Linha icone={Scale} rotulo="Relatos" ajuda="Dos relatos de urgência desta empresa que a equipe triou, quantos se confirmaram.">
          <span className={cn('text-[12.5px] leading-snug', c.calibracao.situacao === 'inflado' ? 'text-warning' : 'text-surface-100')}>
            {textoDaCalibracao(c.calibracao)}{c.calibracao.situacao === 'inflado' ? ' · relato inflado' : ''}
          </span>
        </Linha>
      )}
      {c.contatoNome && <Linha icone={UserRound} rotulo="Contato"><span className="truncate">{c.contatoNome}</span></Linha>}
      <Linha icone={UserIcon} rotulo="Aberto por">
        <span className="truncate">{c.relatores > 1 ? `${c.abertoPor} (+${c.relatores - 1})` : c.abertoPor}</span>
      </Linha>
      <Linha icone={Shapes} rotulo="Tipo" ajuda={TIPOS[tipoDe(c)].ajuda}>
        <IconeDoTipo tipo={tipoDe(c)} tamanho={20} /><span className="truncate">{TIPOS[tipoDe(c)].nome}</span>
      </Linha>
      {c.ocorrencia && (
        <Linha icone={Link2} rotulo="Origem" ajuda="Aberto a partir da ocorrência interna">
          <button type="button" className="font-mono hover:underline" onClick={() => onAbrir(c.ocorrencia!.id)}>{c.ocorrencia.numero}</button>
        </Linha>
      )}
      {c.chamadoDaEmpresa && (
        <Linha icone={Link2} rotulo="Chamado" ajuda="O chamado da empresa aberto a partir desta ocorrência">
          <button type="button" className="font-mono hover:underline" onClick={() => onAbrir(c.chamadoDaEmpresa!.id)}>{c.chamadoDaEmpresa.numero}</button>
        </Linha>
      )}
      {c.rascunhoDaIa && (
        <Linha icone={Sparkles} rotulo="Relato">
          <span className="text-[12.5px] text-surface-300">{c.rascunhoDaIa === 'usado' ? 'rascunho da IA, sem mudança' : 'rascunho da IA, editado'}</span>
        </Linha>
      )}
      {c.dadosDeTerceiros && (
        <Linha icone={AlertTriangle} rotulo="Atenção"><span className="text-danger font-semibold text-[12.5px]">dados de terceiros</span></Linha>
      )}
    </div>
  )
}

/**
 * Sugestão de causa pela IA (SCRUM-1393): só sugere. A sugestão fica no
 * histórico interno; a causa só muda quando alguém da equipe escolhe "Usar".
 */
const CONFIANCA: Record<string, string> = { baixa: 'baixa', media: 'média', alta: 'alta' }

function SugestaoDeCausa({ c, usar }: { c: ChamadoDaEquipe; usar: (causa: CausaRaiz) => Promise<boolean> }) {
  const [pedindo, setPedindo] = useState(false)
  const [sugestao, setSugestao] = useState<{ causa: CausaRaiz; nome: string; motivo: string; confianca: string } | null>(null)
  // O botão e o cartão se trocam: o foco vai junto (revisão do Portão 5), nunca fica no vazio.
  const botaoRef = useRef<HTMLButtonElement>(null)
  const cartaoRef = useRef<HTMLDivElement>(null)
  const voltarAoBotao = useRef(false)
  useEffect(() => {
    if (sugestao) cartaoRef.current?.focus()
    else if (voltarAoBotao.current) { voltarAoBotao.current = false; botaoRef.current?.focus() }
  }, [sugestao])
  const fecharCartao = () => { voltarAoBotao.current = true; setSugestao(null) }
  const pedir = async () => {
    setPedindo(true)
    try {
      setSugestao(await adminSupportApi.sugerirCausa(c.id))
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Não foi possível sugerir a causa agora.'), 'error')
    } finally {
      setPedindo(false)
    }
  }
  if (!sugestao) {
    return (
      <button ref={botaoRef} type="button" onClick={() => void pedir()} disabled={pedindo}
        className="inline-flex items-center gap-1 text-[12px] text-accent-dark hover:underline disabled:opacity-60 rounded-[4px] focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-500">
        <Sparkles className="w-3 h-3" aria-hidden />{pedindo ? 'Analisando a evidência…' : 'Sugerir causa (IA)'}
      </button>
    )
  }
  const jaE = c.causaRaiz === sugestao.causa
  return (
    <div ref={cartaoRef} tabIndex={-1} className="rounded-[8px] bg-surface-900 px-3 py-2.5 flex flex-col gap-1.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-500"
      role="region" aria-label="Sugestão de causa da IA">
      <p className="text-[12px] text-surface-100">
        Sugestão da IA: <b className="font-semibold">{sugestao.nome}</b> <span className="text-surface-400">(confiança {CONFIANCA[sugestao.confianca] ?? sugestao.confianca})</span>
      </p>
      <p className="text-[12px] text-surface-300">{sugestao.motivo}</p>
      <div className="flex gap-1.5">
        <Button size="sm" variant="neutral" disabled={jaE} onClick={() => void usar(sugestao.causa).then((ok) => { if (ok) fecharCartao() })}>
          {jaE ? 'Já é a causa' : 'Usar esta causa'}
        </Button>
        <Button size="sm" variant="ghost" onClick={fecharCartao}>Fechar</Button>
      </div>
    </div>
  )
}
