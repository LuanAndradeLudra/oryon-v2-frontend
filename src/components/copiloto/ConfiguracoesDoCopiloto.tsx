// ─── Configurações do Copiloto (visual v5) ───────────────────────────────────
//
// Janela com as seções à esquerda (abas no topo em telas estreitas; tela cheia no celular):
// Geral (padrões da conversa nova e atalhos), Personalização (/perfil.md da pessoa), Memória, Tarefas
// prontas, Avisos (atalho para as Configurações do app), Uso e franquia, Dados e privacidade.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { copilotoApi, ErroDoCopiloto, type EstadoDaFranquia, type PerfilDoCopiloto } from './api'
import { TAREFAS_PRONTAS } from './comandos'
import { NOME_DO_COPILOTO } from './nome'
import { NIVEIS, useModos } from './opcoes'
import { gravarPadroes, lerPadroes, type PadroesDaConversa } from './padroes'
import { Memoria } from './Memoria'
import { Seg } from './Controles'
import { ModalC5 } from './Camada'
import { avisar } from './avisos'
import { IconeC5 } from './IconesDoCopiloto'
import { AnelFranquia } from './Marca'
import { mesPorExtenso } from './estado'
import { lerUsoDaEquipe, pctLegivel, type TipoDoUso, type UsoDaEquipe } from './consumo'
import { usersApi } from '@/services/api'
import { useCobrancaOculta } from '@/hooks/useCobrancaOculta'

export type SecaoDasConfiguracoes = 'geral' | 'personalizacao' | 'memoria' | 'tarefas' | 'avisos' | 'uso' | 'dados'

const SECOES: Array<{ id: SecaoDasConfiguracoes; nome: string }> = [
  { id: 'geral', nome: 'Geral' },
  { id: 'personalizacao', nome: 'Personalização' },
  { id: 'memoria', nome: 'Memória' },
  { id: 'tarefas', nome: 'Tarefas prontas' },
  { id: 'avisos', nome: 'Avisos' },
  { id: 'uso', nome: 'Uso e franquia' },
  { id: 'dados', nome: 'Dados e privacidade' },
]

