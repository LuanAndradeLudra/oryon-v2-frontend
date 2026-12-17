// ─── Garantido pelo sistema (Memória; onda 3, §8) ────────────────────────────
//
// As travas que não dependem de o Copiloto lembrar: dias e horários sem disparo de campanha e o desconto máximo por
// item de negócio. Ficam na Memória, ao lado das regras da casa (decisão do João, 12/12), e valem para o app inteiro.
// Todos veem; a gestão muda as duas de uma vez.

import { useEffect, useId, useState } from 'react'
import { cn } from '@/lib/utils'
import { avisar } from './avisos'
import { IconeC5 } from './IconesDoCopiloto'
import {
  DIAS_DA_SEMANA, diaInteiro, janelaValida, mensagemDoBackend, regrasDaEmpresaApi, textoDaJanela, textoDoDesconto,
  type JanelaSemDisparo, type RegrasDaEmpresa,
} from './regrasDaEmpresa'

const HORARIO_NOVO: JanelaSemDisparo = { dia: 5, de: '08:00', ate: '18:00' }
const JANELA_TORTA = 'Cada horário sem disparo precisa começar antes de terminar. Para passar da meia-noite, use dois horários.'
const DESCONTO_TORTO = 'O desconto máximo vai de 0 a 100%, com até 2 casas depois da vírgula. Para não ter máximo, use "Sem limite de desconto".'
// O backend recusa mais que isso; a tela para antes, e não depois de a pessoa preencher tudo.
const MAXIMO_DE_JANELAS = 50
const BACKEND_RECUSOU = 'Algum horário ou o desconto não vale. Confira os campos e tente de novo.'
// Texto de validação do servidor vem em inglês; só vai à pessoa o que está em português.
const EM_PORTUGUES = /[áàâãéêíóôõúç]|(os|as|não|deve|precisa|horário|horários|desconto|dia|só)/i
const DESCONTO_VALIDO = /^\d{1,3}([.,]\d{1,2})?$/

/** O que a pessoa digitou, como número de 0 a 100 (vírgula ou ponto), ou nulo se não vale. Campo de texto: o
 *  navegador não esconde o que não entende, como faz o `type="number"` (vazio). */
function lerDesconto(texto: string): number | null {
  const t = texto.trim()
  if (!DESCONTO_VALIDO.test(t)) return null
  const n = Number(t.replace(',', '.'))
  return n >= 0 && n <= 100 ? n : null
}

/** O erro do salvar: o texto do backend se estiver em português; num 400 sem ele, a nossa mensagem. */
function textoDoErro(e: unknown): string {
  const padrao = (e as { response?: { status?: number } })?.response?.status === 400 ? BACKEND_RECUSOU : 'Não deu para salvar agora. Tente de novo em instantes.'
  const m = mensagemDoBackend(e, padrao)
  return m === padrao || EM_PORTUGUES.test(m) ? m : padrao
}

