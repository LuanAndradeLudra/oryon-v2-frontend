// Tela 2: "Nova campanha com o Copiloto" (desenho v2 §16): um fluxo novo de página inteira, não o modal.
// A campanha toma forma em seções (Objetivo → Público → Mensagem → Quando → Custo e previsão → Revisão)
// num ritmo legível; a pessoa pode parar ou assumir. Termina no botão de agendar PARA A PESSOA clicar:
// nesta rodada nada é criado nem enviado (nenhum botão grava na API).

import { CalendarClock, CircleSlash, Coins, Flag, MessageSquareText, ShieldCheck, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { preferePoucoMovimento } from '../movimento'
import type { EstadoDaCoreografia } from './coreografia'
import { situacaoDoPasso } from './coreografia'
import type { CampanhaCarregada } from './dados'
import { ValorContado } from './graficos'
import type { Direcao } from './DirecoesPage'
import type { PassoVisivel } from './CopilotoAoLado'

export const SECOES = [
  { id: 'objetivo', titulo: 'Objetivo', icone: Flag, duracaoMs: 1800 },
  { id: 'publico', titulo: 'Público', icone: Users, duracaoMs: 2800 },
  { id: 'mensagem', titulo: 'Mensagem', icone: MessageSquareText, duracaoMs: 2800 },
  { id: 'quando', titulo: 'Quando', icone: CalendarClock, duracaoMs: 2200 },
  { id: 'custo', titulo: 'Custo e previsão', icone: Coins, duracaoMs: 2400 },
  { id: 'revisao', titulo: 'Revisão', icone: ShieldCheck, duracaoMs: 1600 },
] as const

const pct = (v: number) => `${Math.round(v * 100)}%`

/** Os passos do Copiloto: o que ele está fazendo e o raciocínio curto quando termina. */
export function passosDaCampanha(c: CampanhaCarregada): PassoVisivel[] {
  const respostas = c.previsao ? Math.round(c.publico * c.previsao.taxa) : null
  return [
    { id: 'objetivo', fazendo: 'Lendo o pedido…', feito: `Entendi o objetivo: trazer de volta quem não conversa há ${c.dias} dias, pelo WhatsApp.` },
    {
      id: 'publico',
      fazendo: `Procurando quem aceita mensagens e não conversa há ${c.dias} dias…`,
      feito: c.publico
        ? `Procurei quem não conversa há ${c.dias} dias: ${c.publicoNoTeto ? 'pelo menos ' : ''}${c.publico.toLocaleString('pt-BR')} contatos, de ${c.base.toLocaleString('pt-BR')} que aceitam mensagens.`
        : `Ninguém que aceita mensagens está sem conversar há ${c.dias} dias.`,
    },
    {
      id: 'mensagem',
      fazendo: 'Escolhendo um modelo aprovado pela Meta…',
      feito: c.modelo
        ? `Escolhi “${c.modelo.nome}” entre ${c.modelosAprovados} ${c.modelosAprovados === 1 ? 'modelo aprovado' : 'modelos aprovados'}: é de ${c.modelo.categoria.toLowerCase()} e chama pelo primeiro nome.`
        : 'Não há modelo aprovado pela Meta nesta conta: a campanha precisa de um antes de agendar.',
    },
    {
      id: 'quando',
      fazendo: 'Conferindo terça de manhã com as regras de envio da empresa…',
      feito: c.quando.conflito
        ? `Terça às 9 h cai em “${c.quando.conflito}”: propus ${c.quando.proposto}, o primeiro horário livre.`
        : c.quando.regras
          ? `Terça às 9 h está fora das ${c.quando.regras} janelas sem disparo: ${c.quando.proposto}.`
          : `A empresa não tem janelas sem disparo: mantive ${c.quando.proposto}.`,
    },
    {
      id: 'custo',
      fazendo: 'Calculando custo e previsão de respostas…',
      feito: c.previsao && respostas !== null
        ? `As últimas ${c.previsao.campanhas} campanhas tiveram ${pct(c.previsao.taxa)} de resposta: devem responder cerca de ${respostas.toLocaleString('pt-BR')}. Sem o preço da Meta ligado, não estimei custo.`
        : 'Não há campanha enviada para comparar: não previ respostas. Sem o preço da Meta ligado, não estimei custo.',
    },
    { id: 'revisao', fazendo: 'Montando a revisão…', feito: 'Pronto para você revisar. Nada foi enviado nem criado: agendar é com você.' },
  ]
}

/** O texto aparecendo como digitação enquanto `ativo`; parado, o texto inteiro. */
function useDigitacao(texto: string, ativo: boolean, duracaoMs = 1200): string {
  const [n, setN] = useState(ativo && !preferePoucoMovimento() ? 0 : texto.length)
  useEffect(() => {
    if (!ativo || preferePoucoMovimento()) { setN(texto.length); return }
    setN(0)
    const passo = Math.max(12, duracaoMs / Math.max(1, texto.length))
    const t = setInterval(() => setN((v) => { if (v >= texto.length) { clearInterval(t); return v } return v + 1 }), passo)
    return () => clearInterval(t)
  }, [texto, ativo, duracaoMs])
  return texto.slice(0, n)
}

function Digitado({ texto, ativo, duracaoMs }: { texto: string; ativo: boolean; duracaoMs?: number }) {
  const t = useDigitacao(texto, ativo, duracaoMs)
  return <>{t}{ativo && t.length < texto.length && <span className="dv-cursor" aria-hidden="true" />}</>
}

/** Campos que surgem em sequência dentro da seção da vez (com realce de quem acabou de chegar). */
function Surge({ ordem, ativo, children }: { ordem: number; ativo: boolean; children: ReactNode }) {
  return <div className={ativo ? 'dv-surge' : undefined} style={ativo ? { animationDelay: `${ordem * 420}ms` } : undefined}>{children}</div>
}

function SemDado({ children }: { children: ReactNode }) {
  return <div className="dv-estado" data-estado="sem_dado"><span className="dv-estado-rotulo"><CircleSlash size={14} aria-hidden="true" />Sem dado</span><p>{children}</p></div>
}

/** O corpo do modelo com as variáveis: {{1}} vira o primeiro nome da amostra; as outras, o marcador. */
function corpoDaPrevia(corpo: string, primeiroNome: string | null) {
  return corpo.replace(/\{\{(\d+)\}\}/g, (_, k) => (k === '1' ? primeiroNome ?? '[primeiro nome]' : `[variável ${k}]`))
}

export function CampanhaMontada({ direcao, c, estado, assumiu, avisoVisual, aoVerDeNovo }: {
  direcao: Direcao
  c: CampanhaCarregada
  estado: EstadoDaCoreografia
  assumiu: boolean
  avisoVisual: (texto: string) => void
  aoVerDeNovo?: () => void
}) {
  const [nome, setNome] = useState(c.nome)
  const [quando, setQuando] = useState(c.quando.proposto)
  const sit = (i: number) => situacaoDoPasso(estado, i)
  const respostas = c.previsao ? Math.round(c.publico * c.previsao.taxa) : null
  const emReproducao = estado.fase !== 'fim'
  const tudoPronto = !emReproducao

  const secao = (i: number, corpo: (ativo: boolean) => ReactNode) => {
    const s = SECOES[i]
    const situacao = sit(i)
    const Icone = s.icone
    return (
      <section key={s.id} className="dv-secao" data-situacao={situacao} aria-busy={situacao === 'atual'} aria-labelledby={`dv-s-${s.id}`}>
        <header className="dv-secao-cab">
          <span className="dv-secao-num" aria-hidden="true">{direcao === 'b' ? String(i + 1).padStart(2, '0') : <Icone size={16} />}</span>
          <h2 id={`dv-s-${s.id}`} className="dv-secao-titulo">{s.titulo}</h2>
          <span className="dv-secao-estado">{situacao === 'feito' ? (assumiu ? 'com você' : 'pronto') : situacao === 'atual' ? 'o Copiloto está preenchendo' : 'a seguir'}</span>
        </header>
        <div className="dv-secao-corpo">
          {situacao === 'futuro' ? <div className="dv-planta-vazia" aria-hidden="true" /> : corpo(situacao === 'atual')}
        </div>
      </section>
    )
  }

  return (
    <div className="dv-camp" data-direcao={direcao}>
      <header className="dv-painel-cab">
        <div className="dv-painel-tit">
          <span className="dv-sobretitulo">Campanhas · nova</span>
          <h1 className="dv-titulo">Nova campanha com o Copiloto</h1>
          <p className="dv-sub">O pedido vira campanha à vista, seção por seção. Você pode parar ou assumir a qualquer momento; agendar é sempre com você.</p>
        </div>
        {/* O gradiente fica só no "Agendar campanha" (a ação principal desta tela). */}
        {aoVerDeNovo && <button type="button" className="dv-bt" onClick={aoVerDeNovo} disabled={emReproducao}>Ver o Copiloto montar de novo</button>}
      </header>

      <div className="dv-camp-pedido">
        <span className="dv-sobretitulo">Pedido</span>
        <p>“{c.pedido}”</p>
        <span className="dv-camp-pedido-nota">Pedido de exemplo, escolhido pelo que existe nesta conta.</span>
      </div>

      <div className="dv-secoes">
        {secao(0, (ativo) => (
          <>
            <Surge ordem={0} ativo={ativo}><p className="dv-campo-grande"><Digitado ativo={ativo} texto={`Trazer de volta quem não conversa com a gente há ${c.dias} dias.`} /></p></Surge>
            <Surge ordem={1} ativo={ativo}>
              <dl className="dv-pares">
                <div><dt>Tipo</dt><dd>Reativação</dd></div>
                <div><dt>Canal</dt><dd>WhatsApp, com modelo aprovado</dd></div>
                <div>
                  <dt><label htmlFor="dv-nome">Nome</label></dt>
                  <dd>{assumiu ? <input id="dv-nome" className="dv-input" value={nome} onChange={(e) => setNome(e.target.value)} /> : <span id="dv-nome"><Digitado ativo={ativo} texto={nome} duracaoMs={900} /></span>}</dd>
                </div>
              </dl>
            </Surge>
          </>
        ))}

        {secao(1, (ativo) => c.publico ? (
          <>
            <Surge ordem={0} ativo={ativo}>
              <div className="dv-publico-num">
                <span className="dv-num-valor dv-num-tab">{c.publicoNoTeto ? '≥ ' : ''}<ValorContado de={0} para={c.publico} formato="numero" contar={ativo} /></span>
                <span className="dv-detalhe">contatos, de {c.base.toLocaleString('pt-BR')} que aceitam mensagens</span>
              </div>
            </Surge>
            <Surge ordem={1} ativo={ativo}>
              <div className="dv-chips"><span className="dv-chip">Aceita mensagens</span><span className="dv-chip">Último contato há mais de {c.dias} dias</span></div>
            </Surge>
            <Surge ordem={2} ativo={ativo}>
              <table className="dv-tabela dv-amostra-tab">
                <caption>Amostra (nomes e telefones mascarados)</caption>
                <thead><tr><th scope="col">Contato</th><th scope="col">Telefone</th><th scope="col" data-num>Último contato</th></tr></thead>
                <tbody>{c.amostra.map((a) => <tr key={a.id}><td>{a.nome}</td><td className="dv-num-tab">{a.telefone}</td><td data-num>{a.ultimo}</td></tr>)}</tbody>
              </table>
            </Surge>
          </>
        ) : (
          <div className="dv-estado" data-estado="zero"><span className="dv-estado-rotulo">Zero</span><p>Ninguém que aceita mensagens está sem conversar há {c.dias} dias.</p></div>
        ))}

        {secao(2, (ativo) => c.modelo ? (
          <div className="dv-msg">
            <Surge ordem={0} ativo={ativo}>
              <dl className="dv-pares">
                <div><dt>Modelo</dt><dd className="dv-num-tab">{c.modelo.nome}</dd></div>
                <div><dt>Categoria</dt><dd>{c.modelo.categoria} · aprovado pela Meta</dd></div>
                <div><dt>Variável</dt><dd>{'{{1}}'} = primeiro nome do contato</dd></div>
              </dl>
            </Surge>
            <Surge ordem={1} ativo={ativo}>
              <figure className="dv-wpp" aria-label="Prévia da mensagem no WhatsApp">
                <figcaption>Prévia no WhatsApp</figcaption>
                <div className="dv-wpp-balao">
                  {c.modelo.cabecalho && <b className="dv-wpp-cab">{c.modelo.cabecalho}</b>}
                  <p><Digitado ativo={ativo} texto={corpoDaPrevia(c.modelo.corpo, c.modelo.primeiroNome)} duracaoMs={1500} /></p>
                  {c.modelo.rodape && <small>{c.modelo.rodape}</small>}
                  <span className="dv-wpp-hora">09:00</span>
                </div>
                {c.modelo.botoes.length > 0 && <div className="dv-wpp-botoes">{c.modelo.botoes.map((b) => <span key={b}>{b}</span>)}</div>}
              </figure>
            </Surge>
          </div>
        ) : <SemDado>Não há modelo aprovado pela Meta nesta conta. Sem modelo, o WhatsApp não deixa iniciar a conversa.</SemDado>)}

        {secao(3, (ativo) => (
          <>
            <Surge ordem={0} ativo={ativo}>
              <dl className="dv-pares">
                <div><dt>Pedido</dt><dd>terça de manhã ({c.quando.pedido})</dd></div>
                <div><dt>Regras da empresa</dt><dd>{c.quando.regras ? `${c.quando.regras} ${c.quando.regras === 1 ? 'janela' : 'janelas'} sem disparo conferidas` : 'nenhuma janela sem disparo'}</dd></div>
                {c.quando.conflito && <div><dt>Conflito</dt><dd className="dv-atencao">{c.quando.conflito}</dd></div>}
              </dl>
            </Surge>
            <Surge ordem={1} ativo={ativo}>
              <div className="dv-quando" data-conflito={!!c.quando.conflito}>
                <label htmlFor="dv-quando" className="dv-sobretitulo">{c.quando.conflito ? 'Proposto (primeiro horário livre)' : 'Proposto'}</label>
                {assumiu ? <input id="dv-quando" className="dv-input" value={quando} onChange={(e) => setQuando(e.target.value)} /> : <span id="dv-quando" className="dv-campo-grande"><Digitado ativo={ativo} texto={quando} duracaoMs={700} /></span>}
              </div>
            </Surge>
          </>
        ))}

        {secao(4, (ativo) => (
          <div className="dv-custo">
            <Surge ordem={0} ativo={ativo}>
              <div className="dv-custo-item"><span className="dv-sobretitulo">Contatos</span><span className="dv-num-valor dv-num-tab">{c.publico.toLocaleString('pt-BR')}</span></div>
            </Surge>
            <Surge ordem={1} ativo={ativo}>
              <div className="dv-custo-item">
                <span className="dv-sobretitulo">Respostas previstas</span>
                {c.previsao && respostas !== null
                  ? <><span className="dv-num-valor dv-num-tab">~{respostas.toLocaleString('pt-BR')}</span><span className="dv-detalhe">média de {pct(c.previsao.taxa)} nas últimas {c.previsao.campanhas} campanhas</span></>
                  : <SemDado>Nenhuma campanha enviada com entrega para comparar.</SemDado>}
              </div>
            </Surge>
            <Surge ordem={2} ativo={ativo}>
              <div className="dv-custo-item"><span className="dv-sobretitulo">Custo estimado</span><SemDado>O preço por conversa da Meta não está ligado ao app; o valor não é estimado.</SemDado></div>
            </Surge>
          </div>
        ))}

        {secao(5, (ativo) => (
          <>
            <Surge ordem={0} ativo={ativo}>
              <ul className="dv-revisao">
                <li><span>Nome</span><b>{nome}</b></li>
                <li><span>Público</span><b>{c.publico.toLocaleString('pt-BR')} contatos sem conversa há {c.dias}+ dias</b></li>
                <li><span>Mensagem</span><b>{c.modelo?.nome ?? 'falta escolher um modelo aprovado'}</b></li>
                <li><span>Quando</span><b>{quando}</b></li>
              </ul>
            </Surge>
            <Surge ordem={1} ativo={ativo}>
              <div className="dv-revisao-acoes">
                <button type="button" className="dv-bt" disabled={!tudoPronto} onClick={() => avisoVisual('Salvar rascunho: nesta prévia nada é criado.')}>Salvar rascunho</button>
                <button type="button" className="dv-bt dv-bt-pri" disabled={!tudoPronto || !c.modelo || !c.publico} onClick={() => avisoVisual('Agendar: nesta prévia nada é criado nem enviado. Na versão real, este botão abre a aprovação.')}>
                  Agendar campanha
                </button>
              </div>
              <p className="dv-nota">Quem agenda é você. O Copiloto só prepara; nada sai sem o seu clique.</p>
            </Surge>
          </>
        ))}
      </div>
    </div>
  )
}