function Geral() {
  const [p, setP] = useState<PadroesDaConversa>(lerPadroes)
  const modos = useModos()
  const mudar = (novo: PadroesDaConversa) => { setP(novo); gravarPadroes(novo) }
  const atalhos: Array<[string, string]> = [['Nova conversa', 'Ctrl K'], ['Buscar', 'Ctrl /'], ['Tarefas prontas', '/ no início'], ['Dados da conta', '@'], ['Fechar painel ou menu', 'Esc'], ['Quebrar a linha', 'Shift + Enter']]
  return (
    <>
      <h3>Geral</h3>
      <p className="c5-apoio">Como toda conversa nova começa. Dá para mudar em cada conversa, na caixa de pedido.</p>
      <div className="c5-campo"><span className="c5-rot"><b>Raciocínio</b><small>{NIVEIS.find((n) => n.valor === p.nivel)?.resultado}</small></span><Seg rotulo="Raciocínio padrão" valor={p.nivel} opcoes={NIVEIS} aoEscolher={(nivel) => mudar({ ...p, nivel })} /></div>
      <div className="c5-campo"><span className="c5-rot"><b>Autonomia</b><small>{modos.find((m) => m.valor === p.modo)?.resultado}</small></span><Seg rotulo="Autonomia padrão" valor={p.modo} opcoes={modos.map((m) => ({ ...m, nome: m.nome === 'Baixo risco sozinho' ? 'Baixo risco' : m.nome }))} aoEscolher={(modo) => mudar({ ...p, modo })} /></div>
      <div className="c5-campo c5-coluna-c">
        <span className="c5-rot"><b>O que cada modo de autonomia faz sozinho</b></span>
        <dl className="c5-modos-det">{modos.map((m) => <div key={m.valor}><dt>{m.nome}</dt><dd>{m.detalhe ?? m.dica}</dd></div>)}</dl>
      </div>
      <div className="c5-campo c5-coluna-c"><span className="c5-rot"><b>Atalhos</b></span><dl className="c5-atalhos">{atalhos.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
    </>
  )
}

const TAMANHOS: Array<{ valor: PerfilDoCopiloto['tamanho']; nome: string; dica: string }> = [
  { valor: 'curtas', nome: 'Curtas', dica: 'Direto ao número e à próxima ação.' },
  { valor: 'equilibradas', nome: 'Equilibradas', dica: 'A conclusão e o porquê, em poucas linhas.' },
  { valor: 'detalhadas', nome: 'Detalhadas', dica: 'O raciocínio e o que mudou.' },
]
const VISUAIS: Array<{ valor: PerfilDoCopiloto['visual']; nome: string; dica: string }> = [
  { valor: 'completo', nome: 'Completo', dica: 'Gráficos, listas e simuladores no meio da resposta, quando mostram melhor que o texto.' },
  { valor: 'simples', nome: 'Simples', dica: 'Só texto e, se precisar, uma tabela. Você ainda pode pedir um gráfico na conversa.' },
]

function Personalizacao() {
  const [p, setP] = useState<PerfilDoCopiloto | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    copilotoApi.preferencias().then(setP).catch((e: unknown) => { setP({ tamanho: 'equilibradas', visual: 'completo', sobre: '' }); setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para ler as suas preferências.') })
  }, [])
  const salvar = () => {
    if (!p) return
    setSalvando(true)
    setErro(null)
    copilotoApi.salvarPreferencias(p).then((x) => { setP(x); avisar('Preferências salvas') }).catch((e: unknown) => setErro(e instanceof ErroDoCopiloto ? e.message : 'Não deu para salvar agora.')).finally(() => setSalvando(false))
  }
  return (
    <>
      <h3>Personalização</h3>
      <p className="c5-apoio">Como o {NOME_DO_COPILOTO} fala com você. Fica na sua memória; vale para todas as suas conversas.</p>
      {!p ? <div className="c5-esqueleto"><div className="c5-esq-l" style={{ width: '80%' }} /><div className="c5-esq-l" style={{ width: '60%' }} /></div> : (
        <>
          <div className="c5-campo"><span className="c5-rot"><b>Tamanho das respostas</b><small>{TAMANHOS.find((t) => t.valor === p.tamanho)?.dica}</small></span><Seg rotulo="Tamanho das respostas" valor={p.tamanho} opcoes={TAMANHOS} aoEscolher={(tamanho) => setP({ ...p, tamanho })} /></div>
          <div className="c5-campo"><span className="c5-rot"><b>Visual das respostas</b><small>{VISUAIS.find((v) => v.valor === p.visual)?.dica}</small></span><Seg rotulo="Visual das respostas" valor={p.visual} opcoes={VISUAIS} aoEscolher={(visual) => setP({ ...p, visual })} /></div>
          <div className="c5-campo c5-coluna-c">
            <label className="c5-rot" htmlFor="copiloto-sobre"><b>O que mais devo saber sobre você</b><small>Até 600 caracteres · ex.: “Cuido das unidades de Petrópolis e Itaipava.”</small></label>
            <textarea id="copiloto-sobre" maxLength={600} value={p.sobre} onChange={(e) => setP({ ...p, sobre: e.target.value })} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button type="button" className={cn('c5-bt-pri', salvando && 'c5-carregando')} disabled={salvando} onClick={salvar}>Salvar</button>
              {erro && <span style={{ fontSize: 12, color: 'var(--danger)' }} role="alert">{erro}</span>}
              <span className="c5-num" style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--tx3)' }}>{p.sobre.length}/600</span>
            </div>
          </div>
        </>
      )}
    </>
  )
}

const NOME_DO_TIPO_DE_USO: Record<TipoDoUso, string> = { pergunta: 'Perguntas', analise: 'Análises', entrega: 'Entregas', configuracao: 'Configurações' }

/**
 * Onda 3, §5: o uso do mês da equipe, por pessoa e por tipo de pedido, só para a gestão (para os outros, o gateway
 * responde 403 e a seção não aparece). Só porcentagem; o nome vem da lista da equipe do app.
 */