function Editor({ inicial, aoSalvo, aoCancelar }: { inicial: RegrasDaEmpresa; aoSalvo: (r: RegrasDaEmpresa) => void; aoCancelar: () => void }) {
  const id = useId()
  const [janelas, setJanelas] = useState<JanelaSemDisparo[]>(inicial.semDisparo)
  const [desconto, setDesconto] = useState(inicial.descontoMaximoPct === null ? '' : String(inicial.descontoMaximoPct))
  // Tirar a trava é uma ação explícita: campo vazio ou torto nunca vira "sem máximo".
  const [semLimite, setSemLimite] = useState(inicial.descontoMaximoPct === null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const mudar = (i: number, j: Partial<JanelaSemDisparo>) => setJanelas((l) => l.map((x, k) => (k === i ? { ...x, ...j } : x)))
  const salvar = () => {
    const pct = semLimite ? null : lerDesconto(desconto)
    if (!janelas.every(janelaValida)) return setErro(JANELA_TORTA)
    if (!semLimite && pct === null) return setErro(DESCONTO_TORTO)
    setSalvando(true)
    setErro(null)
    regrasDaEmpresaApi.salvar({ semDisparo: janelas, descontoMaximoPct: pct })
      .then((r) => { avisar('Regras salvas: valem para todo o app'); aoSalvo(r) })
      .catch((e: unknown) => setErro(textoDoErro(e)))
      .finally(() => setSalvando(false))
  }
  return (
    <div className="c5-mem-form">
      {janelas.length === 0 && <p className="c5-mem-nota">Nenhum horário sem disparo.</p>}
      {janelas.map((j, i) => (
        <div key={i} role="group" aria-label={`Horário sem disparo ${i + 1}`} className="c5-trava-linha">
          <label className="c5-mem-rot" htmlFor={`${id}-dia-${i}`}>Dia</label>
          <select id={`${id}-dia-${i}`} className="c5-campo-livre" value={j.dia} onChange={(e) => mudar(i, { dia: Number(e.target.value) })}>
            {DIAS_DA_SEMANA.map((d, k) => <option key={k} value={k}>{d}</option>)}
          </select>
          <label className="c5-trava-dia">
            <input type="checkbox" checked={diaInteiro(j)} onChange={(e) => mudar(i, e.target.checked ? { de: '00:00', ate: '24:00' } : { de: HORARIO_NOVO.de, ate: HORARIO_NOVO.ate })} />
            Dia inteiro
          </label>
          {!diaInteiro(j) && (
            <>
              <label className="c5-mem-rot" htmlFor={`${id}-de-${i}`}>De</label>
              <input id={`${id}-de-${i}`} type="time" className="c5-campo-livre" value={j.de} onChange={(e) => mudar(i, { de: e.target.value })} />
              {j.ate !== '24:00' && (
                <>
                  <label className="c5-mem-rot" htmlFor={`${id}-ate-${i}`}>Até</label>
                  <input id={`${id}-ate-${i}`} type="time" className="c5-campo-livre" value={j.ate} onChange={(e) => mudar(i, { ate: e.target.value })} />
                </>
              )}
              <label className="c5-trava-dia">
                <input type="checkbox" checked={j.ate === '24:00'} onChange={(e) => mudar(i, { ate: e.target.checked ? '24:00' : '23:59' })} />
                Até o fim do dia
              </label>
            </>
          )}
          <button type="button" className="c5-lnk c5-perigo" aria-label={`Tirar o horário ${i + 1}`} onClick={() => setJanelas((l) => l.filter((_, k) => k !== i))}>Tirar</button>
        </div>
      ))}
      {janelas.length < MAXIMO_DE_JANELAS
        ? <div><button type="button" className="c5-bt-sec" onClick={() => setJanelas((l) => [...l, HORARIO_NOVO])}><IconeC5 nome="nova" tamanho={16} />Adicionar horário</button></div>
        : <p className="c5-mem-nota">Chegou ao máximo de {MAXIMO_DE_JANELAS} horários sem disparo.</p>}
      <label className="c5-mem-rot" htmlFor={`${id}-desconto`}>Desconto máximo por item (%)</label>
      <input id={`${id}-desconto`} type="text" inputMode="decimal" className="c5-campo-livre c5-trava-pct" placeholder="Sem máximo" value={desconto} onChange={(e) => { setDesconto(e.target.value); setSemLimite(false) }} />
      <div><button type="button" className="c5-lnk" disabled={semLimite} onClick={() => { setDesconto(''); setSemLimite(true) }}>Sem limite de desconto</button></div>
      {erro && <p role="alert" className="c5-mem-erro">{erro}</p>}
      <div className="c5-mem-acoes">
        <button type="button" className={cn('c5-bt-pri', salvando && 'c5-carregando')} disabled={salvando} onClick={salvar}>Salvar</button>
        <button type="button" className="c5-bt-sec" disabled={salvando} onClick={aoCancelar}>Cancelar</button>
      </div>
    </div>
  )
}

export function TravasDaEmpresa({ podeMudar }: { podeMudar: boolean }) {
  const [regras, setRegras] = useState<RegrasDaEmpresa | null>(null)
  const [erro, setErro] = useState(false)
  const [editando, setEditando] = useState(false)
  useEffect(() => {
    let vivo = true
    regrasDaEmpresaApi.ler().then((r) => { if (vivo) setRegras(r) }).catch(() => { if (vivo) setErro(true) })
    return () => { vivo = false }
  }, [])
  return (
    <section className="c5-campo c5-coluna-c" aria-label="Garantido pelo sistema">
      <span className="c5-rot">
        <b>Garantido pelo sistema</b>
        <small>Vale para todo o app, não só para o Copiloto. Campanha não dispara nestes horários, e nenhum item de negócio passa do desconto máximo.{podeMudar ? '' : ' Só a gestão muda.'}</small>
      </span>
      {erro && <p className="c5-mem-erro" role="alert">Não deu para ler as regras garantidas agora.</p>}
      {!regras && !erro && <div className="c5-esqueleto"><div className="c5-esq-l" style={{ width: '60%' }} /></div>}
      {regras && (editando
        ? <Editor inicial={regras} aoSalvo={(r) => { setRegras(r); setEditando(false) }} aoCancelar={() => setEditando(false)} />
        : (
          <>
            <ul className="c5-travas">
              {regras.semDisparo.length === 0 && <li>Nenhum horário sem disparo de campanha</li>}
              {regras.semDisparo.map((j, i) => <li key={i}>{textoDaJanela(j)}</li>)}
              <li>{textoDoDesconto(regras.descontoMaximoPct)}</li>
            </ul>
            {podeMudar && <div><button type="button" className="c5-bt-sec" onClick={() => setEditando(true)}>Mudar</button></div>}
          </>
        ))}
    </section>
  )
}