function UsoDaEquipeNaTela() {
  const [uso, setUso] = useState<UsoDaEquipe | null>(null)
  const [nomes, setNomes] = useState<Record<string, string>>({})
  useEffect(() => {
    let vivo = true
    copilotoApi.usoDaEquipe().then((x) => { if (vivo) setUso(lerUsoDaEquipe(x)) }).catch(() => undefined)
    usersApi.list()
      .then((r) => { if (vivo) setNomes(Object.fromEntries(r.data.map((u) => [u.id, `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()]))) })
      .catch(() => undefined)
    return () => { vivo = false }
  }, [])
  if (!uso || (!uso.porPessoa.length && !uso.porTipo.length)) return null
  return (
    <section className="c5-campo c5-coluna-c" aria-label="Uso da equipe">
      <span className="c5-rot"><b>Uso da equipe</b><small>Quanto cada pessoa e cada tipo de pedido usou da franquia de {mesPorExtenso(uso.mes)}. Só a gestão vê.</small></span>
      <table className="c5-uso-tabela" aria-label="Uso por pessoa">
        <thead><tr><th scope="col">Pessoa</th><th scope="col">Uso</th><th scope="col">Pedidos</th></tr></thead>
        <tbody>{uso.porPessoa.map((p) => <tr key={p.userId}><td>{p.voce ? 'Você' : nomes[p.userId] || 'Pessoa que saiu da equipe'}</td><td className="c5-num">{pctLegivel(p.pct)}</td><td className="c5-num">{p.pedidos}</td></tr>)}</tbody>
      </table>
      <table className="c5-uso-tabela" aria-label="Uso por tipo de pedido">
        <thead><tr><th scope="col">Tipo de pedido</th><th scope="col">Uso</th><th scope="col">Pedidos</th></tr></thead>
        <tbody>{uso.porTipo.map((t) => <tr key={t.tipo}><td>{NOME_DO_TIPO_DE_USO[t.tipo]}</td><td className="c5-num">{pctLegivel(t.pct)}</td><td className="c5-num">{t.pedidos}</td></tr>)}</tbody>
      </table>
    </section>
  )
}

function Uso() {
  const [f, setF] = useState<EstadoDaFranquia | null>(null)
  const [erro, setErro] = useState(false)
  // Cobrança fora da Oryon: a pessoa vê o uso, sem falar em plano nem compra (onda 3, §5).
  const cobrancaOculta = useCobrancaOculta()
  useEffect(() => { copilotoApi.franquia().then(setF).catch(() => setErro(true)) }, [])
  const pct = f ? Math.min(100, Math.round(f.usadoPct)) : 0
  return (
    <>
      <h3>Uso e franquia</h3>
      <p className="c5-apoio">{f ? `${mesPorExtenso(f.mes)} · renova em ${f.renova}.` : cobrancaOculta ? 'A franquia de IA do mês.' : 'A franquia de IA do mês vem com o plano.'}</p>
      {erro && <p className="c5-menu-vazio" style={{ padding: 0 }}>Não deu para ler a franquia agora.</p>}
      {f && (
        <>
          <div className="c5-uso-grande"><AnelFranquia pct={pct} tamanho={56} /><div><b className="c5-num">{pct}%</b><div style={{ fontSize: 13, color: 'var(--tx3)' }}>da franquia usada</div></div></div>
          <div className="c5-campo"><span className="c5-rot"><b>No ritmo atual</b><small>Projeção para o fim do mês</small></span><span>{f.projecao}</span></div>
          <div className="c5-campo"><span className="c5-rot"><b>Se acabar</b><small>Até renovar, respondo no nível Rápido, com respostas mais enxutas. {f.paradaPct ? `Se o uso passar de ${f.paradaPct}% da franquia, os pedidos param até renovar.` : 'Se o uso passar bem do limite, os pedidos param até renovar.'}</small></span><span style={{ color: 'var(--tx3)', fontSize: 13 }}>{f.esgotada ? 'acabou' : 'automático'}</span></div>
        </>
      )}
      <UsoDaEquipeNaTela />
    </>
  )
}

export function ConfiguracoesDoCopiloto({ aberta, aoFechar, inicial = 'geral' }: { aberta: boolean; aoFechar: () => void; inicial?: SecaoDasConfiguracoes }) {
  return (
    <ModalC5 aberto={aberta} aoFechar={aoFechar} rotulo={`Configurações do ${NOME_DO_COPILOTO}`} tipo="config">
      {aberta && <CorpoDasConfiguracoes key={inicial} inicial={inicial} aoFechar={aoFechar} />}
    </ModalC5>
  )
}

function CorpoDasConfiguracoes({ inicial, aoFechar }: { inicial: SecaoDasConfiguracoes; aoFechar: () => void }) {
  const [secao, setSecao] = useState<SecaoDasConfiguracoes>(inicial)
  return (
    <>
      <div className="c5-modal-cab"><b>Configurações do {NOME_DO_COPILOTO}</b><button type="button" className="c5-icbt" onClick={aoFechar} aria-label="Fechar"><IconeC5 nome="fechar" tamanho={16} /></button></div>
      <div className="c5-cfg">
        <nav aria-label="Seções">
          {SECOES.map(({ id, nome }) => <button key={id} type="button" aria-current={secao === id} onClick={() => setSecao(id)}>{nome}</button>)}
        </nav>
        <div key={secao} className="c5-cfg-corpo">
          {secao === 'geral' && <Geral />}
          {secao === 'personalizacao' && <Personalizacao />}
          {secao === 'memoria' && <Memoria />}
          {secao === 'tarefas' && (
            <>
              <h3>Tarefas prontas</h3>
              <p className="c5-apoio">Pedidos bem escritos para o que você faz toda semana. Digite "/" no começo da caixa de pedido.</p>
              {TAREFAS_PRONTAS.map((t) => <div key={t.comando} className="c5-campo"><span className="c5-rot"><b>/{t.comando}</b><small>{t.descricao}</small></span></div>)}
            </>
          )}
          {secao === 'avisos' && (
            <>
              <h3>Avisos</h3>
              <p className="c5-apoio">Eu aviso sozinho quando algo pede atenção: fila parada, campanha com erro, franquia perto do fim. Os horários e os tipos ficam nas Configurações do app.</p>
              <div><Link to="/settings/copilot-alerts" onClick={aoFechar} className="c5-bt-sec" style={{ width: 'fit-content' }}><IconeC5 nome="externo" tamanho={16} />Abrir Avisos do {NOME_DO_COPILOTO}</Link></div>
            </>
          )}
          {secao === 'uso' && <Uso />}
          {secao === 'dados' && (
            <>
              <h3>Dados e privacidade</h3>
              <p className="c5-apoio">O que fica guardado e por quanto tempo.</p>
              <div className="c5-campo"><span className="c5-rot"><b>Conversas</b><small>Conversas, artefatos, anexos e arquivos gerados saem depois de 90 dias sem uso, aqui e na Anthropic, que processa o {NOME_DO_COPILOTO}.</small></span><span style={{ color: 'var(--tx3)', fontSize: 13 }}>90 dias</span></div>
              <div className="c5-campo"><span className="c5-rot"><b>Apagar agora</b><small>No menu de cada conversa (título ou “⋯” na lista). Não dá para desfazer.</small></span></div>
              <div className="c5-campo"><span className="c5-rot"><b>Anexos</b><small>Podem ter dados de pacientes: vão só para o {NOME_DO_COPILOTO} e saem junto com a conversa. Anexo que não foi usado num pedido sai em 1 dia.</small></span></div>
              <div className="c5-campo"><span className="c5-rot"><b>Memória da empresa</b><small>Regras, decisões e termos ficam enquanto durar o contrato. A gestão corrige, arquiva ou apaga cada item em Memória. Nela não entra dado de paciente.</small></span></div>
              <div className="c5-campo"><span className="c5-rot"><b>Quando alguém sai</b><small>De quem sai da empresa, apagamos 30 dias depois da saída a memória pessoal e as conversas, aqui e na Anthropic; o que a pessoa guardou para a empresa fica. Se a empresa encerra o contrato, vale o mesmo prazo para tudo do {NOME_DO_COPILOTO}.</small></span><span style={{ color: 'var(--tx2)', fontSize: 13 }}>30 dias</span></div>
              <div className="c5-campo"><span className="c5-rot"><b>Uso</b><small>Os números de uso continuam depois de apagar uma conversa, sem o texto do pedido.</small></span></div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
